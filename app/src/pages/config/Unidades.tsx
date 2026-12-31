import { Building } from "lucide-react"
import { PageHeader } from "@/components/common"
import { remove, uid, upsert, useDB, type Unidade } from "@/lib/db"
import { formatFone } from "@/pages/paciente/util"
import { CrudTabela, type ColunaCrud } from "./CrudTabela"

const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
]

const COLUNAS: ColunaCrud<Unidade>[] = [
  { key: "nome", label: "Nome", required: true, full: true, className: "font-semibold" },
  { key: "endereco", label: "Endereço", full: true, hideOnMobile: true, placeholder: "Rua, número, complemento" },
  { key: "bairro", label: "Bairro", hideOnMobile: true },
  { key: "cidade", label: "Cidade" },
  { key: "uf", label: "UF", type: "select", optional: true, options: UFS.map((u) => ({ value: u, label: u })) },
  { key: "telefone", label: "Telefone", hideOnMobile: true, placeholder: "(00) 0000-0000", className: "whitespace-nowrap" },
]

export default function Unidades() {
  const db = useDB()
  const rows = [...db.unidades].sort((a, b) => a.nome.localeCompare(b.nome))
  const usos = (id: string) =>
    db.agendas.filter((a) => a.unidadeId === id).length +
    db.convenios.filter((c) => c.unidadeId === id).length +
    db.tratamentos.filter((t) => t.unidadeId === id).length

  return (
    <div>
      <PageHeader title="Unidades" subtitle={`${db.unidades.length} unidade(s) de atendimento`} icon={<Building />} />
      <div className="page-body">
        <CrudTabela<Unidade>
          columns={COLUNAS}
          rows={rows}
          item="unidade"
          novo={() => ({ id: uid(), nome: "", cidade: db.conta.cidade })}
          searchPlaceholder="Buscar por nome, cidade, bairro…"
          emptyText="Nenhuma unidade cadastrada."
          deleteWhat={(r) => `a unidade "${r.nome}"`}
          onSave={(r) => upsert("unidades", { ...r, telefone: r.telefone ? formatFone(r.telefone) : undefined })}
          onDelete={(r) => {
            const n = usos(r.id)
            if (n > 0) return `A unidade "${r.nome}" está em uso em ${n} registro(s) (agendas, convênios ou tratamentos).`
            remove("unidades", r.id)
          }}
        />
      </div>
    </div>
  )
}
