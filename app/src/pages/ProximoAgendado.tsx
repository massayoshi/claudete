import * as React from "react"
import { CalendarClock, CalendarDays, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { EmptyState, StatusPill } from "@/components/common"
import { nomesCurtos } from "@/pages/paciente/util"
import { STATUS_AGENDA, nomeNaAgenda } from "@/lib/agenda"
import { todayISO, useDB } from "@/lib/db"
import { dateBR, fromMinutes, toMinutes, weekdayBR } from "@/lib/format"
import { navigate } from "@/lib/router"
import { cn } from "@/lib/utils"

const LIMITE = 8

function quando(data: string, hoje: string, amanha: string) {
  if (data === hoje) return "Hoje"
  if (data === amanha) return "Amanhã"
  const wd = weekdayBR(data, "short").replace(".", "")
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)}, ${dateBR(data)}`
}

export function ProximoAgendadoDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const db = useDB()
  const nomeCurto = React.useMemo(() => nomesCurtos(db.pacientes), [db.pacientes])
  const hoje = todayISO()
  const amanha = todayISO(1)
  const now = new Date()
  const agora = fromMinutes(now.getHours() * 60 + now.getMinutes())

  const proximos = open
    ? db.agendamentos
        .filter((a) => a.status === "agendado" || a.status === "confirmado")
        .filter((a) => a.data > hoje || (a.data === hoje && a.hora >= agora))
        .sort((a, b) => a.data.localeCompare(b.data) || a.hora.localeCompare(b.hora))
        .slice(0, LIMITE)
    : []

  const pac = (id: string) => db.pacientes.find((p) => p.id === id)
  const prest = (id: string) => db.prestadores.find((p) => p.id === id)

  const ir = (path: string) => {
    onOpenChange(false)
    navigate(path)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <CalendarClock className="size-5 text-primary" /> Próximos agendados
          </DialogTitle>
          <DialogDescription className="text-sm">
            A partir de agora ({agora}), até {LIMITE} atendimentos agendados ou confirmados.
          </DialogDescription>
        </DialogHeader>

        {proximos.length === 0 ? (
          <EmptyState text="Nenhum atendimento futuro agendado.">
            <Button size="sm" variant="outline" onClick={() => ir("/app/agenda")}>
              <CalendarDays /> Abrir agenda
            </Button>
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-2">
            {proximos.map((a, i) => {
              const p = pac(a.pacienteId ?? "")
              const pr = prest(a.prestadorId)
              const st = STATUS_AGENDA[a.status]
              const first = i === 0
              const fim = fromMinutes(toMinutes(a.hora) + a.duracao)
              return (
                <li
                  key={a.id}
                  className={cn(
                    "flex flex-col gap-2 rounded-lg border border-l-4 bg-background p-3 sm:flex-row sm:items-center",
                    first && "border-primary bg-primary/5 ring-1 ring-primary/30",
                  )}
                  style={{ borderLeftColor: pr?.cor ?? "#ccc" }}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className="w-[88px] shrink-0">
                      <div className={cn("text-xs text-muted-foreground", first && "font-semibold text-primary")}>
                        {first ? "Próximo · " : ""}
                        {quando(a.data, hoje, amanha)}
                      </div>
                      <div className={cn("font-semibold text-foreground", first ? "text-xl" : "text-sm")}>{a.hora}</div>
                      <div className="text-xs text-muted-foreground">até {fim}</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold wrap-anywhere" title={p?.nome}>
                        {nomeNaAgenda(a, nomeCurto(a.pacienteId))}
                      </div>
                      <div className="flex items-center gap-1.5 text-sm wrap-anywhere text-muted-foreground">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: pr?.cor ?? "#ccc" }} />
                        {pr?.apelido || pr?.nome || "Profissional removido"}
                      </div>
                      <div className="mt-1">
                        <StatusPill tone={st.tone}>{st.label}</StatusPill>
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2 sm:flex-col">
                    <Button
                      size="sm"
                      variant={first ? "default" : "outline"}
                      disabled={!p}
                      onClick={() => ir("/app/pacientes/" + a.pacienteId)}
                      className="flex-1 sm:flex-none"
                    >
                      <UserRound /> Paciente
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => ir("/app/agenda?data=" + a.data)} className="flex-1 sm:flex-none">
                      <CalendarDays /> Agenda
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        <DialogFooter>
          <DialogClose render={<Button variant="outline">Fechar</Button>} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
