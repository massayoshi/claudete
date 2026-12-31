import type { StatusAgenda, Agendamento } from "./db"
import { toMinutes } from "./format"

export const STATUS_AGENDA: Record<StatusAgenda, { label: string; tone: "ok" | "warn" | "bad" | "info" | "muted"; color: string }> = {
  agendado: { label: "Agendado", tone: "info", color: "#21aaad" },
  confirmado: { label: "Confirmado", tone: "ok", color: "#27ae60" },
  atendido: { label: "Atendido", tone: "muted", color: "#818181" },
  faltou: { label: "Faltou", tone: "bad", color: "#c0392b" },
  desmarcado: { label: "Desmarcado", tone: "warn", color: "#e6a100" },
}

/** Name to show for an appointment; the ones created in Google Calendar may have no patient yet. */
export function nomeNaAgenda(a: Pick<Agendamento, "pacienteId" | "observacao">, nome: string | undefined): string {
  if (a.pacienteId) return nome ?? "Paciente removido"
  return a.observacao ? `Paciente a definir (${a.observacao})` : "Paciente a definir"
}

/** True when two appointments of the same provider overlap in time on the same day. */
export function conflita(a: Pick<Agendamento, "id" | "data" | "hora" | "duracao" | "prestadorId">, outros: Agendamento[]): Agendamento | undefined {
  const ini = toMinutes(a.hora)
  const fim = ini + a.duracao
  return outros.find(
    (o) =>
      o.id !== a.id &&
      o.data === a.data &&
      o.prestadorId === a.prestadorId &&
      o.status !== "desmarcado" &&
      toMinutes(o.hora) < fim &&
      toMinutes(o.hora) + o.duracao > ini,
  )
}
