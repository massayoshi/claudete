import { toast } from "sonner"
import { api, ApiError, hasToken } from "./api"
import { COLLECTIONS, applyRemoteAgenda, applyRemoteSnapshot, getDB, todayISO, type Agendamento, type DB } from "./db"

/**
 * Sends local changes to the server. Every screen keeps using the same store functions
 * (`upsert`, `remove`, `updateDB`); here we diff the old and new state and turn it into
 * per-item requests: upserts parent-first, deletes child-first, one at a time and in order.
 */

type Op =
  | { kind: "upsert"; col: string; item: { id: string } }
  | { kind: "delete"; col: string; id: string }
  | { kind: "conta"; conta: DB["conta"] }

export function diff(prev: DB, next: DB): Op[] {
  const ups: Op[] = []
  const dels: Op[] = []
  if (prev.conta !== next.conta) ups.push({ kind: "conta", conta: next.conta })
  for (const col of COLLECTIONS) {
    const a = prev[col] as unknown as Array<{ id: string }>
    const b = next[col] as unknown as Array<{ id: string }>
    if (a === b) continue
    const before = new Map(a.map((x) => [x.id, x]))
    const after = new Set<string>()
    for (const it of b) {
      after.add(it.id)
      if (before.get(it.id) !== it) ups.push({ kind: "upsert", col, item: it })
    }
    for (const it of a) if (!after.has(it.id)) dels.push({ kind: "delete", col, id: it.id })
  }
  return [...ups, ...dels.reverse()]
}

let queue: Promise<void> = Promise.resolve()
/** Batches of changes not on the server yet. */
let pendentes = 0

export function syncChanges(prev: DB, next: DB) {
  const ops = diff(prev, next)
  if (!ops.length) return
  pendentes++
  queue = queue.then(async () => {
    try {
      for (const op of ops) {
        if (op.kind === "conta") await api("PUT", "/conta", op.conta)
        else if (op.kind === "upsert") await api("PUT", `/c/${op.col}/${encodeURIComponent(op.item.id)}`, op.item)
        else await api("DELETE", `/c/${op.col}/${encodeURIComponent(op.id)}`)
      }
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "Sem conexão com o servidor."
      toast.error("Não foi possível salvar: " + msg)
      await refreshFromServer()
    } finally {
      pendentes--
    }
  })
}

/** Waits until every pending change has reached the server. */
export function flushSync(): Promise<void> {
  return queue
}

/** Reloads everything from the server (after an error or a server-side change). */
export async function refreshFromServer() {
  try {
    applyRemoteSnapshot(await api<Partial<DB>>("GET", "/data"))
  } catch {
    /* keep what we have */
  }
}

const DIAS_ATRAS = 30

/**
 * Brings in appointments changed elsewhere (Google Calendar or another computer). Skipped
 * whenever something was edited here meanwhile, so it never undoes a change being saved.
 */
export async function refreshAgenda() {
  if (!hasToken() || pendentes) return
  const antes = getDB()
  const desde = todayISO(-DIAS_ATRAS)
  try {
    const itens = await api<Agendamento[]>("GET", "/agendamentos?desde=" + desde)
    const locais = new Map(antes.agendamentos.map((a) => [a.id, a]))
    const mudou = itens.filter((a) => !igual(a, locais.get(a.id)))
    const ids = new Set(itens.map((a) => a.id))
    if (!mudou.length && antes.agendamentos.every((a) => a.data < desde || ids.has(a.id))) return
    // A patient or provider we don't have yet: everything is needed, not only the schedule.
    const pacs = new Set(antes.pacientes.map((p) => p.id))
    const prests = new Set(antes.prestadores.map((p) => p.id))
    const falta = mudou.some((a) => (a.pacienteId && !pacs.has(a.pacienteId)) || !prests.has(a.prestadorId))
    const tudo = falta ? await api<Partial<DB>>("GET", "/data") : null
    if (pendentes || getDB() !== antes) return
    if (tudo) applyRemoteSnapshot(tudo)
    else applyRemoteAgenda(desde, itens)
  } catch {
    /* offline or signed out: try again later */
  }
}

function igual(a: Agendamento, b: Agendamento | undefined) {
  if (!b) return false
  const chaves = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Agendamento>
  return [...chaves].every((k) => a[k] === b[k])
}

/** Keeps the schedule up to date while the page is visible. */
export function startAgendaRefresh(intervalMs = 30_000) {
  const ler = () => {
    if (document.visibilityState === "visible") void refreshAgenda()
  }
  window.setInterval(ler, intervalMs)
  document.addEventListener("visibilitychange", ler)
}
