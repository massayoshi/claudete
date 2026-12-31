import { todayISO, toISODate, type DB, type ID, type Paciente, type Tratamento } from "@/lib/db"
import { parseISO } from "@/lib/format"
import type { Filtros, Option, PeriodoPadrao } from "./types"

/** Id -> record maps, cached per DB snapshot. */
type Lookup = {
  pac: Map<ID, Paciente>
  pacNome: (id?: ID) => string
  prestNome: (id?: ID) => string
  procNome: (id?: ID) => string
  procCategoria: (id?: ID) => string
  fornNome: (id?: ID) => string
  convNome: (id?: ID) => string
}

const cache = new WeakMap<DB, Lookup>()

export function lk(db: DB): Lookup {
  const hit = cache.get(db)
  if (hit) return hit
  const pac = new Map(db.pacientes.map((p) => [p.id, p]))
  const prest = new Map(db.prestadores.map((p) => [p.id, p]))
  const proc = new Map(db.procedimentos.map((p) => [p.id, p]))
  const forn = new Map(db.fornecedores.map((p) => [p.id, p]))
  const conv = new Map(db.convenios.map((p) => [p.id, p]))
  const l: Lookup = {
    pac,
    pacNome: (id) => (id ? pac.get(id)?.nome ?? "Paciente removido" : ""),
    prestNome: (id) => {
      if (!id) return ""
      const p = prest.get(id)
      return p ? p.apelido || p.nome : "Profissional removido"
    },
    procNome: (id) => (id ? proc.get(id)?.nome ?? "" : ""),
    procCategoria: (id) => (id ? proc.get(id)?.categoria?.trim() ?? "" : ""),
    fornNome: (id) => (id ? forn.get(id)?.nome ?? "" : ""),
    convNome: (id) => (id ? conv.get(id)?.nome ?? (id.toLowerCase() === "particular" ? "Particular" : "") : ""),
  }
  cache.set(db, l)
  return l
}

export function inPeriod(iso: string | undefined, f: Pick<Filtros, "de" | "ate">): boolean {
  if (!iso) return false
  const d = iso.slice(0, 10)
  if (f.de && d < f.de) return false
  if (f.ate && d > f.ate) return false
  return true
}

export function sum<T>(list: T[], fn: (x: T) => number): number {
  return list.reduce((s, x) => s + (fn(x) || 0), 0)
}

export function pct(part: number, total: number): number {
  return total ? (part / total) * 100 : 0
}

export function fone(p?: Paciente): string {
  return p ? p.celular || p.telefone || "" : ""
}

export function groupBy<T>(list: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const x of list) {
    const k = key(x)
    const arr = m.get(k)
    if (arr) arr.push(x)
    else m.set(k, [x])
  }
  return m
}

export function periodoPadrao(p: PeriodoPadrao = "mes"): { de: string; ate: string } {
  const now = new Date()
  if (p === "tudo") return { de: "", ate: "" }
  if (p === "ano") return { de: `${now.getFullYear()}-01-01`, ate: `${now.getFullYear()}-12-31` }
  const first = new Date(now.getFullYear(), now.getMonth() - (p === "6meses" ? 5 : 0), 1)
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  return { de: toISODate(first), ate: toISODate(last) }
}

/** First/last day of the current month shifted by `offset` months. */
export function mesRelativo(offset: number): { de: string; ate: string } {
  const now = new Date()
  return {
    de: toISODate(new Date(now.getFullYear(), now.getMonth() + offset, 1)),
    ate: toISODate(new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)),
  }
}

const mesCurto =(d: Date) => d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "") + "/" + String(d.getFullYear()).slice(2)

/** Months covered by the period (falls back to the last 12 months when open-ended; max 36). */
export function mesesDoPeriodo(f: Pick<Filtros, "de" | "ate">): { key: string; label: string }[] {
  const fim = f.ate ? parseISO(f.ate) : new Date()
  let ini = f.de ? parseISO(f.de) : new Date(fim.getFullYear(), fim.getMonth() - 11, 1)
  if (ini > fim) ini = new Date(fim)
  const out: { key: string; label: string }[] = []
  for (let d = new Date(ini.getFullYear(), ini.getMonth(), 1); d <= fim && out.length < 36; d.setMonth(d.getMonth() + 1)) {
    out.push({ key: toISODate(d).slice(0, 7), label: mesCurto(d) })
  }
  return out
}

/** Last n months ending in the current one. */
export function ultimosMeses(n: number): { key: string; label: string; de: string; ate: string }[] {
  const now = new Date()
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1)
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0)
    return { key: toISODate(d).slice(0, 7), label: mesCurto(d), de: toISODate(d), ate: toISODate(last) }
  })
}

/** Sum of a treatment's items minus its discount (R$). */
export function valorTratamento(db: DB, t: Tratamento): { bruto: number; desconto: number; liquido: number; itens: number; aprovado: number } {
  const itens = db.fichaItens.filter((i) => i.tratamentoId === t.id)
  const bruto = sum(itens, (i) => i.valor)
  const desconto = Math.min(bruto, t.desconto || 0)
  const aprovado = sum(itens.filter((i) => i.status !== "planejado"), (i) => i.valor)
  return { bruto, desconto, liquido: bruto - desconto, itens: itens.length, aprovado }
}

/** Patient has an upcoming appointment (today or later, still scheduled/confirmed). */
export function temAgendamentoFuturo(db: DB, pacienteId: ID, hoje = todayISO()): boolean {
  return db.agendamentos.some((a) => a.pacienteId === pacienteId && a.data >= hoje && (a.status === "agendado" || a.status === "confirmado"))
}

export function ultimoAtendimento(db: DB, pacienteId: ID): string {
  let u = ""
  for (const a of db.agendamentos) if (a.pacienteId === pacienteId && a.status === "atendido" && a.data > u) u = a.data
  return u
}

export const SITUACAO_PACIENTE: Option[] = [
  { value: "ativos", label: "Somente ativos" },
  { value: "inativos", label: "Somente inativos" },
  { value: "todos", label: "Ativos e inativos" },
]

export function filtraSituacao(p: Paciente, opcao: string): boolean {
  if (opcao === "ativos") return p.ativo
  if (opcao === "inativos") return !p.ativo
  return true
}

export function diasEntre(de: string, ate: string): number {
  return Math.round((parseISO(ate).getTime() - parseISO(de).getTime()) / 86400000)
}

export const norm = (s: string | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
