import * as React from "react"
import { HandCoins, NotebookPen, Plus, Printer, Stethoscope, UserRound, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import {
  ConfirmDelete,
  EmptyState,
  Field,
  ItemMovel,
  ListaMovel,
  PacienteSelect,
  PageHeader,
  PrestadorSelect,
  SimpleSelect,
  escapeHTML,
  printHTML,
} from "@/components/common"
import { useSession } from "@/lib/auth"
import {
  remove,
  todayISO,
  uid,
  updateDB,
  upsert,
  useDB,
  type ContaReceber,
  type Evolucao,
  type ItemFicha,
  type StatusItemFicha,
} from "@/lib/db"
import { age, dateBR, money, parseMoney } from "@/lib/format"
import { navigate, useQuery } from "@/lib/router"
import { cn } from "@/lib/utils"
import { LegendaOdontograma, Odontograma, isDeciduo } from "@/pages/paciente/Odontograma"
import { FACES, FACE_NOME, STATUS_FICHA, type Face } from "@/pages/paciente/util"

export default function FichaClinicaPage() {
  const pacienteId = useQuery().get("paciente") ?? ""
  const db = useDB()
  const paciente = db.pacientes.find((p) => p.id === pacienteId)
  return (
    <div>
      <PageHeader title="Ficha clínica" subtitle="Odontograma, plano de tratamento e evolução" icon={<Stethoscope />}>
        {paciente && (
          <Button variant="outline" onClick={() => navigate("/app/pacientes/" + paciente.id)}>
            <UserRound /> Abrir paciente
          </Button>
        )}
      </PageHeader>
      <div className="flex flex-col gap-4 page-body">
        <Field label="Paciente" htmlFor="ficha-pac" className="w-full max-w-md">
          <PacienteSelect
            id="ficha-pac"
            value={pacienteId}
            onChange={(v) => navigate("/app/ficha" + (v ? "?paciente=" + encodeURIComponent(v) : ""))}
          />
        </Field>
        {paciente ? (
          <FichaClinicaEditor pacienteId={paciente.id} />
        ) : (
          <div className="overflow-hidden rounded-xl border bg-card">
            <EmptyState text="Selecione um paciente para abrir a ficha clínica." />
          </div>
        )}
      </div>
    </div>
  )
}

/** Odontogram + treatment items + clinical notes for one patient. */
export function FichaClinicaEditor({ pacienteId }: { pacienteId: string }) {
  return <FichaInner key={pacienteId} pacienteId={pacienteId} />
}

const STATUS_OPTS = (Object.keys(STATUS_FICHA) as StatusItemFicha[]).map((s) => ({ value: s, label: STATUS_FICHA[s].label }))
const fmtValor = (v: number) => v.toFixed(2).replace(".", ",")

function FichaInner({ pacienteId }: { pacienteId: string }) {
  const db = useDB()
  const session = useSession()
  const meuPrestador = db.usuarios.find((u) => u.id === session?.userId)?.prestadorId ?? ""
  const paciente = db.pacientes.find((p) => p.id === pacienteId)

  const itens = React.useMemo(
    () =>
      db.fichaItens
        .filter((i) => i.pacienteId === pacienteId)
        .sort((a, b) => a.data.localeCompare(b.data)),
    [db.fichaItens, pacienteId],
  )

  const [deciduos, setDeciduos] = React.useState(() => {
    const idade = age(paciente?.nascimento)
    return (idade != null && idade < 12) || itens.some((i) => i.dente && isDeciduo(i.dente))
  })
  const [dente, setDente] = React.useState<string | null>(null)
  const [faces, setFaces] = React.useState<Face[]>([])
  const [procId, setProcId] = React.useState("")
  const [descricao, setDescricao] = React.useState("")
  const [prestadorId, setPrestadorId] = React.useState(meuPrestador)
  const [valor, setValor] = React.useState("")
  const [status, setStatus] = React.useState<StatusItemFicha>("planejado")
  const [selecionados, setSelecionados] = React.useState<Set<string>>(new Set())
  const [faturarOpen, setFaturarOpen] = React.useState(false)

  const prest = (id?: string) => db.prestadores.find((p) => p.id === id)

  function selecionarDente(d: string, face?: Face) {
    if (d !== dente) {
      setDente(d)
      setFaces(face ? [face] : [])
    } else if (face) {
      setFaces((fs) => (fs.includes(face) ? fs.filter((f) => f !== face) : [...fs, face]))
    }
  }

  function escolherProcedimento(id: string) {
    setProcId(id)
    const p = db.procedimentos.find((x) => x.id === id)
    if (p) {
      setDescricao(p.nome)
      setValor(fmtValor(p.valor))
    }
  }

  function adicionar(e: React.FormEvent) {
    e.preventDefault()
    const desc = descricao.trim()
    if (!desc) {
      toast.error("Escolha um procedimento ou informe a descrição.")
      return
    }
    const item: ItemFicha = {
      id: uid(),
      pacienteId,
      dente: dente ?? undefined,
      faces: dente && faces.length ? FACES.filter((f) => faces.includes(f)).join("") : undefined,
      procedimentoId: procId || undefined,
      descricao: desc,
      valor: parseMoney(valor),
      status,
      prestadorId: prestadorId || undefined,
      data: todayISO(),
    }
    upsert("fichaItens", item)
    toast.success(`${desc}${item.dente ? ` no dente ${item.dente}` : ""} adicionado.`)
    setProcId("")
    setDescricao("")
    setValor("")
    setFaces([])
  }

  function mudarStatus(it: ItemFicha, s: StatusItemFicha) {
    if (s === it.status) return
    upsert("fichaItens", { ...it, status: s, data: s === "realizado" ? todayISO() : it.data })
  }

  function toggleSel(id: string) {
    setSelecionados((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  const totais = (Object.keys(STATUS_FICHA) as StatusItemFicha[]).map((s) => {
    const l = itens.filter((i) => i.status === s)
    return { s, n: l.length, total: l.reduce((acc, i) => acc + i.valor, 0) }
  })
  const totalGeral = itens.reduce((acc, i) => acc + i.valor, 0)
  const faturado = (i: ItemFicha) => !!i.contaReceberId && db.receber.some((c) => c.id === i.contaReceberId)
  const faturaveis = itens.filter((i) => !faturado(i))
  const selItens = faturaveis.filter((i) => selecionados.has(i.id))
  const todosSel = faturaveis.length > 0 && selItens.length === faturaveis.length

  function imprimirPlano() {
    const lista = itens.filter((i) => i.status !== "realizado")
    if (lista.length === 0) {
      toast.info("Não há itens planejados ou aprovados para imprimir.")
      return
    }
    const linhas = lista
      .map(
        (i) =>
          `<tr><td>${escapeHTML(i.dente ?? "—")}</td><td>${escapeHTML(i.faces ?? "")}</td><td>${escapeHTML(i.descricao)}</td><td>${escapeHTML(
            prest(i.prestadorId)?.nome ?? "",
          )}</td><td>${STATUS_FICHA[i.status].label}</td><td style="text-align:right">${money(i.valor)}</td></tr>`,
      )
      .join("")
    const total = lista.reduce((a, i) => a + i.valor, 0)
    printHTML(
      `Plano de tratamento - ${paciente?.nome ?? ""}`,
      `<h2 style="margin:0 0 4px">${escapeHTML(db.conta.nomeClinica)}</h2>
<h3 style="margin:0 0 12px">Plano de tratamento / Orçamento</h3>
<p><b>Paciente:</b> ${escapeHTML(paciente?.nome ?? "")} &nbsp; <b>Data:</b> ${dateBR(todayISO())}</p>
<table><thead><tr><th>Dente</th><th>Faces</th><th>Procedimento</th><th>Profissional</th><th>Status</th><th style="text-align:right">Valor</th></tr></thead>
<tbody>${linhas}</tbody><tfoot><tr><th colspan="5" style="text-align:right">Total</th><th style="text-align:right">${money(total)}</th></tr></tfoot></table>
<p style="margin-top:60px">______________________________<br>${escapeHTML(paciente?.nome ?? "")}</p>`,
    )
  }

  // Pieces of a plan item, shared by the table and the phone list.
  const marcar = (it: ItemFicha) =>
    faturado(it) ? (
      <span title="Já faturado" className="text-xs font-semibold text-success">
        R$
      </span>
    ) : (
      <Checkbox
        aria-label={`Selecionar ${it.descricao}`}
        checked={selecionados.has(it.id)}
        onCheckedChange={() => toggleSel(it.id)}
      />
    )
  const denteBtn = (it: ItemFicha) =>
    it.dente ? (
      <button
        type="button"
        className="font-semibold text-link hover:underline"
        onClick={() => selecionarDente(it.dente!)}
        title="Selecionar no odontograma"
      >
        {it.dente}
      </button>
    ) : (
      <span className="text-muted-foreground">—</span>
    )
  const seletorStatus = (it: ItemFicha) => (
    <SimpleSelect
      value={it.status}
      onChange={(v) => v && mudarStatus(it, v as StatusItemFicha)}
      options={STATUS_OPTS.map((o) => ({
        value: o.value,
        label: (
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: STATUS_FICHA[o.value].color }} />
            {o.label}
          </span>
        ),
      }))}
      className="h-7 w-[124px]"
    />
  )
  const excluirItem = (it: ItemFicha) => (
    <ConfirmDelete
      what={`o item "${it.descricao}"`}
      onConfirm={() => {
        remove("fichaItens", it.id)
        setSelecionados((s) => {
          const n = new Set(s)
          n.delete(it.id)
          return n
        })
      }}
    />
  )
  const quemQuando = (it: ItemFicha) => {
    const pr = prest(it.prestadorId)
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {pr && (
          <>
            <span className="size-2 shrink-0 rounded-full" style={{ background: pr.cor }} />
            <span className="whitespace-normal wrap-anywhere">{pr.apelido || pr.nome}</span>
          </>
        )}
        <span className="shrink-0">{pr && "· "}{dateBR(it.data)}</span>
      </span>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Wide screens: chart and plan on the left, the form beside both. */}
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_340px] xl:grid-rows-[auto_1fr]">
        {/* Odontogram */}
        <Card className="min-w-0">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold">Odontograma</CardTitle>
            <Label className="flex cursor-pointer items-center gap-2 text-sm font-normal">
              <Checkbox checked={deciduos} onCheckedChange={(c) => setDeciduos(!!c)} />
              Mostrar dentes decíduos
            </Label>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Odontograma itens={itens} selecionado={dente} onSelect={selecionarDente} deciduos={deciduos} />
            <LegendaOdontograma />
            <p className="text-xs text-muted-foreground">
              Clique em um dente para selecioná-lo; com o dente selecionado, clique nas faces para marcá-las.
            </p>
          </CardContent>
        </Card>

        {/* Add item */}
        <Card className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Adicionar procedimento</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={adicionar} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
              <Field label="Dente" className="sm:col-span-2 xl:col-span-1">
                <div className="flex h-9 items-center gap-2">
                  {dente ? (
                    <>
                      <span className="rounded-lg bg-primary/15 px-2 py-1 text-sm font-semibold text-accent-foreground">
                        Dente {dente}
                      </span>
                      <Button type="button" variant="ghost" size="sm" onClick={() => { setDente(null); setFaces([]) }}>
                        <X /> Sem dente
                      </Button>
                    </>
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      Nenhum (procedimento geral). Selecione no odontograma.
                    </span>
                  )}
                </div>
              </Field>
              <Field label="Faces" className="sm:col-span-2 xl:col-span-1">
                <div className="flex flex-wrap gap-x-3 gap-y-2">
                  {FACES.map((f) => (
                    <Label
                      key={f}
                      title={FACE_NOME[f]}
                      className={cn("flex items-center gap-1 text-sm font-normal", dente ? "cursor-pointer" : "opacity-50")}
                    >
                      <Checkbox
                        checked={faces.includes(f)}
                        disabled={!dente}
                        onCheckedChange={(c) => setFaces((fs) => (c ? [...fs, f] : fs.filter((x) => x !== f)))}
                      />
                      {f}
                    </Label>
                  ))}
                </div>
              </Field>
              <Field label="Procedimento" htmlFor="fi-proc" className="sm:col-span-2 xl:col-span-1">
                <SimpleSelect
                  id="fi-proc"
                  value={procId}
                  onChange={escolherProcedimento}
                  placeholder="Selecione o procedimento"
                  options={db.procedimentos
                    .slice()
                    .sort((a, b) => a.nome.localeCompare(b.nome))
                    .map((p) => ({ value: p.id, label: `${p.nome} — ${money(p.valor)}` }))}
                />
              </Field>
              <Field label="Descrição" htmlFor="fi-desc" className="sm:col-span-2 xl:col-span-1">
                <Input
                  id="fi-desc"
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Ex.: Limpeza"
                  className="text-sm"
                />
              </Field>
              <Field label="Profissional" htmlFor="fi-prest">
                <PrestadorSelect id="fi-prest" value={prestadorId} onChange={setPrestadorId} />
              </Field>
              <Field label="Valor (R$)" htmlFor="fi-valor">
                <Input
                  id="fi-valor"
                  inputMode="decimal"
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  placeholder="0,00"
                  className="text-sm"
                />
              </Field>
              <Field label="Status" htmlFor="fi-status">
                <SimpleSelect id="fi-status" value={status} onChange={(v) => setStatus((v || "planejado") as StatusItemFicha)} options={STATUS_OPTS} />
              </Field>
              <div className="flex items-end sm:col-span-1 xl:col-span-1">
                <Button type="submit" className="w-full">
                  <Plus /> Adicionar
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Items */}
        <Card className="min-w-0">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold">Plano de tratamento</CardTitle>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!itens.some((i) => i.status === "aprovado")}
                onClick={() => setSelecionados(new Set(faturaveis.filter((i) => i.status === "aprovado").map((i) => i.id)))}
              >
                Selecionar aprovados
              </Button>
              <Button variant="outline" size="sm" onClick={imprimirPlano}>
                <Printer /> Imprimir plano
              </Button>
              <Button size="sm" disabled={selItens.length === 0} onClick={() => setFaturarOpen(true)}>
                <HandCoins /> Gerar contas a receber{selItens.length ? ` (${selItens.length})` : ""}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 px-0">
            <div className="grid grid-cols-2 gap-2 px-4 sm:grid-cols-4">
              {totais.map((t) => (
                <div key={t.s} className="rounded-lg border p-2">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="size-2 rounded-full" style={{ background: STATUS_FICHA[t.s].color }} />
                    {STATUS_FICHA[t.s].label} ({t.n})
                  </span>
                  <span className="block text-sm font-semibold text-foreground">
                    {money(t.total)}
                  </span>
                </div>
              ))}
              <div className="rounded-lg border p-2">
                <span className="block text-xs text-muted-foreground">Total ({itens.length})</span>
                <span className="block text-sm font-semibold text-foreground">{money(totalGeral)}</span>
              </div>
            </div>

            {itens.length === 0 ? (
              <EmptyState text="Nenhum procedimento lançado na ficha deste paciente." />
            ) : (
              <>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-8 pl-4">
                          <Checkbox
                            aria-label="Selecionar todos"
                            checked={todosSel}
                            indeterminate={selItens.length > 0 && !todosSel}
                            onCheckedChange={(c) => setSelecionados(c ? new Set(faturaveis.map((i) => i.id)) : new Set())}
                          />
                        </TableHead>
                        <TableHead>Dente</TableHead>
                        <TableHead>Procedimento</TableHead>
                        <TableHead className="text-right">Valor</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="w-10" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {itens.map((it) => {
                          return (
                          <TableRow key={it.id} className={cn(it.dente && it.dente === dente && "bg-primary/10 [--linha:color-mix(in_srgb,var(--primary)_10%,transparent)] hover:bg-primary/10")}>
                            <TableCell className="pl-4">
                              {marcar(it)}
                            </TableCell>
                            <TableCell>
                              {denteBtn(it)}
                            {it.faces && <span className="ml-1.5 text-muted-foreground">{it.faces}</span>}
                            </TableCell>
                            <TableCell className="w-full max-w-0 min-w-[150px]">
                              <span className="block truncate" title={it.descricao}>{it.descricao}</span>
                              {quemQuando(it)}
                            </TableCell>
                            <TableCell className="text-right">{money(it.valor)}</TableCell>
                            <TableCell>
                              {seletorStatus(it)}
                            </TableCell>
                            <TableCell>
                              {excluirItem(it)}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                    {selItens.length > 0 && (
                      <TableFooter>
                        <TableRow>
                          <TableCell colSpan={3} className="pl-4 text-right font-semibold">
                            Selecionados ({selItens.length})
                          </TableCell>
                          <TableCell className="text-right font-semibold">{money(selItens.reduce((a, i) => a + i.valor, 0))}</TableCell>
                          <TableCell colSpan={2} />
                        </TableRow>
                      </TableFooter>
                    )}
                  </Table>
                </div>
                <ListaMovel
                  ate="md"
                  rodape={
                    selItens.length > 0 && (
                      <span className="flex justify-between font-semibold">
                        Selecionados ({selItens.length}) <span>{money(selItens.reduce((a, i) => a + i.valor, 0))}</span>
                      </span>
                    )
                  }
                >
                  {itens.map((it) => (
                    <ItemMovel
                      key={it.id}
                      inicio={<span className="mt-0.5">{marcar(it)}</span>}
                      titulo={it.descricao}
                      detalhe={
                        <>
                          {it.dente && <span className="block">Dente {it.dente}{it.faces ? ` · ${it.faces}` : ""}</span>}
                          {quemQuando(it)}
                        </>
                      }
                      valor={money(it.valor)}
                      acoes={
                        <div className="flex items-center justify-between gap-2 pl-7">
                          {seletorStatus(it)}
                          {excluirItem(it)}
                        </div>
                      }
                    />
                  ))}
                </ListaMovel>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Evolucoes pacienteId={pacienteId} meuPrestador={meuPrestador} />

      <FaturarDialog
        open={faturarOpen}
        onOpenChange={setFaturarOpen}
        pacienteId={pacienteId}
        itens={selItens}
        onDone={() => setSelecionados(new Set())}
      />
    </div>
  )
}

function FaturarDialog({
  open,
  onOpenChange,
  pacienteId,
  itens,
  onDone,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  pacienteId: string
  itens: ItemFicha[]
  onDone: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && (
          <FaturarBody
            pacienteId={pacienteId}
            itens={itens}
            onDone={() => {
              onOpenChange(false)
              onDone()
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function FaturarBody({ pacienteId, itens, onDone }: { pacienteId: string; itens: ItemFicha[]; onDone: () => void }) {
  const total = itens.reduce((a, i) => a + i.valor, 0)
  const descPadrao = (() => {
    const nomes = itens.map((i) => i.descricao + (i.dente ? ` (${i.dente})` : ""))
    const s = "Tratamento: " + nomes.join(", ")
    return s.length > 140 ? s.slice(0, 137) + "..." : s
  })()
  const [descricao, setDescricao] = React.useState(descPadrao)
  const [vencimento, setVencimento] = React.useState(todayISO())
  const [aprovar, setAprovar] = React.useState(true)
  const temPlanejado = itens.some((i) => i.status === "planejado")

  function gerar(e: React.FormEvent) {
    e.preventDefault()
    if (total <= 0) {
      toast.error("Os itens selecionados não têm valor.")
      return
    }
    const conta: ContaReceber = {
      id: uid(),
      pacienteId,
      descricao: descricao.trim() || descPadrao,
      valor: Math.round(total * 100) / 100,
      vencimento: vencimento || todayISO(),
    }
    const ids = new Set(itens.map((i) => i.id))
    updateDB((db) => ({
      ...db,
      receber: [...db.receber, conta],
      fichaItens: db.fichaItens.map((i) =>
        ids.has(i.id)
          ? { ...i, contaReceberId: conta.id, status: aprovar && i.status === "planejado" ? ("aprovado" as const) : i.status }
          : i,
      ),
    }))
    toast.success(`Conta a receber de ${money(conta.valor)} gerada.`)
    onDone()
  }

  return (
    <form onSubmit={gerar} className="grid gap-4">
      <DialogHeader>
        <DialogTitle className="text-base font-semibold">Gerar contas a receber</DialogTitle>
        <DialogDescription className="text-sm">
          Será criada uma conta a receber com o total dos {itens.length} itens selecionados.
        </DialogDescription>
      </DialogHeader>
      <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border text-sm">
        {itens.map((i) => (
          <li key={i.id} className="flex justify-between gap-2 px-3 py-1.5">
            <span className="min-w-0 wrap-anywhere">
              {i.dente && <b className="mr-1">{i.dente}</b>}
              {i.descricao}
            </span>
            <span className="shrink-0">{money(i.valor)}</span>
          </li>
        ))}
        <li className="flex justify-between gap-2 bg-muted/50 px-3 py-1.5 font-semibold">
          <span>Total</span>
          <span className="text-primary">{money(total)}</span>
        </li>
      </ul>
      <Field label="Descrição" htmlFor="fat-desc">
        <Input id="fat-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} className="text-sm" />
      </Field>
      <Field label="Vencimento" htmlFor="fat-venc">
        <Input id="fat-venc" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} className="text-sm" />
      </Field>
      {temPlanejado && (
        <Label className="flex cursor-pointer items-center gap-2 text-sm font-normal">
          <Checkbox checked={aprovar} onCheckedChange={(c) => setAprovar(!!c)} />
          Marcar itens planejados como aprovados
        </Label>
      )}
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
        <Button type="submit">
          <HandCoins /> Gerar conta
        </Button>
      </DialogFooter>
    </form>
  )
}

function Evolucoes({ pacienteId, meuPrestador }: { pacienteId: string; meuPrestador: string }) {
  const db = useDB()
  const [data, setData] = React.useState(todayISO())
  const [prestadorId, setPrestadorId] = React.useState(meuPrestador)
  const [texto, setTexto] = React.useState("")
  const lista = db.evolucoes
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.pacienteId === pacienteId)
    .sort((a, b) => b.e.data.localeCompare(a.e.data) || b.i - a.i)
    .map(({ e }) => e)

  function adicionar(ev: React.FormEvent) {
    ev.preventDefault()
    if (!texto.trim()) {
      toast.error("Escreva a evolução antes de adicionar.")
      return
    }
    const nova: Evolucao = {
      id: uid(),
      pacienteId,
      data: data || todayISO(),
      texto: texto.trim(),
      prestadorId: prestadorId || undefined,
    }
    upsert("evolucoes", nova)
    setTexto("")
    toast.success("Evolução registrada.")
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <NotebookPen className="size-4 text-primary" /> Evolução clínica
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <form onSubmit={adicionar} className="grid h-fit gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <Field label="Data" htmlFor="ev-data">
            <Input id="ev-data" type="date" value={data} onChange={(e) => setData(e.target.value)} className="text-sm" />
          </Field>
          <Field label="Profissional" htmlFor="ev-prest">
            <PrestadorSelect id="ev-prest" value={prestadorId} onChange={setPrestadorId} />
          </Field>
          <Field label="Evolução" htmlFor="ev-texto" className="sm:col-span-2 lg:col-span-1">
            <Textarea
              id="ev-texto"
              rows={4}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Descreva o atendimento realizado, condutas e orientações."
              className="text-sm"
            />
          </Field>
          <Button type="submit" className="sm:col-span-2 lg:col-span-1">
            <Plus /> Adicionar evolução
          </Button>
        </form>
        <div className="min-w-0">
          {lista.length === 0 ? (
            <EmptyState text="Nenhuma evolução registrada." />
          ) : (
            <ul className="flex flex-col gap-2">
              {lista.map((e) => {
                const pr = db.prestadores.find((p) => p.id === e.prestadorId)
                return (
                  <li key={e.id} className="flex gap-2 rounded-lg border p-3">
                    <span className="mt-1 w-1 shrink-0 self-stretch rounded-full" style={{ background: pr?.cor ?? "#ccc" }} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-sm">
                        <span className="font-semibold text-foreground">{dateBR(e.data)}</span>
                        {pr && <span className="text-muted-foreground">{pr.apelido || pr.nome}</span>}
                      </div>
                      <p className="text-sm break-words whitespace-pre-wrap">{e.texto}</p>
                    </div>
                    <ConfirmDelete what="esta evolução" onConfirm={() => remove("evolucoes", e.id)} />
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
