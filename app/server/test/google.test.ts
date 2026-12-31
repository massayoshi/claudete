/** Google Calendar sync against a small in-memory Google. */
import assert from "node:assert/strict"
import { createHash, randomBytes } from "node:crypto"
import { test } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { buildApp } from "../src/app.ts"
import { migrate, type Queryable } from "../src/db.ts"
import { decrypt, encrypt, googleAgenda, googleFromEnv, toEvent } from "../src/google.ts"

const SCOPE = "openid email https://www.googleapis.com/auth/calendar.app.created"
type Ev = { status: string; summary: string; start: { dateTime: string; timeZone: string }; end: { dateTime: string } }

function fakeGoogle() {
  const g = {
    calendars: new Map<string, Map<string, Ev>>(),
    writes: 0,
    down: false,
    revokedGrant: false,
    revoked: [] as string[],
    scope: SCOPE,
    sub: "g-1",
    refuse: "", // summary Google answers 400 to
    events: () => [...g.calendars.values()].flatMap((c) => [...c.values()]).filter((e) => e.status !== "cancelled"),
    fetch: (async (input: string, init: RequestInit = {}) => {
      const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status })
      const fail = (status: number, reason: string) => json(status, { error: { message: reason, errors: [{ reason }] } })
      if (g.down) throw new Error("offline")
      const url = new URL(String(input))
      if (url.pathname === "/revoke") {
        g.revoked.push((init.body as URLSearchParams).get("token")!)
        return json(200, {})
      }
      if (url.pathname === "/token") {
        const p = init.body as URLSearchParams
        if (p.get("grant_type") === "refresh_token") {
          assert.equal(p.get("refresh_token"), "refresh-1")
          return g.revokedGrant ? json(400, { error: "invalid_grant" }) : json(200, { access_token: "at" })
        }
        assert.ok(p.get("code_verifier"))
        const id = Buffer.from(JSON.stringify({ sub: g.sub, email: "dra@gmail.com" })).toString("base64url")
        return json(200, { access_token: "at", refresh_token: "refresh-1", id_token: `x.${id}.x`, scope: g.scope })
      }
      const [, , , , cal, , ev] = url.pathname.split("/")
      const body = init.body ? JSON.parse(String(init.body)) : null
      if (!cal) {
        const id = "cal" + randomBytes(3).toString("hex")
        g.calendars.set(id, new Map())
        return json(200, { id })
      }
      const evs = g.calendars.get(cal)
      if (!evs) return fail(404, "notFound")
      g.writes++
      if (body && body.summary === g.refuse) return fail(400, "invalid")
      if (init.method === "POST") {
        if (evs.has(body.id)) return fail(409, "duplicate")
        evs.set(body.id, body)
        return json(200, body)
      }
      if (!evs.has(ev)) return fail(404, "notFound")
      if (init.method === "DELETE") {
        evs.get(ev)!.status = "cancelled"
        return json(204, null)
      }
      evs.set(ev, body)
      return json(200, body)
    }) as unknown as typeof fetch,
  }
  return g
}

test("events carry only the name and the clinic's local time", () => {
  const base = { id: "a", data: "2027-01-31", hora: "23:45", duracao: 30, nome: "Carla Maria Souza", nome_preferido: null }
  assert.deepEqual(toEvent(base, "America/Manaus"), {
    status: "confirmed",
    summary: "Carla",
    visibility: "private",
    start: { dateTime: "2027-01-31T23:45:00", timeZone: "America/Manaus" },
    end: { dateTime: "2027-02-01T00:15:00", timeZone: "America/Manaus" },
  })
  assert.equal(toEvent({ ...base, nome_preferido: "Cacá" }, "x").summary, "Cacá")
  assert.equal(toEvent({ ...base, nome: null }, "x").summary, "Paciente a definir")
})

test("tokens are encrypted for one user", () => {
  const key = randomBytes(32)
  const blob = encrypt("segredo", key, "u1")
  assert.equal(decrypt(blob, key, "u1"), "segredo")
  assert.throws(() => decrypt(blob, key, "u2"))
  assert.throws(() => decrypt(blob, randomBytes(32), "u1"))
})

test("configuration is all or nothing", () => {
  assert.equal(googleFromEnv({}), null)
  assert.throws(() => googleFromEnv({ GOOGLE_CLIENT_ID: "x" }), /GOOGLE_CLIENT_SECRET, GOOGLE_TOKEN_KEY, PUBLIC_URL/)
})

test("connect, sync, recover, disconnect", async () => {
  const pg = new PGlite()
  const db = pg as unknown as Queryable
  await migrate(db)
  const g = fakeGoogle()
  const google = googleAgenda(db, { clientId: "id", clientSecret: "s", tokenKey: randomBytes(32), publicUrl: "https://c.example/", fetch: g.fetch })
  const app = await buildApp({ db, google })
  const pw = (s: string) => createHash("sha256").update("odn:" + s).digest("hex")
  const call = async (method: string, url: string, body?: unknown, token?: string) => {
    const r = await app.inject({ method: method as "GET", url, payload: body as object, headers: token ? { authorization: "Bearer " + token } : {} })
    return { status: r.statusCode, json: r.json() }
  }
  const signIn = async (login: string) => (await call("POST", "/api/auth/login", { login, senhaHash: pw("senha1") })).json.token as string
  await call("POST", "/api/auth/register", { nome: "Adm", login: "adm@c.com", senhaHash: pw("senha1") })
  const adm = await signIn("adm@c.com")
  const put = async (col: string, item: { id: string; [k: string]: unknown }) =>
    assert.equal((await call("PUT", `/api/c/${col}/${item.id}`, item, adm)).status, 200)
  const user = { id: "u2", nome: "Dra", login: "dra@c.com", admin: false, senhaTemporaria: false, senhaHash: pw("senha1"), prestadorId: "d1" }
  await put("usuarios", user)
  const dra = await signIn("dra@c.com")

  const amanha = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10)
  const consulta = (id: string, extra: object = {}) => ({ id, pacienteId: "p1", prestadorId: "d1", data: amanha, hora: "09:00", duracao: 30, status: "agendado", observacao: "dor no 26", ...extra })
  await put("pacientes", { id: "p1", nome: "Carla Souza", ativo: true })
  await put("pacientes", { id: "p2", nome: "Diego Lima", ativo: true })
  await put("agendamentos", consulta("a1"))
  await put("agendamentos", consulta("a2", { pacienteId: "p2", hora: "10:00" }))
  await put("agendamentos", consulta("a3", { prestadorId: "d2" })) // another dentist
  await put("agendamentos", consulta("a4", { data: "2020-01-01" })) // past
  await put("agendamentos", consulta("a5", { status: "desmarcado" }))

  const start = async (token: string) => new URL((await call("POST", "/api/google/connect", undefined, token)).json.url).searchParams
  const names = () => g.events().map((e) => e.summary).sort()

  // consent page and return address
  assert.equal((await call("GET", "/api/health")).json.google, true)
  assert.equal((await call("GET", "/api/google")).status, 401)
  let q = await start(dra)
  assert.equal(q.get("redirect_uri"), "https://c.example/api/google/callback")
  assert.equal(q.get("scope"), SCOPE)
  const back = await app.inject({ method: "GET", url: `/api/google/callback?code=c1&state=${q.get("state")}` })
  assert.equal(back.headers.location, `/#/app/preferencias?gcode=c1&gstate=${q.get("state")}`)

  // only whoever started it can finish, once, and with the calendar permission
  assert.equal((await call("POST", "/api/google/finish", { code: "c1", state: q.get("state") }, adm)).status, 400)
  g.scope = "openid email"
  assert.equal((await call("POST", "/api/google/finish", { code: "c1", state: q.get("state") }, dra)).status, 400)
  g.scope = SCOPE
  assert.equal((await call("POST", "/api/google/finish", { code: "c1", state: q.get("state") }, dra)).status, 400, "single use")
  q = await start(dra)
  const fin = await call("POST", "/api/google/finish", { code: "c1", state: q.get("state") }, dra)
  assert.deepEqual(fin.json, { conectado: true, email: "dra@gmail.com" })
  const stored = (await db.query<{ refresh_token: string }>("SELECT refresh_token FROM google_conexoes")).rows[0].refresh_token
  assert.ok(!stored.includes("refresh-1"))

  // first sync: this dentist's upcoming appointments, without notes; then nothing to do
  await google.run()
  assert.deepEqual(names(), ["Carla", "Diego"])
  assert.ok(!JSON.stringify(g.events()).includes("dor"))
  assert.ok((await call("GET", "/api/google", undefined, dra)).json.sincronizadoEm)
  const w = g.writes
  await google.run()
  assert.equal(g.writes, w, "no requests when nothing changed")

  // change, cancel, bring back, preferred name
  await put("agendamentos", consulta("a1", { hora: "14:00" }))
  await put("agendamentos", consulta("a2", { pacienteId: "p2", status: "desmarcado" }))
  await google.run()
  assert.deepEqual(g.events().map((e) => e.start.dateTime), [`${amanha}T14:00:00`])
  await put("agendamentos", consulta("a2", { pacienteId: "p2" }))
  await put("pacientes", { id: "p2", nome: "Diego Lima", nomePreferido: "Didi", ativo: true })
  await google.run()
  assert.deepEqual(names(), ["Carla", "Didi"])

  // Google is down: saving still works, and the next run catches up
  g.down = true
  await call("DELETE", "/api/c/agendamentos/a2", undefined, adm)
  await google.run()
  assert.match((await call("GET", "/api/google", undefined, dra)).json.erro, /tentar de novo/)
  g.down = false
  await google.run()
  assert.deepEqual(names(), ["Carla"])
  assert.equal((await call("GET", "/api/google", undefined, dra)).json.erro, undefined)

  // the answer to an insert was lost: no duplicate
  await db.query("DELETE FROM google_eventos")
  await google.run()
  assert.deepEqual(names(), ["Carla"])

  // one refused appointment doesn't stop the others
  g.refuse = "Didi"
  await put("agendamentos", consulta("a6", { pacienteId: "p2", hora: "08:00" }))
  await put("agendamentos", consulta("a7", { hora: "16:00" }))
  await google.run()
  assert.deepEqual(names(), ["Carla", "Carla"])
  assert.match((await call("GET", "/api/google", undefined, dra)).json.erro, /recusou/)
  g.refuse = ""

  // calendar deleted in Google: recreated
  g.calendars.clear()
  await google.run()
  await google.run()
  assert.deepEqual(names(), ["Carla", "Carla", "Didi"])

  // linked to another provider: the calendar follows
  await put("usuarios", { ...user, senhaHash: "", prestadorId: "d2" })
  await google.run()
  assert.equal(g.events().length, 1)

  // access removed at Google: asks to reconnect, and reconnecting reuses the calendar
  g.revokedGrant = true
  await put("agendamentos", consulta("a8", { prestadorId: "d2", hora: "11:00" }))
  await google.run()
  assert.match((await call("GET", "/api/google", undefined, dra)).json.erro, /Conecte novamente/)
  g.revokedGrant = false
  q = await start(dra)
  await call("POST", "/api/google/finish", { code: "c2", state: q.get("state") }, dra)
  await google.run()
  assert.equal(g.events().length, 2)
  assert.equal(g.calendars.size, 1)

  // disconnect: permission returned, nothing else sent, calendar kept
  assert.deepEqual((await call("DELETE", "/api/google", undefined, dra)).json, { conectado: false })
  assert.deepEqual(g.revoked, ["refresh-1"])
  await put("agendamentos", consulta("a9", { prestadorId: "d2", hora: "12:00" }))
  await google.run()
  assert.equal(g.events().length, 2)
  assert.deepEqual((await call("GET", "/api/google", undefined, dra)).json, { conectado: false })

  // another Google account starts with its own calendar
  g.sub = "g-2"
  q = await start(dra)
  await call("POST", "/api/google/finish", { code: "c3", state: q.get("state") }, dra)
  await google.run()
  assert.equal(g.calendars.size, 2)

  // deleting the user gives the permission back too
  assert.equal((await call("DELETE", "/api/c/usuarios/u2", undefined, adm)).status, 200)
  assert.equal(g.revoked.length, 2)
  assert.equal((await db.query("SELECT 1 FROM google_conexoes")).rows.length, 0)

  await app.close()
  await pg.close()
})
