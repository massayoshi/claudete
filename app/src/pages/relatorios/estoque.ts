import type { DB } from "@/lib/db"
import { inPeriod, sum } from "./helpers"
import type { Filtros, ReportDef, ReportResult, Row } from "./types"

function movimentos(db: DB, f: Filtros, tipo: "entrada" | "saida"): ReportResult {
  const prod = new Map(db.produtos.map((p) => [p.id, p]))
  const lista = db.movimentos
    .filter((m) => m.tipo === tipo && inPeriod(m.data, f))
    .filter((m) => f.opcao === "todos" || !f.opcao || m.produtoId === f.opcao)
    .sort((a, b) => a.data.localeCompare(b.data))
  const rows: Row[] = lista.map((m) => {
    const p = prod.get(m.produtoId)
    return {
      data: m.data,
      produto: p?.nome ?? "Produto removido",
      quantidade: m.quantidade,
      unidade: p?.unidade ?? "",
      custo: p?.custo ?? 0,
      valor: (p?.custo ?? 0) * m.quantidade,
      obs: m.obs ?? "",
    }
  })
  return {
    columns: [
      { key: "data", label: "Data", type: "date" },
      { key: "produto", label: "Produto" },
      { key: "quantidade", label: "Quantidade", type: "number", total: true },
      { key: "unidade", label: "Unidade" },
      { key: "custo", label: "Custo unitário", type: "money" },
      { key: "valor", label: "Valor estimado", type: "money", total: true },
      { key: "obs", label: "Observação" },
    ],
    rows,
    note: "Valores estimados pelo custo atual de cada produto.",
  }
}

const produtosOpcoes = (db: DB) => [
  { value: "todos", label: "Todos os produtos" },
  ...[...db.produtos].sort((a, b) => a.nome.localeCompare(b.nome)).map((p) => ({ value: p.id, label: p.nome })),
]

export const relEstoque: ReportDef[] = [
  {
    id: "est-posicao",
    grupo: "estoque",
    titulo: "Posição de estoque",
    descricao: "Quantidade atual de cada produto e o valor total em estoque pelo custo.",
    run(db) {
      const rows: Row[] = [...db.produtos]
        .sort((a, b) => a.nome.localeCompare(b.nome))
        .map((p) => ({
          produto: p.nome,
          unidade: p.unidade,
          quantidade: p.quantidade,
          minimo: p.minimo,
          custo: p.custo,
          valor: p.custo * p.quantidade,
          situacao: p.quantidade <= p.minimo ? "Abaixo do mínimo" : "OK",
        }))
      return {
        columns: [
          { key: "produto", label: "Produto" },
          { key: "unidade", label: "Unidade" },
          { key: "quantidade", label: "Quantidade", type: "number", total: true },
          { key: "minimo", label: "Mínimo", type: "number" },
          { key: "custo", label: "Custo unitário", type: "money" },
          { key: "valor", label: "Valor em estoque", type: "money", total: true },
          { key: "situacao", label: "Situação" },
        ],
        rows,
      }
    },
  },
  {
    id: "est-minimo",
    grupo: "estoque",
    titulo: "Itens em estoque mínimo",
    descricao: "Produtos no estoque mínimo ou abaixo dele, com a quantidade sugerida para repor.",
    run(db) {
      const lista = db.produtos.filter((p) => p.quantidade <= p.minimo).sort((a, b) => a.nome.localeCompare(b.nome))
      const rows: Row[] = lista.map((p) => {
        const repor = Math.max(1, p.minimo * 2 - p.quantidade)
        return {
          produto: p.nome,
          unidade: p.unidade,
          quantidade: p.quantidade,
          minimo: p.minimo,
          repor,
          custo: p.custo,
          valor: repor * p.custo,
        }
      })
      return {
        columns: [
          { key: "produto", label: "Produto" },
          { key: "unidade", label: "Unidade" },
          { key: "quantidade", label: "Em estoque", type: "number" },
          { key: "minimo", label: "Mínimo", type: "number" },
          { key: "repor", label: "Sugestão de compra", type: "number", total: true },
          { key: "custo", label: "Custo unitário", type: "money" },
          { key: "valor", label: "Custo da reposição", type: "money", total: true },
        ],
        rows,
        note: `Sugestão de compra = o dobro do mínimo menos o estoque atual. Total estimado: ${sum(rows, (r) => Number(r.valor)).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`,
      }
    },
  },
  {
    id: "est-entradas",
    grupo: "estoque",
    titulo: "Entradas de estoque",
    descricao: "Compras e demais entradas de material registradas no período.",
    periodo: "Data",
    opcoes: { label: "Produto", options: produtosOpcoes, padrao: "todos" },
    run: (db, f) => movimentos(db, f, "entrada"),
  },
  {
    id: "est-saidas",
    grupo: "estoque",
    titulo: "Saídas de estoque",
    descricao: "Consumo e baixas de material registrados no período.",
    periodo: "Data",
    opcoes: { label: "Produto", options: produtosOpcoes, padrao: "todos" },
    run: (db, f) => movimentos(db, f, "saida"),
  },
]
