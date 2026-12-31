import { createHash, randomBytes } from "node:crypto"
import { existsSync } from "node:fs"
import bcrypt from "bcryptjs"
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify"
import type { Queryable } from "./db.ts"
import { GatewayError, type Gateway, type RemoteStatus } from "./gateway.ts"
import { GoogleError, type GoogleAgenda } from "./google.ts"
import { COLLECTIONS, ORDER, itemToValues, rowToItem, snake, upsertSQL } from "./schema.ts"

export interface AppOptions {
  db: Queryable
  gateway?: Gateway | null
  google?: GoogleAgenda | null
  /** Folder with the built front end (index.html); omitted in tests. */
  staticDir?: string
  logger?: boolean
  sessionDays?: number
}

interface SessionUser {
  id: string
  nome: string
  login: string
  admin: boolean
  senha_temporaria: boolean
}

declare module "fastify" {
  interface FastifyRequest {
    user?: SessionUser
  }
}

const SHA256_HEX = /^[0-9a-f]{64}$/
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex")

class HttpError extends Error {
  status: number
  constructor(status: number, msg: string) {
    super(msg)
    this.status = status
  }
}

export async function buildApp(opts: AppOptions) {
  const { db } = opts
  const gateway = opts.gateway ?? null
  const google = opts.google ?? null
  const sessionDays = opts.sessionDays ?? 30
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 5 * 1024 * 1024, trustProxy: true })

  app.setErrorHandler((err: Error & { status?: number; statusCode?: number; code?: string }, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.status).send({ msg: err.message })
    if (err instanceof GatewayError) return reply.code(502).send({ msg: err.message })
    if (err instanceof GoogleError) return reply.code(err.status === 400 ? 400 : 502).send({ msg: err.message })
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ msg: err.message })
    // PostgreSQL constraint errors: report as bad requests with a readable message.
    if (typeof err.code === "string" && /^(23|22)/.test(err.code)) {
      req.log.warn(err)
      return reply.code(400).send({ msg: "Dados inválidos: " + err.message })
    }
    req.log.error(err)
    return reply.code(500).send({ msg: "Erro interno no servidor." })
  })

  /* ------------------------------------------------------------ helpers */

  async function readConta() {
    const r = await db.query<{ dados: unknown }>("SELECT dados FROM configuracoes WHERE id = 1")
    const d = r.rows[0]?.dados
    return (typeof d === "string" ? JSON.parse(d) : d) ?? {}
  }

  async function snapshot() {
    const out: Record<string, unknown> = { version: 1, conta: await readConta() }
    for (const name of ORDER) {
      const def = COLLECTIONS[name]
      const r = await db.query<Record<string, unknown>>(`SELECT * FROM ${def.table} ORDER BY id`)
      out[name] = r.rows.map((row) => {
        const item = rowToItem(def, row)
        if (name === "usuarios") item.senhaHash = "" // never leaves the server
        return item
      })
    }
    return out
  }

  async function createSession(userId: string) {
    const token = randomBytes(32).toString("base64url")
    await db.query("INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES ($1, $2, now() + make_interval(days => $3))", [
      sha256(token),
      userId,
      sessionDays,
    ])
    return token
  }

  async function auth(req: FastifyRequest) {
    const h = req.headers.authorization ?? ""
    const token = h.startsWith("Bearer ") ? h.slice(7) : ""
    if (!token) throw new HttpError(401, "Faça login para continuar.")
    const r = await db.query<SessionUser>(
      `SELECT u.id, u.nome, u.login, u.admin, u.senha_temporaria FROM sessoes s
       JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = $1 AND s.expira_em > now()`,
      [sha256(token)],
    )
    if (!r.rows[0]) throw new HttpError(401, "Sua sessão foi finalizada. Por favor, faça login novamente.")
    req.user = r.rows[0]
  }

  // Simple brute-force protection for sign-in: 10 failures per login+IP per 15 minutes.
  const failures = new Map<string, { n: number; until: number }>()
  function checkThrottle(key: string) {
    const f = failures.get(key)
    if (f && f.n >= 10 && f.until > Date.now()) throw new HttpError(429, "Muitas tentativas. Aguarde alguns minutos e tente novamente.")
  }
  function recordFailure(key: string) {
    const f = failures.get(key)
    const until = Date.now() + 15 * 60 * 1000
    failures.set(key, { n: f && f.until > Date.now() ? f.n + 1 : 1, until })
  }

  function requireHash(v: unknown, what: string): string {
    if (typeof v !== "string" || !SHA256_HEX.test(v)) throw new HttpError(400, `${what} inválida.`)
    return v
  }

  /* ------------------------------------------------------------- public */

  app.get("/api/health", async () => ({ ok: true, app: "claudete", version: 1, gateway: gateway?.name ?? null, google: !!google }))

  app.post("/api/auth/login", async (req) => {
    const b = (req.body ?? {}) as { login?: string; senhaHash?: string }
    const login = String(b.login ?? "").trim().toLowerCase()
    const key = login + "|" + req.ip
    checkThrottle(key)
    const hash = requireHash(b.senhaHash, "Senha")
    const r = await db.query<{ id: string; senha_hash: string }>("SELECT id, senha_hash FROM usuarios WHERE lower(login) = $1", [login])
    const u = r.rows[0]
    if (!u || !(await bcrypt.compare(hash, u.senha_hash))) {
      recordFailure(key)
      throw new HttpError(401, "Login ou senha inválidos.")
    }
    failures.delete(key)
    return { token: await createSession(u.id), userId: u.id, data: await snapshot() }
  })

  /** Creates the first (admin) account. Later accounts are added by an admin in Opções da conta. */
  app.post("/api/auth/register", async (req) => {
    const b = (req.body ?? {}) as Record<string, string | undefined>
    const count = await db.query<{ n: string }>("SELECT count(*) AS n FROM usuarios")
    if (Number(count.rows[0].n) > 0) {
      throw new HttpError(403, "O cadastro já foi feito nesta instalação. Peça a um administrador para criar seu usuário.")
    }
    const nome = String(b.nome ?? "").trim()
    const login = String(b.login ?? "").trim().toLowerCase()
    if (!nome || !/^\S+@\S+\.\S+$/.test(login)) throw new HttpError(400, "Informe nome e e-mail válidos.")
    const hash = requireHash(b.senhaHash, "Senha")
    const id = randomBytes(8).toString("hex")
    await db.query("INSERT INTO usuarios (id, nome, login, senha_hash, admin) VALUES ($1, $2, $3, $4, true)", [
      id,
      nome,
      login,
      await bcrypt.hash(hash, 12),
    ])
    const patch: Record<string, string> = {}
    if (b.clinica?.trim()) patch.nomeClinica = b.clinica.trim()
    if (b.documento?.trim()) patch.documento = b.documento.trim()
    if (b.telefone?.trim()) patch.telefone = b.telefone.trim()
    await db.query("UPDATE configuracoes SET dados = dados || $1::jsonb, atualizado_em = now() WHERE id = 1", [JSON.stringify(patch)])
    return { userId: id }
  })

  /** What a patient sees on the payment link: only what's needed to pay. */
  app.get("/api/public/cobrancas/:id", async (req) => {
    const { id } = req.params as { id: string }
    const r = await db.query<Record<string, unknown>>(
      `SELECT c.descricao, c.valor, c.vencimento, c.status, c.pix_copia_cola, c.link_url, p.nome AS paciente
       FROM cobrancas c LEFT JOIN pacientes p ON p.id = c.paciente_id WHERE c.id = $1`,
      [id],
    )
    const c = r.rows[0]
    if (!c) throw new HttpError(404, "Cobrança não encontrada.")
    const conta = await readConta()
    return {
      descricao: c.descricao,
      valor: Number(c.valor),
      vencimento: rowToItem({ table: "", cols: { v: "date" } }, { id: "", v: c.vencimento }).v,
      status: c.status,
      pixCopiaCola: c.pix_copia_cola ?? undefined,
      linkUrl: c.link_url ?? undefined,
      clinica: conta.nomeClinica ?? "",
      paciente: typeof c.paciente === "string" ? c.paciente.split(" ")[0] : undefined,
    }
  })

  /** Provider notifications (configure this URL in the provider's panel). */
  app.post("/api/webhooks/:gateway", async (req, reply) => {
    const { gateway: name } = req.params as { gateway: string }
    if (!gateway || gateway.name !== name) throw new HttpError(404, "Provedor não configurado.")
    if (!gateway.verifyWebhook(req.headers)) throw new HttpError(401, "Token do webhook inválido.")
    const st = gateway.parseWebhook(req.body)
    const evento = (req.body as { event?: string } | null)?.event ?? null
    let cobrancaId: string | null = null
    if (st) cobrancaId = await applyRemoteStatus(st)
    await db.query("INSERT INTO eventos_pagamento (gateway, evento, cobranca_id, payload) VALUES ($1, $2, $3, $4::jsonb)", [
      gateway.name,
      evento,
      cobrancaId,
      JSON.stringify(req.body ?? null),
    ])
    return reply.send({ received: true })
  })

  /**
   * Google sends the person back here. The code goes on to the site in the URL fragment, and
   * the signed-in page finishes the connection (POST /api/google/finish).
   */
  app.get("/api/google/callback", async (req, reply) => {
    const q = req.query as { code?: unknown; state?: unknown }
    const p = new URLSearchParams(
      typeof q.code === "string" && typeof q.state === "string" ? { gcode: q.code, gstate: q.state } : { gerro: "1" },
    )
    return reply.header("cache-control", "no-store").header("referrer-policy", "no-referrer").redirect("/#/app/preferencias?" + p)
  })

  /** Updates a charge from the provider's status; settles its receivable when paid. */
  async function applyRemoteStatus(st: RemoteStatus): Promise<string | null> {
    const r = await db.query<{ id: string; conta_receber_id: string | null }>(
      "SELECT id, conta_receber_id FROM cobrancas WHERE (gateway = $1 AND gateway_id = $2) OR id = $3 LIMIT 1",
      [gateway?.name ?? "", st.gatewayId, st.externalReference ?? ""],
    )
    const c = r.rows[0]
    if (!c) return null
    await db.query("UPDATE cobrancas SET status = $2, pago_em = $3 WHERE id = $1", [c.id, st.status, st.status === "pago" ? st.pagoEm : null])
    if (st.status === "pago" && c.conta_receber_id) {
      await db.query(
        "UPDATE contas_receber SET pago_em = COALESCE(pago_em, $2), forma_pagamento = COALESCE(forma_pagamento, $3) WHERE id = $1",
        [c.conta_receber_id, st.pagoEm, st.forma ?? null],
      )
    }
    return c.id
  }

  /* ------------------------------------------------------- signed in */

  app.register(async (priv) => {
    priv.addHook("preHandler", auth)

    priv.post("/api/auth/logout", async (req) => {
      const token = (req.headers.authorization ?? "").slice(7)
      await db.query("DELETE FROM sessoes WHERE token_hash = $1", [sha256(token)])
      return { ok: true }
    })

    priv.post("/api/auth/password", async (req) => {
      const b = (req.body ?? {}) as { atual?: string | null; nova?: string }
      const nova = requireHash(b.nova, "Nova senha")
      const r = await db.query<{ senha_hash: string; senha_temporaria: boolean }>(
        "SELECT senha_hash, senha_temporaria FROM usuarios WHERE id = $1",
        [req.user!.id],
      )
      const u = r.rows[0]
      // The current password may be skipped only right after signing in with a temporary one.
      if (b.atual == null) {
        if (!u.senha_temporaria) throw new HttpError(400, "Informe a senha atual.")
      } else if (!(await bcrypt.compare(requireHash(b.atual, "Senha atual"), u.senha_hash))) {
        throw new HttpError(400, "A senha atual não confere.")
      }
      await db.query("UPDATE usuarios SET senha_hash = $2, senha_temporaria = false WHERE id = $1", [req.user!.id, await bcrypt.hash(nova, 12)])
      return { ok: true }
    })

    /* ------------------------------------------- Google Calendar */

    function needGoogle(): GoogleAgenda {
      if (!google) throw new HttpError(400, "A integração com o Google Agenda não está configurada no servidor.")
      return google
    }

    priv.get("/api/google", async (req) => needGoogle().status(req.user!.id))

    priv.post("/api/google/connect", async (req) => ({ url: await needGoogle().connectUrl(req.user!.id) }))

    priv.post("/api/google/finish", async (req) => {
      const b = (req.body ?? {}) as { code?: unknown; state?: unknown }
      if (typeof b.code !== "string" || typeof b.state !== "string") throw new HttpError(400, "Pedido de conexão inválido.")
      await needGoogle().connect(req.user!.id, b.code, b.state)
      needGoogle().changed()
      return needGoogle().status(req.user!.id)
    })

    priv.delete("/api/google", async (req) => {
      await needGoogle().disconnect(req.user!.id)
      return { conectado: false }
    })

    // Data that shows in the calendars changed. (Reads and failed requests don't get here.)
    priv.addHook("onResponse", async (req, reply) => {
      if (google && (req.method === "PUT" || req.method === "DELETE") && reply.statusCode < 300) {
        const col = (req.params as { col?: string }).col
        if (req.url === "/api/conta" || (col && ["agendamentos", "pacientes", "usuarios"].includes(col))) google.changed()
      }
    })

    priv.get("/api/data", async () => snapshot())

    /** Appointments from a date on, to keep open screens up to date with changes made elsewhere. */
    priv.get("/api/agendamentos", async (req) => {
      const { desde } = req.query as { desde?: unknown }
      if (typeof desde !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(desde)) throw new HttpError(400, "Data inválida.")
      const r = await db.query<Record<string, unknown>>("SELECT * FROM agendamentos WHERE data >= $1 ORDER BY id", [desde])
      return r.rows.map((row) => rowToItem(COLLECTIONS.agendamentos, row))
    })

    priv.put("/api/conta", async (req) => {
      if (!req.user!.admin) {
        // Non-admins may only change schedule preferences.
        const b = (req.body ?? {}) as Record<string, unknown>
        const allowed = ["duracaoPadrao", "horaInicio", "horaFim", "prazoRetornoDias"]
        const patch = Object.fromEntries(Object.entries(b).filter(([k]) => allowed.includes(k)))
        await db.query("UPDATE configuracoes SET dados = dados || $1::jsonb, atualizado_em = now() WHERE id = 1", [JSON.stringify(patch)])
        return { ok: true }
      }
      await db.query("UPDATE configuracoes SET dados = $1::jsonb, atualizado_em = now() WHERE id = 1", [JSON.stringify(req.body ?? {})])
      return { ok: true }
    })

    priv.put("/api/c/:col/:id", async (req) => {
      const { col, id } = req.params as { col: string; id: string }
      const def = COLLECTIONS[col]
      const item = req.body as Record<string, unknown> | null
      if (!def) throw new HttpError(404, "Coleção desconhecida.")
      if (!item || typeof item !== "object" || item.id !== id || id.length > 64) throw new HttpError(400, "Registro inválido.")
      if (col === "usuarios") return saveUsuario(req, item)
      if (col === "perfis" && !req.user!.admin) throw new HttpError(403, "Apenas administradores podem alterar perfis.")
      if (col === "auditoria") {
        // Audit entries are append-only and always carry the real signed-in user.
        const entry = { ...item, usuario: req.user!.nome }
        const { values, extra } = itemToValues(def, entry)
        await db.query(upsertSQL(def).replace(/ON CONFLICT \(id\) DO UPDATE SET[\s\S]*$/, "ON CONFLICT (id) DO NOTHING"), [id, ...values, extra])
        return { ok: true }
      }
      const { values, extra } = itemToValues(def, item)
      await db.query(upsertSQL(def), [id, ...values, extra])
      return { ok: true }
    })

    priv.delete("/api/c/:col/:id", async (req) => {
      const { col, id } = req.params as { col: string; id: string }
      const def = COLLECTIONS[col]
      if (!def) throw new HttpError(404, "Coleção desconhecida.")
      if (col === "auditoria") return { ok: true } // never deleted through the API
      if (col === "perfis" && !req.user!.admin) throw new HttpError(403, "Apenas administradores podem alterar perfis.")
      if (col === "usuarios") {
        if (!req.user!.admin) throw new HttpError(403, "Apenas administradores podem excluir usuários.")
        if (id === req.user!.id) throw new HttpError(400, "Você não pode excluir o próprio usuário.")
        const admins = await db.query<{ n: string }>("SELECT count(*) AS n FROM usuarios WHERE admin AND id <> $1", [id])
        if (Number(admins.rows[0].n) === 0) throw new HttpError(400, "Mantenha pelo menos um administrador.")
        await google?.disconnect(id)
      }
      await db.query(`DELETE FROM ${def.table} WHERE id = $1`, [id])
      return { ok: true }
    })

    async function saveUsuario(req: FastifyRequest, item: Record<string, unknown>) {
      const me = req.user!
      const def = COLLECTIONS.usuarios
      const existing = (await db.query<Record<string, unknown>>("SELECT * FROM usuarios WHERE id = $1", [item.id])).rows[0]
      if (!me.admin) {
        // A regular user may edit only their own name. The linked provider decides whose
        // appointments go to their Google calendar, so only an administrator changes it.
        if (!existing || item.id !== me.id) throw new HttpError(403, "Apenas administradores podem gerenciar usuários.")
        if ((item.prestadorId || null) !== (existing.prestador_id || null)) {
          throw new HttpError(403, "Apenas administradores podem alterar o profissional vinculado.")
        }
        await db.query("UPDATE usuarios SET nome = $2 WHERE id = $1", [me.id, String(item.nome ?? existing.nome)])
        return { ok: true }
      }
      if (existing && item.id === me.id && item.admin === false) throw new HttpError(400, "Você não pode remover seu próprio acesso de administrador.")
      const login = String(item.login ?? "").trim().toLowerCase()
      if (!/^\S+@\S+\.\S+$/.test(login)) throw new HttpError(400, "Login (e-mail) inválido.")
      const clash = await db.query("SELECT 1 FROM usuarios WHERE lower(login) = $1 AND id <> $2", [login, item.id])
      if (clash.rows.length) throw new HttpError(400, "Já existe um usuário com este login.")
      const { values, extra } = itemToValues(def, { ...item, login })
      const newHash = typeof item.senhaHash === "string" && item.senhaHash ? await bcrypt.hash(requireHash(item.senhaHash, "Senha"), 12) : null
      const cols = Object.keys(def.cols).map(snake)
      if (existing) {
        const sets = cols.map((c, i) => `${c} = $${i + 2}`)
        const params: unknown[] = [item.id, ...values, extra]
        let sql = `UPDATE usuarios SET ${sets.join(", ")}, extra = $${cols.length + 2}::jsonb`
        if (newHash) {
          params.push(newHash)
          sql += `, senha_hash = $${params.length}`
          // A new password set by an admin invalidates that user's sessions.
          await db.query("DELETE FROM sessoes WHERE usuario_id = $1 AND usuario_id <> $2", [item.id, me.id])
        }
        await db.query(sql + " WHERE id = $1", params)
      } else {
        if (!newHash) throw new HttpError(400, "Defina uma senha inicial para o novo usuário.")
        await db.query(
          `INSERT INTO usuarios (id, ${cols.join(", ")}, extra, senha_hash) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(", ")}, $${cols.length + 2}::jsonb, $${cols.length + 3})`,
          [item.id, ...values, extra, newHash],
        )
      }
      return { ok: true }
    }

    /* -------------------------------------------------- payments */

    async function loadCobranca(id: string) {
      const r = await db.query<Record<string, unknown>>("SELECT * FROM cobrancas WHERE id = $1", [id])
      if (!r.rows[0]) throw new HttpError(404, "Cobrança não encontrada. Aguarde a gravação e tente novamente.")
      return rowToItem(COLLECTIONS.cobrancas, r.rows[0])
    }

    function needGateway(): Gateway {
      if (!gateway) throw new HttpError(400, "Nenhum provedor de pagamento configurado no servidor.")
      return gateway
    }

    priv.post("/api/pagamentos/:id/gateway", async (req) => {
      const gw = needGateway()
      const c = await loadCobranca((req.params as { id: string }).id)
      if (c.gatewayId) return c
      if (c.status !== "pendente") throw new HttpError(400, "Só é possível gerar cobranças pendentes.")
      const p = (await db.query<Record<string, unknown>>("SELECT * FROM pacientes WHERE id = $1", [c.pacienteId ?? ""])).rows[0]
      if (!p) throw new HttpError(400, "Escolha o paciente da cobrança.")
      if (!p.cpf) throw new HttpError(400, "Cadastre o CPF do paciente: o provedor exige.")
      const res = await gw.createCharge(
        { id: String(c.id), descricao: String(c.descricao), valor: Number(c.valor), vencimento: String(c.vencimento), metodo: c.metodo as "link" },
        { id: String(p.id), nome: String(p.nome), cpf: String(p.cpf), email: (p.email as string) ?? undefined, celular: (p.celular as string) ?? undefined },
      )
      await db.query("UPDATE cobrancas SET gateway = $2, gateway_id = $3, link_url = $4, pix_copia_cola = COALESCE($5, pix_copia_cola) WHERE id = $1", [
        c.id,
        gw.name,
        res.gatewayId,
        res.linkUrl ?? null,
        res.pixCopiaCola ?? null,
      ])
      return loadCobranca(String(c.id))
    })

    priv.post("/api/pagamentos/:id/sync", async (req) => {
      const gw = needGateway()
      const c = await loadCobranca((req.params as { id: string }).id)
      if (!c.gatewayId) throw new HttpError(400, "Esta cobrança não foi gerada no provedor.")
      await applyRemoteStatus(await gw.fetchStatus(String(c.gatewayId)))
      return loadCobranca(String(c.id))
    })

    priv.post("/api/pagamentos/:id/cancel", async (req) => {
      const c = await loadCobranca((req.params as { id: string }).id)
      if (c.gatewayId && gateway) await gateway.cancel(String(c.gatewayId))
      await db.query("UPDATE cobrancas SET status = 'cancelado' WHERE id = $1 AND status = 'pendente'", [c.id])
      return loadCobranca(String(c.id))
    })
  })

  /* --------------------------------------------------- the website */

  if (opts.staticDir && existsSync(opts.staticDir)) {
    const fastifyStatic = (await import("@fastify/static")).default
    await app.register(fastifyStatic, {
      root: opts.staticDir,
      index: "index.html",
      setHeaders(res, filePath) {
        if (filePath.endsWith("index.html")) res.setHeader("cache-control", "no-cache")
        else if (filePath.includes("/assets/")) res.setHeader("cache-control", "public, max-age=31536000, immutable")
      },
    })
  }
  app.setNotFoundHandler((req: FastifyRequest, reply: FastifyReply) => {
    if (req.url.startsWith("/api/")) return reply.code(404).send({ msg: "Rota não encontrada." })
    return reply.code(404).type("text/plain").send("Not found")
  })

  return app
}
