import * as React from "react"
import { CalendarClock, Save, UserRound } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { EmptyState, Field, PageHeader, PrestadorSelect, SimpleSelect } from "@/components/common"
import { updateDB, useDB, type Conta, type Usuario } from "@/lib/db"
import { useSession } from "@/lib/auth"
import { backend } from "@/lib/api"
import { GoogleAgendaCard } from "@/components/GoogleAgendaCard"

const DURACOES = [10, 15, 20, 30, 40, 45, 60].map((n) => ({ value: String(n), label: `${n} minutos` }))
const NENHUM = "todos" // PrestadorSelect's "allLabel" value, used here as "no linked provider"

export default function Preferencias() {
  const db = useDB()
  const session = useSession()
  const user = db.usuarios.find((u) => u.id === session?.userId)
  if (!user) {
    return (
      <div>
        <PageHeader title="Preferências" icon={<UserRound />} />
        <EmptyState text="Usuário não encontrado. Entre novamente no sistema." />
      </div>
    )
  }
  return <PreferenciasForm key={user.id} user={user} conta={db.conta} />
}

function PreferenciasForm({ user, conta }: { user: Usuario; conta: Conta }) {
  const [nome, setNome] = React.useState(user.nome)
  const [prestadorId, setPrestadorId] = React.useState(user.prestadorId ?? NENHUM)
  // With the server, the link decides whose appointments the user gets in Google Calendar.
  const podeVincular = user.admin || !backend.enabled
  const [duracao, setDuracao] = React.useState(String(conta.duracaoPadrao || 30))
  const [horaInicio, setHoraInicio] = React.useState(conta.horaInicio || "08:00")
  const [horaFim, setHoraFim] = React.useState(conta.horaFim || "18:00")
  const [prazo, setPrazo] = React.useState(String(conta.prazoRetornoDias || 180))

  const horarioInvalido = !!horaInicio && !!horaFim && horaFim <= horaInicio
  const duracaoOptions = DURACOES.some((d) => d.value === duracao)
    ? DURACOES
    : [...DURACOES, { value: duracao, label: `${duracao} minutos` }]

  function salvar(e: React.FormEvent) {
    e.preventDefault()
    const n = nome.trim()
    if (!n) return void toast.error("Informe o seu nome.")
    if (!horaInicio || !horaFim) return void toast.error("Informe o horário de início e de fim da agenda.")
    if (horarioInvalido) return void toast.error("O horário de fim deve ser depois do horário de início.")
    const pz = Math.round(Number(prazo))
    if (!Number.isFinite(pz) || pz < 1) return void toast.error("O prazo de retorno deve ser de pelo menos 1 dia.")

    updateDB((db) => ({
      ...db,
      usuarios: db.usuarios.map((u) =>
        u.id === user.id ? { ...u, nome: n, prestadorId: prestadorId && prestadorId !== NENHUM ? prestadorId : undefined } : u,
      ),
      conta: { ...db.conta, duracaoPadrao: Number(duracao) || 30, horaInicio, horaFim, prazoRetornoDias: pz },
    }))
    setNome(n)
    setPrazo(String(pz))
    toast.success("Preferências salvas.")
  }

  return (
    <form onSubmit={salvar}>
      <PageHeader title="Preferências" subtitle="Seus dados e preferências da agenda" icon={<UserRound />}>
        <Button type="submit">
          <Save /> Salvar
        </Button>
      </PageHeader>

      <div className="grid gap-4 page-body lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <UserRound className="size-4 text-primary" /> Meus dados
            </CardTitle>
            <CardDescription className="text-sm">Como você aparece no sistema.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Field label="Nome" htmlFor="pref-nome">
              <Input id="pref-nome" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" />
            </Field>
            <Field label="Login (e-mail)" htmlFor="pref-login">
              <Input id="pref-login" value={user.login} readOnly disabled />
            </Field>
            <Field label="Profissional vinculado" htmlFor="pref-prest">
              <PrestadorSelect id="pref-prest" value={prestadorId} onChange={(v) => setPrestadorId(v || NENHUM)} allLabel="Nenhum" disabled={!podeVincular} />
              <span className="text-xs text-muted-foreground">
                Usado como profissional padrão na agenda e nos documentos.
                {!podeVincular && " Só um administrador pode alterar."}
              </span>
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <CalendarClock className="size-4 text-primary" /> Agenda
            </CardTitle>
            <CardDescription className="text-sm">Valem para todos os usuários da clínica.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Field label="Duração padrão da consulta" htmlFor="pref-duracao">
              <SimpleSelect id="pref-duracao" value={duracao} onChange={(v) => v && setDuracao(v)} options={duracaoOptions} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Início do expediente" htmlFor="pref-ini">
                <Input id="pref-ini" type="time" step={300} value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} />
              </Field>
              <Field label="Fim do expediente" htmlFor="pref-fim">
                <Input
                  id="pref-fim"
                  type="time"
                  step={300}
                  value={horaFim}
                  onChange={(e) => setHoraFim(e.target.value)}
                  aria-invalid={horarioInvalido || undefined}
                />
              </Field>
            </div>
            {horarioInvalido && <p className="text-sm text-destructive">O fim do expediente deve ser depois do início.</p>}
            <Field label="Prazo para retorno (dias)" htmlFor="pref-prazo">
              <Input id="pref-prazo" type="number" min={1} step={1} value={prazo} onChange={(e) => setPrazo(e.target.value)} />
              <span className="text-xs text-muted-foreground">
                Pacientes sem consulta há mais tempo que isso aparecem como "retorno" na mala direta.
              </span>
            </Field>
          </CardContent>
        </Card>

        {backend.google && <GoogleAgendaCard temPrestador={!!user.prestadorId} />}
      </div>
    </form>
  )
}
