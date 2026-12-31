import { CalendarClock } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/common"
import { remove, uid, upsert, useDB, type AgendaConfig } from "@/lib/db"
import { toMinutes } from "@/lib/format"
import { CrudTabela, type ColunaCrud } from "./CrudTabela"

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]

export default function Agendas() {
  const db = useDB()
  const nomePrestador = (id: string) => {
    const p = db.prestadores.find((x) => x.id === id)
    return p ? p.apelido || p.nome : "—"
  }
  const prestadores = db.prestadores
    .filter((p) => p.ativo || db.agendas.some((a) => a.prestadorId === p.id))
    .map((p) => ({ value: p.id, label: p.apelido || p.nome }))
  const unidades = db.unidades.map((u) => ({ value: u.id, label: u.nome }))
  const rows = [...db.agendas].sort(
    (a, b) => nomePrestador(a.prestadorId).localeCompare(nomePrestador(b.prestadorId)) || a.inicio.localeCompare(b.inicio),
  )

  const columns: ColunaCrud<AgendaConfig>[] = [
    {
      key: "id",
      label: "ID",
      hideInForm: true,
      hideOnMobile: true,
      render: (a) => <span className="font-mono text-[11px] text-muted-foreground">{a.id.slice(0, 6)}</span>,
    },
    {
      key: "prestadorId",
      label: "Prestador",
      type: "select",
      options: prestadores,
      required: true,
      className: "font-bold",
      render: (a) => (
        <span className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: db.prestadores.find((p) => p.id === a.prestadorId)?.cor }} />
          {nomePrestador(a.prestadorId)}
        </span>
      ),
    },
    { key: "unidadeId", label: "Unidade", type: "select", options: unidades, optional: true, hideInTable: true },
    { key: "inicio", label: "Início", type: "time", required: true },
    { key: "fim", label: "Término", type: "time", required: true },
    { key: "duracao", label: "Duração (min)", type: "number", required: true, hideOnMobile: true },
    {
      key: "dias",
      label: "Dias",
      hideInForm: true,
      render: (a) => (
        <span className="text-[12px]">
          {[...a.dias]
            .sort()
            .map((d) => DIAS[d])
            .join(", ") || "—"}
        </span>
      ),
    },
  ]

  return (
    <div>
      <PageHeader title="Agendas" subtitle="Horários de atendimento de cada profissional" icon={<CalendarClock />} />
      <div className="p-4">
        <CrudTabela<AgendaConfig>
          columns={columns}
          rows={rows}
          item="agenda"
          novo={() => ({
            id: uid(),
            prestadorId: "",
            unidadeId: db.unidades[0]?.id,
            inicio: db.conta.horaInicio || "08:00",
            fim: db.conta.horaFim || "18:00",
            duracao: db.conta.duracaoPadrao || 30,
            dias: [1, 2, 3, 4, 5],
          })}
          searchPlaceholder="Buscar por profissional…"
          emptyText="Nenhuma agenda configurada."
          deleteWhat={(r) => `a agenda de ${nomePrestador(r.prestadorId)} (${r.inicio}–${r.fim})`}
          validate={(r) => {
            if (toMinutes(r.fim) <= toMinutes(r.inicio)) return "O término deve ser depois do início."
            if (!Number.isInteger(r.duracao) || r.duracao < 5 || r.duracao > 480) return "A duração deve ser um número inteiro entre 5 e 480 minutos."
            if (r.dias.length === 0) return "Marque pelo menos um dia da semana."
          }}
          onSave={(r) => upsert("agendas", { ...r, unidadeId: r.unidadeId || undefined, dias: [...r.dias].sort() })}
          onDelete={(r) => remove("agendas", r.id)}
          extraForm={(r, set) => (
            <fieldset className="flex min-w-0 flex-col gap-1">
              <legend className="mb-1 text-[12px] font-bold text-label">Dias da semana *</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {DIAS.map((nome, d) => (
                  <Label key={d} className="flex items-center gap-1.5 text-[13px] font-normal">
                    <Checkbox
                      checked={r.dias.includes(d)}
                      onCheckedChange={(c) =>
                        set((x) => ({ ...x, dias: c ? Array.from(new Set([...x.dias, d])) : x.dias.filter((y) => y !== d) }))
                      }
                    />
                    {nome}
                  </Label>
                ))}
              </div>
            </fieldset>
          )}
        />
      </div>
    </div>
  )
}
