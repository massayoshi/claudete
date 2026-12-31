/** Google Calendar sync against a small in-memory Google. */
import assert from "node:assert/strict"
import { createHash, randomBytes } from "node:crypto"
import { test } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { buildApp } from "../src/app.ts"
import { migrate, type Queryable } from "../src/db.ts"
import { decrypt, encrypt, googleAgenda, eventTime, googleFromEnv, toEvent } from "../src/google.ts"

const SCOPE = "openid email https://www.googleapis.com/auth/calendar.app.created"
type Time = { dateTime?: string; date?: string | null; timeZone?: string }
type Ev = { id: string; status: string; summary: string; description?: string; recurrence?: string[]; start: Time; end: Time }

function fakeGoogle() {
  const g = {
    calendars: new Map<string, Map<string, Ev>>(),
    writes: 0,
    down: false,
    revokedGrant: false,
    revoked: [] as string[],
    scope: SCOPE,
    sub: "g-1",
    log: [] as Array<{ cal: string; id: string }>, // changes, in order; a sync token is a position in it
    expireTokens: false,
    /** What the dentist does in the Google app. */
    dentist(change: Partial<Ev> & { id: string }) {
      const [cal, evs] = [...g.calendars][g.calendars.size - 1]
      evs.set(change.id, { status: "confirmed", ...evs.get(change.id), ...change } as Ev)
      g.log.push({ cal, id: change.id })
    },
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
          return g.revokedGrant ? json(400, { error: "invalid_grant" }) : json(200, { access_token: "at", expires_in: 3600 })
        }
        assert.ok(p.get("code_verifier"))
        const id = Buffer.from(JSON.stringify({ sub: g.sub, email: "dra@gmail.com" })).toString("base64url")
        return json(200, { access_token: "at", refresh_token: "refresh-1", id_token: `x.${id}.x`, scope: g.scope })
      }
      if (g.revokedGrant) return fail(401, "authError")
      const [, , , , cal, , ev] = url.pathname.split("/")
      const body = init.body ? JSON.parse(String(init.body)) : null
      if (!cal) {
        const id = "cal" + randomBytes(3).toString("hex")
        g.calendars.set(id, new Map())
        return json(200, { id })
      }
      const evs = g.calendars.get(cal)
      if (!evs) return fail(404, "notFound")
      if (!init.method || init.method === "GET") {
        const from = url.searchParams.get("syncToken")
        if (from && g.expireTokens) {
          g.expireTokens = false
          return fail(410, "fullSyncRequired")
        }
        const ids = from ? [...new Set(g.log.slice(Number(from)).filter((l) => l.cal === cal).map((l) => l.id))] : [...evs.keys()]
        // Two per page. Google answers with an offset, not with the time zone's local time.
        const at = Number(url.searchParams.get("pageToken") ?? 0)
        const utc = (t: Time) => (t.dateTime && !/Z$|[+-]\d\d:\d\d$/.test(t.dateTime) ? { dateTime: t.dateTime + "-03:00" } : t)
        const items = ids.slice(at, at + 2).map((id) => evs.get(id)!).map((e) => (e.status === "cancelled" ? { id: e.id, status: e.status } : { ...e, start: utc(e.start), end: utc(e.end) }))
        return json(200, { items, ...(at + 2 < ids.length ? { nextPageToken: String(at + 2) } : { nextSyncToken: String(g.log.length) }) })
      }
      g.writes++
      if (body && body.summary === g.refuse) return fail(400, "invalid")
      if (init.method === "POST") {
        if (evs.has(body.id)) return fail(409, "duplicate")
        evs.set(body.id, body)
        g.log.push({ cal, id: body.id })
        return json(200, body)
      }
      if (!evs.has(ev)) return fail(404, "notFound")
      g.log.push({ cal, id: ev })
      if (init.method === "DELETE") {
        evs.get(ev)!.status = "cancelled"
        return json(204, null)
      }
      assert.equal(init.method, "PATCH")
      evs.set(ev, { ...evs.get(ev)!, ...body })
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

/** A server with an admin (Adm) and a dentist (Dra, provider d1) already connected or not. */
async function clinic() {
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
  const start = async (token: string) => new URL((await call("POST", "/api/google/connect", undefined, token)).json.url).searchParams
  const close = async () => {
    await app.close()
    await pg.close()
  }
  return { db, g, google, app, call, put, user, adm, dra, amanha, consulta, start, close }
}

test("connect, sync, recover, disconnect", async () => {
  const { db, g, google, app, call, put, user, adm, dra, amanha, consulta, start, close } = await clinic()
  await put("agendamentos", consulta("a1"))
  await put("agendamentos", consulta("a2", { pacienteId: "p2", hora: "10:00" }))
  await put("agendamentos", consulta("a3", { prestadorId: "d2" })) // another dentist
  await put("agendamentos", consulta("a4", { data: "2020-01-01" })) // past
  await put("agendamentos", consulta("a5", { status: "desmarcado" }))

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
  await google.run() // the token in use is refused, then so is getting another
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

  await close()
})

test("changes made in Google come back", async () => {
  const { db, g, google, call, put, adm, dra, amanha, consulta, start, close } = await clinic()
  const ag = async (id: string) => (await call("GET", `/api/agendamentos?desde=2000-01-01`, undefined, dra)).json.find((a: { id: string }) => a.id === id)
  const todos = async () => (await call("GET", `/api/agendamentos?desde=2000-01-01`, undefined, dra)).json as Array<Record<string, unknown>>
  const ev = (inicio: string) => g.events().find((e) => e.start.dateTime?.startsWith(`${amanha}T${inicio}`))!
  const at = (h: string) => ({ dateTime: `${amanha}T${h}:00-03:00` })
  await put("agendamentos", consulta("a1"))
  await put("agendamentos", consulta("a2", { hora: "10:00", status: "confirmado" }))
  await put("agendamentos", consulta("a3", { hora: "11:00", status: "atendido" }))
  const q = await start(dra)
  await call("POST", "/api/google/finish", { code: "c", state: q.get("state") }, dra)
  await google.run()
  await google.run()
  const w = g.writes
  await google.run()
  assert.equal(g.writes, w, "our own writes coming back change nothing")
  assert.equal((await ag("a1")).hora, "09:00")

  // moved, with the offset of another time zone, and a note of the dentist's
  const e1 = ev("09:00").id
  g.dentist({ id: e1, description: "trazer raio-x", start: { dateTime: `${amanha}T17:00:00Z` }, end: { dateTime: `${amanha}T17:45:00Z` } })
  await google.run()
  assert.deepEqual(await ag("a1"), consulta("a1", { hora: "14:00", duracao: 45 }))
  await put("agendamentos", consulta("a1", { hora: "15:00", duracao: 45 }))
  await google.run()
  assert.equal(ev("15:00").description, "trazer raio-x", "updates keep what the dentist wrote")

  // both sides changed: Claudete wins, for a move and for a deletion
  g.dentist({ id: e1, start: at("08:00"), end: at("08:30") })
  await put("agendamentos", consulta("a1", { hora: "16:00" }))
  await google.run()
  assert.equal((await ag("a1")).hora, "16:00")
  assert.ok(ev("16:00"))
  g.dentist({ id: e1, status: "cancelled" })
  await put("agendamentos", consulta("a1", { hora: "17:00" }))
  await google.run()
  assert.equal((await ag("a1")).status, "agendado")
  assert.ok(ev("17:00"))

  // deleted: cancelled, not erased; undone: back
  g.dentist({ id: e1, status: "cancelled" })
  await google.run()
  assert.equal((await ag("a1")).status, "desmarcado")
  g.dentist({ id: e1, status: "confirmed" })
  await google.run()
  assert.equal((await ag("a1")).status, "agendado")
  assert.equal(g.events().length, 3)

  // attended appointments are history
  g.dentist({ id: ev("11:00").id, status: "cancelled" })
  await google.run()
  assert.equal((await ag("a3")).status, "atendido")

  // created in Google: patient to be chosen, title kept in Google and as a note
  g.dentist({ id: "abc123googleid", summary: "Maria canal", start: at("18:00"), end: at("19:00") })
  await google.run()
  let novo = (await todos()).find((a) => a.hora === "18:00")!
  assert.deepEqual({ ...novo, id: "" }, { id: "", prestadorId: "d1", data: amanha, hora: "18:00", duracao: 60, status: "agendado", observacao: "Maria canal" })
  assert.equal(ev("18:00").summary, "Maria canal")
  g.dentist({ id: "abc123googleid", summary: "Maria limpeza" })
  await google.run()
  novo = await ag(novo.id as string)
  assert.equal(novo.observacao, "Maria limpeza")
  await put("agendamentos", { ...novo, id: novo.id as string, pacienteId: "p2" })
  await google.run()
  assert.equal(ev("18:00").summary, "Diego")
  assert.equal(ev("18:00").id, "abc123googleid", "same event, not a copy")

  // not appointments: all day, repeating, too long, past
  const antes = (await todos()).length
  g.dentist({ id: "allday0", summary: "Congresso", start: { date: amanha }, end: { date: amanha } })
  g.dentist({ id: "weekly0", summary: "Almoço", recurrence: ["RRULE:FREQ=WEEKLY"], start: at("12:00"), end: at("13:00") })
  g.dentist({ id: "long00", summary: "Plantão", start: at("06:00"), end: at("23:00") })
  g.dentist({ id: "past00", summary: "Antiga", start: { dateTime: "2020-01-01T09:00:00Z" }, end: { dateTime: "2020-01-01T10:00:00Z" } })
  await google.run()
  assert.equal((await todos()).length, antes)

  // expired sync token: reading everything again changes nothing
  const estado = JSON.stringify(await todos())
  const w2 = g.writes
  g.expireTokens = true
  await google.run()
  assert.equal(g.expireTokens, false)
  assert.equal(JSON.stringify(await todos()), estado)
  assert.equal(g.writes, w2)

  // Google fails halfway through: the change is applied next time
  g.dentist({ id: e1, start: at("07:00"), end: at("07:30") })
  g.down = true
  await google.run()
  g.down = false
  await google.run()
  assert.equal((await ag("a1")).hora, "07:00")

  // deleting the whole calendar cancels nothing
  g.calendars.clear()
  await google.run()
  await google.run()
  assert.equal(JSON.stringify((await todos()).map((a) => a.status)), JSON.stringify(JSON.parse(estado).map((a: { status: string }) => a.status)))

  // unlinked from the provider: events leave the calendar, appointments stay as they were
  const trilha = (await call("GET", "/api/data", undefined, adm)).json.auditoria as Array<{ usuario: string; ocorrencia: string }>
  assert.ok(trilha.some((a) => a.usuario === "Dra (Google Agenda)" && a.ocorrencia.startsWith("Desmarcou")))
  await db.query("UPDATE usuarios SET prestador_id = NULL WHERE id = 'u2'")
  await google.run()
  assert.equal(g.events().length, 0)
  await google.run()
  assert.equal((await ag("a1")).status, "agendado")
  await close()
})

test("event times", () => {
  const ev = (a: string, b: string) => ({ id: "x", start: { dateTime: a }, end: { dateTime: b } })
  assert.deepEqual(eventTime(ev("2027-01-01T01:30:00Z", "2027-01-01T02:00:00Z"), "America/Manaus"), { inicio: "2026-12-31T21:30", duracao: 30 })
  assert.deepEqual(eventTime(ev("2027-01-01T03:00:00Z", "2027-01-01T03:00:00Z"), "America/Sao_Paulo"), { inicio: "2027-01-01T00:00", duracao: 5 })
  assert.equal(eventTime({ id: "x", start: { date: "2027-01-01" }, end: { date: "2027-01-02" } }, "America/Sao_Paulo"), null)
})
