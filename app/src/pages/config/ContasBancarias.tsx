import { Landmark } from "lucide-react"
import { PageHeader } from "@/components/common"
import { remove, uid, upsert, useDB, type ContaBancaria } from "@/lib/db"
import { money } from "@/lib/format"
import { CrudTabela, type ColunaCrud } from "./CrudTabela"

export default function ContasBancarias() {
  const db = useDB()
  const rows = [...db.contasBancarias].sort((a, b) => a.nome.localeCompare(b.nome))
  const prestadores = db.prestadores.map((p) => ({ value: p.id, label: p.apelido || p.nome }))
  const total = db.contasBancarias.reduce((s, c) => s + (c.saldoInicial ?? 0), 0)

  const columns: ColunaCrud<ContaBancaria>[] = [
    { key: "nome", label: "Nome", required: true, full: true, className: "font-semibold", placeholder: "Ex.: Conta movimento" },
    { key: "prestadorId", label: "Prestador", type: "select", optional: true, options: prestadores, placeholder: "Da clínica (nenhum)", hideOnMobile: true },
    { key: "banco", label: "Banco", placeholder: "Nome ou número do banco" },
    { key: "agencia", label: "Agência", hideOnMobile: true, maxLength: 12 },
    { key: "conta", label: "Conta", hideOnMobile: true, maxLength: 20 },
    { key: "saldoInicial", label: "Saldo inicial", type: "money" },
  ]

  return (
    <div>
      <PageHeader
        title="Contas bancárias"
        subtitle={`${db.contasBancarias.length} conta(s) · saldo inicial total ${money(total)}`}
        icon={<Landmark />}
      />
      <div className="page-body">
        <CrudTabela<ContaBancaria>
          columns={columns}
          rows={rows}
          item="conta bancária"
          novo={() => ({ id: uid(), nome: "", saldoInicial: 0 })}
          searchPlaceholder="Buscar por nome, banco, prestador…"
          emptyText="Nenhuma conta bancária cadastrada."
          deleteWhat={(r) => `a conta "${r.nome}"`}
          onSave={(r) => upsert("contasBancarias", { ...r, prestadorId: r.prestadorId || undefined })}
          onDelete={(r) => remove("contasBancarias", r.id)}
        />
      </div>
    </div>
  )
}
