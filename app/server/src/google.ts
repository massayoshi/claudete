/**
 * Google Calendar, one way for now: Claudete → Google.
 *
 * Instead of queueing each change, `syncUser` compares the appointments that should be in
 * the user's calendar with what was last sent (google_eventos) and sends the difference.
 * It runs shortly after a change and again every few minutes, so anything that failed is
 * retried without extra bookkeeping, and saving in Claudete never waits for Google.
 *
 * Privacy: events carry only the patient's preferred or first name and the time. The
 * calendar.app.created scope gives no access to the user's other calendars.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto"
import type { Queryable } from "./db.ts"

const SCOPES = "openid email https://www.googleapis.com/auth/calendar.app.created"
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
const TOKEN_URL = "https://oauth2.googleapis.com/token"
const REVOKE_URL = "https://oauth2.googleapis.com/revoke"
const API = "https://www.googleapis.com/calendar/v3"
export const FUSO_PADRAO = "America/Sao_Paulo"
const RECONECTAR = "O acesso ao Google expirou ou foi removido. Conecte novamente."

export interface GoogleOptions {
  clientId: string
  clientSecret: string
  /** 32 bytes; encrypts the refresh tokens at rest. */
  tokenKey: Buffer
  /** Address of the site, e.g. https://clinica.example.com */
  publicUrl: string
  fetch?: typeof fetch
}

export interface GoogleStatus {
  conectado: boolean
  email?: string
  sincronizadoEm?: string
  erro?: string
}

export class GoogleError extends Error {
  status: number
  reason: string
  constructor(status: number, reason: string, msg: string) {
    super(msg)
    this.status = status
    this.reason = reason
  }
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex")

/* --------------------------------------------------------------- encryption */

export function encrypt(text: string, key: Buffer, context: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(context))
  const data = Buffer.concat([c.update(text, "utf8"), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64")
}

export function decrypt(blob: string, key: Buffer, context: string): string {
  const b = Buffer.from(blob, "base64")
  const d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(context))
  d.setAuthTag(b.subarray(12, 28))
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")
}

/* ------------------------------------------------------------------- events */

interface Consulta {
  id: string
  data: string
  hora: string
  duracao: number
  nome: string | null
  nome_preferido: string | null
}

/** Clinic wall-clock time plus minutes, as "YYYY-MM-DDTHH:mm:00" (Google applies the time zone). */
function horario(data: string, hora: string, minutos = 0): string {
  return new Date(Date.parse(`${data}T${hora}:00Z`) + minutos * 60_000).toISOString().slice(0, 19)
}

export function toEvent(c: Consulta, timeZone: string) {
  const nome = c.nome_preferido?.trim() || c.nome?.trim().split(/\s+/)[0] || "Paciente a definir"
  return {
    status: "confirmed", // also brings back an event deleted earlier with the same id
    summary: nome,
    visibility: "private",
    start: { dateTime: horario(c.data, c.hora), timeZone },
    end: { dateTime: horario(c.data, c.hora, c.duracao), timeZone },
  }
}

/** Same appointment, same id: repeating a request that did arrive can't create a duplicate. */
const eventId = (usuarioId: string, agendamentoId: string) => sha256(`${usuarioId}:${agendamentoId}`)

/* ------------------------------------------------------------------ service */

export type GoogleAgenda = ReturnType<typeof googleAgenda>

export function googleAgenda(db: Queryable, opts: GoogleOptions, log: (msg: string) => void = () => {}) {
  const doFetch = opts.fetch ?? fetch
  const redirectUri = opts.publicUrl.replace(/\/$/, "") + "/api/google/callback"

  async function request<T>(url: string, init: RequestInit): Promise<T> {
    const r = await doFetch(url, { ...init, signal: AbortSignal.timeout(15_000) }).catch((e: Error) => {
      throw new GoogleError(503, "network", `Sem conexão com o Google (${e.message}).`)
    })
    const data = (await r.json().catch(() => ({}))) as Record<string, unknown>
    if (!r.ok) {
      // The token endpoint answers {error: "code"}; the Calendar API, {error: {message, errors}}.
      const e = data.error as string | { message?: string; errors?: Array<{ reason?: string }> } | undefined
      const reason = typeof e === "string" ? e : (e?.errors?.[0]?.reason ?? "")
      throw new GoogleError(r.status, reason, `Google respondeu ${r.status}${reason ? ` (${reason})` : ""}.`)
    }
    return data as T
  }

  const token = (params: Record<string, string>) =>
    request<{ access_token: string; refresh_token?: string; id_token?: string; scope?: string }>(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({ client_id: opts.clientId, client_secret: opts.clientSecret, ...params }),
    })

  const calendar = <T>(access: string, method: string, path: string, body?: unknown) =>
    request<T>(API + path, {
      method,
      headers: { authorization: "Bearer " + access, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

  /* ------------------------------------------------------------- sign-in */

  /** Address of Google's consent page for this user. */
  async function connectUrl(usuarioId: string): Promise<string> {
    const state = randomBytes(32).toString("base64url")
    const verifier = randomBytes(32).toString("base64url")
    await db.query("DELETE FROM google_estados WHERE expira_em < now() OR usuario_id = $1", [usuarioId])
    await db.query("INSERT INTO google_estados (state_hash, usuario_id, verifier, expira_em) VALUES ($1, $2, $3, now() + interval '10 minutes')", [
      sha256(state),
      usuarioId,
      verifier,
    ])
    return (
      AUTH_URL +
      "?" +
      new URLSearchParams({
        client_id: opts.clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: SCOPES,
        access_type: "offline", // with prompt=consent, always returns a refresh token
        prompt: "consent",
        state,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
      })
    )
  }

  /**
   * Finishes the sign-in. The user is the one signed in to Claudete, and must be the one
   * who started it; otherwise a link sent by someone else could join two people's accounts.
   */
  async function connect(usuarioId: string, code: string, state: string): Promise<void> {
    const st = await db.query<{ verifier: string }>(
      "DELETE FROM google_estados WHERE state_hash = $1 AND usuario_id = $2 AND expira_em > now() RETURNING verifier",
      [sha256(state), usuarioId],
    )
    if (!st.rows[0]) throw new GoogleError(400, "state", "Este pedido de conexão expirou. Tente conectar novamente.")
    const t = await token({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: st.rows[0].verifier })
    if (!t.scope?.split(" ").includes("https://www.googleapis.com/auth/calendar.app.created")) {
      throw new GoogleError(400, "scope", "Para conectar, marque a permissão de agenda na tela do Google.")
    }
    if (!t.refresh_token || !t.id_token) throw new GoogleError(502, "token", "O Google não devolveu o acesso esperado. Tente novamente.")
    // Received straight from Google over TLS, so the signature needs no check.
    const who = JSON.parse(Buffer.from(t.id_token.split(".")[1], "base64url").toString("utf8")) as { sub: string; email?: string }

    const old = await db.query<{ google_sub: string }>("SELECT google_sub FROM google_conexoes WHERE usuario_id = $1", [usuarioId])
    // Another Google account: its calendar is a different one, start over.
    if (old.rows[0] && old.rows[0].google_sub !== who.sub) await db.query("DELETE FROM google_conexoes WHERE usuario_id = $1", [usuarioId])
    await db.query(
      `INSERT INTO google_conexoes (usuario_id, google_sub, email, refresh_token) VALUES ($1, $2, $3, $4)
       ON CONFLICT (usuario_id) DO UPDATE SET email = EXCLUDED.email, refresh_token = EXCLUDED.refresh_token, ativo = true, erro = NULL`,
      [usuarioId, who.sub, who.email ?? "", encrypt(t.refresh_token, opts.tokenKey, usuarioId)],
    )
  }

  /** Stops the sync and gives the permission back. The calendar stays in the user's account. */
  async function disconnect(usuarioId: string): Promise<void> {
    const r = await db.query<{ refresh_token: string | null }>("SELECT refresh_token FROM google_conexoes WHERE usuario_id = $1", [usuarioId])
    await db.query("UPDATE google_conexoes SET refresh_token = NULL, ativo = false, erro = NULL WHERE usuario_id = $1", [usuarioId])
    const enc = r.rows[0]?.refresh_token
    if (!enc) return
    try {
      await request(REVOKE_URL, { method: "POST", body: new URLSearchParams({ token: decrypt(enc, opts.tokenKey, usuarioId) }) })
    } catch (e) {
      log(`Google: could not revoke the token: ${(e as Error).message}`) // already forgotten here
    }
  }

  async function status(usuarioId: string): Promise<GoogleStatus> {
    const r = await db.query<{ email: string; sincronizado_em: Date | string | null; erro: string | null }>(
      "SELECT email, sincronizado_em, erro FROM google_conexoes WHERE usuario_id = $1 AND ativo",
      [usuarioId],
    )
    const c = r.rows[0]
    if (!c) return { conectado: false }
    return {
      conectado: true,
      email: c.email,
      sincronizadoEm: c.sincronizado_em ? new Date(c.sincronizado_em).toISOString() : undefined,
      erro: c.erro ?? undefined,
    }
  }

  /* ---------------------------------------------------------------- sync */

  async function putEvent(access: string, cal: string, id: string, event: object, known: boolean) {
    const base = `/calendars/${encodeURIComponent(cal)}/events`
    const update = () => calendar(access, "PUT", `${base}/${id}`, event)
    const insert = () => calendar(access, "POST", base, { id, ...event })
    try {
      await (known ? update() : insert())
    } catch (e) {
      if (!(e instanceof GoogleError)) throw e
      if (known && (e.status === 404 || e.status === 410)) await insert()
      else if (!known && e.status === 409) await update()
      else throw e
    }
  }

  async function deleteEvent(access: string, cal: string, id: string) {
    try {
      await calendar(access, "DELETE", `/calendars/${encodeURIComponent(cal)}/events/${id}`)
    } catch (e) {
      if (!(e instanceof GoogleError) || (e.status !== 404 && e.status !== 410)) throw e // already gone
    }
  }

  async function syncUser(usuarioId: string): Promise<void> {
    const con = (
      await db.query<{ refresh_token: string; calendario_id: string | null; prestador_id: string | null; fuso: string | null }>(
        `SELECT g.refresh_token, g.calendario_id, u.prestador_id,
                (SELECT dados->>'fusoHorario' FROM configuracoes WHERE id = 1) AS fuso
         FROM google_conexoes g JOIN usuarios u ON u.id = g.usuario_id
         WHERE g.usuario_id = $1 AND g.ativo AND g.refresh_token IS NOT NULL`,
        [usuarioId],
      )
    ).rows[0]
    if (!con) return

    const sent = new Map(
      (
        await db.query<{ agendamento_id: string; evento_id: string; hash: string }>(
          "SELECT agendamento_id, evento_id, hash FROM google_eventos WHERE usuario_id = $1",
          [usuarioId],
        )
      ).rows.map((r) => [r.agendamento_id, r]),
    )
    // Past appointments are not exported, but the ones already sent stay up to date.
    const wanted = (
      await db.query<Consulta>(
        `SELECT a.id, a.data::text AS data, a.hora, a.duracao, p.nome, p.extra->>'nomePreferido' AS nome_preferido
         FROM agendamentos a LEFT JOIN pacientes p ON p.id = a.paciente_id
         WHERE a.prestador_id = $2 AND a.status <> 'desmarcado' AND a.hora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
           AND (a.data >= current_date - 1
                OR EXISTS (SELECT 1 FROM google_eventos e WHERE e.usuario_id = $1 AND e.agendamento_id = a.id))
         ORDER BY a.data, a.hora`,
        [usuarioId, con.prestador_id],
      )
    ).rows

    const puts = wanted
      .map((c) => {
        const event = toEvent(c, con.fuso || FUSO_PADRAO)
        return { id: c.id, event, hash: sha256(JSON.stringify(event)) }
      })
      .filter((p) => sent.get(p.id)?.hash !== p.hash)
    const keep = new Set(wanted.map((c) => c.id))
    const dels = [...sent.values()].filter((s) => !keep.has(s.agendamento_id))

    let erro: string | null = null
    try {
      if (puts.length || dels.length || !con.calendario_id) {
        let refresh: string
        try {
          refresh = decrypt(con.refresh_token, opts.tokenKey, usuarioId)
        } catch {
          throw new GoogleError(400, "invalid_grant", "GOOGLE_TOKEN_KEY changed") // unreadable: ask to reconnect
        }
        const access = (await token({ grant_type: "refresh_token", refresh_token: refresh })).access_token
        let cal = con.calendario_id
        if (!cal) {
          cal = (await calendar<{ id: string }>(access, "POST", "/calendars", { summary: "Claudete", timeZone: con.fuso || FUSO_PADRAO })).id
          await db.query("UPDATE google_conexoes SET calendario_id = $2 WHERE usuario_id = $1", [usuarioId, cal])
        }
        for (const d of dels) {
          await deleteEvent(access, cal, d.evento_id)
          await db.query("DELETE FROM google_eventos WHERE usuario_id = $1 AND agendamento_id = $2", [usuarioId, d.agendamento_id])
        }
        for (const p of puts) {
          const id = eventId(usuarioId, p.id)
          try {
            await putEvent(access, cal, id, p.event, sent.has(p.id))
          } catch (e) {
            // One appointment Google refuses must not hold back the others.
            if (!(e instanceof GoogleError) || e.status !== 400) throw e
            erro = "O Google recusou uma ou mais consultas. " + e.message
            continue
          }
          await db.query(
            `INSERT INTO google_eventos (usuario_id, agendamento_id, evento_id, hash) VALUES ($1, $2, $3, $4)
             ON CONFLICT (usuario_id, agendamento_id) DO UPDATE SET evento_id = EXCLUDED.evento_id, hash = EXCLUDED.hash`,
            [usuarioId, p.id, id, p.hash],
          )
        }
      }
    } catch (e) {
      if (e instanceof GoogleError && e.reason === "invalid_grant") {
        // Only this token is dead: the user may have reconnected meanwhile.
        await db.query("UPDATE google_conexoes SET refresh_token = NULL, erro = $3 WHERE usuario_id = $1 AND refresh_token = $2", [
          usuarioId,
          con.refresh_token,
          RECONECTAR,
        ])
        return
      }
      if (e instanceof GoogleError && e.status === 404) {
        // The user deleted the calendar in Google: make a new one on the next run.
        await db.query("DELETE FROM google_eventos WHERE usuario_id = $1", [usuarioId])
        await db.query("UPDATE google_conexoes SET calendario_id = NULL WHERE usuario_id = $1", [usuarioId])
      }
      log(`Google: sync failed: ${(e as Error).message}`)
      erro = "Não foi possível enviar para o Google. Vamos tentar de novo em alguns minutos."
    }
    await db.query(
      "UPDATE google_conexoes SET erro = $2, sincronizado_em = CASE WHEN $2::text IS NULL THEN now() ELSE sincronizado_em END WHERE usuario_id = $1 AND ativo",
      [usuarioId, erro],
    )
  }

  async function syncAll(): Promise<void> {
    const r = await db.query<{ usuario_id: string }>("SELECT usuario_id FROM google_conexoes WHERE ativo AND refresh_token IS NOT NULL ORDER BY usuario_id")
    for (const { usuario_id } of r.rows) {
      try {
        await syncUser(usuario_id)
      } catch (e) {
        log(`Google: sync failed: ${(e as Error).message}`)
      }
    }
  }

  // One run at a time; a request made during a run starts another one after it.
  let running: Promise<void> | null = null
  let again = false
  function run(): Promise<void> {
    if (running) {
      again = true
      return running
    }
    running = (async () => {
      do {
        again = false
        await syncAll()
      } while (again)
    })()
      .catch((e) => log(`Google: sync failed: ${(e as Error).message}`))
      .finally(() => {
        running = null
      })
    return running
  }

  let soon: NodeJS.Timeout | undefined
  let every: NodeJS.Timeout | undefined
  return {
    connectUrl,
    connect,
    disconnect,
    status,
    run,
    /** Something changed: sync in a moment (several quick changes become one run). */
    changed() {
      if (soon || !every) return
      soon = setTimeout(() => {
        soon = undefined
        void run()
      }, 1000)
    },
    start(intervalMs = 5 * 60_000) {
      every = setInterval(() => void run(), intervalMs)
      void run()
    },
    async stop() {
      clearInterval(every)
      clearTimeout(soon)
      every = soon = undefined
      again = false
      await running
    },
  }
}

/** Null when not configured; throws when configured halfway, so the mistake shows at startup. */
export function googleFromEnv(env: NodeJS.ProcessEnv): GoogleOptions | null {
  if (!env.GOOGLE_CLIENT_ID) return null
  const missing = ["GOOGLE_CLIENT_SECRET", "GOOGLE_TOKEN_KEY", "PUBLIC_URL"].filter((k) => !env[k])
  if (missing.length) throw new Error(`Google Calendar: set ${missing.join(", ")} too. See server/.env.example.`)
  if (!/^[0-9a-f]{64}$/i.test(env.GOOGLE_TOKEN_KEY!)) throw new Error("GOOGLE_TOKEN_KEY must be 64 hex characters (openssl rand -hex 32).")
  return {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET!,
    tokenKey: Buffer.from(env.GOOGLE_TOKEN_KEY!, "hex"),
    publicUrl: env.PUBLIC_URL!,
  }
}
