import { readdir, readFile } from "node:fs/promises"
import path from "node:path"

/** The slice of a PostgreSQL client we use (node-postgres Pool, or PGlite in tests). */
export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>
}

export async function createPool(connectionString: string): Promise<Queryable & { end(): Promise<void> }> {
  const pg = await import("pg")
  // Keep DATE values as "YYYY-MM-DD" strings, like the front end uses.
  pg.default.types.setTypeParser(1082, (v: string) => v)
  const pool = new pg.default.Pool({ connectionString, max: 10 })
  return pool as unknown as Queryable & { end(): Promise<void> }
}

const MIGRATIONS_DIR = path.join(import.meta.dirname, "..", "migrations")

/** Applies every migrations/*.sql not applied yet, in name order. */
export async function migrate(db: Queryable, dir = MIGRATIONS_DIR): Promise<string[]> {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    nome text PRIMARY KEY, aplicado_em timestamptz NOT NULL DEFAULT now())`)
  const done = new Set((await db.query<{ nome: string }>("SELECT nome FROM schema_migrations")).rows.map((r) => r.nome))
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()
  const applied: string[] = []
  for (const f of files) {
    if (done.has(f)) continue
    const sql = await readFile(path.join(dir, f), "utf8")
    await db.query("BEGIN")
    try {
      await execMulti(db, sql)
      await db.query("INSERT INTO schema_migrations (nome) VALUES ($1)", [f])
      await db.query("COMMIT")
      applied.push(f)
    } catch (e) {
      await db.query("ROLLBACK")
      throw new Error(`Migration ${f} failed: ${(e as Error).message}`)
    }
  }
  return applied
}

/** Runs a script with several statements (no parameters). */
async function execMulti(db: Queryable, sql: string) {
  const anyDb = db as Queryable & { exec?: (s: string) => Promise<unknown> }
  if (typeof anyDb.exec === "function") {
    await anyDb.exec(sql) // PGlite
    return
  }
  await db.query(sql) // node-postgres runs multi-statement text without parameters
}
