import { Landmark, TrendingDown, TrendingUp } from "lucide-react"
import { PageHeader } from "@/components/common"
import { remove, uid, upsert, useDB, type CategoriaFinanceira } from "@/lib/db"
import { CrudTabela, type ColunaCrud } from "./CrudTabela"

const TIPOS = [
  { value: "receita", label: "Receita" },
  { value: "despesa", label: "Despesa" },
]

export default function PlanoContas() {
  const db = useDB()
  return (
    <div>
      <PageHeader title="Plano de contas" subtitle="Categorias de receitas e despesas usadas no financeiro" icon={<Landmark />} />
      <div className="flex flex-col gap-6 page-body">
        <Secao tipo="receita" lista={db.planoContas} />
        <Secao tipo="despesa" lista={db.planoContas} />
      </div>
    </div>
  )
}

function Secao({ tipo, lista }: { tipo: CategoriaFinanceira["tipo"]; lista: CategoriaFinanceira[] }) {
  const rows = lista
    .filter((c) => c.tipo === tipo)
    .sort((a, b) => a.grupo.localeCompare(b.grupo) || a.nome.localeCompare(b.nome))
  const grupos = Array.from(new Set(lista.filter((c) => c.tipo === tipo).map((c) => c.grupo).filter(Boolean))).sort()

  const columns: ColunaCrud<CategoriaFinanceira>[] = [
    { key: "tipo", label: "Tipo", type: "select", options: TIPOS, required: true, hideInTable: true },
    { key: "grupo", label: "Grupo/categoria", required: true, suggestions: grupos, hideOnMobile: true, className: "text-muted-foreground" },
    { key: "nome", label: "Descrição", required: true, className: "font-semibold" },
    { key: "tributavel", label: "Tributável", type: "checkbox" },
    { key: "carneLeao", label: "Carnê-leão", type: "checkbox" },
    { key: "codigo", label: "Código interno", hideOnMobile: true, maxLength: 30 },
  ]

  const Icone = tipo === "receita" ? TrendingUp : TrendingDown
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Icone className={tipo === "receita" ? "size-4 text-success" : "size-4 text-destructive"} />
        {tipo === "receita" ? "Receitas" : "Despesas"}
        <span className="text-sm font-normal text-muted-foreground">({rows.length})</span>
      </h2>
      <CrudTabela<CategoriaFinanceira>
        columns={columns}
        rows={rows}
        groupBy={(r) => r.grupo}
        item={tipo === "receita" ? "categoria de receita" : "categoria de despesa"}
        novo={() => ({ id: uid(), tipo, grupo: grupos[0] ?? "", nome: "", tributavel: false, carneLeao: false })}
        searchPlaceholder={tipo === "receita" ? "Buscar receitas…" : "Buscar despesas…"}
        emptyText={tipo === "receita" ? "Nenhuma categoria de receita." : "Nenhuma categoria de despesa."}
        deleteWhat={(r) => `a categoria "${r.nome}"`}
        validate={(r) =>
          lista.some(
            (x) => x.id !== r.id && x.tipo === r.tipo && x.grupo.trim().toLowerCase() === r.grupo.trim().toLowerCase() && x.nome.trim().toLowerCase() === r.nome.trim().toLowerCase(),
          )
            ? "Já existe esta categoria neste grupo."
            : undefined
        }
        onSave={(r) => upsert("planoContas", r)}
        onDelete={(r) => remove("planoContas", r.id)}
      />
    </section>
  )
}
