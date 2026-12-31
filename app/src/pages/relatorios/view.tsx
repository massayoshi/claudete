import { BarChart, DonutChart, HBarChart, LineChart } from "@/components/charts"
import { dateBR, money } from "@/lib/format"
import type { CSVValue } from "@/lib/csv"
import type { Cell, ChartSpec, Col, ReportResult, Row } from "./types"

const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 })

export const fmtPercent = (v: number) => v.toFixed(1).replace(".", ",") + "%"

/** Text shown on screen / in print for a cell. */
export function formatCell(col: Col, v: Cell): string {
  if (v === undefined || v === null || v === "") return ""
  switch (col.type) {
    case "money":
      return money(Number(v))
    case "number":
      return typeof v === "number" ? num.format(v) : String(v)
    case "percent":
      return fmtPercent(Number(v))
    case "date":
      return dateBR(String(v))
    default:
      return String(v)
  }
}

/** Value written to CSV (numbers stay numeric so Excel can sum them). */
export function csvCell(col: Col, v: Cell): CSVValue {
  if (v === undefined || v === null || v === "") return ""
  switch (col.type) {
    case "money":
    case "number":
      return Number(v)
    case "percent":
      return Math.round(Number(v) * 10) / 10
    case "date":
      return dateBR(String(v))
    default:
      return String(v)
  }
}

export const isNumeric = (c: Col) => c.type === "money" || c.type === "number" || c.type === "percent"

/** Totals row, or null when the report has nothing to sum. */
export function totalsRow(res: ReportResult): Row | null {
  if (res.totals === false || !res.columns.some((c) => c.total)) return null
  const r: Row = {}
  for (const c of res.columns) if (c.total) r[c.key] = res.rows.reduce((s, x) => s + (Number(x[c.key]) || 0), 0)
  return r
}

export function ChartView({ spec }: { spec: ChartSpec }) {
  const format = spec.money ? (n: number) => money(n) : spec.percent ? fmtPercent : (n: number) => num.format(n)
  switch (spec.type) {
    case "bar":
      return <BarChart labels={spec.labels} series={spec.series} stacked={spec.stacked} format={format} ariaLabel={spec.title} />
    case "line":
      return <LineChart labels={spec.labels} series={spec.series} format={format} ariaLabel={spec.title} />
    case "hbar":
      return <HBarChart data={spec.data} format={format} limit={12} />
    case "donut":
      return <DonutChart data={spec.data} format={format} />
  }
}
