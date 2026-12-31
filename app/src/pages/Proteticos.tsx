import * as React from "react"
import { toast } from "sonner"
import { FlaskConical, PackageCheck, Pencil, Plus, Search, Send, Wallet } from "lucide-react"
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
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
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
import { remove, todayISO, uid, upsert, useDB, type ContaPagar, type ServicoProtetico, type SituacaoProtetico } from "@/lib/db"
import { dateBR, matches, money, parseMoney } from "@/lib/format"
import { cn } from "@/lib/utils"
import { BaixaDialog, moneyInput, sum } from "@/pages/financeiro/shared"

const SITUACOES: { value: SituacaoProtetico; label: string; tone: "warn" | "info" | "ok" | "muted" }[] = [
  { value: "envio_pendente", label: "Envio pendente", tone: "warn" },
  { value: "aguardando_retorno", label: "Aguardando retorno", tone: "info" },
  { value: "entregue", label: "Entregue", tone: "ok" },
  { value: "pago", label: "Pago", tone: "muted" },
]
const situacaoInfo = (s: SituacaoProtetico) => SITUACOES.find((x) => x.value === s) ?? SITUACOES[0]

type Filtro = SituacaoProtetico | "todos"

function novo(): ServicoProtetico {
  return { id: uid(), criacao: todayISO(), pacienteId: "", servico: "", situacao: "envio_pendente", valor: 0 }
}

export default function Proteticos() {
  const db = useDB()
  const hoje = todayISO()
  const [filtro, setFiltro] = React.useState<Filtro>("envio_pendente")
  const [q, setQ] = React.useState("")
  const [edit, setEdit] = React.useState<ServicoProtetico | null>(null)
  const [pagar, setPagar] = React.useState<ServicoProtetico | null>(null)

  const pacNome = (id: string) => db.pacientes.find((p) => p.id === id)?.nome ?? "Paciente removido"
  const prestNome = (id?: string) => {
    if (!id) return ""
    const p = db.prestadores.find((x) => x.id === id)
    return p ? p.apelido || p.nome : "—"
  }
  const labNome = (id?: string) => (id ? db.fornecedores.find((f) => f.id === id)?.nome ?? "Fornecedor removido" : "")

  const contagem = React.useMemo(() => {
    const m: Record<Filtro, number> = { envio_pendente: 0, aguardando_retorno: 0, entregue: 0, pago: 0, todos: db.proteticos.length }
    db.proteticos.forEach((p) => (m[p.situacao] = (m[p.situacao] ?? 0) + 1))
    return m
  }, [db.proteticos])

  const lista = db.proteticos
    .filter((p) => filtro === "todos" || p.situacao === filtro)
    .filter((p) => matches(pacNome(p.pacienteId), q) || matches(p.servico, q) || matches(labNome(p.fornecedorId), q))
    .sort((a, b) => b.criacao.localeCompare(a.criacao))

  const enviar = (p: ServicoProtetico) => {
    upsert("proteticos", { ...p, situacao: "aguardando_retorno", envio: todayISO() })
    toast.success("Serviço marcado como enviado ao laboratório.")
  }
  const receber = (p: ServicoProtetico) => {
    upsert("proteticos", { ...p, situacao: "entregue", entrega: todayISO() })
    toast.success("Serviço marcado como entregue.")
  }
  const iniciarPagamento = (p: ServicoProtetico) => {
    if (!(p.valor > 0)) {
      toast.error("Informe o valor do serviço antes de pagar.")
      setEdit({ ...p })
      return
    }
    setPagar(p)
  }
  const confirmarPagamento = (p: ServicoProtetico, data: string, forma: string) => {
    const lab = p.fornecedorId ? db.fornecedores.find((f) => f.id === p.fornecedorId) : undefined
    const conta: ContaPagar = {
      id: uid(),
      fornecedorId: lab?.id,
      fornecedor: lab?.nome ?? "Laboratório de prótese",
      categoria: "Laboratório de prótese",
      descricao: `${p.servico} — ${pacNome(p.pacienteId)}`,
      valor: p.valor,
      vencimento: data,
      pagoEm: data,
      formaPagamento: forma,
    }
    upsert("pagar", conta)
    upsert("proteticos", { ...p, situacao: "pago" })
    toast.success("Pagamento registrado e lançado em contas a pagar.")
  }

  return (
    <div className="min-w-0">
      <PageHeader title="Serviços protéticos" subtitle={`${contagem.envio_pendente + contagem.aguardando_retorno} em andamento`} icon={<FlaskConical />}>
        <Button size="sm" onClick={() => setEdit(novo())}>
          <Plus /> Novo serviço
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por situação">
          {[...SITUACOES, { value: "todos" as const, label: "Todos" }].map((s) => (
            <Button
              key={s.value}
              aria-pressed={filtro === s.value}
              size="sm"
              variant={filtro === s.value ? "default" : "outline"}
              onClick={() => setFiltro(s.value)}
              className="rounded-full"
            >
              {s.label}
              <span
                className={cn(
                  "ml-1 rounded-full px-1.5 text-[11px] font-bold",
                  filtro === s.value ? "bg-background/25" : "bg-muted text-muted-foreground",
                )}
              >
                {contagem[s.value]}
              </span>
            </Button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar paciente, serviço, laboratório…"
            className="h-8 pl-8 text-[12px]"
            aria-label="Buscar serviços protéticos"
          />
        </div>

        <div className="overflow-x-auto rounded-[3px] border bg-background">
          {lista.length === 0 ? (
            <EmptyState text="Nenhum serviço protético nesta situação.">
              <Button size="sm" variant="outline" onClick={() => setEdit(novo())}>
                <Plus /> Registrar serviço
              </Button>
            </EmptyState>
          ) : (
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Criação</TableHead>
                  <TableHead>Paciente</TableHead>
                  <TableHead>Serviço</TableHead>
                  <TableHead>Solicitante</TableHead>
                  <TableHead>Laboratório</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead>Previsão</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lista.map((p) => {
                  const info = situacaoInfo(p.situacao)
                  const atrasado = p.situacao === "aguardando_retorno" && !!p.previsao && p.previsao < hoje
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="whitespace-nowrap">{dateBR(p.criacao)}</TableCell>
                      <TableCell className="max-w-[180px] truncate">
                        <a className="text-link hover:underline" href={"#/app/pacientes/" + p.pacienteId}>
                          {pacNome(p.pacienteId)}
                        </a>
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate font-bold" title={p.servico}>{p.servico}</TableCell>
                      <TableCell>{prestNome(p.prestadorId) || <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell className="max-w-[160px] truncate">{labNome(p.fornecedorId) || <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell>
                        <StatusPill tone={info.tone}>{info.label}</StatusPill>
                        {p.situacao === "aguardando_retorno" && p.envio && (
                          <span className="block text-[11px] text-muted-foreground">enviado {dateBR(p.envio)}</span>
                        )}
                        {(p.situacao === "entregue" || p.situacao === "pago") && p.entrega && (
                          <span className="block text-[11px] text-muted-foreground">entregue {dateBR(p.entrega)}</span>
                        )}
                      </TableCell>
                      <TableCell className={cn("whitespace-nowrap", atrasado && "font-bold text-destructive")}>
                        {p.previsao ? dateBR(p.previsao) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right font-bold whitespace-nowrap">{money(p.valor)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          {p.situacao === "envio_pendente" && (
                            <Button variant="outline" size="sm" onClick={() => enviar(p)}>
                              <Send /> Enviar
                            </Button>
                          )}
                          {p.situacao === "aguardando_retorno" && (
                            <Button variant="outline" size="sm" onClick={() => receber(p)}>
                              <PackageCheck /> Receber
                            </Button>
                          )}
                          {p.situacao === "entregue" && (
                            <Button variant="outline" size="sm" onClick={() => iniciarPagamento(p)}>
                              <Wallet /> Pagar
                            </Button>
                          )}
                          <Button variant="ghost" size="icon-sm" title="Editar" aria-label="Editar" onClick={() => setEdit({ ...p })}>
                            <Pencil />
                          </Button>
                          <ConfirmDelete
                            what={`o serviço "${p.servico}"`}
                            onConfirm={() => {
                              remove("proteticos", p.id)
                              toast.success("Serviço excluído.")
                            }}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
              <TableFooter>
                <TableRow className="text-[12px]">
                  <TableCell colSpan={7}>{lista.length} serviço(s)</TableCell>
                  <TableCell className="text-right font-bold whitespace-nowrap">{money(sum(lista, (p) => p.valor))}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          )}
        </div>
      </div>

      <ProteticoDialog item={edit} onClose={() => setEdit(null)} />
      <BaixaDialog
        item={
          pagar
            ? { descricao: pagar.servico, valor: pagar.valor, vencimento: pagar.entrega || todayISO(), quem: labNome(pagar.fornecedorId) || undefined }
            : null
        }
        titulo="Pagar serviço protético"
        dataLabel="Data do pagamento"
        onClose={() => setPagar(null)}
        onConfirm={(data, forma) => {
          if (pagar) confirmarPagamento(pagar, data, forma)
          setPagar(null)
        }}
      />
    </div>
  )
}

function ProteticoDialog({ item, onClose }: { item: ServicoProtetico | null; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState<ServicoProtetico>(item ?? novo())
  const [valor, setValor] = React.useState("")
  const [erro, setErro] = React.useState("")
  const autoValor = React.useRef("")

  React.useEffect(() => {
    if (item) {
      setF(item)
      setValor(moneyInput(item.valor))
      autoValor.current = ""
      setErro("")
    }
  }, [item])

  const isNovo = !!item && !db.proteticos.some((x) => x.id === item.id)
  const set = <K extends keyof ServicoProtetico>(k: K, v: ServicoProtetico[K]) => setF((s) => ({ ...s, [k]: v }))

  const servicos = React.useMemo(
    () => db.auxiliares.filter((a) => a.tabela === "servicos-protese").sort((a, b) => a.nome.localeCompare(b.nome)),
    [db.auxiliares],
  )

  const laboratorios = React.useMemo(() => {
    const ehLab = (seg?: string) => !!seg && /laborat|prot/i.test(seg)
    return db.fornecedores
      .filter((x) => x.ativo || x.id === f.fornecedorId)
      .sort((a, b) => Number(ehLab(b.segmento)) - Number(ehLab(a.segmento)) || a.nome.localeCompare(b.nome))
      .map((x) => ({ value: x.id, label: x.segmento ? `${x.nome} · ${x.segmento}` : x.nome }))
  }, [db.fornecedores, f.fornecedorId])

  const mudarServico = (nome: string) => {
    set("servico", nome)
    const row = servicos.find((s) => s.nome.toLowerCase() === nome.trim().toLowerCase())
    // Pre-fill the price from the lookup row, unless the user typed a value of their own.
    if (row?.valor && (!valor.trim() || valor === autoValor.current)) {
      const v = moneyInput(row.valor)
      setValor(v)
      autoValor.current = v
    }
  }

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    const servico = f.servico.trim()
    const v = parseMoney(valor)
    if (!f.pacienteId) return setErro("Selecione o paciente.")
    if (!servico) return setErro("Informe o serviço.")
    if (!f.criacao) return setErro("Informe a data de criação.")
    if (v < 0) return setErro("Valor inválido.")
    upsert("proteticos", {
      ...f,
      servico,
      valor: v,
      prestadorId: f.prestadorId || undefined,
      fornecedorId: f.fornecedorId || undefined,
      envio: f.envio || undefined,
      previsao: f.previsao || undefined,
      entrega: f.entrega || undefined,
      obs: f.obs?.trim() || undefined,
    })
    toast.success(isNovo ? "Serviço registrado." : "Serviço atualizado.")
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={salvar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{isNovo ? "Novo serviço protético" : "Editar serviço protético"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Paciente *" htmlFor="pt-pac" className="sm:col-span-2">
              <PacienteSelect id="pt-pac" value={f.pacienteId} onChange={(v) => set("pacienteId", v)} />
            </Field>
            <Field label="Serviço *" htmlFor="pt-serv" className="sm:col-span-2">
              <Input
                id="pt-serv"
                list="pt-serv-list"
                value={f.servico}
                onChange={(e) => mudarServico(e.target.value)}
                placeholder="Ex.: Coroa em porcelana"
                autoComplete="off"
                className="h-8 text-[13px]"
              />
              <datalist id="pt-serv-list">
                {servicos.map((s) => (
                  <option key={s.id} value={s.nome}>
                    {s.valor ? money(s.valor) : undefined}
                  </option>
                ))}
              </datalist>
            </Field>
            <Field label="Solicitante" htmlFor="pt-prest">
              <PrestadorSelect id="pt-prest" value={f.prestadorId ?? ""} onChange={(v) => set("prestadorId", v || undefined)} />
            </Field>
            <Field label="Laboratório" htmlFor="pt-lab">
              <SimpleSelect
                id="pt-lab"
                value={f.fornecedorId ?? ""}
                onChange={(v) => set("fornecedorId", v === "-" ? undefined : v || undefined)}
                options={[{ value: "-", label: "Nenhum" }, ...laboratorios]}
                placeholder={laboratorios.length ? "Selecione o laboratório" : "Cadastre em Fornecedores"}
              />
            </Field>
            <Field label="Situação" htmlFor="pt-sit">
              <SimpleSelect
                id="pt-sit"
                value={f.situacao}
                onChange={(v) => set("situacao", (v || "envio_pendente") as SituacaoProtetico)}
                options={SITUACOES.map((s) => ({ value: s.value, label: s.label }))}
              />
            </Field>
            <Field label="Valor (R$)" htmlFor="pt-valor">
              <Input id="pt-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" className="h-8 text-[13px]" />
            </Field>
            <Field label="Criação *" htmlFor="pt-cri">
              <Input id="pt-cri" type="date" value={f.criacao} onChange={(e) => set("criacao", e.target.value)} className="h-8 text-[13px]" />
            </Field>
            <Field label="Envio" htmlFor="pt-env">
              <Input id="pt-env" type="date" value={f.envio ?? ""} onChange={(e) => set("envio", e.target.value)} className="h-8 text-[13px]" />
            </Field>
            <Field label="Previsão de retorno" htmlFor="pt-prev">
              <Input id="pt-prev" type="date" value={f.previsao ?? ""} onChange={(e) => set("previsao", e.target.value)} className="h-8 text-[13px]" />
            </Field>
            <Field label="Entrega" htmlFor="pt-ent">
              <Input id="pt-ent" type="date" value={f.entrega ?? ""} onChange={(e) => set("entrega", e.target.value)} className="h-8 text-[13px]" />
            </Field>
            <Field label="Observações" htmlFor="pt-obs" className="sm:col-span-2">
              <Textarea id="pt-obs" value={f.obs ?? ""} onChange={(e) => set("obs", e.target.value)} rows={2} placeholder="Cor, material, dente…" className="text-[13px]" />
            </Field>
          </div>
          {erro && <p className="text-[12px] text-destructive">{erro}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
            <Button type="submit">Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
