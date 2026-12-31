import * as React from "react"
import { nomesCurtos, nomeBusca } from "@/pages/paciente/util"
import { toast } from "sonner"
import {
  Ban,
  CircleCheck,
  ClipboardCheck,
  MoreVertical,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Stethoscope,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  ConfirmDeleteDialog,
  EmptyState,
  Field,
  ItemMovel,
  ListaMovel,
  PacienteSelect,
  PageHeader,
  PrestadorSelect,
  SimpleSelect,
  StatusPill,
  escapeHTML,
  printHTML,
} from "@/components/common"
import {
  remove,
  toISODate,
  todayISO,
  uid,
  updateDB,
  upsert,
  useDB,
  type ContaReceber,
  type DB,
  type ItemFicha,
  type Retorno,
  type SituacaoTratamento,
  type Tratamento,
} from "@/lib/db"
import { dateBR, matches, money, parseISO, parseMoney } from "@/lib/format"
import { navigate, useQuery } from "@/lib/router"

type FiltroSituacao = SituacaoTratamento | "todos"

const SITUACOES: Record<SituacaoTratamento, { label: string; tone: "ok" | "warn" | "bad" | "info" | "muted" }> = {
  pendente: { label: "Pendente", tone: "warn" },
  aprovado: { label: "Aprovado", tone: "info" },
  finalizado: { label: "Finalizado", tone: "ok" },
  interrompido: { label: "Interrompido", tone: "muted" },
}

const PARTICULAR = "Particular"

// ---------------------------------------------------------------- helpers

const moneyInput = (v: number | undefined) => (v ? v.toFixed(2).replace(".", ",") : "")

function addMonthsISO(iso: string, n: number): string {
  const d = parseISO(iso)
  const day = d.getDate()
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(day, last))
  return toISODate(target)
}

/** Splits a total into n instalments, putting the rounding difference in the last one. */
function splitValor(total: number, n: number): number[] {
  const cents = Math.round(total * 100)
  const base = Math.floor(cents / n)
  const parts = Array.from({ length: n }, () => base)
  parts[n - 1] = cents - base * (n - 1)
  return parts.map((c) => c / 100)
}

function itensDe(db: DB, t: Tratamento) {
  return db.fichaItens.filter((i) => i.tratamentoId === t.id)
}

function faturado(db: DB, i: ItemFicha) {
  return !!i.contaReceberId && db.receber.some((c) => c.id === i.contaReceberId)
}

function totais(db: DB, t: Tratamento) {
  const bruto = itensDe(db, t).reduce((s, i) => s + (Number(i.valor) || 0), 0)
  const desconto = Math.min(t.desconto ?? 0, bruto)
  return { bruto, desconto, total: Math.max(0, bruto - desconto) }
}

function nomeConvenio(db: DB, id?: string) {
  if (!id || id === PARTICULAR) return PARTICULAR
  return db.convenios.find((c) => c.id === id)?.nome ?? PARTICULAR
}

function nomePrestador(db: DB, id?: string) {
  const p = db.prestadores.find((x) => x.id === id)
  return p ? p.apelido || p.nome : ""
}

function imprimirOrcamento(db: DB, t: Tratamento) {
  const pac = db.pacientes.find((p) => p.id === t.pacienteId)
  const itens = itensDe(db, t)
  const { bruto, desconto, total } = totais(db, t)
  const n = Math.max(1, t.parcelas ?? 1)
  const parcelas = splitValor(total, n)
  const linhas = itens
    .map(
      (i) => `<tr><td>${escapeHTML(i.descricao)}</td><td>${escapeHTML(i.dente ?? "")}</td><td>${escapeHTML(i.faces ?? "")}</td><td>${escapeHTML(
        nomePrestador(db, i.prestadorId),
      )}</td><td style="text-align:right">${money(i.valor)}</td></tr>`,
    )
    .join("")
  const prest = nomePrestador(db, t.prestadorId)
  const html = `
    <h2 style="margin:0">${escapeHTML(db.conta.nomeClinica || "Clínica odontológica")}</h2>
    ${db.conta.endereco ? `<div>${escapeHTML(db.conta.endereco)}${db.conta.cidade ? " — " + escapeHTML(db.conta.cidade) : ""}</div>` : ""}
    ${db.conta.telefone ? `<div>${escapeHTML(db.conta.telefone)}</div>` : ""}
    <h3 style="margin-top:24px">Orçamento — ${escapeHTML(t.titulo)}</h3>
    <p><b>Paciente:</b> ${escapeHTML(pac?.nome ?? "—")}<br/>
    <b>Data:</b> ${dateBR(t.abertura)}${prest ? `<br/><b>Profissional:</b> ${escapeHTML(prest)}` : ""}<br/>
    <b>Convênio:</b> ${escapeHTML(nomeConvenio(db, t.convenioId))}${t.guia ? ` · Guia ${escapeHTML(t.guia)}` : ""}</p>
    <table>
      <thead><tr><th>Procedimento</th><th>Dente</th><th>Faces</th><th>Profissional</th><th style="text-align:right">Valor</th></tr></thead>
      <tbody>${linhas || `<tr><td colspan="5">Nenhum procedimento.</td></tr>`}</tbody>
      <tfoot>
        <tr><td colspan="4" style="text-align:right">Subtotal</td><td style="text-align:right">${money(bruto)}</td></tr>
        ${desconto ? `<tr><td colspan="4" style="text-align:right">Desconto</td><td style="text-align:right">- ${money(desconto)}</td></tr>` : ""}
        <tr><td colspan="4" style="text-align:right"><b>Total</b></td><td style="text-align:right"><b>${money(total)}</b></td></tr>
      </tfoot>
    </table>
    <p><b>Forma de pagamento:</b> ${n === 1 ? "à vista" : `${n} parcelas de ${money(parcelas[0])}${parcelas[n - 1] !== parcelas[0] ? ` (última de ${money(parcelas[n - 1])})` : ""}`}</p>
    ${t.obs ? `<p><b>Observações:</b><br/>${escapeHTML(t.obs).replace(/\n/g, "<br/>")}</p>` : ""}
    <p style="margin-top:16px;font-size:12px">Orçamento válido por 30 dias. Valores sujeitos a alteração caso o plano de tratamento precise ser modificado.</p>
    <div style="margin-top:64px;display:flex;gap:48px;flex-wrap:wrap">
      <div style="flex:1;min-width:220px;border-top:1px solid #000;text-align:center;padding-top:4px">${escapeHTML(pac?.nome ?? "Paciente")}</div>
      <div style="flex:1;min-width:220px;border-top:1px solid #000;text-align:center;padding-top:4px">${escapeHTML(prest || "Profissional responsável")}</div>
    </div>`
  printHTML(`Orçamento — ${t.titulo}`, html)
}

// ---------------------------------------------------------------- page

export default function Tratamentos() {
  const db = useDB()
  const nomeCurto = React.useMemo(() => nomesCurtos(db.pacientes), [db.pacientes])
  const query = useQuery()
  const qPaciente = query.get("paciente") ?? ""
  const pacienteFiltro = db.pacientes.some((p) => p.id === qPaciente) ? qPaciente : ""
  const pacienteNome = db.pacientes.find((p) => p.id === pacienteFiltro)?.nome

  const [situacao, setSituacao] = React.useState<FiltroSituacao>(pacienteFiltro ? "todos" : "pendente")
  const [prestador, setPrestador] = React.useState("todos")
  const [q, setQ] = React.useState("")
  const [edit, setEdit] = React.useState<Tratamento | null>(null)
  const [aprovar, setAprovar] = React.useState<Tratamento | null>(null)
  const [excluindo, setExcluindo] = React.useState<Tratamento | null>(null)
  const [finalizar, setFinalizar] = React.useState<Tratamento | null>(null)

  const pac = (id: string) => db.pacientes.find((p) => p.id === id)
  const unidade = (id?: string) => db.unidades.find((u) => u.id === id)?.nome ?? ""

  const lista = db.tratamentos
    .filter((t) => !pacienteFiltro || t.pacienteId === pacienteFiltro)
    .filter((t) => situacao === "todos" || t.situacao === situacao)
    .filter((t) => prestador === "todos" || t.prestadorId === prestador)
    .filter((t) => !q || matches(t.titulo, q) || matches(nomeBusca(pac(t.pacienteId)), q) || matches(t.guia, q))
    .sort((a, b) => b.abertura.localeCompare(a.abertura) || a.titulo.localeCompare(b.titulo))

  const totalLista = lista.reduce((s, t) => s + totais(db, t).total, 0)

  const novo = (): Tratamento => ({
    id: uid(),
    pacienteId: pacienteFiltro,
    prestadorId: pacienteFiltro ? db.pacientes.find((p) => p.id === pacienteFiltro)?.prestadorId : undefined,
    titulo: "Plano de tratamento",
    abertura: todayISO(),
    situacao: "pendente",
    convenioId: PARTICULAR,
    parcelas: 1,
  })

  const setSituacaoT = (t: Tratamento, s: SituacaoTratamento, msg: string) => {
    const next: Tratamento = { ...t, situacao: s }
    if (s !== "finalizado") {
      next.finalizadoEm = undefined
      next.motivoFinalizacao = undefined
    }
    upsert("tratamentos", next)
    toast.success(msg)
  }

  const excluir = (t: Tratamento) => {
    const itens = itensDe(db, t)
    const apagar = new Set(itens.filter((i) => !faturado(db, i)).map((i) => i.id))
    const mantidos = itens.length - apagar.size
    remove("tratamentos", t.id)
    updateDB((d) => ({
      ...d,
      fichaItens: d.fichaItens
        .filter((i) => !apagar.has(i.id))
        .map((i) => (i.tratamentoId === t.id ? { ...i, tratamentoId: undefined } : i)),
    }))
    toast.success(mantidos ? `Tratamento excluído. ${mantidos} item(ns) já faturado(s) foram mantidos na ficha clínica.` : "Tratamento excluído.")
  }

  const acoes = (t: Tratamento) => (
    <div className="flex justify-end gap-1">
      {t.situacao === "pendente" && (
        <Button variant="outline" size="sm" onClick={() => setAprovar(t)}>
          <ThumbsUp /> Aprovar
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon-sm" aria-label={`Ações para ${t.titulo}`} title="Mais ações">
              <MoreVertical />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={() => setEdit({ ...t })}>
            <Pencil /> Editar
          </DropdownMenuItem>
          {t.situacao === "pendente" && (
            <DropdownMenuItem onClick={() => setAprovar(t)}>
              <ThumbsUp /> Aprovar
            </DropdownMenuItem>
          )}
          {(t.situacao === "pendente" || t.situacao === "aprovado") && (
            <>
              <DropdownMenuItem onClick={() => setFinalizar(t)}>
                <CircleCheck /> Finalizar
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSituacaoT(t, "interrompido", "Tratamento interrompido.")}>
                <Ban /> Interromper
              </DropdownMenuItem>
            </>
          )}
          {(t.situacao === "finalizado" || t.situacao === "interrompido") && (
            <DropdownMenuItem
              onClick={() => setSituacaoT(t, t.aprovadoEm ? "aprovado" : "pendente", "Tratamento reaberto.")}
            >
              <RotateCcw /> Reabrir
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => imprimirOrcamento(db, t)}>
            <Printer /> Imprimir orçamento
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate("/app/ficha?paciente=" + encodeURIComponent(t.pacienteId))}>
            <Stethoscope /> Ficha clínica
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setExcluindo(t)}>
            <Trash2 /> Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )

  return (
    <div>
      <PageHeader
        title="Gerenciar tratamentos"
        subtitle={pacienteNome ? `Planos e orçamentos de ${pacienteNome}` : "Planos de tratamento e orçamentos"}
        icon={<ClipboardCheck />}
      >
        <Button onClick={() => setEdit(novo())}>
          <Plus /> Novo tratamento
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Situação" htmlFor="tr-sit" className="w-[150px]">
            <SimpleSelect
              id="tr-sit"
              value={situacao}
              onChange={(v) => setSituacao((v || "todos") as FiltroSituacao)}
              options={[
                { value: "pendente", label: "Pendentes" },
                { value: "aprovado", label: "Aprovados" },
                { value: "finalizado", label: "Finalizados" },
                { value: "interrompido", label: "Interrompidos" },
                { value: "todos", label: "Todos" },
              ]}
            />
          </Field>
          <Field label="Profissional" htmlFor="tr-prest" className="w-[180px]">
            <PrestadorSelect id="tr-prest" value={prestador} onChange={(v) => setPrestador(v || "todos")} allLabel="Todos" />
          </Field>
          <Field label="Buscar" htmlFor="tr-q" className="w-full sm:w-64">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="tr-q"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Paciente, tratamento ou guia…"
                className="pl-8"
              />
            </div>
          </Field>
          {pacienteNome && (
            <Button variant="outline" size="sm" className="mb-0.5" onClick={() => navigate("/app/tratamentos")}>
              <X /> Paciente: {pacienteNome}
            </Button>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text="Nenhum tratamento encontrado com os filtros atuais.">
              <Button size="sm" variant="outline" onClick={() => setEdit(novo())}>
                <Plus /> Novo tratamento
              </Button>
            </EmptyState>
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Tratamento</TableHead>
                      <TableHead>Paciente</TableHead>
                      <TableHead>Convênio</TableHead>
                      <TableHead>Prestador</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.map((t) => {
                      const st = SITUACOES[t.situacao]
                      const n = itensDe(db, t).length
                      const pr = db.prestadores.find((p) => p.id === t.prestadorId)
                      return (
                        <TableRow key={t.id} className="cursor-pointer" onClick={() => setEdit({ ...t })}>
                          <TableCell className="w-[40%] max-w-0">
                            <span className="block truncate font-semibold" title={t.titulo}>{t.titulo}</span>
                            <span className="block truncate text-xs text-muted-foreground">{dateBR(t.abertura)} · {n} proced.</span>
                          </TableCell>
                          <TableCell className="w-[35%] max-w-0 whitespace-normal wrap-anywhere" title={pac(t.pacienteId)?.nome}>{nomeCurto(t.pacienteId)}</TableCell>
                          <TableCell className="w-[25%] max-w-0 text-sm">
                            <span className="block truncate">{nomeConvenio(db, t.convenioId)}</span>
                            {(t.guia || unidade(t.unidadeId)) && (
                              <span className="block truncate text-xs text-muted-foreground">
                                {[t.guia && `Guia ${t.guia}`, unidade(t.unidadeId)].filter(Boolean).join(" · ")}
                              </span>
                            )}
                          </TableCell>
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
                          <TableCell>
                            <StatusPill tone={st.tone}>{st.label}</StatusPill>
                          </TableCell>
                          <TableCell className="text-right font-semibold whitespace-nowrap">{money(totais(db, t).total)}</TableCell>
                          <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                            {acoes(t)}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="text-sm">
                      <TableCell colSpan={5}>{lista.length} tratamento(s)</TableCell>
                      <TableCell className="text-right font-semibold whitespace-nowrap">{money(totalLista)}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
              <ListaMovel
                rodape={
                  <span className="flex justify-between font-semibold">
                    {lista.length} tratamento(s) <span>{money(totalLista)}</span>
                  </span>
                }
              >
                {lista.map((t) => {
                  const st = SITUACOES[t.situacao]
                  const resp = nomePrestador(db, t.prestadorId)
                  return (
                    <ItemMovel
                      key={t.id}
                      titulo={nomeCurto(t.pacienteId)}
                      detalhe={
                        <>
                          <span className="block">{t.titulo}</span>
                          {dateBR(t.abertura)} · {itensDe(db, t).length} procedimento(s){resp && ` · ${resp}`}
                        </>
                      }
                      valor={money(totais(db, t).total)}
                      status={<StatusPill tone={st.tone}>{st.label}</StatusPill>}
                      acoes={acoes(t)}
                      onAbrir={() => setEdit({ ...t })}
                    />
                  )
                })}
              </ListaMovel>
            </>
          )}
        </div>
      </div>

      <ConfirmDeleteDialog
        open={!!excluindo}
        onOpenChange={(o) => !o && setExcluindo(null)}
        what={`o tratamento "${excluindo?.titulo ?? ""}" (os procedimentos ainda não faturados também serão excluídos)`}
        onConfirm={() => excluindo && excluir(excluindo)}
      />
      <TratamentoDialog item={edit} onClose={() => setEdit(null)} />
      <AprovarDialog item={aprovar} onClose={() => setAprovar(null)} />
      <FinalizarDialog item={finalizar} onClose={() => setFinalizar(null)} />
    </div>
  )
}

// ---------------------------------------------------------------- edit dialog

type ItemDraft = {
  id: string
  procedimentoId: string
  descricao: string
  dente: string
  faces: string
  valor: string
  prestadorId: string
  /** Already billed: cannot be removed and its value is locked. */
  travado: boolean
}

function TratamentoDialog({ item, onClose }: { item: Tratamento | null; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState<Tratamento | null>(item)
  const [desconto, setDesconto] = React.useState("")
  const [itens, setItens] = React.useState<ItemDraft[]>([])
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (!item) return
    setF(item)
    setDesconto(moneyInput(item.desconto))
    setItens(
      db.fichaItens
        .filter((i) => i.tratamentoId === item.id)
        .map((i) => ({
          id: i.id,
          procedimentoId: i.procedimentoId ?? "",
          descricao: i.descricao,
          dente: i.dente ?? "",
          faces: i.faces ?? "",
          valor: moneyInput(i.valor),
          prestadorId: i.prestadorId ?? "",
          travado: faturado(db, i),
        })),
    )
    setErro("")
    // Only reset when a different treatment is opened (not on every store change).
  }, [item])

  const isNovo = !!item && !db.tratamentos.some((t) => t.id === item.id)
  const set = <K extends keyof Tratamento>(k: K, v: Tratamento[K]) => setF((s) => (s ? { ...s, [k]: v } : s))
  const setItem = (id: string, patch: Partial<ItemDraft>) => setItens((l) => l.map((i) => (i.id === id ? { ...i, ...patch } : i)))

  const procOptions = db.procedimentos
    .slice()
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .map((p) => ({ value: p.id, label: `${p.nome} — ${money(p.valor)}` }))
  const convOptions = [
    { value: PARTICULAR, label: PARTICULAR },
    ...db.convenios.filter((c) => c.ativo || c.id === f?.convenioId).map((c) => ({ value: c.id, label: c.nome })),
  ]
  const unidOptions = db.unidades.map((u) => ({ value: u.id, label: u.nome }))

  const bruto = itens.reduce((s, i) => s + parseMoney(i.valor), 0)
  const desc = Math.min(parseMoney(desconto), bruto)
  const total = Math.max(0, bruto - desc)
  const nParc = Math.max(1, Math.floor(Number(f?.parcelas) || 1))

  const addItem = () =>
    setItens((l) => [
      ...l,
      { id: uid(), procedimentoId: "", descricao: "", dente: "", faces: "", valor: "", prestadorId: f?.prestadorId ?? "", travado: false },
    ])

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!f) return
    const titulo = f.titulo.trim()
    if (!f.pacienteId) return setErro("Selecione o paciente.")
    if (!titulo) return setErro("Informe o título do tratamento.")
    if (!f.abertura) return setErro("Informe a data de abertura.")
    if (parseMoney(desconto) < 0) return setErro("O desconto não pode ser negativo.")
    if (!(nParc >= 1 && nParc <= 60)) return setErro("O número de parcelas deve estar entre 1 e 60.")
    for (const [idx, i] of itens.entries()) {
      if (!i.descricao.trim()) return setErro(`Informe o procedimento do item ${idx + 1}.`)
      if (parseMoney(i.valor) < 0) return setErro(`O valor do item ${idx + 1} não pode ser negativo.`)
    }
    const t: Tratamento = {
      ...f,
      titulo,
      guia: f.guia?.trim() || undefined,
      obs: f.obs?.trim() || undefined,
      desconto: parseMoney(desconto) || undefined,
      parcelas: nParc,
      prestadorId: f.prestadorId || undefined,
      unidadeId: f.unidadeId || undefined,
    }
    const statusNovo: ItemFicha["status"] = t.situacao === "pendente" ? "planejado" : "aprovado"
    upsert("tratamentos", t)
    updateDB((d) => {
      const anteriores = new Map(d.fichaItens.filter((i) => i.tratamentoId === t.id).map((i) => [i.id, i]))
      const manter = new Set(itens.map((i) => i.id))
      const salvos: ItemFicha[] = itens.map((i) => {
        const old = anteriores.get(i.id)
        return {
          ...(old ?? {}),
          id: i.id,
          pacienteId: t.pacienteId,
          tratamentoId: t.id,
          procedimentoId: i.procedimentoId || undefined,
          descricao: i.descricao.trim(),
          dente: i.dente.trim() || undefined,
          faces: i.faces.trim().toUpperCase() || undefined,
          valor: old && i.travado ? old.valor : parseMoney(i.valor),
          prestadorId: i.prestadorId || t.prestadorId || undefined,
          status: old?.status ?? statusNovo,
          data: old?.data ?? t.abertura,
        }
      })
      const salvosMap = new Map(salvos.map((i) => [i.id, i]))
      const resto = d.fichaItens.filter((i) => {
        if (i.tratamentoId !== t.id) return true
        // removed from the plan: keep it only if it was billed
        return manter.has(i.id) || faturado(d, i)
      })
      const atualizados = resto.map((i) => salvosMap.get(i.id) ?? i)
      const novos = salvos.filter((i) => !anteriores.has(i.id))
      return { ...d, fichaItens: [...atualizados, ...novos] }
    })
    toast.success(isNovo ? "Tratamento incluído." : "Tratamento atualizado.")
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        {f && (
          <form onSubmit={salvar} className="grid min-w-0 gap-4">
            <DialogHeader>
              <DialogTitle>{isNovo ? "Novo tratamento" : "Editar tratamento"}</DialogTitle>
              {!isNovo && (
                <DialogDescription>
                  Situação: {SITUACOES[f.situacao].label}
                  {f.aprovadoEm ? ` · aprovado em ${dateBR(f.aprovadoEm)}` : ""}
                  {f.finalizadoEm ? ` · finalizado em ${dateBR(f.finalizadoEm)}` : ""}
                  {f.motivoFinalizacao ? ` (${f.motivoFinalizacao})` : ""}
                </DialogDescription>
              )}
            </DialogHeader>
            <div className="grid gap-3 sm:grid-cols-6">
              <Field label="Paciente *" htmlFor="trd-pac" className="sm:col-span-3">
                <PacienteSelect id="trd-pac" value={f.pacienteId} onChange={(v) => set("pacienteId", v)} />
              </Field>
              <Field label="Profissional" htmlFor="trd-prest" className="sm:col-span-3">
                <PrestadorSelect id="trd-prest" value={f.prestadorId ?? ""} onChange={(v) => set("prestadorId", v || undefined)} />
              </Field>
              <Field label="Título *" htmlFor="trd-tit" className="sm:col-span-4">
                <Input id="trd-tit" value={f.titulo} onChange={(e) => set("titulo", e.target.value)} />
              </Field>
              <Field label="Abertura *" htmlFor="trd-ab" className="sm:col-span-2">
                <Input id="trd-ab" type="date" value={f.abertura} onChange={(e) => set("abertura", e.target.value)} />
              </Field>
              <Field label="Convênio" htmlFor="trd-conv" className="sm:col-span-2">
                <SimpleSelect id="trd-conv" value={f.convenioId ?? PARTICULAR} onChange={(v) => set("convenioId", v || PARTICULAR)} options={convOptions} />
              </Field>
              <Field label="Nº da guia" htmlFor="trd-guia" className="sm:col-span-2">
                <Input id="trd-guia" value={f.guia ?? ""} onChange={(e) => set("guia", e.target.value)} />
              </Field>
              <Field label="Unidade" htmlFor="trd-unid" className="sm:col-span-2">
                <SimpleSelect
                  id="trd-unid"
                  value={f.unidadeId ?? ""}
                  onChange={(v) => set("unidadeId", v || undefined)}
                  options={unidOptions}
                  placeholder={unidOptions.length ? "Selecione" : "Nenhuma unidade"}
                  disabled={!unidOptions.length}
                />
              </Field>
            </div>

            <div className="flex min-w-0 flex-col gap-2 rounded-lg border bg-muted/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-label">Procedimentos ({itens.length})</span>
                <Button type="button" size="sm" variant="outline" onClick={addItem}>
                  <Plus /> Adicionar procedimento
                </Button>
              </div>
              {itens.length === 0 && <p className="text-sm text-muted-foreground">Nenhum procedimento no plano. Clique em "Adicionar procedimento".</p>}
              {itens.map((i, idx) => (
                <div key={i.id} className="grid min-w-0 gap-2 overflow-hidden rounded-xl border bg-card p-2 sm:grid-cols-12">
                  <Field label={`Procedimento ${idx + 1}`} htmlFor={`trd-proc-${i.id}`} className="sm:col-span-5">
                    <SimpleSelect
                      id={`trd-proc-${i.id}`}
                      value={i.procedimentoId}
                      disabled={i.travado}
                      onChange={(v) => {
                        const p = db.procedimentos.find((x) => x.id === v)
                        setItem(i.id, p ? { procedimentoId: v, descricao: p.nome, valor: moneyInput(p.valor) } : { procedimentoId: "" })
                      }}
                      options={procOptions}
                      placeholder={procOptions.length ? "Tabela de procedimentos" : "Nenhum procedimento cadastrado"}
                    />
                  </Field>
                  <Field label="Descrição *" htmlFor={`trd-desc-${i.id}`} className="sm:col-span-7">
                    <Input
                      id={`trd-desc-${i.id}`}
                      value={i.descricao}
                      onChange={(e) => setItem(i.id, { descricao: e.target.value })}
                     
                    />
                  </Field>
                  <Field label="Dente" htmlFor={`trd-dente-${i.id}`} className="sm:col-span-2">
                    <Input
                      id={`trd-dente-${i.id}`}
                      value={i.dente}
                      inputMode="numeric"
                      maxLength={3}
                      onChange={(e) => setItem(i.id, { dente: e.target.value.replace(/\D/g, "") })}
                     
                    />
                  </Field>
                  <Field label="Faces" htmlFor={`trd-faces-${i.id}`} className="sm:col-span-2">
                    <Input
                      id={`trd-faces-${i.id}`}
                      value={i.faces}
                      maxLength={6}
                      placeholder="MOD"
                      onChange={(e) => setItem(i.id, { faces: e.target.value.toUpperCase() })}
                     
                    />
                  </Field>
                  <Field label="Valor (R$)" htmlFor={`trd-valor-${i.id}`} className="sm:col-span-2">
                    <Input
                      id={`trd-valor-${i.id}`}
                      inputMode="decimal"
                      value={i.valor}
                      disabled={i.travado}
                      placeholder="0,00"
                      onChange={(e) => setItem(i.id, { valor: e.target.value })}
                     
                    />
                  </Field>
                  <Field label="Profissional" htmlFor={`trd-iprest-${i.id}`} className="sm:col-span-5">
                    <PrestadorSelect id={`trd-iprest-${i.id}`} value={i.prestadorId} onChange={(v) => setItem(i.id, { prestadorId: v })} />
                  </Field>
                  <div className="flex items-end justify-end sm:col-span-1">
                    {i.travado ? (
                      <StatusPill tone="ok">Faturado</StatusPill>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        aria-label="Remover procedimento"
                        title="Remover procedimento"
                        onClick={() => setItens((l) => l.filter((x) => x.id !== i.id))}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-6">
              <Field label="Desconto (R$)" htmlFor="trd-desc" className="sm:col-span-2">
                <Input id="trd-desc" inputMode="decimal" value={desconto} placeholder="0,00" onChange={(e) => setDesconto(e.target.value)} />
              </Field>
              <Field label="Parcelas" htmlFor="trd-parc" className="sm:col-span-2">
                <Input
                  id="trd-parc"
                  type="number"
                  min={1}
                  max={60}
                  value={f.parcelas ?? 1}
                  onChange={(e) => set("parcelas", Number(e.target.value) || 1)}
                 
                />
              </Field>
              <div className="flex flex-col justify-end text-sm sm:col-span-2">
                <span className="text-muted-foreground">
                  Subtotal {money(bruto)}
                  {desc > 0 && ` · desconto ${money(desc)}`}
                </span>
                <span className="text-base font-semibold text-primary">Total {money(total)}</span>
                {nParc > 1 && <span className="text-muted-foreground">{nParc}x de {money(splitValor(total, nParc)[0])}</span>}
              </div>
              <Field label="Observações" htmlFor="trd-obs" className="sm:col-span-6">
                <Textarea id="trd-obs" value={f.obs ?? ""} onChange={(e) => set("obs", e.target.value)} rows={2} className="text-sm" />
              </Field>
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

// ---------------------------------------------------------------- approve

function AprovarDialog({ item, onClose }: { item: Tratamento | null; onClose: () => void }) {
  const db = useDB()
  const [gerar, setGerar] = React.useState(true)
  const [parcelas, setParcelas] = React.useState("1")
  const [vencimento, setVencimento] = React.useState(todayISO())

  React.useEffect(() => {
    if (!item) return
    setGerar(true)
    setParcelas(String(Math.max(1, item.parcelas ?? 1)))
    setVencimento(todayISO())
  }, [item])

  if (!item) return null

  const itens = itensDe(db, item)
  const pendentes = itens.filter((i) => !faturado(db, i))
  const brutoPend = pendentes.reduce((s, i) => s + (Number(i.valor) || 0), 0)
  const desconto = Math.min(item.desconto ?? 0, brutoPend)
  const total = Math.max(0, brutoPend - desconto)
  const n = Math.floor(Number(parcelas))
  const nValido = n >= 1 && n <= 60
  const podeGerar = pendentes.length > 0 && total > 0
  const valores = nValido && podeGerar ? splitValor(total, n) : []
  const pac = db.pacientes.find((p) => p.id === item.pacienteId)

  const confirmar = () => {
    const gerarContas = gerar && podeGerar
    if (gerarContas && !nValido) return toast.error("O número de parcelas deve estar entre 1 e 60.")
    if (gerarContas && !vencimento) return toast.error("Informe o primeiro vencimento.")
    const contas: ContaReceber[] = gerarContas
      ? valores.map((v, i) => ({
          id: uid(),
          pacienteId: item.pacienteId,
          descricao: `${item.titulo}${pac ? ` — ${pac.nome}` : ""}${n > 1 ? ` (${i + 1}/${n})` : ""}`,
          valor: v,
          vencimento: addMonthsISO(vencimento, i),
        }))
      : []
    const pendIds = new Set(pendentes.map((i) => i.id))
    upsert("tratamentos", { ...item, situacao: "aprovado", aprovadoEm: todayISO(), parcelas: gerarContas ? n : item.parcelas })
    updateDB((d) => ({
      ...d,
      receber: [...d.receber, ...contas],
      fichaItens: d.fichaItens.map((i) => {
        if (i.tratamentoId !== item.id) return i
        const next = { ...i, status: i.status === "planejado" ? ("aprovado" as const) : i.status }
        if (contas.length && pendIds.has(i.id)) next.contaReceberId = contas[0].id
        return next
      }),
    }))
    toast.success(contas.length ? `Tratamento aprovado. ${contas.length} conta(s) a receber gerada(s).` : "Tratamento aprovado.")
    onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Aprovar tratamento</DialogTitle>
          <DialogDescription>
            {item.titulo} — {pac?.nome ?? "Paciente"}. Os procedimentos planejados passam para "aprovado".
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={gerar && podeGerar} disabled={!podeGerar} onCheckedChange={(c) => setGerar(!!c)} />
            Gerar contas a receber
          </label>
          {!podeGerar && (
            <p className="text-sm text-muted-foreground">
              {pendentes.length === 0 ? "Não há procedimentos a faturar neste tratamento." : "O valor a faturar é zero."}
            </p>
          )}
          {gerar && podeGerar && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Parcelas" htmlFor="apr-parc">
                  <Input id="apr-parc" type="number" min={1} max={60} value={parcelas} onChange={(e) => setParcelas(e.target.value)} />
                </Field>
                <Field label="1º vencimento" htmlFor="apr-venc">
                  <Input id="apr-venc" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
                </Field>
              </div>
              <div className="rounded-lg border bg-muted/40 p-2 text-sm">
                <div>
                  A faturar: {money(brutoPend)}
                  {desconto > 0 && <> − desconto {money(desconto)}</>} = <b>{money(total)}</b>
                </div>
                {nValido ? (
                  <ul className="mt-1 max-h-32 overflow-y-auto">
                    {valores.map((v, i) => (
                      <li key={i}>
                        {i + 1}/{n} · {dateBR(vencimento ? addMonthsISO(vencimento, i) : "")} · {money(v)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-destructive">Informe de 1 a 60 parcelas.</p>
                )}
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline">Cancelar</Button>} />
          <Button onClick={confirmar}>
            <ThumbsUp /> Aprovar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- finish

function FinalizarDialog({ item, onClose }: { item: Tratamento | null; onClose: () => void }) {
  const db = useDB()
  const prazo = db.conta.prazoRetornoDias || 0
  const [motivo, setMotivo] = React.useState("")
  const [criarRetorno, setCriarRetorno] = React.useState(true)
  const [previsao, setPrevisao] = React.useState(todayISO(prazo))

  React.useEffect(() => {
    if (!item) return
    setMotivo("")
    setCriarRetorno(prazo > 0)
    setPrevisao(todayISO(prazo || 180))
  }, [item, prazo])

  const motivos = db.auxiliares.filter((a) => a.tabela === "motivos-finalizacao").sort((a, b) => a.nome.localeCompare(b.nome))

  const confirmar = () => {
    if (!item) return
    const m = motivo.trim()
    if (!m) return toast.error("Informe o motivo da finalização.")
    if (criarRetorno && !previsao) return toast.error("Informe a data prevista do retorno.")
    upsert("tratamentos", { ...item, situacao: "finalizado", finalizadoEm: todayISO(), motivoFinalizacao: m })
    if (criarRetorno) {
      const r: Retorno = {
        id: uid(),
        pacienteId: item.pacienteId,
        prestadorId: item.prestadorId,
        previsao,
        obs: `Retorno após o tratamento "${item.titulo}".`,
      }
      upsert("retornos", r)
    }
    toast.success(criarRetorno ? `Tratamento finalizado. Retorno previsto para ${dateBR(previsao)}.` : "Tratamento finalizado.")
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Finalizar tratamento</DialogTitle>
          <DialogDescription>{item?.titulo}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Field label="Motivo da finalização *" htmlFor="fin-mot">
            {motivos.length ? (
              <SimpleSelect
                id="fin-mot"
                value={motivo}
                onChange={setMotivo}
                options={motivos.map((m) => ({ value: m.nome, label: m.nome }))}
                placeholder="Selecione o motivo"
              />
            ) : (
              <>
                <Input id="fin-mot" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: Tratamento concluído" />
                <span className="text-xs text-muted-foreground">Dica: cadastre motivos em Tabelas auxiliares → Motivos de finalização.</span>
              </>
            )}
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={criarRetorno} onCheckedChange={(c) => setCriarRetorno(!!c)} />
            Programar retorno{prazo > 0 ? ` (prazo padrão: ${prazo} dias)` : ""}
          </label>
          {criarRetorno && (
            <Field label="Previsão do retorno" htmlFor="fin-prev" className="sm:w-48">
              <Input id="fin-prev" type="date" value={previsao} onChange={(e) => setPrevisao(e.target.value)} />
            </Field>
          )}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline">Cancelar</Button>} />
          <Button onClick={confirmar}>
            <CircleCheck /> Finalizar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
