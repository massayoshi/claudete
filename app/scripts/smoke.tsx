// Smoke test: renders every screen once (signed in as the demo user) and reports crashes.
// Build + run:  npm run smoke
const store = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 }
}
const g = globalThis as any
g.localStorage = store()
g.sessionStorage = store()
g.window = g
g.location = { hash: "" }
g.addEventListener = () => {}
g.removeEventListener = () => {}
g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
g.document = undefined

const ROUTES = ["/", "/app/dashboard", "/app/agenda", "/app/pacientes", "/app/anamnese", "/app/ficha", "/app/receber", "/app/pagar", "/app/caixa", "/app/estoque", "/app/editor", "/app/mala-direta", "/app/crm", "/app/prestadores", "/app/procedimentos", "/app/pagamentos", "/pagar/x", "/app/preferencias", "/app/conta"]

async function main() {
  const { renderToString } = await import("react-dom/server")
  const React = await import("react")
  const db = await import("../src/lib/db")
  const user = db.getDB().usuarios[0]
  g.sessionStorage.setItem("odn-session", JSON.stringify({ userId: user.id }))
  const pac = db.getDB().pacientes[0]
  const { TODOS } = await import("../src/modules")
  const all = TODOS.map((m) => "/app/" + m.id).filter((r) => !ROUTES.includes(r))
  const comPaciente = ["ficha", "anamnese", "agenda", "tratamentos", "retornos", "timeline"].map((m) => `/app/${m}?paciente=${pac.id}`)
  const extras = ["/app/relatorios?r=x", "/app/auxiliares?t=cid", "/app/recibos?receber=x"]
  const routes = [...ROUTES, ...all, "/app/pacientes/" + pac.id, ...comPaciente, ...extras]
  const App = (await import("../src/App")).default
  let fails = 0
  for (const r of routes) {
    g.location.hash = "#" + r
    try {
      const html = renderToString(React.createElement(App))
      console.log("ok  ", r.padEnd(40), html.length, "bytes")
    } catch (e) {
      fails++
      console.log("FAIL", r, "\n   ", (e as Error).stack?.split("\n").slice(0, 4).join("\n    "))
    }
  }
  process.exit(fails ? 1 : 0)
}
main()
