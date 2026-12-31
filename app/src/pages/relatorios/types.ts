import type { DB } from "@/lib/db"
import type { ChartDatum, ChartSeries } from "@/components/charts"

export type GrupoId = "pacientes" | "atendimento" | "financeiros" | "gerenciais" | "estoque" | "tabelas"

export type ColType = "text" | "money" | "number" | "date" | "percent"

export type Col = {
  key: string
  label: string
  type?: ColType
  /** Sum this column in the totals row. */
  total?: boolean
}

export type Cell = string | number | undefined

/** A result row. `_style` marks section headers / subtotal rows. */
export type Row = Record<string, Cell> & { _style?: "header" | "bold" }

export type ChartSpec =
  | { type: "bar"; labels: string[]; series: ChartSeries[]; stacked?: boolean; money?: boolean; percent?: boolean; title?: string }
  | { type: "line"; labels: string[]; series: ChartSeries[]; money?: boolean; percent?: boolean; title?: string }
  | { type: "hbar"; data: ChartDatum[]; money?: boolean; percent?: boolean; title?: string }
  | { type: "donut"; data: ChartDatum[]; money?: boolean; percent?: boolean; title?: string }

export type ReportResult = {
  columns: Col[]
  rows: Row[]
  chart?: ChartSpec
  /** Extra line shown under the table (and printed). */
  note?: string
  /** Set to false when the rows already contain their own totals. */
  totals?: boolean
}

export type Filtros = {
  de: string
  ate: string
  prestadorId: string // "" = all
  opcao: string
  busca: string
}

export type Option = { value: string; label: string }

export type PeriodoPadrao = "mes" | "ano" | "6meses" | "tudo"

export interface ReportDef {
  id: string
  grupo: GrupoId
  titulo: string
  descricao: string
  /** Show the period filter. A string is used as its label (e.g. "Vencimento"). */
  periodo?: boolean | string
  periodoPadrao?: PeriodoPadrao
  prestador?: boolean
  /** Extra select filter. */
  opcoes?: { label: string; options: (db: DB) => Option[]; padrao: string }
  busca?: string
  run(db: DB, f: Filtros): ReportResult
}
