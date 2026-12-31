import * as React from "react"
import { toast } from "sonner"
import {
  CalendarDays,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Download,
  HandCoins,
  History,
  NotebookPen,
  Paperclip,
  Plus,
  Printer,
  StickyNote,
  Stethoscope,
  Upload,
  UserRound,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ConfirmDelete, EmptyState, Field, PacienteSelect, PageHeader, escapeHTML, printHTML } from "@/components/common"
import { STATUS_AGENDA } from "@/lib/agenda"
import { useSession } from "@/lib/auth"
import { remove, todayISO, uid, upsert, useDB, type DB, type HistoricoPaciente } from "@/lib/db"
import { dateBR, money, weekdayBR } from "@/lib/format"
import { navigate, useQuery } from "@/lib/router"
import { cn } from "@/lib/utils"

const MAX_ARQUIVO = 2 * 1024 * 1024

type Tipo = "agenda" | "evolucao" | "ficha" | "anamnese" | "financeiro" | "tratamento" | "retorno" | "nota" | "arquivo"

const TIPOS: Record<Tipo, { label: string; icon: React.ReactNode; cor: string }> = {
  agenda: { label: "Agenda", icon: <CalendarDays />, cor: "bg-sky-600" },
  evolucao: { label: "Evolução", icon: <NotebookPen />, cor: "bg-violet-600" },
  ficha: { label: "Ficha clínica", icon: <Stethoscope />, cor: "bg-teal-600" },
  anamnese: { label: "Anamnese", icon: <ClipboardList />, cor: "bg-indigo-600" },
  financeiro: { label: "Financeiro", icon: <HandCoins />, cor: "bg-emerald-600" },
  tratamento: { label: "Tratamento", icon: <ClipboardCheck />, cor: "bg-amber-600" },
  retorno: { label: "Retorno", icon: <CalendarClock />, cor: "bg-orange-600" },
  nota: { label: "Anotação", icon: <StickyNote />, cor: "bg-yellow-600" },
  arquivo: { label: "Arquivo", icon: <Paperclip />, cor: "bg-slate-600" },
}

type Evento = {
  key: string
  /** YYYY-MM-DD, optionally followed by a time for ordering. */
  quando: string
  hora?: string
  tipo: Tipo
  titulo: string
  detalhe?: string
  historico?: HistoricoPaciente
}

function eventosDo(db: DB, pacienteId: string): Evento[] {
  const ev: Evento[] = []
  const prest = (id?: string) => {
    const p = db.prestadores.find((x) => x.id === id)
    return p ? p.apelido || p.nome : ""
  }

  for (const a of db.agendamentos.filter((x) => x.pacienteId === pacienteId)) {
    ev.push({
      key: "ag-" + a.id,
      quando: `${a.data} ${a.hora}`,
      hora: a.hora,
      tipo: "agenda",
      titulo: `Consulta — ${STATUS_AGENDA[a.status]?.label ?? a.status}`,
      detalhe: [prest(a.prestadorId), `${a.duracao} min`, a.observacao].filter(Boolean).join(" · "),
    })
  }
  for (const e of db.evolucoes.filter((x) => x.pacienteId === pacienteId)) {
    ev.push({ key: "ev-" + e.id, quando: e.data, tipo: "evolucao", titulo: "Evolução clínica", detalhe: [prest(e.prestadorId), e.texto].filter(Boolean).join(" — ") })
  }
  for (const i of db.fichaItens.filter((x) => x.pacienteId === pacienteId)) {
    const dente = i.dente ? ` · dente ${i.dente}${i.faces ? ` (${i.faces})` : ""}` : ""
    ev.push({
      key: "fi-" + i.id,
      quando: i.data,
      tipo: "ficha",
      titulo: `${i.descricao}${dente}`,
      detalhe: [i.status.charAt(0).toUpperCase() + i.status.slice(1), money(i.valor), prest(i.prestadorId)].filter(Boolean).join(" · "),
    })
  }
  for (const a of db.anamneses.filter((x) => x.pacienteId === pacienteId)) {
    ev.push({ key: "an-" + a.id, quando: a.data, tipo: "anamnese", titulo: "Anamnese preenchida", detalhe: a.observacoes })
  }
  for (const c of db.receber.filter((x) => x.pacienteId === pacienteId)) {
    ev.push({
      key: "cr-" + c.id,
      quando: c.vencimento,
      tipo: "financeiro",
      titulo: `Conta a receber: ${c.descricao}`,
      detalhe: `${money(c.valor)} · vencimento ${dateBR(c.vencimento)}${c.pagoEm ? "" : " · em aberto"}`,
    })
    if (c.pagoEm) {
      ev.push({
        key: "pg-" + c.id,
        quando: c.pagoEm,
        tipo: "financeiro",
        titulo: `Pagamento recebido: ${c.descricao}`,
        detalhe: `${money(c.valor)}${c.formaPagamento ? ` · ${c.formaPagamento}` : ""}`,
      })
    }
  }
  for (const t of db.tratamentos.filter((x) => x.pacienteId === pacienteId)) {
    ev.push({ key: "tr-" + t.id, quando: t.abertura, tipo: "tratamento", titulo: `Tratamento aberto: ${t.titulo}`, detalhe: prest(t.prestadorId) })
    if (t.aprovadoEm) ev.push({ key: "tra-" + t.id, quando: t.aprovadoEm, tipo: "tratamento", titulo: `Tratamento aprovado: ${t.titulo}` })
    if (t.finalizadoEm)
      ev.push({ key: "trf-" + t.id, quando: t.finalizadoEm, tipo: "tratamento", titulo: `Tratamento finalizado: ${t.titulo}`, detalhe: t.motivoFinalizacao })
  }
  for (const r of db.retornos.filter((x) => x.pacienteId === pacienteId)) {
    ev.push({
      key: "rt-" + r.id,
      quando: r.realizadoEm ?? r.previsao,
      tipo: "retorno",
      titulo: r.realizadoEm ? "Retorno realizado" : "Retorno previsto",
      detalhe: [r.motivo, prest(r.prestadorId), r.obs].filter(Boolean).join(" · "),
    })
  }
  for (const h of db.historico.filter((x) => x.pacienteId === pacienteId)) {
    ev.push({ key: "hi-" + h.id, quando: h.data, tipo: h.tipo, titulo: h.titulo, detalhe: h.texto, historico: h })
  }
  return ev.sort((a, b) => b.quando.localeCompare(a.quando) || a.key.localeCompare(b.key))
}

function nomeUsuario(db: DB, userId?: string) {
  return db.usuarios.find((u) => u.id === userId)?.nome
}

export default function Timeline() {
  const db = useDB()
  const session = useSession()
  const pacienteId = useQuery().get("paciente") ?? ""
  const paciente = db.pacientes.find((p) => p.id === pacienteId)
  const [nota, setNota] = React.useState(false)
  const [filtro, setFiltro] = React.useState<Tipo | "todos">("todos")
  const fileRef = React.useRef<HTMLInputElement>(null)
  const hoje = todayISO()

  const todos = React.useMemo(() => (paciente ? eventosDo(db, paciente.id) : []), [db, paciente])
  const eventos = filtro === "todos" ? todos : todos.filter((e) => e.tipo === filtro)
  const tiposPresentes = (Object.keys(TIPOS) as Tipo[]).filter((t) => todos.some((e) => e.tipo === t))

  const escolherPaciente = (v: string) => navigate("/app/timeline" + (v ? "?paciente=" + encodeURIComponent(v) : ""))

  const onArquivo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file || !paciente) return
    if (file.size > MAX_ARQUIVO) {
      toast.error(`O arquivo "${file.name}" tem mais de 2 MB. Reduza o tamanho e tente novamente.`)
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      upsert("historico", {
        id: uid(),
        pacienteId: paciente.id,
        data: todayISO(),
        tipo: "arquivo",
        titulo: file.name,
        arquivoNome: file.name,
        arquivoTipo: file.type || "application/octet-stream",
        arquivoDados: String(reader.result),
        usuario: nomeUsuario(db, session?.userId),
      })
      toast.success("Arquivo anexado à timeline.")
    }
    reader.onerror = () => toast.error("Não foi possível ler o arquivo.")
    reader.readAsDataURL(file)
  }

  const imprimir = () => {
    if (!paciente) return
    const linhas = eventos
      .map(
        (e) => `<tr><td style="white-space:nowrap">${dateBR(e.quando)}${e.hora ? " " + e.hora : ""}</td><td>${TIPOS[e.tipo].label}</td><td><b>${escapeHTML(
          e.titulo,
        )}</b>${e.detalhe ? `<br/>${escapeHTML(e.detalhe).replace(/\n/g, "<br/>")}` : ""}${
          e.historico?.tipo === "arquivo" ? `<br/><i>Arquivo anexado: ${escapeHTML(e.historico.arquivoNome ?? e.titulo)}</i>` : ""
        }</td></tr>`,
      )
      .join("")
    printHTML(
      `Timeline — ${paciente.nome}`,
      `<h2 style="margin:0">${escapeHTML(db.conta.nomeClinica || "Clínica odontológica")}</h2>
       <h3>Timeline do paciente: ${escapeHTML(paciente.nome)}</h3>
       <p>Emitido em ${dateBR(hoje)}${filtro !== "todos" ? ` · filtro: ${TIPOS[filtro].label}` : ""}</p>
       <table><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th></tr></thead><tbody>${linhas || `<tr><td colspan="3">Nenhum registro.</td></tr>`}</tbody></table>`,
    )
  }

  return (
    <div>
      <PageHeader title="Timeline do paciente" subtitle="Histórico completo de atendimentos, finanças, anotações e arquivos" icon={<History />}>
        {paciente && (
          <>
            <Button variant="outline" onClick={() => navigate("/app/pacientes/" + paciente.id)}>
              <UserRound /> Abrir paciente
            </Button>
            <Button variant="outline" onClick={imprimir}>
              <Printer /> Imprimir
            </Button>
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <Upload /> Novo arquivo
            </Button>
            <Button onClick={() => setNota(true)}>
              <Plus /> Nova anotação
            </Button>
          </>
        )}
      </PageHeader>
      <input ref={fileRef} type="file" className="hidden" onChange={onArquivo} />

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Paciente" htmlFor="tl-pac" className="w-full max-w-md">
            <PacienteSelect id="tl-pac" value={paciente ? pacienteId : ""} onChange={escolherPaciente} />
          </Field>
        </div>

        {!paciente ? (
          <div className="overflow-hidden rounded-xl border bg-card">
            <EmptyState text="Selecione um paciente para ver a timeline." />
          </div>
        ) : (
          <>
            {tiposPresentes.length > 1 && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar por tipo">
                <Button size="xs" variant={filtro === "todos" ? "default" : "outline"} onClick={() => setFiltro("todos")}>
                  Todos ({todos.length})
                </Button>
                {tiposPresentes.map((t) => (
                  <Button key={t} size="xs" variant={filtro === t ? "default" : "outline"} onClick={() => setFiltro(t)}>
                    {TIPOS[t].icon} {TIPOS[t].label} ({todos.filter((e) => e.tipo === t).length})
                  </Button>
                ))}
              </div>
            )}
            <div className="overflow-hidden rounded-xl border bg-card p-4">
              {eventos.length === 0 ? (
                <EmptyState text="Nenhum registro para este paciente ainda.">
                  <Button size="sm" variant="outline" onClick={() => setNota(true)}>
                    <Plus /> Nova anotação
                  </Button>
                </EmptyState>
              ) : (
                <ol className="relative ml-4 border-l border-border">
                  {eventos.map((e) => (
                    <EventoItem key={e.key} e={e} futuro={e.quando.slice(0, 10) > hoje} />
                  ))}
                </ol>
              )}
            </div>
          </>
        )}
      </div>

      {paciente && <NotaDialog open={nota} pacienteId={paciente.id} onClose={() => setNota(false)} />}
    </div>
  )
}

function EventoItem({ e, futuro }: { e: Evento; futuro: boolean }) {
  const t = TIPOS[e.tipo]
  const h = e.historico
  const data = e.quando.slice(0, 10)
  const ehImagem = h?.tipo === "arquivo" && !!h.arquivoDados && (h.arquivoTipo ?? "").startsWith("image/")
  return (
    <li className="relative mb-5 min-w-0 pl-6 last:mb-0">
      <span
        className={cn(
          "absolute top-0 -left-[13px] flex size-[26px] items-center justify-center rounded-full text-white ring-4 ring-background [&_svg]:size-3.5",
          t.cor,
          futuro && "opacity-60",
        )}
        aria-hidden
      >
        {t.icon}
      </span>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">
              {dateBR(data)}
              {e.hora ? ` · ${e.hora}` : ""}
            </span>
            <span>{weekdayBR(data, "short")}</span>
            <span>· {t.label}</span>
            {futuro && <span className="font-semibold text-primary">· futuro</span>}
            {h?.usuario && <span>· por {h.usuario}</span>}
          </div>
          <p className="text-sm font-semibold break-words text-foreground">{e.titulo}</p>
          {e.detalhe && <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">{e.detalhe}</p>}
          {h?.tipo === "arquivo" && h.arquivoDados && (
            <div className="mt-1.5">
              {ehImagem ? (
                <a href={h.arquivoDados} download={h.arquivoNome ?? h.titulo} title="Baixar imagem">
                  <img src={h.arquivoDados} alt={h.titulo} className="max-h-40 max-w-full rounded-lg border object-contain" />
                </a>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-auto min-h-8 max-w-full py-1 text-left whitespace-normal wrap-anywhere"
                  render={<a href={h.arquivoDados} download={h.arquivoNome ?? h.titulo} />}
                  nativeButton={false}
                >
                  <Download /> Baixar {h.arquivoNome ?? "arquivo"}
                </Button>
              )}
            </div>
          )}
        </div>
        {h && (
          <ConfirmDelete
            what={h.tipo === "arquivo" ? `o arquivo "${h.titulo}"` : `a anotação "${h.titulo}"`}
            onConfirm={() => {
              remove("historico", h.id)
              toast.success(h.tipo === "arquivo" ? "Arquivo excluído." : "Anotação excluída.")
            }}
          />
        )}
      </div>
    </li>
  )
}

function NotaDialog({ open, pacienteId, onClose }: { open: boolean; pacienteId: string; onClose: () => void }) {
  const db = useDB()
  const session = useSession()
  const [titulo, setTitulo] = React.useState("")
  const [texto, setTexto] = React.useState("")
  const [data, setData] = React.useState(todayISO())
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (open) {
      setTitulo("")
      setTexto("")
      setData(todayISO())
      setErro("")
    }
  }, [open])

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    const t = titulo.trim() || texto.trim().split("\n")[0].slice(0, 60)
    if (!t) return setErro("Escreva a anotação.")
    if (!data) return setErro("Informe a data.")
    upsert("historico", {
      id: uid(),
      pacienteId,
      data,
      tipo: "nota",
      titulo: t,
      texto: texto.trim() || undefined,
      usuario: nomeUsuario(db, session?.userId),
    })
    toast.success("Anotação incluída.")
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={salvar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Nova anotação</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Título" htmlFor="nt-tit" className="sm:col-span-2">
              <Input id="nt-tit" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Contato telefônico" />
            </Field>
            <Field label="Data" htmlFor="nt-data">
              <Input id="nt-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
            </Field>
            <Field label="Anotação" htmlFor="nt-txt" className="sm:col-span-3">
              <Textarea id="nt-txt" value={texto} onChange={(e) => setTexto(e.target.value)} rows={5} className="text-sm" />
            </Field>
          </div>
          {erro && <p className="text-sm text-destructive">{erro}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
            <Button type="submit">Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
