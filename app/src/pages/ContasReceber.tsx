import * as React from "react"
import { nomeBusca } from "@/pages/paciente/util"
import { toast } from "sonner"
import { AlertTriangle, CheckCircle2, FileCheck2, HandCoins, Pencil, Plus, Printer, QrCode, Search, Undo2, Wallet } from "lucide-react"
import { navigate } from "@/lib/router"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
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
  ItemMovel,
  ListaMovel,
  PacienteSelect,
  PageHeader,
  SimpleSelect,
  StatTile,
  escapeHTML,
  printHTML,
} from "@/components/common"
import { remove, todayISO, uid, updateDB, upsert, useDB, type ContaReceber } from "@/lib/db"
import { dateBR, longDateBR, matches, money, parseMoney } from "@/lib/format"
import { cn } from "@/lib/utils"
import {
  BaixaDialog,
  FORMAS_PAGAMENTO,
  ParcelasPreview,
  PeriodoFilter,
  StatusContaPill,
  addMonthsISO,
  inRange,
  moneyInput,
  monthRange,
  splitValor,
  statusConta,
  sum,
  valorExtenso,
} from "@/pages/financeiro/shared"

type FiltroStatus = "todas" | "aberto" | "vencidas" | "recebidas"

export default function ContasReceber() {
  const db = useDB()
  const hoje = todayISO()
  const mes = monthRange(0)
  const [status, setStatus] = React.useState<FiltroStatus>("todas")
  const [from, setFrom] = React.useState(mes.from)
  const [to, setTo] = React.useState(mes.to)
  const [q, setQ] = React.useState("")
  const [edit, setEdit] = React.useState<ContaReceber | null>(null)
  const [baixa, setBaixa] = React.useState<ContaReceber | null>(null)

  const pacNome = (id?: string) => (id ? db.pacientes.find((p) => p.id === id)?.nome ?? "Paciente removido" : "")

  const noPeriodo = db.receber.filter((c) => inRange(c.vencimento, from, to))
  const lista = noPeriodo
    .filter((c) => {
      const st = statusConta(c, hoje)
      if (status === "aberto") return st !== "paga"
      if (status === "vencidas") return st === "vencida"
      if (status === "recebidas") return st === "paga"
      return true
    })
    .filter((c) => matches(nomeBusca(db.pacientes.find((p) => p.id === c.pacienteId)), q) || matches(c.descricao, q))
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao))

  const abertoPeriodo = noPeriodo.filter((c) => !c.pagoEm)
  const vencidas = db.receber.filter((c) => statusConta(c, hoje) === "vencida")
  const recebidasPeriodo = db.receber.filter((c) => c.pagoEm && inRange(c.pagoEm, from, to))

  const totalLista = sum(lista, (c) => c.valor)
  const totalRecebido = sum(lista.filter((c) => c.pagoEm), (c) => c.valor)

  const estornar = (c: ContaReceber) => {
    upsert("receber", { ...c, pagoEm: undefined, formaPagamento: undefined })
    toast.success("Recebimento estornado.")
  }

  const recibo = (c: ContaReceber) => {
    const conta = db.conta
    const nome = pacNome(c.pacienteId)
    const cidade = conta.cidade ? `${escapeHTML(conta.cidade)}, ` : ""
    const html = `
<div style="max-width:640px;margin:0 auto;border:1px solid #999;padding:28px">
  <div style="display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid #ccc;padding-bottom:10px;margin-bottom:18px">
    <div><b style="font-size:16px">${escapeHTML(conta.nomeClinica)}</b>
    ${conta.documento ? `<br><span>${escapeHTML(conta.documento)}</span>` : ""}
    ${conta.endereco ? `<br><span>${escapeHTML(conta.endereco)}</span>` : ""}
    ${conta.telefone ? `<br><span>${escapeHTML(conta.telefone)}</span>` : ""}</div>
    <div style="text-align:right"><b style="font-size:20px">RECIBO</b><br><b style="font-size:16px">${money(c.valor)}</b></div>
  </div>
  <p style="font-size:14px;line-height:1.8">
    Recebemos ${nome ? `de <b>${escapeHTML(nome)}</b>` : ""} a importância de <b>${money(c.valor)}</b>
    (${escapeHTML(valorExtenso(c.valor))}), referente a <b>${escapeHTML(c.descricao)}</b>,
    paga em ${dateBR(c.pagoEm)}${c.formaPagamento ? ` por meio de ${escapeHTML(c.formaPagamento)}` : ""}.
  </p>
  <p style="font-size:14px;line-height:1.8">Para clareza, firmamos o presente recibo.</p>
  <p style="font-size:14px;margin-top:24px">${cidade}${escapeHTML(longDateBR(c.pagoEm ?? hoje))}</p>
  <div style="margin-top:60px;text-align:center">
    <div style="border-top:1px solid #000;width:320px;margin:0 auto;padding-top:4px">${escapeHTML(conta.nomeClinica)}</div>
  </div>
</div>`
    printHTML(`Recibo - ${nome || c.descricao}`, html)
  }

  const statusOptions = [
    { value: "todas", label: "Todas" },
    { value: "aberto", label: "Em aberto" },
    { value: "vencidas", label: "Vencidas" },
    { value: "recebidas", label: "Recebidas" },
  ]

  const acoes = (c: ContaReceber) => (
    <div className="flex justify-end gap-0.5 xl:gap-1">
      {c.pagoEm ? (
        <>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Emitir recibo numerado"
            aria-label="Emitir recibo"
            onClick={() => navigate("/app/recibos?receber=" + c.id)}
          >
            <FileCheck2 />
          </Button>
          <Button variant="ghost" size="icon-sm" title="Imprimir recibo rápido (sem número)" aria-label="Imprimir recibo rápido" onClick={() => recibo(c)}>
            <Printer />
          </Button>
          <Button variant="ghost" size="icon-sm" title="Estornar recebimento" aria-label="Estornar recebimento" onClick={() => estornar(c)}>
            <Undo2 />
          </Button>
        </>
      ) : (
        <>
          <Button variant="outline" size="sm" onClick={() => setBaixa(c)}>
            <HandCoins /> Receber
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Cobrar por Pix ou link"
            aria-label="Cobrar por Pix ou link"
            onClick={() => navigate("/app/pagamentos?receber=" + c.id)}
          >
            <QrCode />
          </Button>
        </>
      )}
      <Button variant="ghost" size="icon-sm" title="Editar" aria-label="Editar" onClick={() => setEdit({ ...c })}>
        <Pencil />
      </Button>
      <ConfirmDelete
        what={`a conta "${c.descricao}" de ${money(c.valor)}`}
        onConfirm={() => {
          remove("receber", c.id)
          toast.success("Conta excluída.")
        }}
      />
    </div>
  )

  return (
    <div>
      <PageHeader title="Contas a receber" subtitle={`${db.receber.filter((c) => !c.pagoEm).length} em aberto`} icon={<HandCoins />}>
        <Button onClick={() => setEdit(nova())}>
          <Plus /> Nova conta
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 page-body pb-4! sm:grid-cols-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2">
        <StatTile
          label={`Em aberto no período (${abertoPeriodo.length})`}
          value={money(sum(abertoPeriodo, (c) => c.valor))}
          icon={<Wallet />}
          onClick={() => setStatus("aberto")}
        />
        <StatTile
          label={`Vencidas — todas as datas (${vencidas.length})`}
          value={money(sum(vencidas, (c) => c.valor))}
          icon={<AlertTriangle />}
          tone={vencidas.length ? "bad" : "ok"}
          onClick={() => {
            setStatus("vencidas")
            setFrom("")
            setTo("")
          }}
        />
        <StatTile
          label={`Recebidas no período (${recebidasPeriodo.length})`}
          value={money(sum(recebidasPeriodo, (c) => c.valor))}
          icon={<CheckCircle2 />}
          tone="ok"
          onClick={() => setStatus("recebidas")}
        />
      </div>

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Situação" htmlFor="cr-status" className="w-[150px]">
            <SimpleSelect id="cr-status" value={status} onChange={(v) => setStatus((v || "todas") as FiltroStatus)} options={statusOptions} />
          </Field>
          <PeriodoFilter
            from={from}
            to={to}
            onChange={(f, t) => {
              setFrom(f)
              setTo(t)
            }}
          />
          <Field label="Paciente / descrição" htmlFor="cr-q" className="w-full sm:w-64">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="cr-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar…" className="pl-8" />
            </div>
          </Field>
        </div>

        <div className="overflow-hidden rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text="Nenhuma conta encontrada com os filtros atuais.">
              <Button size="sm" variant="outline" onClick={() => setEdit(nova())}>
                <Plus /> Lançar conta a receber
              </Button>
            </EmptyState>
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Vencimento</TableHead>
                      <TableHead>Paciente / descrição</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.map((c) => {
                      const st = statusConta(c, hoje)
                      return (
                        <TableRow key={c.id}>
                          <TableCell className={st === "vencida" ? "font-semibold text-destructive" : ""}>{dateBR(c.vencimento)}</TableCell>
                          <TableCell className="w-full max-w-0">
                            {c.pacienteId && (
                              <a className="block font-medium whitespace-normal wrap-anywhere text-link hover:underline" href={"#/app/pacientes/" + c.pacienteId}>
                                {pacNome(c.pacienteId)}
                              </a>
                            )}
                            <span className={cn("block truncate", c.pacienteId && "text-xs text-muted-foreground")} title={c.descricao}>{c.descricao}</span>
                          </TableCell>
                          <TableCell className="text-right font-semibold">{money(c.valor)}</TableCell>
                          <TableCell className="whitespace-normal">
                            <StatusContaPill status={st} pagaLabel="Recebida" />
                            {c.pagoEm && (
                              <span className="mt-0.5 block text-xs text-muted-foreground">
                                {c.formaPagamento ? `${c.formaPagamento} · ` : ""}{dateBR(c.pagoEm)}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {acoes(c)}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="text-sm">
                      <TableCell colSpan={2}>
                        {lista.length} conta(s) · recebido <b className="text-success">{money(totalRecebido)}</b> · em aberto{" "}
                        <b className="text-primary">{money(totalLista - totalRecebido)}</b>
                      </TableCell>
                      <TableCell className="text-right font-semibold">{money(totalLista)}</TableCell>
                      <TableCell colSpan={2} />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
              <ListaMovel
                rodape={
                  <>
                    <span className="flex justify-between font-semibold">
                      {lista.length} conta(s) <span>{money(totalLista)}</span>
                    </span>
                    recebido <b className="text-success">{money(totalRecebido)}</b> · em aberto{" "}
                    <b className="text-primary">{money(totalLista - totalRecebido)}</b>
                  </>
                }
              >
                {lista.map((c) => {
                  const st = statusConta(c, hoje)
                  return (
                    <ItemMovel
                      key={c.id}
                      titulo={c.pacienteId ? (
                          <a className="text-link hover:underline" href={"#/app/pacientes/" + c.pacienteId}>
                            {pacNome(c.pacienteId)}
                          </a>
                        ) : (
                          c.descricao
                        )}
                      detalhe={
                        <>
                          {c.pacienteId && <span className="block">{c.descricao}</span>}
                          <span className={cn("block", st === "vencida" && "font-medium text-destructive")}>
                            {c.pagoEm ? `Recebida em ${dateBR(c.pagoEm)}${c.formaPagamento ? ` · ${c.formaPagamento}` : ""}` : `Vence em ${dateBR(c.vencimento)}`}
                          </span>
                        </>
                      }
                      valor={money(c.valor)}
                      status={<StatusContaPill status={st} pagaLabel="Recebida" />}
                      acoes={acoes(c)}
                    />
                  )
                })}
              </ListaMovel>
            </>
          )}
        </div>
      </div>

      <ContaReceberDialog item={edit} onClose={() => setEdit(null)} />
      <BaixaDialog
        item={baixa ? { ...baixa, quem: pacNome(baixa.pacienteId) } : null}
        titulo="Receber conta"
        dataLabel="Data do recebimento"
        onClose={() => setBaixa(null)}
        onConfirm={(data, forma) => {
          if (baixa) upsert("receber", { ...baixa, pagoEm: data, formaPagamento: forma })
          toast.success("Recebimento registrado.")
          setBaixa(null)
        }}
      />
    </div>
  )
}

function nova(): ContaReceber {
  return { id: uid(), pacienteId: undefined, descricao: "", valor: 0, vencimento: todayISO() }
}

function ContaReceberDialog({ item, onClose }: { item: ContaReceber | null; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState<ContaReceber>(item ?? nova())
  const [valor, setValor] = React.useState("")
  const [parcelar, setParcelar] = React.useState(false)
  const [parcelas, setParcelas] = React.useState("2")
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (item) {
      setF(item)
      setValor(moneyInput(item.valor))
      setParcelar(false)
      setParcelas("2")
      setErro("")
    }
  }, [item])

  const isNovo = !!item && !db.receber.some((c) => c.id === item.id)
  const set = <K extends keyof ContaReceber>(k: K, v: ContaReceber[K]) => setF((s) => ({ ...s, [k]: v }))
  const n = parcelar ? Math.floor(Number(parcelas)) : 1

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    const descricao = f.descricao.trim()
    const v = parseMoney(valor)
    if (!descricao) return setErro("Informe a descrição.")
    if (!(v > 0)) return setErro("Informe um valor maior que zero.")
    if (!f.vencimento) return setErro("Informe o vencimento.")
    if (f.pagoEm === "") return setErro("Informe a data do pagamento.")
    const base = { ...f, descricao, valor: v, pacienteId: f.pacienteId || undefined }
    if (isNovo && parcelar) {
      if (!(n >= 2 && n <= 120)) return setErro("O número de parcelas deve estar entre 2 e 120.")
      const partes = splitValor(v, n)
      const novas: ContaReceber[] = partes.map((valorParcela, i) => ({
        id: uid(),
        pacienteId: base.pacienteId,
        descricao: `${descricao} (${i + 1}/${n})`,
        valor: valorParcela,
        vencimento: addMonthsISO(f.vencimento, i),
      }))
      updateDB((d) => ({ ...d, receber: [...d.receber, ...novas] }))
      toast.success(`${n} parcelas lançadas.`)
    } else {
      upsert("receber", base)
      toast.success(isNovo ? "Conta lançada." : "Conta atualizada.")
    }
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={salvar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{isNovo ? "Nova conta a receber" : "Editar conta a receber"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Paciente (opcional)" htmlFor="crd-pac" className="sm:col-span-2">
              <div className="flex gap-2">
                <PacienteSelect id="crd-pac" value={f.pacienteId ?? ""} onChange={(v) => set("pacienteId", v || undefined)} />
                {f.pacienteId && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => set("pacienteId", undefined)}>
                    Limpar
                  </Button>
                )}
              </div>
            </Field>
            <Field label="Descrição *" htmlFor="crd-desc" className="sm:col-span-2">
              <Input id="crd-desc" value={f.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder="Ex.: Tratamento de canal" />
            </Field>
            <Field label={isNovo && parcelar ? "Valor total (R$) *" : "Valor (R$) *"} htmlFor="crd-valor">
              <Input id="crd-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
            </Field>
            <Field label={isNovo && parcelar ? "1º vencimento *" : "Vencimento *"} htmlFor="crd-venc">
              <Input id="crd-venc" type="date" value={f.vencimento} onChange={(e) => set("vencimento", e.target.value)} />
            </Field>
            {isNovo && (
              <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 sm:col-span-2">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={parcelar} onCheckedChange={(c) => setParcelar(!!c)} />
                    Parcelar em
                  </label>
                  <Input
                    type="number"
                    min={2}
                    max={120}
                    value={parcelas}
                    onChange={(e) => setParcelas(e.target.value)}
                    disabled={!parcelar}
                    className="w-20"
                    aria-label="Número de parcelas"
                  />
                  <span className="text-sm">vezes (mensais)</span>
                </div>
                {parcelar && <ParcelasPreview total={parseMoney(valor)} n={n} vencimento={f.vencimento} />}
              </div>
            )}
            {!isNovo && f.pagoEm !== undefined && (
              <>
                <Field label="Recebida em" htmlFor="crd-pago">
                  <Input id="crd-pago" type="date" value={f.pagoEm} onChange={(e) => set("pagoEm", e.target.value)} />
                </Field>
                <Field label="Forma de pagamento" htmlFor="crd-forma">
                  <SimpleSelect
                    id="crd-forma"
                    value={f.formaPagamento ?? ""}
                    onChange={(v) => set("formaPagamento", v || undefined)}
                    options={FORMAS_PAGAMENTO.map((x) => ({ value: x, label: x }))}
                  />
                </Field>
              </>
            )}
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
