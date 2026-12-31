import { todayISO, type SituacaoTratamento, type StatusAgenda } from "@/lib/db"
import { STATUS_AGENDA } from "@/lib/agenda"
import { colorAt } from "@/components/charts"
import { fone, groupBy, inPeriod, lk, pct, sum, temAgendamentoFuturo, ultimoAtendimento, valorTratamento } from "./helpers"
import type { ReportDef, Row } from "./types"

export const SITUACOES_TRATAMENTO: Record<SituacaoTratamento, string> = {
  pendente: "Pendente (orçamento)",
  aprovado: "Aprovado (em andamento)",
  finalizado: "Finalizado",
  interrompido: "Interrompido",
}

const STATUS_ITEM: Record<string, string> = { planejado: "Planejado", aprovado: "Aprovado", realizado: "Realizado" }

const STATUS_LIST = Object.keys(STATUS_AGENDA) as StatusAgenda[]

export const relAtendimento: ReportDef[] = [
  {
    id: "at-agendamentos",
    grupo: "atendimento",
    titulo: "Agendamentos no período",
    descricao: "Consultas marcadas entre as datas, com situação e profissional, e um resumo por profissional.",
    periodo: "Data",
    prestador: true,
    opcoes: {
      label: "Situação",
      options: () => [{ value: "todos", label: "Todas" }, ...STATUS_LIST.map((s) => ({ value: s, label: STATUS_AGENDA[s].label }))],
      padrao: "todos",
    },
    run(db, f) {
      const l = lk(db)
      const lista = db.agendamentos
        .filter((a) => inPeriod(a.data, f))
        .filter((a) => !f.prestadorId || a.prestadorId === f.prestadorId)
        .filter((a) => f.opcao === "todos" || !f.opcao || a.status === f.opcao)
        .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))
      const rows: Row[] = lista.map((a) => ({
        data: a.data,
        hora: a.hora,
        nome: a.pacienteId ? l.pacNome(a.pacienteId) : "Paciente a definir",
        fone: fone(l.pac.get(a.pacienteId ?? "")),
        prestador: l.prestNome(a.prestadorId),
        duracao: a.duracao,
        status: STATUS_AGENDA[a.status]?.label ?? a.status,
      }))
      const porPrest = groupBy(lista, (a) => l.prestNome(a.prestadorId) || "Sem profissional")
      const labels = [...porPrest.keys()]
      return {
        columns: [
          { key: "data", label: "Data", type: "date" },
          { key: "hora", label: "Hora" },
          { key: "nome", label: "Paciente" },
          { key: "fone", label: "Telefone" },
          { key: "prestador", label: "Profissional" },
          { key: "duracao", label: "Duração (min)", type: "number", total: true },
          { key: "status", label: "Situação" },
        ],
        rows,
        chart: {
          type: "bar",
          stacked: true,
          title: "Agendamentos por profissional e situação",
          labels,
          series: STATUS_LIST.map((s) => ({
            name: STATUS_AGENDA[s].label,
            color: STATUS_AGENDA[s].color,
            values: labels.map((k) => porPrest.get(k)!.filter((a) => a.status === s).length),
          })),
        },
      }
    },
  },
  {
    id: "at-sem-reagendamento",
    grupo: "atendimento",
    titulo: "Pacientes sem reagendamento",
    descricao: "Pacientes atendidos no período que ainda não têm nenhuma consulta futura marcada.",
    periodo: "Atendimento",
    prestador: true,
    run(db, f) {
      const l = lk(db)
      const hoje = todayISO()
      const atendidos = db.agendamentos.filter(
        (a) => a.status === "atendido" && inPeriod(a.data, f) && (!f.prestadorId || a.prestadorId === f.prestadorId),
      )
      const g = groupBy(atendidos, (a) => a.pacienteId ?? "")
      const rows: Row[] = []
      for (const [pid, ags] of g) {
        if (temAgendamentoFuturo(db, pid, hoje)) continue
        const ultimo = [...ags].sort((a, b) => b.data.localeCompare(a.data))[0]
        const p = l.pac.get(pid)
        rows.push({
          nome: l.pacNome(pid),
          fone: fone(p),
          email: p?.email ?? "",
          ultimo: ultimo.data,
          prestador: l.prestNome(ultimo.prestadorId),
          qtd: ags.length,
        })
      }
      rows.sort((a, b) => String(a.ultimo).localeCompare(String(b.ultimo)))
      return {
        columns: [
          { key: "nome", label: "Paciente" },
          { key: "fone", label: "Telefone" },
          { key: "email", label: "E-mail" },
          { key: "ultimo", label: "Último atendimento", type: "date" },
          { key: "prestador", label: "Profissional" },
          { key: "qtd", label: "Atendimentos no período", type: "number", total: true },
        ],
        rows,
      }
    },
  },
  {
    id: "at-tratamentos-situacao",
    grupo: "atendimento",
    titulo: "Tratamentos por situação",
    descricao: "Planos de tratamento abertos no período agrupados por situação, com valores.",
    periodo: "Abertura",
    periodoPadrao: "ano",
    prestador: true,
    opcoes: {
      label: "Situação",
      options: () => [
        { value: "todos", label: "Todas" },
        ...(Object.keys(SITUACOES_TRATAMENTO) as SituacaoTratamento[]).map((s) => ({ value: s, label: SITUACOES_TRATAMENTO[s] })),
      ],
      padrao: "todos",
    },
    run(db, f) {
      const l = lk(db)
      const lista = db.tratamentos
        .filter((t) => inPeriod(t.abertura, f))
        .filter((t) => !f.prestadorId || t.prestadorId === f.prestadorId)
        .filter((t) => f.opcao === "todos" || !f.opcao || t.situacao === f.opcao)
        .sort((a, b) => a.situacao.localeCompare(b.situacao) || a.abertura.localeCompare(b.abertura))
      const rows: Row[] = lista.map((t) => {
        const v = valorTratamento(db, t)
        return {
          situacao: SITUACOES_TRATAMENTO[t.situacao] ?? t.situacao,
          abertura: t.abertura,
          nome: l.pacNome(t.pacienteId),
          titulo: t.titulo,
          prestador: l.prestNome(t.prestadorId),
          itens: v.itens,
          valor: v.liquido,
        }
      })
      const g = groupBy(lista, (t) => t.situacao)
      return {
        columns: [
          { key: "situacao", label: "Situação" },
          { key: "abertura", label: "Abertura", type: "date" },
          { key: "nome", label: "Paciente" },
          { key: "titulo", label: "Tratamento" },
          { key: "prestador", label: "Profissional" },
          { key: "itens", label: "Itens", type: "number", total: true },
          { key: "valor", label: "Valor", type: "money", total: true },
        ],
        rows,
        chart: {
          type: "donut",
          title: "Quantidade por situação",
          data: [...g.entries()].map(([s, ts], i) => ({ label: SITUACOES_TRATAMENTO[s as SituacaoTratamento] ?? s, value: ts.length, color: colorAt(i) })),
        },
      }
    },
  },
  {
    id: "at-orcamentos",
    grupo: "atendimento",
    titulo: "Orçamentos no período",
    descricao: "Tratamentos abertos entre as datas com valor bruto, desconto, valor final e quanto foi aprovado.",
    periodo: "Abertura",
    prestador: true,
    run(db, f) {
      const l = lk(db)
      const rows: Row[] = db.tratamentos
        .filter((t) => inPeriod(t.abertura, f))
        .filter((t) => !f.prestadorId || t.prestadorId === f.prestadorId)
        .sort((a, b) => a.abertura.localeCompare(b.abertura))
        .map((t) => {
          const v = valorTratamento(db, t)
          return {
            abertura: t.abertura,
            nome: l.pacNome(t.pacienteId),
            titulo: t.titulo,
            prestador: l.prestNome(t.prestadorId),
            convenio: t.convenioId ? l.convNome(t.convenioId) || "Convênio" : "Particular",
            situacao: SITUACOES_TRATAMENTO[t.situacao] ?? t.situacao,
            itens: v.itens,
            bruto: v.bruto,
            desconto: v.desconto,
            liquido: v.liquido,
            aprovado: v.aprovado,
          }
        })
      return {
        columns: [
          { key: "abertura", label: "Abertura", type: "date" },
          { key: "nome", label: "Paciente" },
          { key: "titulo", label: "Tratamento" },
          { key: "prestador", label: "Profissional" },
          { key: "convenio", label: "Convênio" },
          { key: "situacao", label: "Situação" },
          { key: "itens", label: "Itens", type: "number", total: true },
          { key: "bruto", label: "Valor bruto", type: "money", total: true },
          { key: "desconto", label: "Desconto", type: "money", total: true },
          { key: "liquido", label: "Valor final", type: "money", total: true },
          { key: "aprovado", label: "Itens aprovados", type: "money", total: true },
        ],
        rows,
      }
    },
  },
  {
    id: "at-producao",
    grupo: "atendimento",
    titulo: "Produção clínica",
    descricao: "Procedimentos realizados no período, por profissional, por procedimento ou item a item.",
    periodo: "Realização",
    prestador: true,
    opcoes: {
      label: "Agrupar por",
      options: () => [
        { value: "prestador", label: "Profissional" },
        { value: "procedimento", label: "Procedimento" },
        { value: "detalhado", label: "Sem agrupar (item a item)" },
      ],
      padrao: "prestador",
    },
    run(db, f) {
      const l = lk(db)
      const itens = db.fichaItens
        .filter((i) => i.status === "realizado" && inPeriod(i.data, f))
        .filter((i) => !f.prestadorId || i.prestadorId === f.prestadorId)
      const total = sum(itens, (i) => i.valor)
      if (f.opcao === "detalhado") {
        const rows: Row[] = [...itens]
          .sort((a, b) => a.data.localeCompare(b.data))
          .map((i) => ({
            data: i.data,
            nome: l.pacNome(i.pacienteId),
            procedimento: i.descricao || l.procNome(i.procedimentoId),
            dente: [i.dente, i.faces].filter(Boolean).join(" "),
            prestador: l.prestNome(i.prestadorId),
            valor: i.valor,
          }))
        return {
          columns: [
            { key: "data", label: "Data", type: "date" },
            { key: "nome", label: "Paciente" },
            { key: "procedimento", label: "Procedimento" },
            { key: "dente", label: "Dente/faces" },
            { key: "prestador", label: "Profissional" },
            { key: "valor", label: "Valor", type: "money", total: true },
          ],
          rows,
        }
      }
      const porProc = f.opcao === "procedimento"
      const g = groupBy(itens, (i) =>
        porProc ? l.procNome(i.procedimentoId) || i.descricao || "Sem procedimento" : l.prestNome(i.prestadorId) || "Sem profissional",
      )
      const rows: Row[] = [...g.entries()]
        .map(([k, is]) => {
          const v = sum(is, (i) => i.valor)
          return { grupo: k, qtd: is.length, valor: v, medio: is.length ? v / is.length : 0, pct: pct(v, total) }
        })
        .sort((a, b) => b.valor - a.valor)
      return {
        columns: [
          { key: "grupo", label: porProc ? "Procedimento" : "Profissional" },
          { key: "qtd", label: "Quantidade", type: "number", total: true },
          { key: "valor", label: "Valor produzido", type: "money", total: true },
          { key: "medio", label: "Valor médio", type: "money" },
          { key: "pct", label: "% do total", type: "percent" },
        ],
        rows,
        chart: { type: "hbar", money: true, title: "Valor produzido", data: rows.map((r) => ({ label: String(r.grupo), value: Number(r.valor) })) },
      }
    },
  },
  {
    id: "at-convenio",
    grupo: "atendimento",
    titulo: "Faturamento de convênio",
    descricao: "Itens de tratamentos vinculados a convênios no período, para conferência e cobrança das guias.",
    periodo: "Data do item",
    prestador: true,
    opcoes: {
      label: "Convênio",
      options: (db) => [{ value: "todos", label: "Todos os convênios" }, ...db.convenios.map((c) => ({ value: c.id, label: c.nome }))],
      padrao: "todos",
    },
    run(db, f) {
      const l = lk(db)
      const trats = new Map(
        db.tratamentos
          .filter((t) => t.convenioId && t.convenioId.toLowerCase() !== "particular")
          .filter((t) => f.opcao === "todos" || !f.opcao || t.convenioId === f.opcao)
          .map((t) => [t.id, t]),
      )
      const itens = db.fichaItens
        .filter((i) => i.tratamentoId && trats.has(i.tratamentoId) && inPeriod(i.data, f))
        .filter((i) => !f.prestadorId || (i.prestadorId ?? trats.get(i.tratamentoId!)!.prestadorId) === f.prestadorId)
        .sort((a, b) => a.data.localeCompare(b.data))
      const rows: Row[] = itens.map((i) => {
        const t = trats.get(i.tratamentoId!)!
        return {
          data: i.data,
          convenio: l.convNome(t.convenioId) || "Convênio removido",
          guia: t.guia ?? "",
          nome: l.pacNome(i.pacienteId),
          procedimento: i.descricao || l.procNome(i.procedimentoId),
          dente: [i.dente, i.faces].filter(Boolean).join(" "),
          prestador: l.prestNome(i.prestadorId ?? t.prestadorId),
          status: STATUS_ITEM[i.status] ?? i.status,
          valor: i.valor,
        }
      })
      return {
        columns: [
          { key: "data", label: "Data", type: "date" },
          { key: "convenio", label: "Convênio" },
          { key: "guia", label: "Guia" },
          { key: "nome", label: "Paciente" },
          { key: "procedimento", label: "Procedimento" },
          { key: "dente", label: "Dente/faces" },
          { key: "prestador", label: "Profissional" },
          { key: "status", label: "Situação" },
          { key: "valor", label: "Valor", type: "money", total: true },
        ],
        rows,
      }
    },
  },
  {
    id: "at-ativos-sem-agenda",
    grupo: "atendimento",
    titulo: "Tratamentos ativos sem agendamento",
    descricao: "Tratamentos em andamento cujo paciente não tem nenhuma consulta futura marcada.",
    prestador: true,
    opcoes: {
      label: "Considerar",
      options: () => [
        { value: "aprovado", label: "Tratamentos aprovados" },
        { value: "ambos", label: "Aprovados e orçamentos pendentes" },
      ],
      padrao: "aprovado",
    },
    run(db, f) {
      const l = lk(db)
      const hoje = todayISO()
      const rows: Row[] = db.tratamentos
        .filter((t) => t.situacao === "aprovado" || (f.opcao === "ambos" && t.situacao === "pendente"))
        .filter((t) => !f.prestadorId || t.prestadorId === f.prestadorId)
        .filter((t) => !temAgendamentoFuturo(db, t.pacienteId, hoje))
        .map((t) => {
          const pend = db.fichaItens.filter((i) => i.tratamentoId === t.id && i.status !== "realizado")
          return {
            nome: l.pacNome(t.pacienteId),
            fone: fone(l.pac.get(t.pacienteId)),
            titulo: t.titulo,
            situacao: SITUACOES_TRATAMENTO[t.situacao],
            prestador: l.prestNome(t.prestadorId),
            aprovado: t.aprovadoEm ?? "",
            ultimo: ultimoAtendimento(db, t.pacienteId),
            pendentes: pend.length,
            valor: sum(pend, (i) => i.valor),
          }
        })
        .sort((a, b) => a.ultimo.localeCompare(b.ultimo))
      return {
        columns: [
          { key: "nome", label: "Paciente" },
          { key: "fone", label: "Telefone" },
          { key: "titulo", label: "Tratamento" },
          { key: "situacao", label: "Situação" },
          { key: "prestador", label: "Profissional" },
          { key: "aprovado", label: "Aprovado em", type: "date" },
          { key: "ultimo", label: "Último atendimento", type: "date" },
          { key: "pendentes", label: "Itens a realizar", type: "number", total: true },
          { key: "valor", label: "Valor a realizar", type: "money", total: true },
        ],
        rows,
      }
    },
  },
]
