import * as React from "react"
import { nomesCurtos, nomeBusca } from "@/pages/paciente/util"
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
  ItemMovel, ListaMovel, PageHeader,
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
  const nomeCurto = React.useMemo(() => nomesCurtos(db.pacientes), [db.pacientes])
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
    .filter((p) => matches(nomeBusca(db.pacientes.find((x) => x.id === p.pacienteId)), q) || matches(p.servico, q) || matches(labNome(p.fornecedorId), q))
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

  const acoes = (p: ServicoProtetico) => (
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
  )

  return (
    <div className="min-w-0">
      <PageHeader title="Serviços protéticos" subtitle={`${contagem.envio_pendente + contagem.aguardando_retorno} em andamento`} icon={<FlaskConical />}>
        <Button onClick={() => setEdit(novo())}>
          <Plus /> Novo serviço
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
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
                  "ml-1 rounded-full px-1.5 text-xs font-semibold",
                  filtro === s.value ? "bg-black/20" : "bg-muted text-muted-foreground",
                )}
              >
                {contagem[s.value]}
              </span>
            </Button>
          ))}
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar paciente, serviço, laboratório…"
            className="pl-8"
            aria-label="Buscar serviços protéticos"
          />
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text="Nenhum serviço protético nesta situação.">
              <Button size="sm" variant="outline" onClick={() => setEdit(novo())}>
                <Plus /> Registrar serviço
              </Button>
            </EmptyState>
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Paciente / serviço</TableHead>
                      <TableHead>Laboratório / solicitante</TableHead>
                      <TableHead>Situação</TableHead>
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
                          <TableCell className="w-[65%] max-w-0">
                            <a className="block font-medium whitespace-normal wrap-anywhere text-link hover:underline" title={pacNome(p.pacienteId)} href={"#/app/pacientes/" + p.pacienteId}>
                              {nomeCurto(p.pacienteId)}
                            </a>
                            <span className="block truncate" title={p.servico}>{p.servico}</span>
                            <span className="block truncate text-xs text-muted-foreground">Criado em {dateBR(p.criacao)}</span>
                          </TableCell>
                          <TableCell className="w-[35%] max-w-0">
                            <span className="block whitespace-normal wrap-anywhere">{labNome(p.fornecedorId) || <span className="text-muted-foreground">—</span>}</span>
                            <span className="block truncate text-xs text-muted-foreground">{prestNome(p.prestadorId)}</span>
                          </TableCell>
                          <TableCell>
                            <StatusPill tone={info.tone}>{info.label}</StatusPill>
                            {p.previsao && (
                              <span className={cn("mt-0.5 block text-xs text-muted-foreground", atrasado && "font-semibold text-destructive")}>
                                previsto {dateBR(p.previsao)}
                              </span>
                            )}
                            {p.situacao === "aguardando_retorno" && p.envio && (
                              <span className="block text-xs text-muted-foreground">enviado {dateBR(p.envio)}</span>
                            )}
                            {(p.situacao === "entregue" || p.situacao === "pago") && p.entrega && (
                              <span className="block text-xs text-muted-foreground">entregue {dateBR(p.entrega)}</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-semibold whitespace-nowrap">{money(p.valor)}</TableCell>
                          <TableCell className="text-right">
                            {acoes(p)}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="text-sm">
                      <TableCell colSpan={3}>{lista.length} serviço(s)</TableCell>
                      <TableCell className="text-right font-semibold whitespace-nowrap">{money(sum(lista, (p) => p.valor))}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
              <ListaMovel
                rodape={
                  <span className="flex justify-between font-semibold">
                    {lista.length} serviço(s) <span>{money(sum(lista, (p) => p.valor))}</span>
                  </span>
                }
              >
                {lista.map((p) => {
                  const info = situacaoInfo(p.situacao)
                  const atrasado = p.situacao === "aguardando_retorno" && !!p.previsao && p.previsao < hoje
                  return (
                    <ItemMovel
                      key={p.id}
                      titulo={nomeCurto(p.pacienteId)}
                      detalhe={
                        <>
                          <span className="block">{p.servico}</span>
                          <span className="block">{[labNome(p.fornecedorId), prestNome(p.prestadorId)].filter(Boolean).join(" · ")}</span>
                          {p.previsao && <span className={cn("block", atrasado && "font-medium text-destructive")}>Previsto para {dateBR(p.previsao)}</span>}
                        </>
                      }
                      valor={money(p.valor)}
                      status={<StatusPill tone={info.tone}>{info.label}</StatusPill>}
                      acoes={acoes(p)}
                    />
                  )
                })}
              </ListaMovel>
            </>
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
              <Input id="pt-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
            </Field>
            <Field label="Criação *" htmlFor="pt-cri">
              <Input id="pt-cri" type="date" value={f.criacao} onChange={(e) => set("criacao", e.target.value)} />
            </Field>
            <Field label="Envio" htmlFor="pt-env">
              <Input id="pt-env" type="date" value={f.envio ?? ""} onChange={(e) => set("envio", e.target.value)} />
            </Field>
            <Field label="Previsão de retorno" htmlFor="pt-prev">
              <Input id="pt-prev" type="date" value={f.previsao ?? ""} onChange={(e) => set("previsao", e.target.value)} />
            </Field>
            <Field label="Entrega" htmlFor="pt-ent">
              <Input id="pt-ent" type="date" value={f.entrega ?? ""} onChange={(e) => set("entrega", e.target.value)} />
            </Field>
            <Field label="Observações" htmlFor="pt-obs" className="sm:col-span-2">
              <Textarea id="pt-obs" value={f.obs ?? ""} onChange={(e) => set("obs", e.target.value)} rows={2} placeholder="Cor, material, dente…" className="text-sm" />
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
