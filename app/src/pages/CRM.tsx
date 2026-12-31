import * as React from "react"
import { ArrowRight, Handshake, MoreVertical, Pencil, Phone, Plus, Search, UserPlus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ConfirmDelete, Field, PageHeader, SimpleSelect } from "@/components/common"
import { remove, todayISO, uid, updateDB, upsert, useDB, type EtapaLead, type Lead, type Paciente } from "@/lib/db"
import { matches, money, parseISO, parseMoney } from "@/lib/format"
import { navigate } from "@/lib/router"
import { cn } from "@/lib/utils"

const ETAPAS: { id: EtapaLead; label: string; cor: string }[] = [
  { id: "novo", label: "Novos contatos", cor: "#21aaad" },
  { id: "contato", label: "Em contato", cor: "#3b82f6" },
  { id: "orcamento", label: "Orçamento enviado", cor: "#e6a100" },
  { id: "ganho", label: "Fechados", cor: "#27ae60" },
  { id: "perdido", label: "Perdidos", cor: "#c0392b" },
]
const etapaLabel = (e: EtapaLead) => ETAPAS.find((x) => x.id === e)?.label ?? e

function diasDesde(iso: string) {
  const d = Math.floor((parseISO(todayISO()).getTime() - parseISO(iso).getTime()) / 86400000)
  if (d <= 0) return "hoje"
  if (d === 1) return "há 1 dia"
  return `há ${d} dias`
}

type Form = { nome: string; telefone: string; email: string; interesse: string; valor: string; etapa: EtapaLead; obs: string }
const EMPTY: Form = { nome: "", telefone: "", email: "", interesse: "", valor: "", etapa: "novo", obs: "" }

export default function CRM() {
  const db = useDB()
  const [busca, setBusca] = React.useState("")
  const [editId, setEditId] = React.useState<string | null>(null) // "" = new lead
  const [form, setForm] = React.useState<Form>(EMPTY)
  const [dragId, setDragId] = React.useState<string | null>(null)
  const [overCol, setOverCol] = React.useState<EtapaLead | null>(null)

  const leads = db.leads.filter(
    (l) => matches(l.nome, busca) || matches(l.interesse, busca) || matches(l.telefone, busca) || matches(l.email, busca),
  )

  function abrir(lead?: Lead, etapa: EtapaLead = "novo") {
    setEditId(lead?.id ?? "")
    setForm(
      lead
        ? {
            nome: lead.nome,
            telefone: lead.telefone ?? "",
            email: lead.email ?? "",
            interesse: lead.interesse ?? "",
            valor: lead.valor ? String(lead.valor).replace(".", ",") : "",
            etapa: lead.etapa,
            obs: lead.obs ?? "",
          }
        : { ...EMPTY, etapa },
    )
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault()
    const nome = form.nome.trim()
    if (!nome) {
      toast.error("Informe o nome do contato.")
      return
    }
    const old = db.leads.find((l) => l.id === editId)
    const lead: Lead = {
      id: old?.id ?? uid(),
      criadoEm: old?.criadoEm ?? todayISO(),
      nome,
      telefone: form.telefone.trim() || undefined,
      email: form.email.trim() || undefined,
      interesse: form.interesse.trim() || undefined,
      valor: parseMoney(form.valor) || undefined,
      etapa: form.etapa,
      obs: form.obs.trim() || undefined,
    }
    upsert("leads", lead)
    setEditId(null)
    toast.success(old ? "Contato atualizado." : "Contato adicionado.")
  }

  function mover(id: string, etapa: EtapaLead) {
    const lead = db.leads.find((l) => l.id === id)
    if (!lead || lead.etapa === etapa) return
    upsert("leads", { ...lead, etapa })
    toast.success(`${lead.nome} movido para "${etapaLabel(etapa)}".`)
  }

  function converter(lead: Lead) {
    const existente = db.pacientes.find((p) => p.nome.trim().toLowerCase() === lead.nome.trim().toLowerCase())
    if (existente && !window.confirm(`Já existe um paciente chamado "${existente.nome}". Criar outro cadastro mesmo assim?`)) return
    const paciente: Paciente = {
      id: uid(),
      nome: lead.nome.trim(),
      celular: lead.telefone,
      email: lead.email,
      observacoes: [lead.interesse && `Interesse: ${lead.interesse}`, lead.obs].filter(Boolean).join("\n") || undefined,
      ativo: true,
      criadoEm: todayISO(),
    }
    updateDB((d) => ({
      ...d,
      pacientes: [...d.pacientes, paciente],
      leads: d.leads.map((l) => (l.id === lead.id ? { ...l, etapa: "ganho" } : l)),
    }))
    toast.success(`${paciente.nome} cadastrado como paciente.`, {
      action: { label: "Abrir cadastro", onClick: () => navigate("/app/pacientes/" + paciente.id) },
    })
  }

  function onDrop(e: React.DragEvent, etapa: EtapaLead) {
    e.preventDefault()
    const id = e.dataTransfer.getData("text/plain") || dragId
    setOverCol(null)
    setDragId(null)
    if (id) mover(id, etapa)
  }

  const total = leads.filter((l) => l.etapa !== "perdido").reduce((s, l) => s + (l.valor ?? 0), 0)

  return (
    <div>
      <PageHeader
        title="CRM de vendas"
        subtitle={`${leads.length} contato(s) · ${money(total)} em negociação e fechados`}
        icon={<Handshake />}
      >
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute top-2 left-2 size-4 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar contato"
            aria-label="Buscar contato"
            className="pl-8 text-sm md:text-sm"
          />
        </div>
        <Button onClick={() => abrir()}>
          <Plus /> Novo contato
        </Button>
      </PageHeader>

      <div className="page-body grid gap-4 md:grid-flow-col md:auto-cols-[minmax(200px,1fr)] md:items-start md:overflow-x-auto">
        {ETAPAS.map((col) => {
          const items = leads.filter((l) => l.etapa === col.id).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
          const soma = items.reduce((s, l) => s + (l.valor ?? 0), 0)
          return (
            <section
              key={col.id}
              aria-label={col.label}
              onDragOver={(e) => {
                e.preventDefault()
                e.dataTransfer.dropEffect = "move"
                if (overCol !== col.id) setOverCol(col.id)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverCol((c) => (c === col.id ? null : c))
              }}
              onDrop={(e) => onDrop(e, col.id)}
              className={cn(
                "flex min-w-0 flex-col rounded-xl border bg-muted transition-colors",
                overCol === col.id && "border-primary bg-primary/5",
              )}
            >
              <header className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold wrap-anywhere">
                    <span aria-hidden className="mr-2 inline-block size-2.5 rounded-full" style={{ background: col.cor }} />
                    {col.label} <span className="font-normal text-muted-foreground">({items.length})</span>
                  </h2>
                  <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">
                    {money(soma)}
                  </p>
                </div>
                <Button variant="ghost" size="icon-sm" aria-label={`Novo contato em ${col.label}`} title="Novo contato nesta etapa" onClick={() => abrir(undefined, col.id)}>
                  <Plus />
                </Button>
              </header>
              <div className="flex max-h-[60dvh] min-h-[80px] flex-col gap-2 overflow-y-auto px-2 pb-2 md:max-h-[calc(100dvh-260px)]">
                {items.length === 0 && (
                  <p className="rounded-lg border border-dashed px-2 py-4 text-center text-sm text-muted-foreground">
                    Arraste um contato para cá
                  </p>
                )}
                {items.map((l) => (
                  <article
                    key={l.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", l.id)
                      e.dataTransfer.effectAllowed = "move"
                      setDragId(l.id)
                    }}
                    onDragEnd={() => {
                      setDragId(null)
                      setOverCol(null)
                    }}
                    className={cn(
                      "cursor-grab overflow-hidden rounded-xl border bg-card p-3 text-sm shadow-xs active:cursor-grabbing",
                      dragId === l.id && "opacity-50",
                    )}
                  >
                    <div className="flex items-start gap-1">
                      <button
                        type="button"
                        onClick={() => abrir(l)}
                        className="min-w-0 flex-1 text-left wrap-anywhere text-sm font-semibold text-foreground hover:text-primary"
                      >
                        {l.nome}
                      </button>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button variant="ghost" size="icon-xs" aria-label={`Ações para ${l.nome}`} className="-mt-0.5 -mr-1">
                              <MoreVertical />
                            </Button>
                          }
                        />
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuItem onClick={() => abrir(l)}>
                            <Pencil /> Editar
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => converter(l)}>
                            <UserPlus /> Converter em paciente
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuGroup>
                            <DropdownMenuLabel>Mover para</DropdownMenuLabel>
                            {ETAPAS.filter((e) => e.id !== l.etapa).map((e) => (
                              <DropdownMenuItem key={e.id} onClick={() => mover(l.id, e.id)}>
                                <span className="size-2.5 rounded-full" style={{ background: e.cor }} /> {e.label}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    {l.interesse && <p className="wrap-anywhere text-muted-foreground">{l.interesse}</p>}
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2">
                      <span className="font-semibold text-primary">{l.valor ? money(l.valor) : "—"}</span>
                      <span className="text-xs text-muted-foreground">{diasDesde(l.criadoEm)}</span>
                    </div>
                    {l.telefone && (
                      <a href={`tel:${l.telefone.replace(/[^\d+]/g, "")}`} className="mt-1 flex items-center gap-1 text-link hover:underline">
                        <Phone className="size-3" /> {l.telefone}
                      </a>
                    )}
                    <div className="mt-2 flex items-center justify-between gap-1 border-t pt-2">
                      {(() => {
                        const idx = ETAPAS.findIndex((e) => e.id === l.etapa)
                        const prox = idx >= 0 && idx < 3 ? ETAPAS[idx + 1] : undefined
                        return prox ? (
                          <Button variant="outline" size="xs" className="min-w-0 shrink text-xs" onClick={() => mover(l.id, prox.id)} title={`Mover para ${prox.label}`}>
                            <span className="truncate">{prox.label}</span> <ArrowRight />
                          </Button>
                        ) : (
                          <span />
                        )
                      })()}
                      <ConfirmDelete
                        what={`o contato "${l.nome}"`}
                        onConfirm={() => {
                          remove("leads", l.id)
                          toast.success("Contato excluído.")
                        }}
                      />
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )
        })}
      </div>

      <Dialog open={editId !== null} onOpenChange={(o) => !o && setEditId(null)}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={salvar} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{editId ? "Editar contato" : "Novo contato"}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nome *" htmlFor="lead-nome" className="sm:col-span-2">
                <Input id="lead-nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} autoFocus />
              </Field>
              <Field label="Telefone" htmlFor="lead-tel">
                <Input id="lead-tel" type="tel" value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} placeholder="(11) 99999-9999" />
              </Field>
              <Field label="E-mail" htmlFor="lead-email">
                <Input id="lead-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
              <Field label="Interesse" htmlFor="lead-int">
                <Input id="lead-int" value={form.interesse} onChange={(e) => setForm({ ...form, interesse: e.target.value })} placeholder="Ex.: Implante, clareamento" />
              </Field>
              <Field label="Valor estimado (R$)" htmlFor="lead-valor">
                <Input id="lead-valor" inputMode="decimal" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} placeholder="0,00" />
              </Field>
              <Field label="Etapa" htmlFor="lead-etapa" className="sm:col-span-2">
                <SimpleSelect
                  id="lead-etapa"
                  value={form.etapa}
                  onChange={(v) => v && setForm({ ...form, etapa: v as EtapaLead })}
                  options={ETAPAS.map((e) => ({ value: e.id, label: e.label }))}
                />
              </Field>
              <Field label="Observações" htmlFor="lead-obs" className="sm:col-span-2">
                <Textarea id="lead-obs" value={form.obs} onChange={(e) => setForm({ ...form, obs: e.target.value })} className="min-h-20" />
              </Field>
            </div>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
              <Button type="submit">Salvar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
