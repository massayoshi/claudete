import { toast } from "sonner"
import { ClipboardList, Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader, StatusPill } from "@/components/common"
import { registrarAuditoria, remove, uid, updateDB, upsert, useDB, type PerguntaAnamnese } from "@/lib/db"
import { PERGUNTAS_ANAMNESE } from "@/pages/paciente/util"
import { BotoesOrdem, CrudTabela, moverOrdem, proximaOrdem, type ColunaCrud } from "./CrudTabela"

/** Copies the built-in questions, keeping their ids so answers already saved still match. */
function carregarPerguntasPadrao() {
  const lista: PerguntaAnamnese[] = PERGUNTAS_ANAMNESE.map((p, i) => ({
    id: p.id,
    ordem: i + 1,
    pergunta: p.texto,
    alerta: !!p.alerta,
    soFeminino: p.soFeminino || undefined,
  }))
  updateDB((db) => ({ ...db, perguntasAnamnese: lista }))
  registrarAuditoria("Questionário de anamnese", "Carregou as perguntas padrão")
  toast.success(`${lista.length} perguntas carregadas.`)
}

const COLUNAS: ColunaCrud<PerguntaAnamnese>[] = [
  { key: "ordem", label: "Nº", type: "number", required: true, className: "w-12" },
  { key: "pergunta", label: "Pergunta", required: true, full: true, className: "font-semibold" },
  {
    key: "alerta",
    label: "Alerta",
    type: "checkbox",
    full: true,
    render: (p) => (p.alerta ? <StatusPill tone="bad">Alerta</StatusPill> : <span className="text-muted-foreground">—</span>),
  },
  {
    key: "soFeminino",
    label: "Só mulheres",
    type: "checkbox",
    full: true,
    hideOnMobile: true,
    render: (p) => (p.soFeminino ? "Sim" : <span className="text-muted-foreground">—</span>),
  },
]

export default function Questionario() {
  const db = useDB()
  const rows = [...db.perguntasAnamnese].sort((a, b) => a.ordem - b.ordem)

  return (
    <div>
      <PageHeader title="Questionários de anamnese" subtitle="Perguntas do questionário de saúde dos pacientes" icon={<ClipboardList />} />
      <div className="flex flex-col gap-4 page-body">
        <p className="text-sm text-muted-foreground">
          {rows.length === 0
            ? "Nenhuma pergunta personalizada: a anamnese usa o questionário padrão do sistema. Carregue-o abaixo para editar."
            : "Perguntas marcadas com alerta destacam o paciente quando respondidas com “Sim”. Excluir uma pergunta não apaga as respostas já salvas."}
        </p>
        <CrudTabela<PerguntaAnamnese>
          columns={COLUNAS}
          rows={rows}
          item="pergunta"
          novo={() => ({ id: uid(), ordem: proximaOrdem(rows), pergunta: "", alerta: false })}
          searchPlaceholder="Buscar perguntas…"
          emptyText="O questionário usa as perguntas padrão do sistema."
          emptyExtra={
            <Button size="sm" variant="outline" onClick={carregarPerguntasPadrao}>
              <Download /> Carregar perguntas padrão
            </Button>
          }
          deleteWhat={(r) => `a pergunta "${r.pergunta}"`}
          validate={(r) => (r.ordem < 1 || !Number.isInteger(r.ordem) ? "O número deve ser um inteiro maior que zero." : undefined)}
          onSave={(r) => upsert("perguntasAnamnese", { ...r, soFeminino: r.soFeminino || undefined })}
          onDelete={(r) => remove("perguntasAnamnese", r.id)}
          rowActions={(_r, i, filtrado) => (
            <BotoesOrdem index={i} total={rows.length} disabled={filtrado} onMove={(d) => moverOrdem("perguntasAnamnese", rows, i, d)} />
          )}
        />
      </div>
    </div>
  )
}
