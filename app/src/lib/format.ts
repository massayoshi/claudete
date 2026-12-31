const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

export function money(v: number | undefined | null): string {
  return brl.format(Number(v) || 0)
}

/** "2026-01-31" -> "31/01/2026" */
export function dateBR(iso?: string): string {
  if (!iso) return ""
  const [y, m, d] = iso.slice(0, 10).split("-")
  return `${d}/${m}/${y}`
}

/** "2026-01-31" -> Date at local midnight */
export function parseISO(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number)
  return new Date(y, m - 1, d)
}

export function weekdayBR(iso: string, style: "long" | "short" = "long"): string {
  return parseISO(iso).toLocaleDateString("pt-BR", { weekday: style })
}

export function longDateBR(iso: string): string {
  return parseISO(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
}

export function age(nascimento?: string): number | null {
  if (!nascimento) return null
  const b = parseISO(nascimento)
  const now = new Date()
  let a = now.getFullYear() - b.getFullYear()
  const m = now.getMonth() - b.getMonth()
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) a--
  return a
}

/** "08:30" -> 510 */
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number)
  return h * 60 + (m || 0)
}

/** 510 -> "08:30" */
export function fromMinutes(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`
}

/** Lower case without accents, for comparing text. */
export function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

/** Case/accent-insensitive "contains". */
export function matches(text: string | undefined, q: string): boolean {
  if (!q) return true
  // Every word, in any order: "ana prado" finds "Ana Almeida Prado".
  const t = semAcento(text ?? "")
  return semAcento(q).trim().split(/\s+/).every((w) => t.includes(w))
}

/** Parses "1.234,56" or "1234.56" into a number. */
export function parseMoney(s: string): number {
  const t = s.trim()
  if (!t) return 0
  const n = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t
  return Number(n) || 0
}
