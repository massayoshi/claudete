import { todayISO, type ContaReceber, type DB, type SituacaoProtetico } from "@/lib/db"
import { dateBR } from "@/lib/format"
import { diasEntre, fone, groupBy, inPeriod, lk, norm, sum } from "./helpers"
import type { ReportDef, Row } from "./types"

/** Receivables have no category field yet: use one if present, else a generic name. */
export const RECEITA_PADRAO = "Recebimentos de pacientes"
export function categoriaReceita(c: ContaReceber): string {
  const cat = (c as ContaReceber & { categoria?: string }).categoria
  return cat?.trim() || RECEITA_PADRAO
}

export function grupoCategoria(db: DB, tipo: "receita" | "despesa", nome: string): string {
  return db.planoContas.find((p) => p.tipo === tipo && norm(p.nome) === norm(nome))?.grupo ?? ""
}

const SITUACAO_PROTESE: Record<SituacaoProtetico, string> = {
  envio_pendente: "Envio pendente",
  aguardando_retorno: "Aguardando retorno",
  entregue: "Entregue",
  pago: "Pago",
}

const categoriasPagar = (db: DB) => [
  { value: "todas", label: "Todas as categorias" },
  ...Array.from(new Set(db.pagar.map((c) => c.categoria?.trim()).filter(Boolean) as string[]))
    .sort((a, b) => a.localeCompare(b))
    .map((c) => ({ value: c, label: c })),
]

const formasRecebidas = (db: DB) => [
  { value: "todas", label: "Todas as formas" },
  ...Array.from(new Set(db.receber.map((c) => c.formaPagamento?.trim()).filter(Boolean) as string[]))
    .sort((a, b) => a.localeCompare(b))
    .map((c) => ({ value: c, label: c })),
]

export const relFinanceiros: ReportDef[] = [
  {
    id: "fin-rec-previstos",
    grupo: "financeiros",
    titulo: "Recebimentos previstos",
    descricao: "Parcelas em aberto com vencimento no período, indicando as que já venceram.",
    periodo: "Vencimento",
    run(db, f) {
      const l = lk(db)
      const hoje = todayISO()
      const rows: Row[] = db.receber
        .filter((c) => !c.pagoEm && inPeriod(c.vencimento, f))
        .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
        .map((c) => ({
          vencimento: c.vencimento,
          nome: l.pacNome(c.pacienteId),
          fone: fone(l.pac.get(c.pacienteId ?? "")),
          descricao: c.descricao,
          situacao: c.vencimento < hoje ? "Vencida" : "Em aberto",
          valor: c.valor,
        }))
      return {
        columns: [
          { key: "vencimento", label: "Vencimento", type: "date" },
          { key: "nome", label: "Paciente" },
          { key: "fone", label: "Telefone" },
          { key: "descricao", label: "Descrição" },
          { key: "situacao", label: "Situação" },
          { key: "valor", label: "Valor", type: "money", total: true },
        ],
        rows,
      }
    },
  },
  {
    id: "fin-rec-realizados",
    grupo: "financeiros",
    titulo: "Recebimentos realizados",
    descricao: "Valores efetivamente recebidos no período, com forma de pagamento.",
    periodo: "Pagamento",
    opcoes: { label: "Forma de pagamento", options: formasRecebidas, padrao: "todas" },
    run(db, f) {
      const l = lk(db)
      const lista = db.receber
        .filter((c) => c.pagoEm && inPeriod(c.pagoEm, f))
        .filter((c) => f.opcao === "todas" || !f.opcao || c.formaPagamento === f.opcao)
        .sort((a, b) => a.pagoEm!.localeCompare(b.pagoEm!))
      const rows: Row[] = lista.map((c) => ({
        pagoEm: c.pagoEm,
        nome: l.pacNome(c.pacienteId),
        descricao: c.descricao,
        forma: c.formaPagamento ?? "",
        vencimento: c.vencimento,
        valor: c.valor,
      }))
      const g = groupBy(lista, (c) => c.formaPagamento || "Não informada")
      return {
        columns: [
          { key: "pagoEm", label: "Pagamento", type: "date" },
          { key: "nome", label: "Paciente" },
          { key: "descricao", label: "Descrição" },
          { key: "forma", label: "Forma" },
          { key: "vencimento", label: "Vencimento", type: "date" },
          { key: "valor", label: "Valor", type: "money", total: true },
        ],
        rows,
        chart: { type: "donut", money: true, title: "Por forma de pagamento", data: [...g.entries()].map(([k, cs]) => ({ label: k, value: sum(cs, (c) => c.valor) })) },
      }
    },
  },
  {
    id: "fin-inadimplentes",
    grupo: "financeiros",
    titulo: "Inadimplentes",
    descricao: "Parcelas vencidas e não pagas, uma por linha, com dias de atraso e contato do paciente.",
    periodo: "Vencimento",
    periodoPadrao: "tudo",
    run(db, f) {
      const l = lk(db)
      const hoje = todayISO()
      const rows: Row[] = db.receber
        .filter((c) => !c.pagoEm && c.vencimento < hoje && inPeriod(c.vencimento, f))
        .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
        .map((c) => {
          const p = l.pac.get(c.pacienteId ?? "")
          return {
            vencimento: c.vencimento,
            atraso: diasEntre(c.vencimento, hoje),
            nome: l.pacNome(c.pacienteId),
            fone: fone(p),
            email: p?.email ?? "",
            descricao: c.descricao,
            valor: c.valor,
          }
        })
      return {
        columns: [
          { key: "vencimento", label: "Vencimento", type: "date" },
          { key: "atraso", label: "Dias em atraso", type: "number" },
          { key: "nome", label: "Paciente" },
          { key: "fone", label: "Telefone" },
          { key: "email", label: "E-mail" },
          { key: "descricao", label: "Descrição" },
          { key: "valor", label: "Valor", type: "money", total: true },
        ],
        rows,
      }
    },
  },
  {
    id: "fin-desp-previstas",
    grupo: "financeiros",
    titulo: "Despesas previstas",
    descricao: "Contas a pagar em aberto com vencimento no período.",
    periodo: "Vencimento",
    opcoes: { label: "Categoria", options: categoriasPagar, padrao: "todas" },
    run(db, f) {
      const hoje = todayISO()
      const rows: Row[] = db.pagar
        .filter((c) => !c.pagoEm && inPeriod(c.vencimento, f))
        .filter((c) => f.opcao === "todas" || !f.opcao || c.categoria === f.opcao)
        .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
        .map((c) => ({
          vencimento: c.vencimento,
          fornecedor: c.fornecedor,
          categoria: c.categoria,
          descricao: c.descricao,
          situacao: c.vencimento < hoje ? "Vencida" : "Em aberto",
          valor: c.valor,
        }))
      return {
        columns: [
          { key: "vencimento", label: "Vencimento", type: "date" },
          { key: "fornecedor", label: "Fornecedor" },
          { key: "categoria", label: "Categoria" },
          { key: "descricao", label: "Descrição" },
          { key: "situacao", label: "Situação" },
          { key: "valor", label: "Valor", type: "money", total: true },
        ],
        rows,
      }
    },
  },
  {
    id: "fin-desp-realizadas",
    grupo: "financeiros",
    titulo: "Despesas realizadas",
    descricao: "Contas pagas no período, com categoria e forma de pagamento.",
    periodo: "Pagamento",
    opcoes: { label: "Categoria", options: categoriasPagar, padrao: "todas" },
    run(db, f) {
      const lista = db.pagar
        .filter((c) => c.pagoEm && inPeriod(c.pagoEm, f))
        .filter((c) => f.opcao === "todas" || !f.opcao || c.categoria === f.opcao)
        .sort((a, b) => a.pagoEm!.localeCompare(b.pagoEm!))
      const rows: Row[] = lista.map((c) => ({
        pagoEm: c.pagoEm,
        fornecedor: c.fornecedor,
        categoria: c.categoria,
        descricao: c.descricao,
        forma: c.formaPagamento ?? "",
        valor: c.valor,
      }))
      const g = groupBy(lista, (c) => c.categoria || "Sem categoria")
      return {
        columns: [
          { key: "pagoEm", label: "Pagamento", type: "date" },
          { key: "fornecedor", label: "Fornecedor" },
          { key: "categoria", label: "Categoria" },
          { key: "descricao", label: "Descrição" },
          { key: "forma", label: "Forma" },
          { key: "valor", label: "Valor", type: "money", total: true },
        ],
        rows,
        chart: { type: "hbar", money: true, title: "Por categoria", data: [...g.entries()].map(([k, cs]) => ({ label: k, value: sum(cs, (c) => c.valor) })) },
      }
    },
  },
  {
    id: "fin-mov-diaria",
    grupo: "financeiros",
    titulo: "Movimentação diária de caixa",
    descricao: "Entradas, saídas e saldo de cada dia do período, partindo do saldo anterior.",
    periodo: "Data",
    run(db, f) {
      const dias = new Map<string, { e: number; s: number }>()
      const add = (d: string, k: "e" | "s", v: number) => {
        const x = dias.get(d) ?? { e: 0, s: 0 }
        x[k] += v
        dias.set(d, x)
      }
      let anterior = 0
      for (const c of db.receber) {
        if (!c.pagoEm) continue
        if (f.de && c.pagoEm < f.de) anterior += c.valor
        else if (inPeriod(c.pagoEm, f)) add(c.pagoEm, "e", c.valor)
      }
      for (const c of db.pagar) {
        if (!c.pagoEm) continue
        if (f.de && c.pagoEm < f.de) anterior -= c.valor
        else if (inPeriod(c.pagoEm, f)) add(c.pagoEm, "s", c.valor)
      }
      let acc = anterior
      const ordenado = [...dias.entries()].sort((a, b) => a[0].localeCompare(b[0]))
      const rows: Row[] = ordenado.map(([data, v]) => {
        acc += v.e - v.s
        return { data, entradas: v.e, saidas: v.s, saldo: v.e - v.s, acumulado: acc }
      })
      return {
        columns: [
          { key: "data", label: "Data", type: "date" },
          { key: "entradas", label: "Entradas", type: "money", total: true },
          { key: "saidas", label: "Saídas", type: "money", total: true },
          { key: "saldo", label: "Saldo do dia", type: "money", total: true },
          { key: "acumulado", label: "Saldo acumulado", type: "money" },
        ],
        rows,
        note: f.de ? `Saldo anterior a ${dateBR(f.de)}: ${anterior.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}. Saldo final: ${acc.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.` : undefined,
        chart: {
          type: "bar",
          money: true,
          title: "Entradas × saídas por dia",
          labels: ordenado.map(([d]) => dateBR(d).slice(0, 5)),
          series: [
            { name: "Entradas", values: ordenado.map(([, v]) => v.e), color: "var(--primary)" },
            { name: "Saídas", values: ordenado.map(([, v]) => v.s), color: "var(--destructive)" },
          ],
        },
      }
    },
  },
  {
    id: "fin-carne-leao",
    grupo: "financeiros",
    titulo: "Livro-caixa (carnê-leão)",
    descricao: "Receitas e despesas dedutíveis do período, somente das categorias marcadas como tributáveis no plano de contas.",
    periodo: "Data",
    prestador: false,
    run(db, f) {
      const l = lk(db)
      const tribut = (tipo: "receita" | "despesa") =>
        new Set(db.planoContas.filter((p) => p.tipo === tipo && p.tributavel).map((p) => norm(p.nome)))
      const recTrib = tribut("receita")
      const despTrib = tribut("despesa")
      type Lanc = { data: string; historico: string; cpf: string; categoria: string; receita: number; despesa: number }
      const lanc: Lanc[] = []
      for (const c of db.receber) {
        if (!c.pagoEm || !inPeriod(c.pagoEm, f)) continue
        const cat = categoriaReceita(c)
        // Payments from patients without a category are professional income (taxable).
        if (cat !== RECEITA_PADRAO && !recTrib.has(norm(cat))) continue
        const p = l.pac.get(c.pacienteId ?? "")
        lanc.push({ data: c.pagoEm, historico: [p?.nome, c.descricao].filter(Boolean).join(" — "), cpf: p?.cpf ?? "", categoria: cat, receita: c.valor, despesa: 0 })
      }
      for (const c of db.pagar) {
        if (!c.pagoEm || !inPeriod(c.pagoEm, f) || !despTrib.has(norm(c.categoria))) continue
        lanc.push({ data: c.pagoEm, historico: [c.fornecedor, c.descricao].filter(Boolean).join(" — "), cpf: "", categoria: c.categoria, receita: 0, despesa: c.valor })
      }
      lanc.sort((a, b) => a.data.localeCompare(b.data) || b.receita - a.receita)
      const rec = sum(lanc, (x) => x.receita)
      const desp = sum(lanc, (x) => x.despesa)
      return {
        columns: [
          { key: "data", label: "Data", type: "date" },
          { key: "historico", label: "Histórico" },
          { key: "cpf", label: "CPF do pagador" },
          { key: "categoria", label: "Categoria" },
          { key: "receita", label: "Receita", type: "money", total: true },
          { key: "despesa", label: "Despesa dedutível", type: "money", total: true },
        ],
        rows: lanc as unknown as Row[],
        note: `Resultado do período (receitas − despesas dedutíveis): ${(rec - desp).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}. Recebimentos sem categoria são considerados receita tributável.`,
      }
    },
  },
  {
    id: "fin-recibos",
    grupo: "financeiros",
    titulo: "Recibos emitidos",
    descricao: "Recibos emitidos no período com número, pagador, profissional e valor.",
    periodo: "Emissão",
    prestador: true,
    run(db, f) {
      const l = lk(db)
      const rows: Row[] = db.recibos
        .filter((r) => inPeriod(r.emissao, f))
        .filter((r) => !f.prestadorId || r.prestadorId === f.prestadorId)
        .sort((a, b) => a.numero - b.numero)
        .map((r) => ({
          numero: String(r.numero),
          emissao: r.emissao,
          nome: l.pacNome(r.pacienteId),
          responsavel: r.responsavel ?? "",
          cpf: r.cpfResponsavel ?? l.pac.get(r.pacienteId ?? "")?.cpf ?? "",
          prestador: l.prestNome(r.prestadorId),
          referente: r.referente,
          valor: r.valor,
        }))
      return {
        columns: [
          { key: "numero", label: "Nº" },
          { key: "emissao", label: "Emissão", type: "date" },
          { key: "nome", label: "Paciente" },
          { key: "responsavel", label: "Responsável" },
          { key: "cpf", label: "CPF" },
          { key: "prestador", label: "Profissional" },
          { key: "referente", label: "Referente a" },
          { key: "valor", label: "Valor", type: "money", total: true },
        ],
        rows,
      }
    },
  },
  {
    id: "fin-protese",
    grupo: "financeiros",
    titulo: "Serviços de prótese",
    descricao: "Trabalhos enviados ao laboratório no período, com situação, prazos e custo.",
    periodo: "Criação",
    prestador: true,
    opcoes: {
      label: "Situação",
      options: () => [
        { value: "todas", label: "Todas" },
        ...(Object.keys(SITUACAO_PROTESE) as SituacaoProtetico[]).map((s) => ({ value: s, label: SITUACAO_PROTESE[s] })),
      ],
      padrao: "todas",
    },
    run(db, f) {
      const l = lk(db)
      const rows: Row[] = db.proteticos
        .filter((s) => inPeriod(s.criacao, f))
        .filter((s) => !f.prestadorId || s.prestadorId === f.prestadorId)
        .filter((s) => f.opcao === "todas" || !f.opcao || s.situacao === f.opcao)
        .sort((a, b) => a.criacao.localeCompare(b.criacao))
        .map((s) => ({
          criacao: s.criacao,
          nome: l.pacNome(s.pacienteId),
          servico: s.servico,
          laboratorio: l.fornNome(s.fornecedorId),
          prestador: l.prestNome(s.prestadorId),
          situacao: SITUACAO_PROTESE[s.situacao] ?? s.situacao,
          envio: s.envio ?? "",
          previsao: s.previsao ?? "",
          entrega: s.entrega ?? "",
          valor: s.valor,
        }))
      return {
        columns: [
          { key: "criacao", label: "Criação", type: "date" },
          { key: "nome", label: "Paciente" },
          { key: "servico", label: "Serviço" },
          { key: "laboratorio", label: "Laboratório" },
          { key: "prestador", label: "Profissional" },
          { key: "situacao", label: "Situação" },
          { key: "envio", label: "Envio", type: "date" },
          { key: "previsao", label: "Previsão", type: "date" },
          { key: "entrega", label: "Entrega", type: "date" },
          { key: "valor", label: "Valor", type: "money", total: true },
        ],
        rows,
      }
    },
  },
]
