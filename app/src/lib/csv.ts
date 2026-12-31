/**
 * CSV helpers tuned for Excel in Brazil: ";" as separator, comma as decimal
 * separator, CRLF line breaks and a UTF-8 BOM so accents open correctly.
 */

export type CSVValue = string | number | boolean | null | undefined | Date

/** 1234.5 -> "1234,5"; keeps up to 2 decimals for non-integers. */
export function csvNumber(n: number): string {
  if (!Number.isFinite(n)) return ""
  const r = Math.round(n * 100) / 100
  return String(r).replace(".", ",")
}

function cell(v: CSVValue): string {
  if (v === null || v === undefined) return ""
  if (typeof v === "number") return csvNumber(v)
  if (typeof v === "boolean") return v ? "Sim" : "Não"
  let s = v instanceof Date ? v.toLocaleString("pt-BR") : String(v)
  // Avoid spreadsheet formula injection from free-text fields.
  if (/^[=+@\t\r]/.test(s)) s = "'" + s
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Builds the CSV text (without BOM). */
export function toCSV(headers: string[], rows: CSVValue[][]): string {
  return [headers, ...rows].map((r) => r.map(cell).join(";")).join("\r\n")
}

/** Generic file download from a string. */
export function downloadText(filename: string, text: string, mime: string) {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Downloads a CSV file (with UTF-8 BOM for Excel). */
export function downloadCSV(filename: string, headers: string[], rows: CSVValue[][]) {
  const name = filename.toLowerCase().endsWith(".csv") ? filename : filename + ".csv"
  downloadText(name, "\ufeff" + toCSV(headers, rows), "text/csv;charset=utf-8")
}

/** "Relatório de pacientes" -> "relatorio-de-pacientes" (for file names). */
export function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
}
