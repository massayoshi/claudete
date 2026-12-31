import { createPool, migrate } from "./db.ts"

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set.")
  process.exit(1)
}
const db = await createPool(process.env.DATABASE_URL)
const applied = await migrate(db)
console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database is up to date.")
await db.end()
