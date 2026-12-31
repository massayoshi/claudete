import { toISODate, type DB, type ID, type StatusAgenda } from "@/lib/db"
import { STATUS_AGENDA } from "@/lib/agenda"
import { parseISO, toMinutes } from "@/lib/format"
import { categoriaReceita, grupoCategoria } from "./financeiros"
import { groupBy, inPeriod, lk, mesesDoPeriodo, pct, sum } from "./helpers"
import type { Col, Filtros, ReportDef, Row } from "./types"

const STATUS_LIST = Object.keys(STATUS_AGENDA) as StatusAgenda[]

const REGIME = {
  label: "Regime",
  options: () => [
    { value: "caixa", label: "Caixa (pelo pagamento)" },
    { value: "competencia", label: "Competência (pelo vencimento)" },
  ],
  padrao: "caixa",
}

/** Receitas/despesas lines with the date used for the chosen regime. */
function lancamentos(db: DB, regime: string) {
  const caixa = regime !== "competencia"
  const rec = db.receber
    .map((c) => ({ data: caixa ? c.pagoEm : c.vencimento, categoria: categoriaReceita(c), valor: c.valor }))
    .filter((x): x is { data: string; categoria: string; valor: number } => !!x.data)
  const desp = db.pagar
    .map((c) => ({ data: caixa ? c.pagoEm : c.vencimento, categoria: c.categoria?.trim() || "Sem categoria", valor: c.valor }))
    .filter((x): x is { data: string; categoria: string; valor: number } => !!x.data)
  return { rec, desp }
}

/** Available minutes in a provider's schedule between two dates (from Configuração → Agendas). */
function minutosDisponiveis(db: DB, prestadorId: ID, de: string, ate: string): number {
  const cfgs = db.agendas.filter((a) => a.prestadorId === prestadorId)
  const regras = cfgs.length
    ? cfgs.map((c) => ({ dias: c.dias, min: Math.max(0, toMinutes(c.fim) - toMinutes(c.inicio)) }))
    : [{ dias: [1, 2, 3, 4, 5], min: Math.max(0, toMinutes(db.conta.horaFim || "18:00") - toMinutes(db.conta.horaInicio || "08:00")) }]
  let total = 0
  const fim = parseISO(ate)
  for (let d = parseISO(de); d <= fim; d.setDate(d.getDate() + 1)) {
    const wd = d.getDay()
    for (const r of regras) if (r.dias.includes(wd)) total += r.min
  }
  return total
}

function clampMes(key: string, f: Filtros): { de: string; ate: string } {
  const [y, m] = key.split("-").map(Number)
  let de = `${key}-01`
  let ate = toISODate(new Date(y, m, 0))
  if (f.de && f.de > de) de = f.de
  if (f.ate && f.ate < ate) ate = f.ate
  return { de, ate }
}

export const relGerenciais: ReportDef[] = [
  {
    id: "ger-dre",
    grupo: "gerenciais",
    titulo: "DRE mensal",
    descricao: "Demonstrativo de resultado: receitas e despesas por categoria, mês a mês, com o resultado de cada mês.",
    periodo: "Período",
    periodoPadrao: "ano",
    opcoes: REGIME,
    run(db, f) {
      const meses = mesesDoPeriodo(f)
      const { rec, desp } = lancamentos(db, f.opcao)
      const inMeses = (d: string) => inPeriod(d, f) && meses.some((m) => d.startsWith(m.key))
      const linhas = (lista: { data: string; categoria: string; valor: number }[]) => {
        const g = groupBy(lista.filter((x) => inMeses(x.data)), (x) => x.categoria)
        return [...g.entries()]
          .map(([cat, xs]) => {
            const r: Row = { categoria: cat }
            for (const m of meses) r[m.key] = sum(xs.filter((x) => x.data.startsWith(m.key)), (x) => x.valor)
            r.total = sum(xs, (x) => x.valor)
            return r
          })
          .sort((a, b) => Number(b.total) - Number(a.total))
      }
      const somaLinhas = (rs: Row[], label: string): Row => {
        const r: Row = { categoria: label, _style: "bold" }
        for (const k of [...meses.map((m) => m.key), "total"]) r[k] = sum(rs, (x) => Number(x[k]) || 0)
        return r
      }
      const lr = linhas(rec)
      const ld = linhas(desp)
      const tr = somaLinhas(lr, "Total de receitas")
      const td = somaLinhas(ld, "Total de despesas")
      const res: Row = { categoria: "Resultado", _style: "bold" }
      for (const k of [...meses.map((m) => m.key), "total"]) res[k] = (Number(tr[k]) || 0) - (Number(td[k]) || 0)
      const columns: Col[] = [
        { key: "categoria", label: "Categoria" },
        ...meses.map((m) => ({ key: m.key, label: m.label, type: "money" as const })),
        { key: "total", label: "Total", type: "money" },
      ]
      return {
        columns,
        rows: [{ categoria: "RECEITAS", _style: "header" }, ...lr, tr, { categoria: "DESPESAS", _style: "header" }, ...ld, td, res],
        totals: false,
        chart: {
          type: "bar",
          money: true,
          title: "Receitas × despesas por mês",
          labels: meses.map((m) => m.label),
          series: [
            { name: "Receitas", values: meses.map((m) => Number(tr[m.key]) || 0), color: "var(--primary)" },
            { name: "Despesas", values: meses.map((m) => Number(td[m.key]) || 0), color: "var(--destructive)" },
          ],
        },
      }
    },
  },
  {
    id: "ger-fluxo-categoria",
    grupo: "gerenciais",
    titulo: "Fluxo de caixa consolidado por categoria",
    descricao: "Total realizado e previsto (em aberto) de cada categoria de receita e despesa no período.",
    periodo: "Data",
    run(db, f) {
      type Acc = { tipo: "receita" | "despesa"; categoria: string; realizado: number; previsto: number }
      const m = new Map<string, Acc>()
      const add = (tipo: Acc["tipo"], categoria: string, k: "realizado" | "previsto", v: number) => {
        const key = tipo + "|" + categoria
        const a = m.get(key) ?? { tipo, categoria, realizado: 0, previsto: 0 }
        a[k] += v
        m.set(key, a)
      }
      for (const c of db.receber) {
        if (c.pagoEm && inPeriod(c.pagoEm, f)) add("receita", categoriaReceita(c), "realizado", c.valor)
        else if (!c.pagoEm && inPeriod(c.vencimento, f)) add("receita", categoriaReceita(c), "previsto", c.valor)
      }
      for (const c of db.pagar) {
        const cat = c.categoria?.trim() || "Sem categoria"
        if (c.pagoEm && inPeriod(c.pagoEm, f)) add("despesa", cat, "realizado", c.valor)
        else if (!c.pagoEm && inPeriod(c.vencimento, f)) add("despesa", cat, "previsto", c.valor)
      }
      const lista = [...m.values()].sort((a, b) => a.tipo.localeCompare(b.tipo) * -1 || b.realizado + b.previsto - (a.realizado + a.previsto))
      const sinal = (a: Acc) => (a.tipo === "despesa" ? -1 : 1)
      const rows: Row[] = lista.map((a) => ({
        tipo: a.tipo === "receita" ? "Receita" : "Despesa",
        categoria: a.categoria,
        grupo: grupoCategoria(db, a.tipo, a.categoria),
        realizado: sinal(a) * a.realizado,
        previsto: sinal(a) * a.previsto,
        total: sinal(a) * (a.realizado + a.previsto),
      }))
      return {
        columns: [
          { key: "tipo", label: "Tipo" },
          { key: "categoria", label: "Categoria" },
          { key: "grupo", label: "Grupo" },
          { key: "realizado", label: "Realizado", type: "money", total: true },
          { key: "previsto", label: "Previsto (em aberto)", type: "money", total: true },
          { key: "total", label: "Total", type: "money", total: true },
        ],
        rows,
        note: "Despesas aparecem com sinal negativo; o total corresponde ao saldo do período.",
        chart: {
          type: "hbar",
          money: true,
          title: "Despesas realizadas por categoria",
          data: lista.filter((a) => a.tipo === "despesa").map((a) => ({ label: a.categoria, value: a.realizado })),
        },
      }
    },
  },
  {
    id: "ger-prod-prestador",
    grupo: "gerenciais",
    titulo: "Produção por profissional",
    descricao: "Atendimentos, procedimentos realizados, valor produzido e ticket médio de cada profissional.",
    periodo: "Período",
    run(db, f) {
      const itens = db.fichaItens.filter((i) => i.status === "realizado" && inPeriod(i.data, f))
      const atend = db.agendamentos.filter((a) => a.status === "atendido" && inPeriod(a.data, f))
      const total = sum(itens, (i) => i.valor)
      const ids = new Set<string>([...itens.map((i) => i.prestadorId ?? ""), ...atend.map((a) => a.prestadorId)])
      const l = lk(db)
      const rows: Row[] = [...ids]
        .map((id) => {
          const is = itens.filter((i) => (i.prestadorId ?? "") === id)
          const as = atend.filter((a) => a.prestadorId === id)
          const valor = sum(is, (i) => i.valor)
          const pacientes = new Set(as.map((a) => a.pacienteId)).size
          return {
            prestador: l.prestNome(id) || "Sem profissional",
            atendimentos: as.length,
            pacientes,
            procedimentos: is.length,
            valor,
            ticket: as.length ? valor / as.length : 0,
            pct: pct(valor, total),
          }
        })
        .sort((a, b) => b.valor - a.valor)
      return {
        columns: [
          { key: "prestador", label: "Profissional" },
          { key: "atendimentos", label: "Atendimentos", type: "number", total: true },
          { key: "pacientes", label: "Pacientes", type: "number" },
          { key: "procedimentos", label: "Procedimentos", type: "number", total: true },
          { key: "valor", label: "Valor produzido", type: "money", total: true },
          { key: "ticket", label: "Ticket médio por atendimento", type: "money" },
          { key: "pct", label: "% do total", type: "percent" },
        ],
        rows,
        chart: { type: "hbar", money: true, title: "Valor produzido", data: rows.map((r) => ({ label: String(r.prestador), value: Number(r.valor) })) },
      }
    },
  },
  {
    id: "ger-prod-especialidade",
    grupo: "gerenciais",
    titulo: "Produção por especialidade",
    descricao: "Procedimentos realizados agrupados pela categoria (especialidade) do procedimento.",
    periodo: "Período",
    prestador: true,
    run(db, f) {
      const l = lk(db)
      const itens = db.fichaItens
        .filter((i) => i.status === "realizado" && inPeriod(i.data, f))
        .filter((i) => !f.prestadorId || i.prestadorId === f.prestadorId)
      const total = sum(itens, (i) => i.valor)
      const g = groupBy(itens, (i) => l.procCategoria(i.procedimentoId) || "Sem especialidade")
      const rows: Row[] = [...g.entries()]
        .map(([esp, is]) => {
          const v = sum(is, (i) => i.valor)
          return { especialidade: esp, qtd: is.length, valor: v, medio: is.length ? v / is.length : 0, pct: pct(v, total) }
        })
        .sort((a, b) => b.valor - a.valor)
      return {
        columns: [
          { key: "especialidade", label: "Especialidade" },
          { key: "qtd", label: "Procedimentos", type: "number", total: true },
          { key: "valor", label: "Valor produzido", type: "money", total: true },
          { key: "medio", label: "Valor médio", type: "money" },
          { key: "pct", label: "% do total", type: "percent" },
        ],
        rows,
        chart: { type: "donut", money: true, title: "Participação por especialidade", data: rows.map((r) => ({ label: String(r.especialidade), value: Number(r.valor) })) },
      }
    },
  },
  {
    id: "ger-comparativo-agenda",
    grupo: "gerenciais",
    titulo: "Comparativo de agendamentos por situação",
    descricao: "Quantidade de agendamentos de cada situação mês a mês, com a taxa de comparecimento.",
    periodo: "Período",
    periodoPadrao: "6meses",
    prestador: true,
    run(db, f) {
      const meses = mesesDoPeriodo(f)
      const ags = db.agendamentos.filter((a) => inPeriod(a.data, f) && (!f.prestadorId || a.prestadorId === f.prestadorId))
      const rows: Row[] = meses.map((m) => {
        const doMes = ags.filter((a) => a.data.startsWith(m.key))
        const r: Row = { mes: m.label }
        for (const s of STATUS_LIST) r[s] = doMes.filter((a) => a.status === s).length
        r.total = doMes.length
        const base = (Number(r.atendido) || 0) + (Number(r.faltou) || 0)
        r.comparecimento = base ? pct(Number(r.atendido), base) : undefined
        return r
      })
      return {
        columns: [
          { key: "mes", label: "Mês" },
          ...STATUS_LIST.map((s) => ({ key: s, label: STATUS_AGENDA[s].label, type: "number" as const, total: true })),
          { key: "total", label: "Total", type: "number", total: true },
          { key: "comparecimento", label: "Comparecimento", type: "percent" },
        ],
        rows,
        note: "Comparecimento = atendidos ÷ (atendidos + faltas).",
        chart: {
          type: "bar",
          stacked: true,
          title: "Agendamentos por mês e situação",
          labels: meses.map((m) => m.label),
          series: STATUS_LIST.map((s) => ({ name: STATUS_AGENDA[s].label, color: STATUS_AGENDA[s].color, values: rows.map((r) => Number(r[s]) || 0) })),
        },
      }
    },
  },
  {
    id: "ger-origem",
    grupo: "gerenciais",
    titulo: "Pacientes por origem / indicação",
    descricao: "De onde vieram os pacientes cadastrados no período e quanto cada origem gerou em produção.",
    periodo: "Cadastro",
    periodoPadrao: "tudo",
    run(db, f) {
      const pacs = db.pacientes.filter((p) => !f.de && !f.ate ? true : inPeriod(p.criadoEm, f))
      const realizados = groupBy(db.fichaItens.filter((i) => i.status === "realizado"), (i) => i.pacienteId)
      const atendidos = new Set(db.agendamentos.filter((a) => a.status === "atendido").map((a) => a.pacienteId))
      const g = groupBy(pacs, (p) => p.origem?.trim() || "Não informada")
      const rows: Row[] = [...g.entries()]
        .map(([origem, ps]) => ({
          origem,
          qtd: ps.length,
          pct: pct(ps.length, pacs.length),
          atendidos: ps.filter((p) => atendidos.has(p.id)).length,
          valor: sum(ps, (p) => sum(realizados.get(p.id) ?? [], (i) => i.valor)),
        }))
        .sort((a, b) => b.qtd - a.qtd)
      return {
        columns: [
          { key: "origem", label: "Origem" },
          { key: "qtd", label: "Pacientes", type: "number", total: true },
          { key: "pct", label: "% dos pacientes", type: "percent" },
          { key: "atendidos", label: "Já atendidos", type: "number", total: true },
          { key: "valor", label: "Produção gerada", type: "money", total: true },
        ],
        rows,
        chart: { type: "donut", title: "Pacientes por origem", data: rows.map((r) => ({ label: String(r.origem), value: Number(r.qtd) })) },
      }
    },
  },
  {
    id: "ger-ocupacao",
    grupo: "gerenciais",
    titulo: "Ocupação de agenda mensal",
    descricao: "Horas disponíveis na agenda de cada profissional comparadas às horas marcadas, mês a mês.",
    periodo: "Período",
    periodoPadrao: "6meses",
    prestador: true,
    run(db, f) {
      const l = lk(db)
      const meses = mesesDoPeriodo(f)
      const prests = db.prestadores.filter((p) => (f.prestadorId ? p.id === f.prestadorId : p.ativo))
      const rows: Row[] = []
      const series = prests.map((p) => ({ name: p.apelido || p.nome, color: p.cor, values: [] as number[] }))
      meses.forEach((m) => {
        const r = clampMes(m.key, f)
        prests.forEach((p, pi) => {
          const disp = r.de <= r.ate ? minutosDisponiveis(db, p.id, r.de, r.ate) : 0
          const ags = db.agendamentos.filter((a) => a.prestadorId === p.id && a.data >= r.de && a.data <= r.ate && a.status !== "desmarcado")
          const ocup = sum(ags, (a) => a.duracao || 0)
          const taxa = disp ? pct(ocup, disp) : 0
          series[pi].values.push(Math.round(taxa * 10) / 10)
          rows.push({
            mes: m.label,
            prestador: l.prestNome(p.id),
            disponivel: Math.round((disp / 60) * 10) / 10,
            agendado: Math.round((ocup / 60) * 10) / 10,
            ocupacao: taxa,
            atendidos: ags.filter((a) => a.status === "atendido").length,
            faltas: ags.filter((a) => a.status === "faltou").length,
          })
        })
      })
      return {
        columns: [
          { key: "mes", label: "Mês" },
          { key: "prestador", label: "Profissional" },
          { key: "disponivel", label: "Horas disponíveis", type: "number", total: true },
          { key: "agendado", label: "Horas agendadas", type: "number", total: true },
          { key: "ocupacao", label: "Ocupação", type: "percent" },
          { key: "atendidos", label: "Atendidos", type: "number", total: true },
          { key: "faltas", label: "Faltas", type: "number", total: true },
        ],
        rows,
        note: "Horas disponíveis vêm de Configuração → Agendas; sem configuração, usa o horário da clínica de segunda a sexta. Desmarcados não contam.",
        chart: { type: "bar", percent: true, title: "Ocupação (%) por mês", labels: meses.map((m) => m.label), series },
      }
    },
  },
]
