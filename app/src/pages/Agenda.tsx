import * as React from "react"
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
import { STATUS_AGENDA, conflita } from "@/lib/agenda"
import { remove, toISODate, todayISO, uid, upsert, useDB, type Agendamento, type Prestador, type StatusAgenda } from "@/lib/db"
import { dateBR, fromMinutes, longDateBR, parseISO, toMinutes, weekdayBR } from "@/lib/format"
import { navigate, useQuery } from "@/lib/router"
import { cn } from "@/lib/utils"

type Vista = "dia" | "semana"

const SLOT_H = 36 // px per slot
const TIME_COL = 52 // px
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

function useMediaQuery(query: string): boolean {
  const subscribe = React.useCallback(
    (cb: () => void) => {
      const m = window.matchMedia(query)
      m.addEventListener("change", cb)
      return () => m.removeEventListener("change", cb)
    },
    [query],
  )
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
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
  const pacMap = React.useMemo(() => new Map(db.pacientes.map((p) => [p.id, p])), [db.pacientes])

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
          <span className="flex min-w-0 items-center justify-center gap-1.5">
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
            <span className="flex min-w-0 items-center justify-center gap-1.5">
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
      pacienteId: a.pacienteId,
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

  const passo = vista === "dia" ? 1 : 7
  const totalVisivel = colunas.reduce((s, c) => s + c.itens.filter((a) => a.status !== "desmarcado").length, 0)
  const subtitulo =
    vista === "dia"
      ? `${cap(longDateBR(data))} · ${totalVisivel} agendamento(s)`
      : `Semana de ${dateBR(diasSemana[0]).slice(0, 5)} a ${dateBR(diasSemana[diasSemana.length - 1])} · ${totalVisivel} agendamento(s)`

  const usarLista = vista === "semana" && isPhone
  const colMin = vista === "dia" ? 150 : 110

  return (
    <div>
      <PageHeader title="Agenda" subtitle={subtitulo} icon={<CalendarDays />}>
        <Button size="sm" onClick={novoBotao}>
          <Plus /> Novo agendamento
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-3 p-4">
        {/* toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={vista} onValueChange={(v) => setVista(v === "semana" ? "semana" : "dia")}>
            <TabsList>
              <TabsTrigger value="dia" className="px-3 text-[12px]">
                Dia
              </TabsTrigger>
              <TabsTrigger value="semana" className="px-3 text-[12px]">
                Semana
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-sm" aria-label={vista === "dia" ? "Dia anterior" : "Semana anterior"} onClick={() => irPara(addDays(data, -passo))}>
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="sm" onClick={() => irPara(hoje)} disabled={vista === "dia" ? data === hoje : mondayOf(hoje) === semanaIni}>
              Hoje
            </Button>
            <Button variant="outline" size="icon-sm" aria-label={vista === "dia" ? "Próximo dia" : "Próxima semana"} onClick={() => irPara(addDays(data, passo))}>
              <ChevronRight />
            </Button>
          </div>
          <Input
            type="date"
            value={data}
            onChange={(e) => validISO(e.target.value) && irPara(e.target.value)}
            className="h-8 w-[150px] bg-background text-[12px]"
            aria-label="Ir para a data"
          />
          <PrestadorSelect value={prest} onChange={setPrest} allLabel="Todos os profissionais" className="w-full sm:w-56" />
        </div>

        {colunas.length === 0 ? (
          <div className="rounded-[3px] border bg-background">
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
          <div className="max-h-[calc(100dvh-190px)] min-h-[320px] overflow-auto rounded-[3px] border bg-background">
            <div className="relative" style={{ minWidth: TIME_COL + colunas.length * colMin }}>
              {/* header */}
              <div className="sticky top-0 z-30 flex border-b bg-background">
                <div className="sticky left-0 z-10 shrink-0 border-r bg-background" style={{ width: TIME_COL }} />
                {colunas.map((c) => (
                  <div key={c.key} className="min-w-0 flex-1 border-r last:border-r-0" style={{ minWidth: colMin }}>
                    <button
                      type="button"
                      disabled={!c.onHeader}
                      onClick={c.onHeader}
                      title={c.onHeader ? (vista === "semana" ? "Ver este dia" : "Ver só este profissional") : undefined}
                      className={cn(
                        "flex w-full flex-col items-center px-2 py-1.5 text-center text-[12px] font-bold enabled:hover:bg-muted",
                        c.hoje && vista === "semana" && "bg-primary/10 text-primary",
                      )}
                    >
                      <span className="w-full truncate">{c.titulo}</span>
                      <span className="w-full truncate text-[11px] font-normal text-muted-foreground">
                        {c.sub ?? `${c.itens.filter((a) => a.status !== "desmarcado").length} agend.`}
                      </span>
                    </button>
                  </div>
                ))}
              </div>

              {/* body */}
              <div className="flex">
                <div className="sticky left-0 z-20 shrink-0 border-r bg-background" style={{ width: TIME_COL, height: alturaTotal }}>
                  {Array.from({ length: nSlots }, (_, i) => {
                    const m = gridIni + i * slot
                    const fora = m < horaIni || m >= horaFim
                    return (
                      <div
                        key={i}
                        className={cn(
                          "border-b pr-1.5 pt-0.5 text-right text-[11px] text-muted-foreground",
                          m % 60 === 0 && "font-bold text-foreground",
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
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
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
  pacMap: Map<string, { nome: string; celular?: string; telefone?: string }>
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
              "group/slot flex w-full items-start justify-end border-b px-1 text-[10px] text-transparent outline-none hover:bg-primary/10 hover:text-primary focus-visible:bg-primary/10 focus-visible:text-primary",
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
        const pac = pacMap.get(a.pacienteId)
        const nome = pac?.nome ?? "Paciente removido"
        const fim = fromMinutes(ini + a.duracao)
        const compacto = h < 44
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
              "absolute z-10 flex flex-col overflow-hidden rounded-[3px] border border-l-[4px] px-1.5 text-left text-[11px] leading-tight shadow-xs outline-none transition-shadow hover:z-20 hover:shadow-md focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring",
              compacto ? "justify-center py-0" : "py-1",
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
              <span className="flex min-w-0 items-center gap-1">
                <span className="size-2 shrink-0 rounded-full" style={{ background: st.color }} />
                <span className="font-bold">{a.hora}</span>
                <span className={cn("truncate", a.status === "desmarcado" && "line-through")}>{nome}</span>
              </span>
            ) : (
              <>
                <span className="flex min-w-0 items-center justify-between gap-1">
                  <span className="shrink-0 font-bold text-foreground">
                    {a.hora}
                    <span className="font-normal text-muted-foreground">–{fim}</span>
                  </span>
                  {h >= 56 ? (
                    <span className="min-w-0 truncate [&>*]:max-w-full [&>*]:truncate">
                      <StatusPill tone={st.tone}>{st.label}</StatusPill>
                    </span>
                  ) : (
                    <span className="size-2 shrink-0 rounded-full" style={{ background: st.color }} title={st.label} />
                  )}
                </span>
                <span className={cn("truncate text-[12px] font-bold text-foreground", a.status === "desmarcado" && "line-through")}>
                  {nome}
                </span>
                {mostrarPrest && pr && h >= 60 && <span className="truncate text-muted-foreground">{pr.apelido || pr.nome}</span>}
                {a.observacao && h >= 76 && <span className="truncate text-muted-foreground italic">{a.observacao}</span>}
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
  pacMap: Map<string, { nome: string }>
  onEdit: (a: Agendamento) => void
  onNovo: (data: string) => void
  onDia: (data: string) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      {colunas.map((c) => {
        const itens = [...c.itens].sort((a, b) => a.hora.localeCompare(b.hora))
        return (
          <section key={c.key} className={cn("rounded-[3px] border bg-background", c.hoje && "border-primary")}>
            <div className={cn("flex items-center justify-between gap-2 border-b px-3 py-2", c.hoje && "bg-primary/10")}>
              <button type="button" className="min-w-0 text-left" onClick={() => onDia(c.data)}>
                <span className={cn("block truncate text-[13px] font-bold", c.hoje && "text-primary")}>
                  {cap(weekdayBR(c.data))}, {dateBR(c.data)}
                  {c.hoje && " · Hoje"}
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  {itens.filter((a) => a.status !== "desmarcado").length} agendamento(s)
                </span>
              </button>
              <Button variant="outline" size="icon-sm" aria-label={`Agendar em ${dateBR(c.data)}`} onClick={() => onNovo(c.data)}>
                <Plus />
              </Button>
            </div>
            {itens.length === 0 ? (
              <p className="px-3 py-3 text-[12px] text-muted-foreground">Sem agendamentos.</p>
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
                        <span className="w-11 shrink-0 text-[13px] font-bold">{a.hora}</span>
                        <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: pr?.cor ?? "#ccc" }} />
                        <span className="min-w-0 flex-1">
                          <span className={cn("block truncate text-[13px]", a.status === "desmarcado" && "line-through")}>
                            {pacMap.get(a.pacienteId)?.nome ?? "Paciente removido"}
                          </span>
                          <span className="block truncate text-[11px] text-muted-foreground">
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
    if (!f.pacienteId) errs.pacienteId = "Selecione o paciente."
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
      pacienteId: f.pacienteId,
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
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            salvar()
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[15px] font-bold">
              <CalendarCheck className="size-5 text-primary" />
              {f.novo ? "Novo agendamento" : "Editar agendamento"}
            </DialogTitle>
            <DialogDescription className="text-[12px]">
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
                  style={{ color: STATUS_AGENDA[q.status].color }}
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
              {erros.pacienteId && <span className="text-[12px] text-destructive">{erros.pacienteId}</span>}
              {novoPac && (
                <div className="mt-1 flex flex-col gap-2 rounded-[3px] border border-dashed bg-muted/40 p-2 sm:flex-row sm:items-end">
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
                      className="h-8 bg-background text-[13px]"
                    />
                  </Field>
                  <Field label="Celular" htmlFor="ag-novo-cel" className="sm:w-40">
                    <Input
                      id="ag-novo-cel"
                      value={novoPac.celular}
                      inputMode="tel"
                      onChange={(e) => setNovoPac({ ...novoPac, celular: e.target.value })}
                      className="h-8 bg-background text-[13px]"
                    />
                  </Field>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" className="h-8" onClick={criarPaciente}>
                      Adicionar
                    </Button>
                    <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => setNovoPac(null)}>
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
              {erros.prestadorId && <span className="text-[12px] text-destructive">{erros.prestadorId}</span>}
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
                  className="h-8 text-[13px]"
                />
              </Field>
              {erros.data && <span className="text-[12px] text-destructive">{erros.data}</span>}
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
                    className="h-8 text-[13px]"
                  />
                </Field>
                {erros.hora && <span className="text-[12px] text-destructive">{erros.hora}</span>}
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
                    className="h-8 text-[13px]"
                  />
                </Field>
                {erros.duracao && <span className="text-[12px] text-destructive">{erros.duracao}</span>}
              </div>
            </div>

            <Field label="Observação" htmlFor="ag-obs" className="sm:col-span-2">
              <Textarea
                id="ag-obs"
                value={f.observacao}
                onChange={(e) => set("observacao", e.target.value)}
                rows={2}
                className="min-h-14 text-[13px] md:text-[13px]"
                placeholder="Ex.: retorno, trazer exames…"
              />
            </Field>
          </div>

          {choque && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[3px] border border-warning/50 bg-warning/10 p-2 text-[12px] text-[#7a5500]"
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
