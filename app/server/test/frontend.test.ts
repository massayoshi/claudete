/**
 * The front end's real data layer (sign-in, store, sync) talking to the real API and
 * PostgreSQL (PGlite), with fetch routed in-process. Needs `npm run build:fe-test` in app/.
 */
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { pathToFileURL } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { buildApp } from "../src/app.ts"
import { migrate, type Queryable } from "../src/db.ts"

const bundle = path.join(import.meta.dirname, "..", "..", "node_modules", ".fe", "remote-entry.js")

test("front end data layer ↔ server ↔ PostgreSQL", { skip: !existsSync(bundle) && "run `npm run build:fe-test` in app/ first" }, async () => {
  const pg = new PGlite()
  await migrate(pg as unknown as Queryable)
  const app = await buildApp({ db: pg as unknown as Queryable })

  // Minimal browser stand-ins.
  const store = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k) }
  }
  const g = globalThis as Record<string, unknown>
  g.localStorage = store()
  g.sessionStorage = store()
  g.window = g
  g.addEventListener = () => {}
  g.removeEventListener = () => {}
  g.setTimeout = setTimeout
  g.clearTimeout = clearTimeout


  // Route the front end's fetch("/api/...") into the server without opening a port.
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const r = await app.inject({
      method: (init.method ?? "GET") as "GET",
      url: String(url),
      headers: init.headers as Record<string, string>,
      payload: init.body as string | undefined,
    })
    return new Response(r.body || null, { status: r.statusCode, headers: r.headers as Record<string, string> })
  }) as typeof fetch

  try {
    const fe = await import(pathToFileURL(bundle).href)
    assert.equal(await fe.detectBackend(), true)
    fe.enterRemoteMode()
    assert.equal(fe.getDB().pacientes.length, 0, "server mode starts empty (no sample data)")

    // first account, then sign in
    const reg = await fe.register({ nome: "Ana", login: "ana@clinica.com", senha: "segura1", clinica: "Clínica Teste" })
    assert.equal(reg.ok, true, JSON.stringify(reg))
    assert.equal((await fe.login("ana@clinica.com", "errada", true)).ok, false)
    const lg = await fe.login("ana@clinica.com", "segura1", true)
    assert.equal(lg.ok, true, JSON.stringify(lg))
    assert.equal(fe.getDB().conta.nomeClinica, "Clínica Teste")

    // what the screens do: create a patient, a receivable and a charge, then pay it
    fe.upsert("pacientes", { id: "p1", nome: "Carla", nomePreferido: "Cacá", ativo: true, criadoEm: "2026-12-30", cpf: "12345678909" })
    const cobId = fe.uuid()
    fe.updateDB((db: Record<string, unknown[]>) => ({
      ...db,
      receber: [...db.receber, { id: "r1", pacienteId: "p1", descricao: "Limpeza", valor: 180, vencimento: "2026-12-31" }],
      cobrancas: [...db.cobrancas, { id: cobId, pacienteId: "p1", contaReceberId: "r1", descricao: "Limpeza", valor: 180, metodo: "pix", status: "pendente", vencimento: "2026-12-31", criadoEm: "2026-12-30", pixCopiaCola: "000201..." }],
    }))
    fe.upsert("anamneses", { id: "a1", pacienteId: "p1", data: "2026-12-30", respostas: { fuma: { resp: "nao" } } })
    await fe.flushSync()

    let server = await fe.api("GET", "/data")
    assert.equal(server.pacientes[0].nome, "Carla")
    assert.equal(server.pacientes[0].nomePreferido, "Cacá")
    assert.equal(server.receber[0].valor, 180)
    assert.equal(server.cobrancas[0].id, cobId)
    assert.equal(server.anamneses.length, 1)

    // confirm payment (same update the Payments screen makes)
    fe.updateDB((db: { cobrancas: Array<{ id: string }>; receber: Array<{ id: string }> }) => ({
      ...db,
      cobrancas: db.cobrancas.map((c) => (c.id === cobId ? { ...c, status: "pago", pagoEm: "2026-12-30" } : c)),
      receber: db.receber.map((r) => (r.id === "r1" ? { ...r, pagoEm: "2026-12-30", formaPagamento: "Pix" } : r)),
    }))
    // delete the patient together with their clinical records (as the patient screen does)
    fe.updateDB((db: { pacientes: Array<{ id: string }>; anamneses: Array<{ pacienteId: string }> }) => ({
      ...db,
      pacientes: db.pacientes.filter((p) => p.id !== "p1"),
      anamneses: db.anamneses.filter((a) => a.pacienteId !== "p1"),
    }))
    await fe.flushSync()
    server = await fe.api("GET", "/data")
    assert.equal(server.cobrancas[0].status, "pago")
    assert.equal(server.receber[0].formaPagamento, "Pix")
    assert.equal(server.pacientes.length, 0)
    assert.equal(server.anamneses.length, 0)

    // schedule changed elsewhere (Google Calendar, another computer): comes in, and is not sent back
    const hoje = new Date().toISOString().slice(0, 10)
    fe.upsert("prestadores", { id: "d1", nome: "Dra", apelido: "Dra", cor: "#000", ativo: true })
    fe.upsert("agendamentos", { id: "ag1", pacienteId: "p9", prestadorId: "d1", data: hoje, hora: "09:00", duracao: 30, status: "agendado" })
    await fe.flushSync()
    await pg.query("UPDATE agendamentos SET hora = '15:00' WHERE id = 'ag1'")
    await pg.query("INSERT INTO agendamentos (id, prestador_id, data, hora, duracao) VALUES ('ag2', 'd1', $1, '16:00', 30)", [hoje])
    await fe.refreshAgenda()
    const horas = () => fe.getDB().agendamentos.map((a: { hora: string }) => a.hora).sort()
    assert.deepEqual(horas(), ["15:00", "16:00"])
    const estavel = fe.getDB()
    await fe.refreshAgenda()
    assert.equal(fe.getDB(), estavel, "nothing changed, nothing redrawn")
    // an edit made while the answer is on its way is not undone
    const lendo = fe.refreshAgenda()
    fe.upsert("agendamentos", { ...fe.getDB().agendamentos.find((a: { id: string }) => a.id === "ag1"), hora: "17:00" })
    await lendo
    await fe.flushSync()
    assert.deepEqual(horas(), ["16:00", "17:00"])
    // a new patient registered elsewhere comes along with the appointment
    await pg.query("INSERT INTO pacientes (id, nome) VALUES ('px', 'Nova')")
    await pg.query("UPDATE agendamentos SET paciente_id = 'px' WHERE id = 'ag2'")
    await fe.refreshAgenda()
    assert.ok(fe.getDB().pacientes.some((p: { id: string }) => p.id === "px"))

    // settings and password change
    fe.updateDB((db: { conta: object }) => ({ ...db, conta: { ...db.conta, pixChave: "+5511999998888" } }))
    await fe.flushSync()
    assert.equal((await fe.api("GET", "/data")).conta.pixChave, "+5511999998888")
    const me = fe.getDB().usuarios[0]
    assert.equal((await fe.changePassword(me.id, "errada", "novaSenha1")).ok, false)
    assert.equal((await fe.changePassword(me.id, "segura1", "novaSenha1")).ok, true)
    fe.logout()
    assert.equal(fe.getDB().usuarios.length, 0, "signing out clears the data from memory")
    assert.equal((await fe.login("ana@clinica.com", "novaSenha1", false)).ok, true)
    assert.equal(fe.getDB().cobrancas.length, 1)
  } finally {
    globalThis.fetch = realFetch
    await app.close()
    await pg.close()
  }
})
