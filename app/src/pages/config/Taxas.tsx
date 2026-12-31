import { Percent } from "lucide-react"
import { PageHeader } from "@/components/common"
import { remove, uid, upsert, useDB, type TaxaCobranca } from "@/lib/db"
import { money } from "@/lib/format"
import { CrudTabela, type ColunaCrud } from "./CrudTabela"

const CALCULOS = [
  { value: "percentual", label: "Percentual (%)" },
  { value: "fixo", label: "Valor fixo (R$)" },
]

export default function Taxas() {
  const db = useDB()
  const formas = db.auxiliares
    .filter((a) => a.tabela === "formas-pagamento")
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .map((a) => ({ value: a.nome, label: a.nome }))
  const rows = [...db.taxas].sort((a, b) => a.formaPagamento.localeCompare(b.formaPagamento))

  const columns: ColunaCrud<TaxaCobranca>[] = [
    { key: "formaPagamento", label: "Forma de pagamento", type: "select", options: formas, required: true, full: true, className: "font-semibold" },
    { key: "calculo", label: "Cálculo", type: "select", options: CALCULOS, required: true },
    {
      key: "valor",
      label: "Valor taxa",
      type: "number",
      required: true,
      placeholder: "Ex.: 3,5",
      render: (t) =>
        t.calculo === "percentual" ? `${t.valor.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%` : money(t.valor),
    },
  ]

  return (
    <div>
      <PageHeader title="Taxas de cobrança" subtitle="Taxas descontadas por forma de pagamento (cartões, boletos…)" icon={<Percent />} />
      <div className="flex flex-col gap-4 page-body">
        <p className="text-sm text-muted-foreground">
          As formas de pagamento vêm de Tabelas auxiliares → Formas de pagamento.
        </p>
        <CrudTabela<TaxaCobranca>
          columns={columns}
          rows={rows}
          item="taxa"
          novo={() => ({ id: uid(), formaPagamento: "", calculo: "percentual", valor: 0 })}
          searchPlaceholder="Buscar por forma de pagamento…"
          emptyText="Nenhuma taxa cadastrada."
          deleteWhat={(r) => `a taxa de "${r.formaPagamento}"`}
          validate={(r) => {
            if (r.valor < 0) return "O valor da taxa não pode ser negativo."
            if (r.calculo === "percentual" && r.valor > 100) return "O percentual deve ficar entre 0 e 100."
            if (db.taxas.some((x) => x.id !== r.id && x.formaPagamento === r.formaPagamento))
              return "Já existe uma taxa para esta forma de pagamento."
          }}
          onSave={(r) => upsert("taxas", r)}
          onDelete={(r) => remove("taxas", r.id)}
        />
      </div>
    </div>
  )
}
