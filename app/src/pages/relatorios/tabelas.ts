import type { DB } from "@/lib/db"
import type { ReportDef, ReportResult, Row } from "./types"

function auxiliar(db: DB, tabela: string, comValor: boolean): ReportResult {
  const rows: Row[] = db.auxiliares
    .filter((a) => a.tabela === tabela)
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .map((a) => ({ codigo: a.codigo ?? "", nome: a.nome, descricao: a.descricao ?? "", valor: a.valor }))
  return {
    columns: [
      { key: "codigo", label: "Código" },
      { key: "nome", label: "Nome" },
      { key: "descricao", label: "Descrição" },
      ...(comValor ? [{ key: "valor", label: "Valor", type: "money" as const }] : []),
    ],
    rows,
  }
}

export const relTabelas: ReportDef[] = [
  {
    id: "tab-procedimentos",
    grupo: "tabelas",
    titulo: "Tabela de procedimentos",
    descricao: "Procedimentos cadastrados com especialidade e preço particular.",
    opcoes: {
      label: "Especialidade",
      options: (db) => [
        { value: "todas", label: "Todas" },
        ...Array.from(new Set(db.procedimentos.map((p) => p.categoria?.trim()).filter(Boolean) as string[]))
          .sort((a, b) => a.localeCompare(b))
          .map((c) => ({ value: c, label: c })),
      ],
      padrao: "todas",
    },
    run(db, f) {
      const rows: Row[] = db.procedimentos
        .filter((p) => f.opcao === "todas" || !f.opcao || p.categoria?.trim() === f.opcao)
        .sort((a, b) => (a.categoria ?? "").localeCompare(b.categoria ?? "") || a.nome.localeCompare(b.nome))
        .map((p) => ({ nome: p.nome, categoria: p.categoria ?? "", valor: p.valor }))
      return {
        columns: [
          { key: "nome", label: "Procedimento" },
          { key: "categoria", label: "Especialidade" },
          { key: "valor", label: "Valor", type: "money" },
        ],
        rows,
      }
    },
  },
  {
    id: "tab-genericos",
    grupo: "tabelas",
    titulo: "Procedimentos genéricos",
    descricao: "Lista de procedimentos genéricos cadastrada nas tabelas auxiliares.",
    run: (db) => auxiliar(db, "procedimentos-genericos", true),
  },
  {
    id: "tab-medicamentos",
    grupo: "tabelas",
    titulo: "Medicamentos",
    descricao: "Medicamentos cadastrados para uso em receitas.",
    run: (db) => auxiliar(db, "medicamentos", false),
  },
  {
    id: "tab-materiais",
    grupo: "tabelas",
    titulo: "Materiais",
    descricao: "Materiais e produtos do estoque com unidade, custo e quantidades.",
    run(db) {
      const rows: Row[] = [...db.produtos]
        .sort((a, b) => a.nome.localeCompare(b.nome))
        .map((p) => ({ nome: p.nome, unidade: p.unidade, custo: p.custo, quantidade: p.quantidade, minimo: p.minimo }))
      return {
        columns: [
          { key: "nome", label: "Material" },
          { key: "unidade", label: "Unidade" },
          { key: "custo", label: "Custo unitário", type: "money" },
          { key: "quantidade", label: "Em estoque", type: "number" },
          { key: "minimo", label: "Mínimo", type: "number" },
        ],
        rows,
      }
    },
  },
]
