import { TextCursorInput } from "lucide-react"
import { PageHeader } from "@/components/common"
import { remove, uid, upsert, useDB, type CampoLivre } from "@/lib/db"
import { BotoesOrdem, CrudTabela, moverOrdem, proximaOrdem, type ColunaCrud } from "./CrudTabela"

const COLUNAS: ColunaCrud<CampoLivre>[] = [
  { key: "ordem", label: "Ordem", type: "number", required: true, className: "w-14" },
  { key: "nome", label: "Nome", required: true, className: "font-semibold", placeholder: "Ex.: Profissão" },
  { key: "dica", label: "Dica", full: true, hideOnMobile: true, className: "text-muted-foreground", placeholder: "Texto de ajuda exibido dentro do campo" },
]

export default function CamposLivres() {
  const db = useDB()
  const rows = [...db.camposLivres].sort((a, b) => a.ordem - b.ordem)

  return (
    <div>
      <PageHeader title="Campos livres" subtitle="Campos extras no cadastro de pacientes" icon={<TextCursorInput />} />
      <div className="flex flex-col gap-4 page-body">
        <p className="text-sm text-muted-foreground">
          Cada campo aparece no formulário do paciente, em “Informações adicionais”. Excluir um campo não apaga o que já foi preenchido.
        </p>
        <CrudTabela<CampoLivre>
          columns={COLUNAS}
          rows={rows}
          item="campo livre"
          novo={() => ({ id: uid(), ordem: proximaOrdem(rows), nome: "" })}
          searchPlaceholder="Buscar campos…"
          emptyText="Nenhum campo livre cadastrado."
          deleteWhat={(r) => `o campo "${r.nome}"`}
          validate={(r) => (r.ordem < 1 || !Number.isInteger(r.ordem) ? "A ordem deve ser um inteiro maior que zero." : undefined)}
          onSave={(r) => upsert("camposLivres", r)}
          onDelete={(r) => remove("camposLivres", r.id)}
          rowActions={(_r, i, filtrado) => (
            <BotoesOrdem index={i} total={rows.length} disabled={filtrado} onMove={(d) => moverOrdem("camposLivres", rows, i, d)} />
          )}
        />
      </div>
    </div>
  )
}
