import { toast } from "sonner"
import { api, ApiError } from "./api"
import { COLLECTIONS, applyRemoteSnapshot, type DB } from "./db"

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

export function syncChanges(prev: DB, next: DB) {
  const ops = diff(prev, next)
  if (!ops.length) return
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
