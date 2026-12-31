import path from "node:path"
import { buildApp } from "./app.ts"
import { createPool, migrate } from "./db.ts"
import { gatewayFromEnv } from "./gateway.ts"

const env = process.env
if (!env.DATABASE_URL) {
  console.error("DATABASE_URL is not set (e.g. postgres://claudete:senha@localhost:5432/claudete). See server/.env.example.")
  process.exit(1)
}

const db = await createPool(env.DATABASE_URL)
const applied = await migrate(db)
if (applied.length) console.log("Applied migrations:", applied.join(", "))

const gateway = gatewayFromEnv(env)
const app = await buildApp({
  db,
  gateway,
  staticDir: path.resolve(env.STATIC_DIR ?? path.join(import.meta.dirname, "..", "..", "dist")),
  logger: true,
})

const port = Number(env.PORT ?? 3000)
await app.listen({ port, host: env.HOST ?? "0.0.0.0" })
console.log(`Claudete on http://localhost:${port}${gateway ? ` (payments: ${gateway.name})` : ""}`)

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    await app.close()
    await db.end()
    process.exit(0)
  })
}
