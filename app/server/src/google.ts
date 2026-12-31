/**
 * Google Calendar, both ways. Each run of `syncUser`:
 *
 * 1. pull: reads what changed in the calendar since the last run. An event that differs from
 *    how we last saw it (google_eventos) was changed by the dentist; the rest are echoes of
 *    our own writes. If the appointment also changed in Claudete meanwhile, Claudete wins.
 * 2. push: compares the appointments that should be in the calendar with what was last sent
 *    and sends the difference.
 *
 * It runs shortly after a change and again every minute, so anything that failed is retried
 * without extra bookkeeping, and saving in Claudete never waits for Google.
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
  /** Title typed in Google, for an appointment created there. */
  titulo?: string | null
}

/** Clinic wall-clock time plus minutes, as "YYYY-MM-DDTHH:mm:00" (Google applies the time zone). */
function horario(data: string, hora: string, minutos = 0): string {
  return new Date(Date.parse(`${data}T${hora}:00Z`) + minutos * 60_000).toISOString().slice(0, 19)
}

export function toEvent(c: Consulta, timeZone: string) {
  const nome = c.nome_preferido?.trim() || c.nome?.trim().split(/\s+/)[0] || c.titulo || "Paciente a definir"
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
/** Google's own ids are shorter, so this tells our events from the ones created there. */
const NOSSO_ID = /^[0-9a-f]{64}$/

interface GoogleTime {
  date?: string
  dateTime?: string
}
export interface GoogleEvent {
  id: string
  status?: string
  summary?: string
  start?: GoogleTime
  end?: GoogleTime
  recurrence?: string[]
  recurringEventId?: string
}

/** An instant as the clinic's local "YYYY-MM-DDTHH:mm". */
function local(instante: number, timeZone: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    })
      .formatToParts(instante)
      .map((x) => [x.type, x.value]),
  )
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

/** Start and length of an event, or null when it can't be an appointment (all day, or over 12 hours). */
export function eventTime(ev: GoogleEvent, timeZone: string): { inicio: string; duracao: number } | null {
  const ini = Date.parse(ev.start?.dateTime ?? "")
  const fim = Date.parse(ev.end?.dateTime ?? "")
  if (Number.isNaN(ini) || Number.isNaN(fim)) return null
  const duracao = Math.max(5, Math.round((fim - ini) / 60_000))
  return duracao > 720 ? null : { inicio: local(ini, timeZone), duracao }
}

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
    request<{ access_token: string; refresh_token?: string; id_token?: string; scope?: string; expires_in?: number }>(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({ client_id: opts.clientId, client_secret: opts.clientSecret, ...params }),
    })

  const calendar = <T>(access: string, method: string, path: string, body?: unknown) =>
    request<T>(API + path, {
      method,
      headers: { authorization: "Bearer " + access, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

  // Access tokens last about an hour; kept in memory only.
  const accessCache = new Map<string, { token: string; until: number }>()
  async function accessToken(usuarioId: string, encrypted: string): Promise<string> {
    const c = accessCache.get(usuarioId)
    if (c && c.until > Date.now()) return c.token
    let refresh: string
    try {
      refresh = decrypt(encrypted, opts.tokenKey, usuarioId)
    } catch {
      throw new GoogleError(400, "invalid_grant", "GOOGLE_TOKEN_KEY changed") // unreadable: ask to reconnect
    }
    const t = await token({ grant_type: "refresh_token", refresh_token: refresh })
    accessCache.set(usuarioId, { token: t.access_token, until: Date.now() + ((t.expires_in ?? 0) - 120) * 1000 })
    return t.access_token
  }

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

    accessCache.delete(usuarioId)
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
    accessCache.delete(usuarioId)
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

  async function audit(quem: string, ocorrencia: string) {
    await db.query("INSERT INTO auditoria (id, quando, usuario, modulo, ocorrencia) VALUES ($1, $2, $3, 'Agenda', $4)", [
      randomBytes(12).toString("hex"),
      new Date().toISOString(),
      `${quem} (Google Agenda)`,
      ocorrencia,
    ])
  }

  interface Dono {
    usuarioId: string
    nome: string
    prestadorId: string
    fuso: string
  }

  /** Reads what changed in the calendar and applies the dentist's changes. */
  async function pull(access: string, cal: string, dono: Dono, syncToken: string | null) {
    const eventos: GoogleEvent[] = []
    let next: string | undefined
    let pageToken: string | undefined
    do {
      const q = new URLSearchParams({ maxResults: "250", showDeleted: "true" })
      if (syncToken) q.set("syncToken", syncToken)
      if (pageToken) q.set("pageToken", pageToken)
      let page: { items?: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string }
      try {
        page = await calendar(access, "GET", `/calendars/${encodeURIComponent(cal)}/events?${q}`)
      } catch (e) {
        if (syncToken && e instanceof GoogleError && e.status === 410) return pull(access, cal, dono, null) // expired: read it all
        throw e
      }
      eventos.push(...(page.items ?? []))
      pageToken = page.nextPageToken
      next = page.nextSyncToken
    } while (pageToken)

    for (const ev of eventos) await applyEvent(ev, dono)
    // Saved last: if something above failed, the same changes are read again.
    if (next) await db.query("UPDATE google_conexoes SET sync_token = $2 WHERE usuario_id = $1", [dono.usuarioId, next])
  }

  /**
   * Applies one event. Each write is a single statement that also checks the appointment is
   * still as Google last saw it, so it can't undo an edit being made in Claudete.
   */
  async function applyEvent(ev: GoogleEvent, { usuarioId, nome, prestadorId, fuso }: Dono) {
    if (ev.recurringEventId) return // one occurrence of a repeating event
    const m = (
      await db.query<{ agendamento_id: string; inicio: string; duracao: number; titulo: string | null }>(
        "SELECT agendamento_id, inicio, duracao, titulo FROM google_eventos WHERE usuario_id = $1 AND evento_id = $2",
        [usuarioId, ev.id],
      )
    ).rows[0]
    const intacto = `a.id = $2 AND a.prestador_id = $3 AND a.status IN ('agendado', 'confirmado')
      AND a.data::text || 'T' || a.hora = $4 AND a.duracao = $5`

    if (ev.status === "cancelled") {
      if (!m) return // deleted by us, or never imported
      const r = await db.query(
        `WITH a AS (UPDATE agendamentos a SET status = 'desmarcado' WHERE ${intacto} RETURNING a.id)
         DELETE FROM google_eventos WHERE usuario_id = $1 AND agendamento_id IN (SELECT id FROM a) RETURNING agendamento_id`,
        [usuarioId, m.agendamento_id, prestadorId, m.inicio, m.duracao],
      )
      if (r.rows.length) await audit(nome, `Desmarcou: ${m.inicio.replace("T", " ")}`)
      return
    }

    const t = eventTime(ev, fuso)
    if (!t) return
    const [data, hora] = t.inicio.split("T")
    const titulo = ev.summary?.trim().slice(0, 200) || null

    if (m) {
      if (m.titulo !== null && titulo && titulo !== m.titulo) {
        // Renamed in Google before a patient was chosen: keep the note that shows it in step.
        await db.query(
          `WITH a AS (UPDATE agendamentos SET observacao = $3
                      WHERE id = $2 AND COALESCE(paciente_id, '') = '' AND observacao = $4 RETURNING id)
           UPDATE google_eventos SET titulo = $3 WHERE usuario_id = $1 AND agendamento_id IN (SELECT id FROM a)`,
          [usuarioId, m.agendamento_id, titulo, m.titulo],
        )
      }
      if (t.inicio === m.inicio && t.duracao === m.duracao) return
      const r = await db.query(
        `WITH a AS (UPDATE agendamentos a SET data = $6::date, hora = $7, duracao = $8 WHERE ${intacto} RETURNING a.id)
         UPDATE google_eventos SET inicio = $9, duracao = $8 WHERE usuario_id = $1 AND agendamento_id IN (SELECT id FROM a) RETURNING agendamento_id`,
        [usuarioId, m.agendamento_id, prestadorId, m.inicio, m.duracao, data, hora, t.duracao, t.inicio],
      )
      if (r.rows.length) await audit(nome, `Remarcou: ${m.inicio.replace("T", " ")} para ${t.inicio.replace("T", " ")}`)
      return
    }

    // Not known yet: created in Google, or a deletion undone there.
    if (ev.recurrence || t.inicio < local(Date.now() - 864e5, fuso)) return
    let novo: { rows: unknown[] }
    if (NOSSO_ID.test(ev.id)) {
      const desmarcados = await db.query<{ id: string }>(
        "SELECT id FROM agendamentos WHERE prestador_id = $1 AND status = 'desmarcado' AND data >= current_date - 1",
        [prestadorId],
      )
      const id = desmarcados.rows.find((a) => eventId(usuarioId, a.id) === ev.id)?.id
      if (!id) return
      novo = await db.query(
        `WITH a AS (UPDATE agendamentos SET status = 'agendado', data = $4::date, hora = $5, duracao = $6
                    WHERE id = $2 AND status = 'desmarcado' RETURNING id)
         INSERT INTO google_eventos (usuario_id, agendamento_id, evento_id, hash, inicio, duracao)
         SELECT $1, id, $3, '', $7, $6 FROM a RETURNING agendamento_id`,
        [usuarioId, id, ev.id, data, hora, t.duracao, t.inicio],
      )
    } else {
      novo = await db.query(
        `WITH a AS (INSERT INTO agendamentos AS x (id, prestador_id, data, hora, duracao, status, observacao)
                    VALUES ($2, $3, $5::date, $6, $7, 'agendado', $8)
                    ON CONFLICT (id) DO UPDATE SET status = 'agendado', data = EXCLUDED.data, hora = EXCLUDED.hora, duracao = EXCLUDED.duracao
                    WHERE x.status = 'desmarcado' AND x.prestador_id = $3 RETURNING id)
         INSERT INTO google_eventos (usuario_id, agendamento_id, evento_id, hash, inicio, duracao, titulo)
         SELECT $1, id, $4, '', $9, $7, $8 FROM a RETURNING agendamento_id`,
        [usuarioId, "g" + eventId(usuarioId, ev.id).slice(0, 40), prestadorId, ev.id, data, hora, t.duracao, titulo, t.inicio],
      )
    }
    if (novo.rows.length) await audit(nome, `Agendou: ${t.inicio.replace("T", " ")}`)
  }

  async function putEvent(access: string, cal: string, id: string, event: ReturnType<typeof toEvent>, known: boolean) {
    const base = `/calendars/${encodeURIComponent(cal)}/events`
    // PATCH keeps what the dentist added (reminders, description…); date: null undoes "all day".
    const update = () =>
      calendar(access, "PATCH", `${base}/${id}`, { ...event, start: { ...event.start, date: null }, end: { ...event.end, date: null } })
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

  /** Sends what changed in Claudete. Returns a message when Google refused an appointment. */
  async function push(access: string, cal: string, usuarioId: string, prestadorId: string | null, fuso: string): Promise<string | null> {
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
        `SELECT a.id, a.data::text AS data, a.hora, a.duracao, p.nome, p.extra->>'nomePreferido' AS nome_preferido, e.titulo
         FROM agendamentos a
         LEFT JOIN pacientes p ON p.id = a.paciente_id
         LEFT JOIN google_eventos e ON e.usuario_id = $1 AND e.agendamento_id = a.id
         WHERE a.prestador_id = $2 AND a.status <> 'desmarcado' AND a.hora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
           AND (a.data >= current_date - 1 OR e.evento_id IS NOT NULL)
         ORDER BY a.data, a.hora`,
        [usuarioId, prestadorId],
      )
    ).rows
    const keep = new Set(wanted.map((c) => c.id))
    for (const s of sent.values()) {
      if (keep.has(s.agendamento_id)) continue
      await deleteEvent(access, cal, s.evento_id)
      await db.query("DELETE FROM google_eventos WHERE usuario_id = $1 AND agendamento_id = $2", [usuarioId, s.agendamento_id])
    }
    let erro: string | null = null
    for (const c of wanted) {
      const event = toEvent(c, fuso)
      const hash = sha256(JSON.stringify(event))
      const s = sent.get(c.id)
      if (s?.hash === hash) continue
      const id = s?.evento_id ?? eventId(usuarioId, c.id)
      try {
        await putEvent(access, cal, id, event, !!s)
      } catch (e) {
        // One appointment Google refuses must not hold back the others.
        const recusada = e instanceof GoogleError && (e.status === 400 || (e.status === 403 && !/limit|quota/i.test(e.reason)))
        if (!recusada) throw e
        erro = "O Google recusou uma ou mais consultas. " + (e as Error).message
        continue
      }
      await db.query(
        `INSERT INTO google_eventos (usuario_id, agendamento_id, evento_id, hash, inicio, duracao) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (usuario_id, agendamento_id) DO UPDATE
         SET evento_id = EXCLUDED.evento_id, hash = EXCLUDED.hash, inicio = EXCLUDED.inicio, duracao = EXCLUDED.duracao`,
        [usuarioId, c.id, id, hash, `${c.data}T${c.hora}`, c.duracao],
      )
    }
    return erro
  }

  async function syncUser(usuarioId: string): Promise<void> {
    const con = (
      await db.query<{ refresh_token: string; calendario_id: string | null; sync_token: string | null; nome: string; prestador_id: string | null; fuso: string }>(
        `SELECT g.refresh_token, g.calendario_id, g.sync_token, u.nome, NULLIF(u.prestador_id, '') AS prestador_id,
                COALESCE((SELECT NULLIF(dados->>'fusoHorario', '') FROM configuracoes WHERE id = 1), '${FUSO_PADRAO}') AS fuso
         FROM google_conexoes g JOIN usuarios u ON u.id = g.usuario_id
         WHERE g.usuario_id = $1 AND g.ativo AND g.refresh_token IS NOT NULL`,
        [usuarioId],
      )
    ).rows[0]
    if (!con) return

    let erro: string | null = null
    try {
      const access = await accessToken(usuarioId, con.refresh_token)
      let cal = con.calendario_id
      if (!cal) {
        cal = (await calendar<{ id: string }>(access, "POST", "/calendars", { summary: "Claudete", timeZone: con.fuso })).id
        await db.query("UPDATE google_conexoes SET calendario_id = $2 WHERE usuario_id = $1", [usuarioId, cal])
      }
      // Without a linked provider there is nobody to give the appointments to; read them once there is.
      if (con.prestador_id) await pull(access, cal, { usuarioId, nome: con.nome, prestadorId: con.prestador_id, fuso: con.fuso }, con.sync_token)
      erro = await push(access, cal, usuarioId, con.prestador_id, con.fuso)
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
        await db.query("UPDATE google_conexoes SET calendario_id = NULL, sync_token = NULL WHERE usuario_id = $1", [usuarioId])
      }
      if (e instanceof GoogleError && e.status === 401) accessCache.delete(usuarioId)
      log(`Google: sync failed: ${(e as Error).message}`)
      erro = "Não foi possível sincronizar com o Google. Vamos tentar de novo em alguns minutos."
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
    start(intervalMs = 60_000) {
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
