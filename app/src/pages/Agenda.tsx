import * as React from "react"
import { nomesCurtos } from "@/pages/paciente/util"
import { toast } from "sonner"
import {
  AlertTriangle,
  CalendarCheck,
  CalendarDays,
  CalendarX,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  UserCheck,
  UserPlus,
  UserRound,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  ConfirmDelete,
  EmptyState,
  Field,
  PacienteSelect,
  PageHeader,
  PrestadorSelect,
  SimpleSelect,
  StatusPill,
} from "@/components/common"
import { STATUS_AGENDA, conflita, nomeNaAgenda } from "@/lib/agenda"
import { remove, toISODate, todayISO, uid, upsert, useDB, type Agendamento, type Prestador, type StatusAgenda } from "@/lib/db"
import { dateBR, fromMinutes, longDateBR, parseISO, toMinutes, weekdayBR } from "@/lib/format"
import { useMediaQuery } from "@/lib/media"
import { navigate, useQuery } from "@/lib/router"
import { cn } from "@/lib/utils"

type Vista = "dia" | "semana"

const SLOT_H = 40 // px per slot
const VIEW_KEY = "odn-agenda-vista"
const PREST_KEY = "odn-agenda-prestador"
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/
const HORA_RE = /^\d{2}:\d{2}$/

/* ---------------------------------------------------------------- helpers */

function addDays(iso: string, n: number): string {
  const d = parseISO(iso)
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

function mondayOf(iso: string): string {
  const dow = parseISO(iso).getDay()
  return addDays(iso, dow === 0 ? -6 : 1 - dow)
}

function validISO(s: string | null): s is string {
  return !!s && ISO_RE.test(s) && !Number.isNaN(parseISO(s).getTime())
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function nowMinutes() {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}

/** Lays out overlapping appointments side by side: returns lane index and lane count per id. */
function layoutLanes(items: Agendamento[]): Map<string, { lane: number; lanes: number }> {
  const out = new Map<string, { lane: number; lanes: number }>()
  const sorted = [...items].sort((a, b) => toMinutes(a.hora) - toMinutes(b.hora) || b.duracao - a.duracao)
  let cluster: { id: string; lane: number }[] = []
  let lanesEnd: number[] = []
  let clusterEnd = -1
  const flush = () => {
    cluster.forEach((c) => out.set(c.id, { lane: c.lane, lanes: lanesEnd.length }))
    cluster = []
    lanesEnd = []
  }
  for (const a of sorted) {
    const ini = toMinutes(a.hora)
    const fim = ini + Math.max(a.duracao, 1)
    if (ini >= clusterEnd) flush()
    let lane = lanesEnd.findIndex((e) => e <= ini)
    if (lane < 0) {
      lane = lanesEnd.length
      lanesEnd.push(fim)
    } else lanesEnd[lane] = fim
    cluster.push({ id: a.id, lane })
    clusterEnd = Math.max(clusterEnd, fim)
  }
  flush()
  return out
}

function useNow(): number {
  const [n, setN] = React.useState(nowMinutes)
  React.useEffect(() => {
    const t = window.setInterval(() => setN(nowMinutes()), 60_000)
    return () => window.clearInterval(t)
  }, [])
  return n
}

function readLS(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}

function writeLS(key: string, v: string) {
  try {
    localStorage.setItem(key, v)
  } catch {
    /* ignore */
  }
}

/* ---------------------------------------------------------------- types */

type Draft = {
  id: string
  novo: boolean
  /** Saved without a patient (created in Google Calendar). */
  semPaciente?: boolean
  pacienteId: string
  prestadorId: string
  data: string
  hora: string
  duracao: string
  status: StatusAgenda
  observacao: string
}

type Coluna = {
  key: string
  data: string
  prestadorId?: string
  titulo: React.ReactNode
  sub?: string
  hoje: boolean
  itens: Agendamento[]
  onHeader?: () => void
}

/* ---------------------------------------------------------------- page */

export default function Agenda() {
  const db = useDB()
  const query = useQuery()
  const hoje = todayISO()
  const qData = query.get("data")
  const data = validISO(qData) ? qData : hoje
  const isPhone = useMediaQuery("(max-width: 639px)")
  const agora = useNow()

  const [vista, setVistaState] = React.useState<Vista>(() => (readLS(VIEW_KEY, "dia") === "semana" ? "semana" : "dia"))
  const [prestRaw, setPrestState] = React.useState<string>(() => readLS(PREST_KEY, "todos"))
  const [draft, setDraft] = React.useState<Draft | null>(null)

  const setVista = (v: Vista) => {
    setVistaState(v)
    writeLS(VIEW_KEY, v)
  }
  const setPrest = (v: string) => {
    setPrestState(v || "todos")
    writeLS(PREST_KEY, v || "todos")
  }
  // Fall back to "todos" if the remembered provider no longer exists.
  const prest = prestRaw !== "todos" && db.prestadores.some((p) => p.id === prestRaw) ? prestRaw : "todos"

  const irPara = (iso: string) => navigate("/app/agenda?data=" + iso)

  const conta = db.conta
  const slot = Math.max(5, Math.round(Number(conta.duracaoPadrao) || 30))
  let horaIni = HORA_RE.test(conta.horaInicio ?? "") ? toMinutes(conta.horaInicio) : 8 * 60
  let horaFim = HORA_RE.test(conta.horaFim ?? "") ? toMinutes(conta.horaFim) : 18 * 60
  if (horaFim <= horaIni) {
    horaIni = 8 * 60
    horaFim = 18 * 60
  }

  const prestMap = React.useMemo(() => new Map(db.prestadores.map((p) => [p.id, p])), [db.prestadores])
  const pacMap = React.useMemo(() => {
    const curto = nomesCurtos(db.pacientes)
    return new Map(db.pacientes.map((p) => [p.id, { ...p, curto: curto(p.id) }]))
  }, [db.pacientes])

  const doFiltro = db.agendamentos.filter((a) => prest === "todos" || a.prestadorId === prest)

  const semanaIni = mondayOf(data)
  const diasSemana = Array.from({ length: 6 }, (_, i) => addDays(semanaIni, i))
  const domingo = addDays(semanaIni, 6)
  if (doFiltro.some((a) => a.data === domingo)) diasSemana.push(domingo)

  /* ---- columns */
  let colunas: Coluna[] = []
  if (vista === "dia") {
    const doDia = doFiltro.filter((a) => a.data === data)
    if (prest === "todos") {
      const ativos = db.prestadores.filter((p) => p.ativo || doDia.some((a) => a.prestadorId === p.id))
      colunas = ativos.map((p) => ({
        key: p.id,
        data,
        prestadorId: p.id,
        titulo: (
          <span className="flex min-w-0 items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.cor }} />
            <span className="truncate">{p.apelido || p.nome}</span>
          </span>
        ),
        sub: p.especialidade,
        hoje: data === hoje,
        itens: doDia.filter((a) => a.prestadorId === p.id),
        onHeader: () => setPrest(p.id),
      }))
      const orfaos = doDia.filter((a) => !prestMap.has(a.prestadorId))
      if (orfaos.length)
        colunas.push({ key: "__orfaos", data, titulo: "Sem profissional", hoje: data === hoje, itens: orfaos })
    } else {
      const p = prestMap.get(prest)
      colunas = [
        {
          key: prest,
          data,
          prestadorId: prest,
          titulo: (
            <span className="flex min-w-0 items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: p?.cor }} />
              <span className="truncate">{cap(weekdayBR(data))}, {dateBR(data)}</span>
            </span>
          ),
          sub: p?.apelido || p?.nome,
          hoje: data === hoje,
          itens: doDia,
        },
      ]
    }
  } else {
    colunas = diasSemana.map((d) => ({
      key: d,
      data: d,
      prestadorId: prest === "todos" ? undefined : prest,
      titulo: `${cap(weekdayBR(d, "short").replace(".", ""))} ${dateBR(d).slice(0, 5)}`,
      hoje: d === hoje,
      itens: doFiltro.filter((a) => a.data === d),
      onHeader: () => {
        setVista("dia")
        irPara(d)
      },
    }))
  }

  /* ---- grid range (extend to fit appointments outside office hours) */
  let gridIni = horaIni
  let gridFim = horaFim
  for (const c of colunas)
    for (const a of c.itens) {
      if (!HORA_RE.test(a.hora)) continue
      const ini = toMinutes(a.hora)
      gridIni = Math.min(gridIni, Math.floor(ini / slot) * slot)
      gridFim = Math.max(gridFim, Math.ceil((ini + a.duracao) / slot) * slot)
    }
  gridIni = Math.max(0, gridIni)
  gridFim = Math.min(24 * 60, gridFim)
  const nSlots = Math.max(1, Math.ceil((gridFim - gridIni) / slot))
  const pxPorMin = SLOT_H / slot
  const alturaTotal = nSlots * SLOT_H

  /* ---- actions */
  const prestadorPadrao = (pid?: string) => {
    if (pid) return pid
    const ativos = db.prestadores.filter((p) => p.ativo)
    return ativos.length === 1 ? ativos[0].id : ""
  }

  const qPaciente = query.get("paciente") ?? ""
  const novoAgendamento = (d: string, hora: string, pid?: string) =>
    setDraft({
      id: uid(),
      novo: true,
      pacienteId: qPaciente && db.pacientes.some((p) => p.id === qPaciente) ? qPaciente : "",
      prestadorId: prestadorPadrao(pid),
      data: d,
      hora,
      duracao: String(slot),
      status: "agendado",
      observacao: "",
    })

  const editar = (a: Agendamento) =>
    setDraft({
      id: a.id,
      novo: false,
      pacienteId: a.pacienteId ?? "",
      semPaciente: !a.pacienteId,
      prestadorId: a.prestadorId,
      data: a.data,
      hora: a.hora,
      duracao: String(a.duracao),
      status: a.status,
      observacao: a.observacao ?? "",
    })

  const novoBotao = () => {
    let hora = fromMinutes(horaIni)
    if (data === hoje) {
      const prox = Math.ceil(agora / slot) * slot
      if (prox > horaIni && prox < horaFim) hora = fromMinutes(prox)
    }
    const pid = prest !== "todos" ? prest : undefined
    novoAgendamento(data, hora, pid)
  }

  // "Novo agendamento" from the top bar or the search lands here as ?novo=1.
  const pedirNovo = query.get("novo") === "1"
  React.useEffect(() => {
    if (!pedirNovo) return
    novoBotao()
    // Drop the flag (without a history entry) so going back or reloading doesn't reopen it.
    const resto = new URLSearchParams(query)
    resto.delete("novo")
    window.location.replace("#/app/agenda" + (resto.size ? "?" + resto : ""))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedirNovo])

  const passo = vista === "dia" ? 1 : 7
  const totalVisivel = colunas.reduce((s, c) => s + c.itens.filter((a) => a.status !== "desmarcado").length, 0)
  const subtitulo =
    vista === "dia"
      ? `${cap(isPhone ? weekdayBR(data) : longDateBR(data))} · ${totalVisivel} agendamento(s)`
      : isPhone
        ? `${dateBR(diasSemana[0]).slice(0, 5)} a ${dateBR(diasSemana[diasSemana.length - 1]).slice(0, 5)} · ${totalVisivel} agend.`
        : `Semana de ${dateBR(diasSemana[0]).slice(0, 5)} a ${dateBR(diasSemana[diasSemana.length - 1])} · ${totalVisivel} agendamento(s)`

  const usarLista = vista === "semana" && isPhone
  // On phones two professionals fit side by side without scrolling. In the week, a day that may hold
  // appointments side by side is a little wider.
  const colMin = vista === "semana" ? (prest === "todos" && prestMap.size > 1 ? 127 : 110) : isPhone ? 140 : 150
  const timeCol = isPhone ? 52 : 64

  return (
    <div className="flex min-h-full flex-col md:h-full">
      <PageHeader title="Agenda" subtitle={subtitulo} icon={<CalendarDays />}>
        <Button onClick={novoBotao}>
          <Plus /> Novo agendamento
        </Button>
      </PageHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-4 page-body md:pb-5!">
        {/* toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={vista} onValueChange={(v) => setVista(v === "semana" ? "semana" : "dia")}>
            <TabsList>
              <TabsTrigger value="dia" className="px-3">
                Dia
              </TabsTrigger>
              <TabsTrigger value="semana" className="px-3">
                Semana
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label={vista === "dia" ? "Dia anterior" : "Semana anterior"} onClick={() => irPara(addDays(data, -passo))}>
              <ChevronLeft />
            </Button>
            <Button variant="outline" onClick={() => irPara(hoje)} disabled={vista === "dia" ? data === hoje : mondayOf(hoje) === semanaIni}>
              Hoje
            </Button>
            <Button variant="outline" size="icon" aria-label={vista === "dia" ? "Próximo dia" : "Próxima semana"} onClick={() => irPara(addDays(data, passo))}>
              <ChevronRight />
            </Button>
          </div>
          <Input
            type="date"
            value={data}
            onChange={(e) => validISO(e.target.value) && irPara(e.target.value)}
            className="w-[150px] sm:w-[160px]"
            aria-label="Ir para a data"
          />
          <PrestadorSelect value={prest} onChange={setPrest} allLabel="Todos os profissionais" className="w-auto min-w-0 flex-1 sm:w-56 sm:flex-none" />
        </div>

        {colunas.length === 0 ? (
          <div className="overflow-hidden rounded-xl border bg-card">
            <EmptyState text="Nenhum profissional ativo cadastrado.">
              <Button size="sm" variant="outline" onClick={() => navigate("/app/prestadores")}>
                Cadastrar profissionais
              </Button>
            </EmptyState>
          </div>
        ) : usarLista ? (
          <ListaSemana
            colunas={colunas}
            prestMap={prestMap}
            pacMap={pacMap}
            onEdit={editar}
            onNovo={(d) => novoAgendamento(d, fromMinutes(horaIni), prest !== "todos" ? prest : undefined)}
            onDia={(d) => {
              setVista("dia")
              irPara(d)
            }}
          />
        ) : (
          <div className="max-h-[70dvh] min-h-[360px] overflow-auto rounded-xl border bg-card md:max-h-none md:flex-1">
            <div className="relative" style={{ minWidth: timeCol + colunas.length * colMin }}>
              {/* header */}
              <div className="sticky top-0 z-30 flex border-b bg-background">
                <div className="sticky left-0 z-10 shrink-0 border-r bg-background" style={{ width: timeCol }} />
                {colunas.map((c) => (
                  <div key={c.key} className="min-w-0 flex-1 border-r last:border-r-0" style={{ minWidth: colMin }}>
                    <button
                      type="button"
                      disabled={!c.onHeader}
                      onClick={c.onHeader}
                      title={c.onHeader ? (vista === "semana" ? "Ver este dia" : "Ver só este profissional") : undefined}
                      className={cn(
                        "flex w-full flex-col px-3 py-2.5 text-left text-sm font-semibold enabled:hover:bg-muted",
                        c.hoje && vista === "semana" && "bg-accent text-accent-foreground",
                      )}
                    >
                      <span className="w-full truncate">{c.titulo}</span>
                      <span className="w-full truncate text-xs font-normal text-muted-foreground">
                        {c.sub ?? `${c.itens.filter((a) => a.status !== "desmarcado").length} agend.`}
                      </span>
                    </button>
                  </div>
                ))}
              </div>

              {/* body */}
              <div className="flex">
                <div className="sticky left-0 z-20 shrink-0 border-r bg-background" style={{ width: timeCol, height: alturaTotal }}>
                  {Array.from({ length: nSlots }, (_, i) => {
                    const m = gridIni + i * slot
                    const fora = m < horaIni || m >= horaFim
                    return (
                      <div
                        key={i}
                        className={cn(
                          "border-b pt-1 pr-2 text-right text-xs text-muted-foreground tabular-nums",
                          m % 60 === 0 && "font-medium text-foreground",
                          fora && "bg-muted/60",
                        )}
                        style={{ height: SLOT_H }}
                      >
                        {fromMinutes(m)}
                      </div>
                    )
                  })}
                </div>
                {colunas.map((c) => (
                  <ColunaGrade
                    key={c.key}
                    col={c}
                    colMin={colMin}
                    gridIni={gridIni}
                    slot={slot}
                    nSlots={nSlots}
                    horaIni={horaIni}
                    horaFim={horaFim}
                    pxPorMin={pxPorMin}
                    agora={c.data === hoje ? agora : null}
                    mostrarPrest={vista === "semana" && prest === "todos"}
                    prestMap={prestMap}
                    pacMap={pacMap}
                    onSlot={(hora) => novoAgendamento(c.data, hora, c.prestadorId)}
                    onEdit={editar}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {/* legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {(Object.keys(STATUS_AGENDA) as StatusAgenda[]).map((s) => (
            <span key={s} className="flex items-center gap-1">
              <span className="size-2 rounded-full" style={{ background: STATUS_AGENDA[s].color }} />
              {STATUS_AGENDA[s].label}
            </span>
          ))}
          {!usarLista && <span className="sm:ml-auto">Clique num horário livre para agendar.</span>}
        </div>
      </div>

      <AgendamentoDialog draft={draft} onClose={() => setDraft(null)} />
    </div>
  )
}

/* ---------------------------------------------------------------- grid column */

function ColunaGrade({
  col,
  colMin,
  gridIni,
  slot,
  nSlots,
  horaIni,
  horaFim,
  pxPorMin,
  agora,
  mostrarPrest,
  prestMap,
  pacMap,
  onSlot,
  onEdit,
}: {
  col: Coluna
  colMin: number
  gridIni: number
  slot: number
  nSlots: number
  horaIni: number
  horaFim: number
  pxPorMin: number
  agora: number | null
  mostrarPrest: boolean
  prestMap: Map<string, Prestador>
  pacMap: Map<string, { nome: string; curto: string; celular?: string; telefone?: string }>
  onSlot: (hora: string) => void
  onEdit: (a: Agendamento) => void
}) {
  const itens = col.itens.filter((a) => HORA_RE.test(a.hora))
  const lanes = layoutLanes(itens)
  const nomePrest = col.prestadorId ? prestMap.get(col.prestadorId)?.apelido : undefined
  const gridFim = gridIni + nSlots * slot

  return (
    <div
      className={cn("relative min-w-0 flex-1 border-r last:border-r-0", col.hoje && "bg-primary/[0.03]")}
      style={{ minWidth: colMin, height: nSlots * SLOT_H }}
    >
      {Array.from({ length: nSlots }, (_, i) => {
        const m = gridIni + i * slot
        const fora = m < horaIni || m >= horaFim
        const hora = fromMinutes(m)
        return (
          <button
            key={i}
            type="button"
            onClick={() => onSlot(hora)}
            aria-label={`Agendar ${dateBR(col.data)} às ${hora}${nomePrest ? ` com ${nomePrest}` : ""}`}
            className={cn(
              "group/slot flex w-full items-start justify-end border-b px-1 text-xs text-transparent outline-none hover:bg-primary/10 hover:text-primary focus-visible:bg-primary/10 focus-visible:text-primary",
              m % 60 === 0 && "border-b-border",
              fora && "bg-muted/60",
            )}
            style={{ height: SLOT_H }}
          >
            <span className="flex items-center gap-0.5 pt-0.5">
              <Plus className="size-3" /> {hora}
            </span>
          </button>
        )
      })}

      {agora !== null && agora >= gridIni && agora <= gridFim && (
        <div
          className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-destructive"
          style={{ top: (agora - gridIni) * pxPorMin }}
          aria-hidden
        >
          <span className="absolute -top-[5px] -left-[4px] size-2 rounded-full bg-destructive" />
        </div>
      )}

      {itens.map((a) => {
        const ini = toMinutes(a.hora)
        const top = (ini - gridIni) * pxPorMin
        const h = Math.max(20, a.duracao * pxPorMin)
        const { lane, lanes: n } = lanes.get(a.id) ?? { lane: 0, lanes: 1 }
        const pr = prestMap.get(a.prestadorId)
        const cor = pr?.cor ?? "#999999"
        const st = STATUS_AGENDA[a.status]
        const pac = pacMap.get(a.pacienteId ?? "")
        const nome = nomeNaAgenda(a, pac?.nome)
        const fim = fromMinutes(ini + a.duracao)
        const compacto = h < 44
        // The status is a pill on wide cards, a line of its own on medium ones and a dot on narrow or short ones.
        const linhaStatus = h >= (mostrarPrest ? 76 : 56)
        const tooltip = [
          `${a.hora}–${fim} · ${nome}`,
          pr ? pr.apelido || pr.nome : "",
          st.label,
          pac?.celular || pac?.telefone || "",
          a.observacao ?? "",
        ]
          .filter(Boolean)
          .join("\n")
        return (
          <button
            key={a.id}
            type="button"
            onClick={() => onEdit(a)}
            title={tooltip}
            className={cn(
              "@container absolute z-10 flex flex-col overflow-hidden rounded-md border border-l-[3px] text-left text-xs leading-tight shadow-xs outline-none transition-shadow hover:z-20 hover:shadow-md focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring",
              n > 1 ? "pr-px pl-1" : "px-2",
              compacto ? "justify-center py-0" : h < 64 ? "py-0.5 [&>*]:shrink-0" : "py-1 [&>*]:shrink-0",
              a.status === "desmarcado" && "opacity-55",
            )}
            style={{
              top: top + 1,
              height: h - 2,
              left: `calc(${(lane / n) * 100}% + 2px)`,
              width: `calc(${100 / n}% - 4px)`,
              borderLeftColor: cor,
              borderColor: `${cor}55`,
              background: `color-mix(in srgb, ${cor} 12%, white)`,
            }}
          >
            {compacto ? (
              // Side by side with another appointment: time over name, or only the name when there is one line.
              <span className="flex min-w-0 flex-wrap items-center gap-x-1 @min-[92px]:flex-nowrap">
                <span className="flex shrink-0 items-center gap-0.5 @min-[92px]:gap-1">
                  <span className="size-1.5 shrink-0 rounded-full @min-[92px]:size-2" style={{ background: st.color }} />
                  <span className={cn("font-semibold", h < 36 && "hidden @min-[92px]:inline")}>{a.hora}</span>
                </span>
                <span
                  className={cn(
                    "min-w-0 truncate @min-[92px]:basis-auto",
                    h < 36 ? "flex-1" : "basis-full",
                    a.status === "desmarcado" && "line-through",
                  )}
                >
                  {pac?.curto ?? nome}
                </span>
              </span>
            ) : (
              <>
                <span className="flex min-w-0 items-center justify-between gap-0.5 @min-[92px]:gap-1">
                  <span className="shrink-0 font-semibold text-foreground">
                    {a.hora}
                    <span className="hidden font-normal text-muted-foreground @min-[92px]:inline">–{fim}</span>
                  </span>
                  {h >= 56 && (
                    <span className="hidden shrink-0 rounded-full bg-card @min-[190px]:block">
                      <StatusPill tone={st.tone}>{st.label}</StatusPill>
                    </span>
                  )}
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full @min-[92px]:size-2",
                      linhaStatus ? "@min-[92px]:hidden" : h >= 56 && "@min-[190px]:hidden",
                    )}
                    style={{ background: st.color }}
                    title={st.label}
                  />
                </span>
                <span
                  className={cn(
                    "text-xs leading-tight font-semibold tracking-tight break-words text-foreground @min-[92px]:tracking-normal @min-[92px]:line-clamp-1 @min-[92px]:text-sm @min-[92px]:leading-tight",
                    h >= 56 ? "line-clamp-2" : "line-clamp-1",
                    a.status === "desmarcado" && "line-through",
                  )}
                >
                  {pac?.curto ?? nome}
                </span>
                {linhaStatus && (
                  <span className="hidden min-w-0 items-center gap-1 text-foreground @min-[92px]:flex @min-[190px]:hidden">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: st.color }} />
                    <span className="truncate">{st.label}</span>
                  </span>
                )}
                {mostrarPrest && pr && h >= 60 && (
                  <span className={cn("truncate text-muted-foreground", h < 76 && "hidden @min-[92px]:block")}>{pr.apelido || pr.nome}</span>
                )}
                {a.observacao && h >= 92 && <span className="truncate text-muted-foreground italic">{a.observacao}</span>}
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}

/* ---------------------------------------------------------------- phone week list */

function ListaSemana({
  colunas,
  prestMap,
  pacMap,
  onEdit,
  onNovo,
  onDia,
}: {
  colunas: Coluna[]
  prestMap: Map<string, Prestador>
  pacMap: Map<string, { nome: string; curto: string }>
  onEdit: (a: Agendamento) => void
  onNovo: (data: string) => void
  onDia: (data: string) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      {colunas.map((c) => {
        const itens = [...c.itens].sort((a, b) => a.hora.localeCompare(b.hora))
        return (
          <section key={c.key} className={cn("overflow-hidden rounded-xl border bg-card", c.hoje && "border-primary")}>
            <div className={cn("flex items-center justify-between gap-2 border-b px-3 py-2", c.hoje && "bg-primary/10")}>
              <button type="button" className="min-w-0 text-left" onClick={() => onDia(c.data)}>
                <span className={cn("block truncate text-sm font-semibold", c.hoje && "text-primary")}>
                  {cap(weekdayBR(c.data))}, {dateBR(c.data)}
                  {c.hoje && " · Hoje"}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {itens.filter((a) => a.status !== "desmarcado").length} agendamento(s)
                </span>
              </button>
              <Button variant="outline" size="icon-sm" aria-label={`Agendar em ${dateBR(c.data)}`} onClick={() => onNovo(c.data)}>
                <Plus />
              </Button>
            </div>
            {itens.length === 0 ? (
              <p className="px-3 py-3 text-sm text-muted-foreground">Sem agendamentos.</p>
            ) : (
              <ul className="divide-y">
                {itens.map((a) => {
                  const pr = prestMap.get(a.prestadorId)
                  const st = STATUS_AGENDA[a.status]
                  return (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => onEdit(a)}
                        className={cn("flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted", a.status === "desmarcado" && "opacity-60")}
                      >
                        <span className="w-11 shrink-0 text-sm font-semibold">{a.hora}</span>
                        <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: pr?.cor ?? "#ccc" }} />
                        <span className="min-w-0 flex-1">
                          <span className={cn("block text-sm wrap-anywhere", a.status === "desmarcado" && "line-through")}>
                            {nomeNaAgenda(a, pacMap.get(a.pacienteId ?? "")?.curto)}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {pr?.apelido || pr?.nome || "Sem profissional"} · {a.duracao} min
                          </span>
                        </span>
                        <StatusPill tone={st.tone}>{st.label}</StatusPill>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

/* ---------------------------------------------------------------- dialog */

const STATUS_OPTIONS = (Object.keys(STATUS_AGENDA) as StatusAgenda[]).map((s) => ({
  value: s,
  label: (
    <span className="flex items-center gap-2">
      <span className="size-2.5 rounded-full" style={{ background: STATUS_AGENDA[s].color }} />
      {STATUS_AGENDA[s].label}
    </span>
  ),
}))

const ACOES_RAPIDAS: { status: StatusAgenda; label: string; icon: React.ReactNode }[] = [
  { status: "confirmado", label: "Confirmar", icon: <Check /> },
  { status: "atendido", label: "Atendido", icon: <UserCheck /> },
  { status: "faltou", label: "Faltou", icon: <CalendarX /> },
  { status: "desmarcado", label: "Desmarcar", icon: <X /> },
]

type Erros = Partial<Record<"pacienteId" | "prestadorId" | "data" | "hora" | "duracao", string>>

function AgendamentoDialog({ draft, onClose }: { draft: Draft | null; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState<Draft | null>(draft)
  const [erros, setErros] = React.useState<Erros>({})
  const [confirmadoConflito, setConfirmadoConflito] = React.useState<string | null>(null)
  const [novoPac, setNovoPac] = React.useState<{ nome: string; celular: string } | null>(null)

  React.useEffect(() => {
    if (draft) {
      setF(draft)
      setErros({})
      setConfirmadoConflito(null)
      setNovoPac(null)
    }
  }, [draft])

  if (!f) return <Dialog open={false} />

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setF((s) => (s ? { ...s, [k]: v } : s))
    setErros((e) => ({ ...e, [k]: undefined }))
  }

  const dur = Math.round(Number(f.duracao))
  const horaOk = HORA_RE.test(f.hora)
  const choque =
    f.prestadorId && validISO(f.data) && horaOk && dur > 0 && f.status !== "desmarcado"
      ? conflita({ id: f.id, data: f.data, hora: f.hora, duracao: dur, prestadorId: f.prestadorId }, db.agendamentos)
      : undefined
  const choqueConfirmado = !!choque && confirmadoConflito === choque.id
  const pacienteAtual = db.pacientes.find((p) => p.id === f.pacienteId)

  const salvar = (statusOverride?: StatusAgenda) => {
    const status = statusOverride ?? f.status
    const errs: Erros = {}
    // Created in Google: may be moved or cancelled before the patient is chosen, but not attended.
    if (!f.pacienteId && (!f.semPaciente || status === "atendido")) errs.pacienteId = "Selecione o paciente."
    if (!f.prestadorId) errs.prestadorId = "Selecione o profissional."
    if (!validISO(f.data)) errs.data = "Informe a data."
    if (!horaOk) errs.hora = "Informe o horário."
    if (!Number.isFinite(dur) || dur < 5 || dur > 720) errs.duracao = "Duração entre 5 e 720 minutos."
    setErros(errs)
    if (Object.keys(errs).length) {
      toast.error("Preencha os campos obrigatórios.")
      return
    }
    if (choque && !statusOverride && !choqueConfirmado) {
      setConfirmadoConflito(choque.id)
      toast.warning("Este horário conflita com outro agendamento do profissional. Clique novamente para salvar mesmo assim.")
      return
    }
    const item: Agendamento = {
      id: f.id,
      pacienteId: f.pacienteId || undefined,
      prestadorId: f.prestadorId,
      data: f.data,
      hora: f.hora,
      duracao: dur,
      status,
      observacao: f.observacao.trim() || undefined,
    }
    upsert("agendamentos", item)
    toast.success(
      statusOverride ? `Agendamento marcado como "${STATUS_AGENDA[status].label}".` : f.novo ? "Agendamento criado." : "Agendamento atualizado.",
    )
    onClose()
  }

  const criarPaciente = () => {
    const nome = novoPac?.nome.trim()
    if (!nome) {
      toast.error("Informe o nome do paciente.")
      return
    }
    const id = uid()
    upsert("pacientes", { id, nome, celular: novoPac?.celular.trim() || undefined, ativo: true, criadoEm: todayISO() })
    set("pacienteId", id)
    setNovoPac(null)
    toast.success("Paciente cadastrado.")
  }

  const fim = horaOk && dur > 0 ? fromMinutes((toMinutes(f.hora) + dur) % (24 * 60)) : ""

  return (
    <Dialog open={!!draft} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            salvar()
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <CalendarCheck className="size-5 text-primary" />
              {f.novo ? "Novo agendamento" : "Editar agendamento"}
            </DialogTitle>
            <DialogDescription className="text-sm">
              {validISO(f.data) ? cap(longDateBR(f.data)) : "Defina a data"}
              {horaOk && ` · ${f.hora}${fim ? `–${fim}` : ""}`}
            </DialogDescription>
          </DialogHeader>

          {!f.novo && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Alterar status">
              {ACOES_RAPIDAS.map((q) => (
                <Button
                  key={q.status}
                  type="button"
                  size="sm"
                  variant={f.status === q.status ? "secondary" : "outline"}
                  disabled={f.status === q.status}
                  onClick={() => salvar(q.status)}
                  style={{ "--cor": STATUS_AGENDA[q.status].color } as React.CSSProperties}
                  className="[&_svg]:text-(--cor)"
                >
                  {q.icon} {q.label}
                </Button>
              ))}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1 sm:col-span-2">
              <Field label="Paciente *" htmlFor="ag-paciente">
                <div className="flex gap-2">
                  <div className="min-w-0 flex-1">
                    <PacienteSelect
                      id="ag-paciente"
                      value={f.pacienteId}
                      onChange={(v) => set("pacienteId", v)}
                      className={cn(erros.pacienteId && "border-destructive")}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Novo paciente"
                    title="Novo paciente"
                    onClick={() => setNovoPac(novoPac ? null : { nome: "", celular: "" })}
                    aria-pressed={!!novoPac}
                  >
                    <UserPlus />
                  </Button>
                </div>
              </Field>
              {erros.pacienteId && <span className="text-sm text-destructive">{erros.pacienteId}</span>}
              {novoPac && (
                <div className="mt-1 flex flex-col gap-2 rounded-lg border border-dashed bg-muted/40 p-2 sm:flex-row sm:items-end">
                  <Field label="Nome do novo paciente" htmlFor="ag-novo-nome" className="flex-1">
                    <Input
                      id="ag-novo-nome"
                      value={novoPac.nome}
                      autoFocus
                      onChange={(e) => setNovoPac({ ...novoPac, nome: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          criarPaciente()
                        }
                      }}
                      className="bg-background"
                    />
                  </Field>
                  <Field label="Celular" htmlFor="ag-novo-cel" className="sm:w-40">
                    <Input
                      id="ag-novo-cel"
                      value={novoPac.celular}
                      inputMode="tel"
                      onChange={(e) => setNovoPac({ ...novoPac, celular: e.target.value })}
                      className="bg-background"
                    />
                  </Field>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" onClick={criarPaciente}>
                      Adicionar
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setNovoPac(null)}>
                      Cancelar
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <Field label="Profissional *" htmlFor="ag-prest">
                <PrestadorSelect
                  id="ag-prest"
                  value={f.prestadorId}
                  onChange={(v) => set("prestadorId", v)}
                  className={cn(erros.prestadorId && "border-destructive")}
                />
              </Field>
              {erros.prestadorId && <span className="text-sm text-destructive">{erros.prestadorId}</span>}
            </div>

            <Field label="Status" htmlFor="ag-status">
              <SimpleSelect
                id="ag-status"
                value={f.status}
                onChange={(v) => v && set("status", v as StatusAgenda)}
                options={STATUS_OPTIONS}
              />
            </Field>

            <div className="flex flex-col gap-1">
              <Field label="Data *" htmlFor="ag-data">
                <Input
                  id="ag-data"
                  type="date"
                  value={f.data}
                  onChange={(e) => set("data", e.target.value)}
                  aria-invalid={!!erros.data || undefined}
                 
                />
              </Field>
              {erros.data && <span className="text-sm text-destructive">{erros.data}</span>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <Field label="Horário *" htmlFor="ag-hora">
                  <Input
                    id="ag-hora"
                    type="time"
                    step={300}
                    value={f.hora}
                    onChange={(e) => set("hora", e.target.value.slice(0, 5))}
                    aria-invalid={!!erros.hora || undefined}
                   
                  />
                </Field>
                {erros.hora && <span className="text-sm text-destructive">{erros.hora}</span>}
              </div>
              <div className="flex flex-col gap-1">
                <Field label="Duração (min) *" htmlFor="ag-dur">
                  <Input
                    id="ag-dur"
                    type="number"
                    min={5}
                    max={720}
                    step={5}
                    value={f.duracao}
                    onChange={(e) => set("duracao", e.target.value)}
                    aria-invalid={!!erros.duracao || undefined}
                   
                  />
                </Field>
                {erros.duracao && <span className="text-sm text-destructive">{erros.duracao}</span>}
              </div>
            </div>

            <Field label="Observação" htmlFor="ag-obs" className="sm:col-span-2">
              <Textarea
                id="ag-obs"
                value={f.observacao}
                onChange={(e) => set("observacao", e.target.value)}
                rows={2}
                className="min-h-14 text-sm md:text-sm"
                placeholder="Ex.: retorno, trazer exames…"
              />
            </Field>
          </div>

          {choque && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-warning/50 bg-warning/10 p-2 text-sm text-warning"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
              <span>
                Conflito de horário: {db.pacientes.find((p) => p.id === choque.pacienteId)?.nome ?? "outro paciente"} já está
                agendado(a) com este profissional às {choque.hora} ({choque.duracao} min).
                {choqueConfirmado ? " Clique em “Salvar mesmo assim” para confirmar." : " É possível salvar mesmo assim (encaixe)."}
              </span>
            </div>
          )}

          <DialogFooter className="sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {!f.novo && (
                <ConfirmDelete
                  size="sm"
                  what="este agendamento"
                  onConfirm={() => {
                    remove("agendamentos", f.id)
                    toast.success("Agendamento excluído.")
                    onClose()
                  }}
                />
              )}
              {pacienteAtual && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="px-1"
                  onClick={() => {
                    onClose()
                    navigate("/app/pacientes/" + pacienteAtual.id)
                  }}
                >
                  <UserRound /> Abrir ficha do paciente
                </Button>
              )}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
              <Button type="submit" variant={choqueConfirmado ? "destructive" : "default"}>
                {choqueConfirmado ? "Salvar mesmo assim" : "Salvar"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
