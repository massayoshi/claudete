/**
 * End-to-end API test against a real PostgreSQL engine running in-process (PGlite),
 * so it needs no database server: `npm test`.
 */
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { test } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { buildApp } from "../src/app.ts"
import { migrate, type Queryable } from "../src/db.ts"
import type { Gateway, RemoteStatus } from "../src/gateway.ts"

// Same pre-hash the browser sends (see app/src/lib/db.ts hashPassword).
const pw = (s: string) => createHash("sha256").update("odn:" + s).digest("hex")

function fakeGateway(): Gateway & { created: string[] } {
  const created: string[] = []
  return {
    name: "fake",
    created,
    async createCharge(charge) {
      created.push(charge.id)
      return { gatewayId: "gw_" + charge.id.slice(0, 8), linkUrl: "https://pay.example/" + charge.id }
    },
    async fetchStatus(gatewayId): Promise<RemoteStatus> {
      return { gatewayId, status: "pago", pagoEm: "2026-12-30", forma: "Boleto" }
    },
    async cancel() {},
    verifyWebhook: (h) => h["x-token"] === "segredo",
    parseWebhook: (b) => {
      const p = (b as { payment?: { id: string; ref: string } }).payment
      return p ? { gatewayId: p.id, externalReference: p.ref, status: "pago", pagoEm: "2026-12-29", forma: "Pix" } : null
    },
  }
}

test("PostgreSQL API: auth, data, users, payments", async () => {
  const pg = new PGlite()
  const db = pg as unknown as Queryable
  assert.deepEqual(await migrate(db), ["001_init.sql", "002_recursos.sql", "003_google_agenda.sql", "004_google_agenda_volta.sql"])
  assert.deepEqual(await migrate(db), [], "migrations are idempotent")

  const gateway = fakeGateway()
  const app = await buildApp({ db, gateway })
  const call = async (method: string, url: string, body?: unknown, token?: string) => {
    const r = await app.inject({
      method: method as "GET",
      url,
      payload: body as object,
      headers: token ? { authorization: "Bearer " + token } : {},
    })
    return { status: r.statusCode, json: r.body ? JSON.parse(r.body) : null }
  }

  // health
  const h = await call("GET", "/api/health")
  assert.equal(h.json.app, "claudete")
  assert.equal(h.json.gateway, "fake")

  // first registration only
  const reg = await call("POST", "/api/auth/register", { nome: "Ana", login: "Ana@Clinica.com", senhaHash: pw("segura1"), clinica: "Clínica Teste" })
  assert.equal(reg.status, 200, JSON.stringify(reg.json))
  const reg2 = await call("POST", "/api/auth/register", { nome: "Bob", login: "bob@x.com", senhaHash: pw("123456") })
  assert.equal(reg2.status, 403)

  // login
  assert.equal((await call("POST", "/api/auth/login", { login: "ana@clinica.com", senhaHash: pw("errada") })).status, 401)
  const login = await call("POST", "/api/auth/login", { login: "ana@clinica.com", senhaHash: pw("segura1") })
  assert.equal(login.status, 200)
  const token: string = login.json.token
  assert.equal(login.json.data.conta.nomeClinica, "Clínica Teste")
  assert.equal(login.json.data.usuarios[0].senhaHash, "", "password hash never leaves the server")
  assert.equal((await call("GET", "/api/data")).status, 401, "data needs a session")

  // patients round-trip with dates, booleans, unknown fields
  const pac = { id: "p1", nome: "Carla", nascimento: "1988-03-12", ativo: true, criadoEm: "2026-12-01", cpf: "123.456.789-09", apelido: "Cacá" }
  assert.equal((await call("PUT", "/api/c/pacientes/p1", pac, token)).status, 200)
  await call("PUT", "/api/c/anamneses/a1", { id: "a1", pacienteId: "p1", data: "2026-12-30", respostas: { alergia: { resp: "sim", obs: "dipirona" } } }, token)
  await call("PUT", "/api/c/procedimentos/pr1", { id: "pr1", nome: "Limpeza", valor: 180.5 }, token)
  let data = (await call("GET", "/api/data", undefined, token)).json
  assert.deepEqual(data.pacientes[0], pac)
  assert.equal(data.anamneses[0].respostas.alergia.obs, "dipirona")
  assert.equal(data.procedimentos[0].valor, 180.5)

  // update + delete cascades to the clinical records
  await call("PUT", "/api/c/pacientes/p1", { ...pac, nome: "Carla M." }, token)
  data = (await call("GET", "/api/data", undefined, token)).json
  assert.equal(data.pacientes[0].nome, "Carla M.")
  await call("PUT", "/api/c/pacientes/p2", { id: "p2", nome: "Diego", ativo: true, cpf: "98765432100" }, token)
  assert.equal((await call("DELETE", "/api/c/pacientes/p1", undefined, token)).status, 200)
  data = (await call("GET", "/api/data", undefined, token)).json
  assert.equal(data.anamneses.length, 0)

  // settings
  await call("PUT", "/api/conta", { ...data.conta, pixChave: "+5511999998888", pixNome: "Ana", pixCidade: "Sao Paulo" }, token)
  assert.equal((await call("GET", "/api/data", undefined, token)).json.conta.pixChave, "+5511999998888")

  // newer collections: starter lookup rows exist, items round-trip (json columns and extra fields)
  data = (await call("GET", "/api/data", undefined, token)).json
  assert.ok(data.auxiliares.some((a: { tabela: string }) => a.tabela === "formas-pagamento"), "starter lookup tables")
  assert.equal(data.perfis.length, 2)
  const trat = { id: "t1", pacienteId: "p1", titulo: "Reabilitação", abertura: "2026-12-30", situacao: "pendente", parcelas: 3 }
  assert.equal((await call("PUT", "/api/c/tratamentos/t1", trat, token)).status, 200)
  const ag = { id: "ag1", prestadorId: "x", inicio: "08:00", fim: "12:00", duracao: 30, dias: [1, 3, 5] }
  assert.equal((await call("PUT", "/api/c/agendas/ag1", ag, token)).status, 200)
  await call("PUT", "/api/c/auditoria/au1", { id: "au1", quando: "2026-12-30T12:00:00.000Z", usuario: "Ana", modulo: "Pacientes", ocorrencia: "Incluiu: Carla" }, token)
  data = (await call("GET", "/api/data", undefined, token)).json
  assert.deepEqual(data.tratamentos[0], trat)
  assert.deepEqual(data.agendas[0], ag)
  assert.equal(data.auditoria[0].ocorrencia, "Incluiu: Carla")

  // bad data is a 400, not a crash
  assert.equal((await call("PUT", "/api/c/receber/x", { id: "x", descricao: "sem valor" }, token)).status, 400)
  assert.equal((await call("PUT", "/api/c/naoexiste/x", { id: "x" }, token)).status, 404)

  // payments: charge linked to a receivable, created at the provider, confirmed by webhook
  await call("PUT", "/api/c/receber/r1", { id: "r1", pacienteId: "p2", descricao: "Canal", valor: 300, vencimento: "2026-12-31" }, token)
  const cob = { id: "c0ffee00-1111-4222-8333-444455556666", pacienteId: "p2", contaReceberId: "r1", descricao: "Canal", valor: 300, metodo: "link", status: "pendente", vencimento: "2026-12-31", criadoEm: "2026-12-30" }
  assert.equal((await call("PUT", `/api/c/cobrancas/${cob.id}`, cob, token)).status, 200)
  const gen = await call("POST", `/api/pagamentos/${cob.id}/gateway`, undefined, token)
  assert.equal(gen.status, 200, JSON.stringify(gen.json))
  assert.equal(gen.json.linkUrl, "https://pay.example/" + cob.id)
  assert.equal(gen.json.gateway, "fake")

  const pub = await call("GET", `/api/public/cobrancas/${cob.id}`)
  assert.equal(pub.json.valor, 300)
  assert.equal(pub.json.clinica, "Clínica Teste")
  assert.equal(pub.json.paciente, "Diego")
  assert.equal(pub.json.vencimento, "2026-12-31")

  assert.equal((await call("POST", "/api/webhooks/fake", { payment: { id: "?", ref: cob.id } })).status, 401, "webhook needs the token")
  const wh = await app.inject({ method: "POST", url: "/api/webhooks/fake", headers: { "x-token": "segredo" }, payload: { event: "PAYMENT_RECEIVED", payment: { id: gen.json.gatewayId, ref: cob.id } } })
  assert.equal(wh.statusCode, 200)
  data = (await call("GET", "/api/data", undefined, token)).json
  const paid = data.cobrancas.find((c: { id: string }) => c.id === cob.id)
  assert.equal(paid.status, "pago")
  assert.equal(paid.pagoEm, "2026-12-29")
  const r1 = data.receber.find((r: { id: string }) => r.id === "r1")
  assert.equal(r1.pagoEm, "2026-12-29")
  assert.equal(r1.formaPagamento, "Pix")

  // users: admin creates a user with a temporary password; that user must change it
  const u2 = { id: "u2", nome: "Bia", login: "bia@clinica.com", admin: false, senhaTemporaria: true, senhaHash: pw("TEMP01") }
  assert.equal((await call("PUT", "/api/c/usuarios/u2", u2, token)).status, 200)
  const l2 = await call("POST", "/api/auth/login", { login: "bia@clinica.com", senhaHash: pw("TEMP01") })
  assert.equal(l2.status, 200)
  const t2: string = l2.json.token
  assert.equal((await call("PUT", "/api/c/usuarios/u3", { ...u2, id: "u3", login: "c@c.com" }, t2)).status, 403, "non-admin can't add users")
  assert.equal((await call("PUT", "/api/c/perfis/px", { id: "px", nome: "Tudo", modulos: [] }, t2)).status, 403, "non-admin can't edit profiles")
  await call("PUT", "/api/c/auditoria/au1", { id: "au1", quando: "x", usuario: "x", modulo: "x", ocorrencia: "apagado" }, t2)
  await call("PUT", "/api/c/auditoria/au2", { id: "au2", quando: "2026-12-30T13:00:00.000Z", usuario: "Fulano", modulo: "Pacientes", ocorrencia: "Alterou" }, t2)
  await call("DELETE", "/api/c/auditoria/au1", undefined, t2)
  const trilha = (await call("GET", "/api/data", undefined, t2)).json.auditoria
  assert.equal(trilha.find((a: { id: string }) => a.id === "au1")?.ocorrencia, "Incluiu: Carla", "audit entries can't be rewritten or deleted")
  assert.notEqual(trilha.find((a: { id: string }) => a.id === "au2")?.usuario, "Fulano", "audit entries carry the real user")
  assert.equal((await call("POST", "/api/auth/password", { atual: null, nova: pw("novasenha") }, t2)).status, 200)
  assert.equal((await call("POST", "/api/auth/password", { atual: null, nova: pw("outra1") }, t2)).status, 400, "current password required after that")
  assert.equal((await call("POST", "/api/auth/login", { login: "bia@clinica.com", senhaHash: pw("novasenha") })).status, 200)
  // editing a user without sending a password keeps it
  await call("PUT", "/api/c/usuarios/u2", { ...u2, nome: "Beatriz", senhaHash: "" }, token)
  assert.equal((await call("POST", "/api/auth/login", { login: "bia@clinica.com", senhaHash: pw("novasenha") })).status, 200)
  assert.equal((await call("DELETE", `/api/c/usuarios/${reg.json.userId}`, undefined, token)).status, 400, "can't delete yourself")

  // only an admin changes the linked provider; the user can still rename themselves
  const bia = { ...u2, nome: "Bia S.", senhaHash: "" }
  assert.equal((await call("PUT", "/api/c/usuarios/u2", { ...bia, prestadorId: "d1" }, t2)).status, 403)
  assert.equal((await call("PUT", "/api/c/usuarios/u2", bia, t2)).status, 200)
  assert.equal((await call("PUT", "/api/c/usuarios/u2", { ...bia, prestadorId: "d1" }, token)).status, 200)
  assert.equal((await call("PUT", "/api/c/usuarios/u2", bia, t2)).status, 403, "nor remove it")

  // logout ends the session
  await call("POST", "/api/auth/logout", undefined, t2)
  assert.equal((await call("GET", "/api/data", undefined, t2)).status, 401)

  await app.close()
  await pg.close()
})

test("serves the built website next to the API", async () => {
  const path = await import("node:path")
  const { existsSync } = await import("node:fs")
  const staticDir = path.join(import.meta.dirname, "..", "..", "dist")
  if (!existsSync(path.join(staticDir, "index.html"))) return // front end not built yet
  const pg = new PGlite()
  await migrate(pg as unknown as Queryable)
  const app = await buildApp({ db: pg as unknown as Queryable, staticDir })
  const page = await app.inject({ method: "GET", url: "/" })
  assert.equal(page.statusCode, 200)
  assert.match(page.headers["content-type"] as string, /text\/html/)
  const health = await app.inject({ method: "GET", url: "/api/health" })
  assert.equal(health.json().app, "claudete")
  assert.equal(health.json().gateway, null)
  assert.equal((await app.inject({ method: "GET", url: "/api/nada" })).statusCode, 404)
  await app.close()
  await pg.close()
})
