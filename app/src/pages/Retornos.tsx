import * as React from "react"
import { nomesCurtos, nomeSaudacao } from "@/pages/paciente/util"
import { toast } from "sonner"
import { CalendarClock, CalendarPlus, CircleCheck, MessageCircle, Pencil, Plus, Undo2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  ConfirmDelete,
  EmptyState,
  Field,
  PacienteSelect,
  ItemMovel, ListaMovel, PageHeader,
  PrestadorSelect,
  SimpleSelect,
  StatusPill,
} from "@/components/common"
import { remove, toISODate, todayISO, uid, upsert, useDB, type Paciente, type Retorno } from "@/lib/db"
import { dateBR, parseISO } from "@/lib/format"
import { navigate, useQuery } from "@/lib/router"
import { cn } from "@/lib/utils"

type Filtro = "mes" | "proximo" | "atrasados" | "todos" | "realizados"
type Situacao = "pendente" | "atrasado" | "realizado"

const FILTROS: { id: Filtro; label: string }[] = [
  { id: "mes", label: "Este mês" },
  { id: "proximo", label: "Próximo mês" },
  { id: "atrasados", label: "Atrasados" },
  { id: "todos", label: "Todos" },
  { id: "realizados", label: "Realizados" },
]

const SITUACAO: Record<Situacao, { label: string; tone: "ok" | "warn" | "bad" }> = {
  pendente: { label: "Pendente", tone: "warn" },
  atrasado: { label: "Atrasado", tone: "bad" },
  realizado: { label: "Realizado", tone: "ok" },
}

function situacao(r: Retorno, hoje: string): Situacao {
  if (r.realizadoEm) return "realizado"
  return r.previsao < hoje ? "atrasado" : "pendente"
}

function mesRange(offset: number) {
  const now = new Date()
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)
  return { from: toISODate(first), to: toISODate(last) }
}

function mesAno(iso: string) {
  const s = parseISO(iso).toLocaleDateString("pt-BR", { month: "short", year: "numeric" }).replace(".", "").replace(" de ", "/")
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Phone digits with Brazil's country code, or "" when the patient has no usable number. */
function waNumero(p?: Paciente): string {
  let d = (p?.celular || p?.telefone || "").replace(/\D/g, "")
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2)
  if (d.startsWith("0")) d = d.replace(/^0+/, "")
  return d.length >= 10 ? "55" + d : ""
}

export default function Retornos() {
  const db = useDB()
  const nomeCurto = React.useMemo(() => nomesCurtos(db.pacientes), [db.pacientes])
  const hoje = todayISO()
  const query = useQuery()
  const qPaciente = query.get("paciente") ?? ""
  const pacienteFiltro = db.pacientes.some((p) => p.id === qPaciente) ? qPaciente : ""
  const pacienteNome = db.pacientes.find((p) => p.id === pacienteFiltro)?.nome

  const [filtro, setFiltro] = React.useState<Filtro>(pacienteFiltro ? "todos" : "mes")
  const [prestador, setPrestador] = React.useState("todos")
  const [edit, setEdit] = React.useState<Retorno | null>(null)

  const pac = (id: string) => db.pacientes.find((p) => p.id === id)
  const prest = (id?: string) => db.prestadores.find((p) => p.id === id)

  const base = db.retornos
    .filter((r) => !pacienteFiltro || r.pacienteId === pacienteFiltro)
    .filter((r) => prestador === "todos" || r.prestadorId === prestador)

  const doFiltro = (f: Filtro) => {
    const mes = mesRange(0)
    const prox = mesRange(1)
    return base.filter((r) => {
      const st = situacao(r, hoje)
      if (f === "mes") return st !== "realizado" && r.previsao >= mes.from && r.previsao <= mes.to
      if (f === "proximo") return st !== "realizado" && r.previsao >= prox.from && r.previsao <= prox.to
      if (f === "atrasados") return st === "atrasado"
      if (f === "realizados") return st === "realizado"
      return true
    })
  }

  const lista = doFiltro(filtro).sort((a, b) =>
    filtro === "realizados"
      ? (b.realizadoEm ?? "").localeCompare(a.realizadoEm ?? "")
      : a.previsao.localeCompare(b.previsao) || (pac(a.pacienteId)?.nome ?? "").localeCompare(pac(b.pacienteId)?.nome ?? ""),
  )

  const novo = (): Retorno => ({
    id: uid(),
    pacienteId: pacienteFiltro,
    prestadorId: pacienteFiltro ? pac(pacienteFiltro)?.prestadorId : undefined,
    previsao: todayISO(db.conta.prazoRetornoDias || 180),
  })

  const marcar = (r: Retorno, feito: boolean) => {
    upsert("retornos", { ...r, realizadoEm: feito ? todayISO() : undefined })
    toast.success(feito ? "Retorno marcado como realizado." : "Retorno voltou para pendente.")
  }

  const whatsapp = (r: Retorno) => {
    const p = pac(r.pacienteId)
    const numero = waNumero(p)
    if (!p || !numero) return toast.error("Este paciente não tem celular cadastrado.")
    const clinica = db.conta.nomeClinica || "clínica"
    const primeiro = nomeSaudacao(p)
    const texto =
      `Olá, ${primeiro}! Aqui é da ${clinica}. ` +
      `Está chegando a hora da sua consulta de retorno (prevista para ${dateBR(r.previsao)}). ` +
      `Responda esta mensagem para combinarmos o melhor dia e horário. Até breve!`
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, "_blank", "noopener")
    upsert("mensagens", {
      id: uid(),
      quando: new Date().toISOString(),
      canal: "whatsapp",
      destinatario: p.nome,
      endereco: numero,
      assunto: "Lembrete de retorno",
      texto,
      pacienteId: p.id,
    })
  }

  const acoes = (r: Retorno) => (
    <div className="flex justify-end gap-1">
      {r.realizadoEm ? (
        <Button variant="ghost" size="icon-sm" title="Desfazer realizado" aria-label="Desfazer realizado" onClick={() => marcar(r, false)}>
          <Undo2 />
        </Button>
      ) : (
        <>
          <Button variant="outline" size="sm" onClick={() => marcar(r, true)} title="Marcar realizado">
            <CircleCheck /> Realizado
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Agendar"
            aria-label="Agendar"
            onClick={() => navigate("/app/agenda?paciente=" + encodeURIComponent(r.pacienteId))}
          >
            <CalendarPlus />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title={waNumero(pac(r.pacienteId)) ? "Lembrar por WhatsApp" : "Paciente sem celular"}
            aria-label="WhatsApp"
            disabled={!waNumero(pac(r.pacienteId))}
            className="text-success hover:text-success"
            onClick={() => whatsapp(r)}
          >
            <MessageCircle />
          </Button>
        </>
      )}
      <Button variant="ghost" size="icon-sm" title="Editar" aria-label="Editar" onClick={() => setEdit({ ...r })}>
        <Pencil />
      </Button>
      <ConfirmDelete
        what={`o retorno de ${pac(r.pacienteId)?.nome ?? "paciente"} previsto para ${dateBR(r.previsao)}`}
        onConfirm={() => {
          remove("retornos", r.id)
          toast.success("Retorno excluído.")
        }}
      />
    </div>
  )

  return (
    <div>
      <PageHeader
        title="Controle de retornos"
        subtitle={pacienteNome ? `Retornos de ${pacienteNome}` : `${db.retornos.filter((r) => situacao(r, hoje) === "atrasado").length} atrasado(s)`}
        icon={<CalendarClock />}
      >
        <Button onClick={() => setEdit(novo())}>
          <Plus /> Novo retorno
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filtro rápido">
            {FILTROS.map((f) => {
              const n = doFiltro(f.id).length
              return (
                <Button
                  key={f.id}
                  size="sm"
                  variant={filtro === f.id ? "default" : "outline"}
                  aria-pressed={filtro === f.id}
                  onClick={() => setFiltro(f.id)}
                >
                  {f.label}
                  <span className={cn("rounded-full px-1.5 text-xs", filtro === f.id ? "bg-black/20" : "bg-muted")}>{n}</span>
                </Button>
              )
            })}
          </div>
          <Field label="Profissional" htmlFor="ret-prest" className="w-[180px]">
            <PrestadorSelect id="ret-prest" value={prestador} onChange={(v) => setPrestador(v || "todos")} allLabel="Todos" />
          </Field>
          {pacienteNome && (
            <Button variant="outline" size="sm" className="mb-0.5" onClick={() => navigate("/app/retornos")}>
              <X /> Paciente: {pacienteNome}
            </Button>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text="Nenhum retorno encontrado neste filtro.">
              <Button size="sm" variant="outline" onClick={() => setEdit(novo())}>
                <Plus /> Programar retorno
              </Button>
            </EmptyState>
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Prestador</TableHead>
                      <TableHead>Paciente</TableHead>
                      <TableHead>Previsão</TableHead>
                      <TableHead>Motivo</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.map((r) => {
                      const st = situacao(r, hoje)
                      const p = pac(r.pacienteId)
                      const pr = prest(r.prestadorId)
                      const fone = p?.celular || p?.telefone
                      return (
                        <TableRow key={r.id}>
                          <TableCell className="text-sm whitespace-nowrap">
                            {pr ? (
                              <span className="flex items-center gap-1.5">
                                <span className="size-2.5 rounded-full" style={{ background: pr.cor }} />
                                {pr.apelido || pr.nome}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="w-[50%] max-w-0">
                            <button
                              type="button"
                              className="block max-w-full text-left font-semibold whitespace-normal wrap-anywhere hover:text-primary hover:underline"
                              title={p?.nome}
                              onClick={() => p && navigate("/app/pacientes/" + p.id)}
                            >
                              {nomeCurto(r.pacienteId)}
                            </button>
                            {fone && <span className="block text-xs text-muted-foreground">{fone}</span>}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <span className={cn("block font-semibold", st === "atrasado" && "text-destructive")}>{mesAno(r.previsao)}</span>
                            <span className="block text-xs text-muted-foreground">{dateBR(r.previsao)}</span>
                          </TableCell>
                          <TableCell className="w-[50%] max-w-0 text-sm">
                            <span className="block truncate" title={r.motivo}>{r.motivo || <span className="text-muted-foreground">—</span>}</span>
                            {r.obs && <span className="block truncate text-xs text-muted-foreground" title={r.obs}>{r.obs}</span>}
                          </TableCell>
                          <TableCell>
                            <StatusPill tone={SITUACAO[st].tone}>{SITUACAO[st].label}</StatusPill>
                            {r.realizadoEm && <span className="block text-xs text-muted-foreground">em {dateBR(r.realizadoEm)}</span>}
                          </TableCell>
                          <TableCell className="text-right">
                            {acoes(r)}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
              <ListaMovel>
                {lista.map((r) => {
                  const st = situacao(r, hoje)
                  const p = pac(r.pacienteId)
                  const pr = prest(r.prestadorId)
                  return (
                    <ItemMovel
                      key={r.id}
                      titulo={nomeCurto(r.pacienteId)}
                      onAbrir={p && (() => navigate("/app/pacientes/" + p.id))}
                      detalhe={
                        <>
                          {[r.motivo, pr && (pr.apelido || pr.nome)].filter(Boolean).join(" · ")}
                          {r.obs && <span className="block">{r.obs}</span>}
                          <span className={cn("block", st === "atrasado" && "font-medium text-destructive")}>
                            {r.realizadoEm ? `Realizado em ${dateBR(r.realizadoEm)}` : `Previsto para ${dateBR(r.previsao)}`}
                          </span>
                        </>
                      }
                      status={<StatusPill tone={SITUACAO[st].tone}>{SITUACAO[st].label}</StatusPill>}
                      acoes={acoes(r)}
                    />
                  )
                })}
              </ListaMovel>
            </>
          )}
        </div>
      </div>

      <RetornoDialog item={edit} onClose={() => setEdit(null)} />
    </div>
  )
}

function RetornoDialog({ item, onClose }: { item: Retorno | null; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState<Retorno | null>(item)
  const [realizado, setRealizado] = React.useState(false)
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (item) {
      setF(item)
      setRealizado(!!item.realizadoEm)
      setErro("")
    }
  }, [item])

  const isNovo = !!item && !db.retornos.some((r) => r.id === item.id)
  const set = <K extends keyof Retorno>(k: K, v: Retorno[K]) => setF((s) => (s ? { ...s, [k]: v } : s))
  const motivos = db.auxiliares.filter((a) => a.tabela === "motivos-retorno").map((a) => a.nome).sort((a, b) => a.localeCompare(b))
  const motivoOpts = [...motivos, ...(f?.motivo && !motivos.includes(f.motivo) ? [f.motivo] : [])].map((m) => ({ value: m, label: m }))

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!f) return
    if (!f.pacienteId) return setErro("Selecione o paciente.")
    if (!f.previsao) return setErro("Informe a data prevista.")
    if (realizado && !f.realizadoEm) return setErro("Informe a data em que o retorno foi realizado.")
    upsert("retornos", {
      ...f,
      prestadorId: f.prestadorId || undefined,
      motivo: f.motivo?.trim() || undefined,
      obs: f.obs?.trim() || undefined,
      realizadoEm: realizado ? f.realizadoEm : undefined,
    })
    toast.success(isNovo ? "Retorno programado." : "Retorno atualizado.")
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {f && (
          <form onSubmit={salvar} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{isNovo ? "Novo retorno" : "Editar retorno"}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Paciente *" htmlFor="rd-pac" className="sm:col-span-2">
                <PacienteSelect
                  id="rd-pac"
                  value={f.pacienteId}
                  onChange={(v) => {
                    set("pacienteId", v)
                    const pr = db.pacientes.find((p) => p.id === v)?.prestadorId
                    if (pr && !f.prestadorId) set("prestadorId", pr)
                  }}
                />
              </Field>
              <Field label="Profissional" htmlFor="rd-prest">
                <PrestadorSelect id="rd-prest" value={f.prestadorId ?? ""} onChange={(v) => set("prestadorId", v || undefined)} />
              </Field>
              <Field label="Previsão *" htmlFor="rd-prev">
                <Input id="rd-prev" type="date" value={f.previsao} onChange={(e) => set("previsao", e.target.value)} />
              </Field>
              <Field label="Motivo" htmlFor="rd-mot" className="sm:col-span-2">
                {motivoOpts.length ? (
                  <SimpleSelect id="rd-mot" value={f.motivo ?? ""} onChange={(v) => set("motivo", v || undefined)} options={motivoOpts} placeholder="Selecione o motivo" />
                ) : (
                  <>
                    <Input id="rd-mot" value={f.motivo ?? ""} onChange={(e) => set("motivo", e.target.value)} placeholder="Ex.: Revisão semestral" />
                    <span className="text-xs text-muted-foreground">Dica: cadastre motivos em Tabelas auxiliares → Motivos de retorno.</span>
                  </>
                )}
              </Field>
              <Field label="Observações" htmlFor="rd-obs" className="sm:col-span-2">
                <Textarea id="rd-obs" value={f.obs ?? ""} onChange={(e) => set("obs", e.target.value)} rows={2} className="text-sm" />
              </Field>
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <Checkbox
                  checked={realizado}
                  onCheckedChange={(c) => {
                    setRealizado(!!c)
                    if (c && !f.realizadoEm) set("realizadoEm", todayISO())
                  }}
                />
                Retorno realizado
              </label>
              {realizado && (
                <Field label="Realizado em" htmlFor="rd-real">
                  <Input id="rd-real" type="date" value={f.realizadoEm ?? ""} onChange={(e) => set("realizadoEm", e.target.value)} />
                </Field>
              )}
            </div>
            {erro && <p className="text-sm text-destructive">{erro}</p>}
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
              <Button type="submit">Salvar</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
