import * as React from "react"
import { toast } from "sonner"
import { ChevronLeft, ChevronRight, Percent, Pencil, Plus, Printer, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  ConfirmDelete,
  EmptyState,
  escapeHTML,
  Field,
  ItemMovel,
  ListaMovel,
  PageHeader,
  PrestadorSelect,
  printHTML,
  SimpleSelect,
  StatTile,
  StatusPill,
} from "@/components/common"
import {
  remove,
  todayISO,
  uid,
  upsert,
  useDB,
  type ComissaoPaga,
  type ContaPagar,
  type DB,
  type ID,
  type ItemFicha,
  type RegraComissao,
} from "@/lib/db"
import { dateBR, money, parseISO, parseMoney } from "@/lib/format"
import { FORMAS_PAGAMENTO, moneyInput, sum } from "@/pages/financeiro/shared"

// ---------------------------------------------------------------------------
// Calculation

type LinhaComissao = {
  item: ItemFicha
  prestadorId: ID
  bruto: number
  base: number
  regra?: RegraComissao
  percentual: number
  comissao: number
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Most specific valid rule: procedure > specialty (procedure category) > generic; latest vigência wins a tie. */
function regraPara(regras: RegraComissao[], prestadorId: ID, item: ItemFicha, categoria?: string): RegraComissao | undefined {
  const validas = regras.filter((r) => r.prestadorId === prestadorId && (!r.vigenciaInicio || r.vigenciaInicio <= item.data))
  const maisRecente = (lista: RegraComissao[]) =>
    lista.sort((a, b) => (b.vigenciaInicio ?? "").localeCompare(a.vigenciaInicio ?? ""))[0]
  const porProc = item.procedimentoId ? validas.filter((r) => r.procedimentoId === item.procedimentoId) : []
  if (porProc.length) return maisRecente(porProc)
  const porEsp = categoria ? validas.filter((r) => !r.procedimentoId && r.especialidade === categoria) : []
  if (porEsp.length) return maisRecente(porEsp)
  return maisRecente(validas.filter((r) => !r.procedimentoId && !r.especialidade))
}

function calcular(db: DB, mes: string, prestador: string, unidade: string): LinhaComissao[] {
  const trat = new Map(db.tratamentos.map((t) => [t.id, t]))
  const proc = new Map(db.procedimentos.map((p) => [p.id, p]))
  // Total of each treatment's items, to spread its discount proportionally.
  const totalTrat = new Map<ID, number>()
  db.fichaItens.forEach((i) => {
    if (i.tratamentoId) totalTrat.set(i.tratamentoId, (totalTrat.get(i.tratamentoId) ?? 0) + (Number(i.valor) || 0))
  })

  const linhas: LinhaComissao[] = []
  for (const item of db.fichaItens) {
    if (item.status !== "realizado" || !item.data?.startsWith(mes)) continue
    const t = item.tratamentoId ? trat.get(item.tratamentoId) : undefined
    const prestadorId = item.prestadorId || t?.prestadorId
    if (!prestadorId) continue
    if (prestador !== "todos" && prestadorId !== prestador) continue
    if (unidade !== "todas" && t?.unidadeId !== unidade) continue

    const bruto = Number(item.valor) || 0
    const totalT = t ? totalTrat.get(t.id) ?? 0 : 0
    const descontoItem = t?.desconto && totalT > 0 ? (t.desconto * bruto) / totalT : 0
    const regra = regraPara(db.regrasComissao, prestadorId, item, item.procedimentoId ? proc.get(item.procedimentoId)?.categoria : undefined)
    const base = round2(regra?.base === "liquido" ? Math.max(0, bruto - descontoItem) : bruto)
    const percentual = regra?.percentual ?? 0
    linhas.push({ item, prestadorId, bruto, base, regra, percentual, comissao: round2((base * percentual) / 100) })
  }
  return linhas.sort((a, b) => a.item.data.localeCompare(b.item.data))
}

function mesAtual(): string {
  return todayISO().slice(0, 7)
}

function somaMes(mes: string, n: number): string {
  const [y, m] = mes.split("-").map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

function mesLabel(mes: string): string {
  if (!/^\d{4}-\d{2}$/.test(mes)) return ""
  return parseISO(mes + "-01").toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
}

// ---------------------------------------------------------------------------

export default function Comissoes() {
  const [tab, setTab] = React.useState("comissoes")
  const [novaRegra, setNovaRegra] = React.useState<RegraComissao | null>(null)

  return (
    <div className="min-w-0">
      <PageHeader title="Comissões internas" subtitle="Comissões dos profissionais sobre procedimentos realizados" icon={<Percent />}>
        {tab === "regras" && (
          <Button onClick={() => setNovaRegra(regraNova())}>
            <Plus /> Nova regra
          </Button>
        )}
      </PageHeader>
      <div className="page-body">
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-3">
          <TabsList>
            <TabsTrigger value="comissoes">Comissões</TabsTrigger>
            <TabsTrigger value="regras">Regras</TabsTrigger>
          </TabsList>
          <TabsContent value="comissoes" className="flex min-w-0 flex-col gap-3">
            <ComissoesTab />
          </TabsContent>
          <TabsContent value="regras" className="flex min-w-0 flex-col gap-3">
            <RegrasTab nova={novaRegra} onNova={setNovaRegra} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Comissões tab

type Resumo = { prestadorId: ID; nome: string; bruto: number; comissao: number; pago: number; saldo: number; semRegra: number }

function ComissoesTab() {
  const db = useDB()
  const [mes, setMes] = React.useState(mesAtual())
  const [prestador, setPrestador] = React.useState("todos")
  const [unidade, setUnidade] = React.useState("todas")
  const [pagar, setPagar] = React.useState<Resumo | null>(null)

  const mesOk = /^\d{4}-\d{2}$/.test(mes)
  const linhas = React.useMemo(() => (mesOk ? calcular(db, mes, prestador, unidade) : []), [db, mes, prestador, unidade, mesOk])

  const prestNome = (id?: ID) => {
    const p = id ? db.prestadores.find((x) => x.id === id) : undefined
    return p ? p.apelido || p.nome : "Profissional removido"
  }
  const pacNome = (id: ID) => db.pacientes.find((p) => p.id === id)?.nome ?? "Paciente removido"
  const procNome = (i: ItemFicha) =>
    (i.procedimentoId ? db.procedimentos.find((p) => p.id === i.procedimentoId)?.nome : undefined) ?? i.descricao

  const pagas = React.useMemo(
    () => db.comissoesPagas.filter((c) => c.periodo === mes && (prestador === "todos" || c.prestadorId === prestador)),
    [db.comissoesPagas, mes, prestador],
  )

  const resumo: Resumo[] = React.useMemo(() => {
    const m = new Map<ID, Resumo>()
    const get = (id: ID) => {
      let r = m.get(id)
      if (!r) {
        r = { prestadorId: id, nome: prestNome(id), bruto: 0, comissao: 0, pago: 0, saldo: 0, semRegra: 0 }
        m.set(id, r)
      }
      return r
    }
    linhas.forEach((l) => {
      const r = get(l.prestadorId)
      r.bruto += l.bruto
      r.comissao += l.comissao
      if (!l.regra) r.semRegra++
    })
    pagas.forEach((c) => (get(c.prestadorId).pago += c.valor))
    return Array.from(m.values())
      .map((r) => ({ ...r, bruto: round2(r.bruto), comissao: round2(r.comissao), pago: round2(r.pago), saldo: round2(r.comissao - r.pago) }))
      .sort((a, b) => a.nome.localeCompare(b.nome))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, pagas, db.prestadores])

  const totComissao = sum(resumo, (r) => r.comissao)
  const totPago = sum(resumo, (r) => r.pago)
  const semRegra = linhas.filter((l) => !l.regra).length

  const estornar = (c: ComissaoPaga) => {
    remove("comissoesPagas", c.id)
    if (c.contaPagarId && db.pagar.some((p) => p.id === c.contaPagarId)) remove("pagar", c.contaPagarId)
    toast.success("Pagamento de comissão excluído.")
  }

  const imprimir = () => {
    const unidNome = unidade === "todas" ? "Todas" : db.unidades.find((u) => u.id === unidade)?.nome ?? ""
    const linhasHTML = linhas
      .map(
        (l) => `<tr><td>${dateBR(l.item.data)}</td><td>${escapeHTML(prestNome(l.prestadorId))}</td><td>${escapeHTML(pacNome(l.item.pacienteId))}</td>
<td>${escapeHTML(procNome(l.item))}</td><td style="text-align:right">${money(l.bruto)}</td><td style="text-align:right">${money(l.base)}</td>
<td style="text-align:right">${l.percentual.toLocaleString("pt-BR")}%</td><td style="text-align:right">${money(l.comissao)}</td></tr>`,
      )
      .join("")
    const resumoHTML = resumo
      .map(
        (r) => `<tr><td>${escapeHTML(r.nome)}</td><td style="text-align:right">${money(r.bruto)}</td><td style="text-align:right">${money(r.comissao)}</td>
<td style="text-align:right">${money(r.pago)}</td><td style="text-align:right"><b>${money(r.saldo)}</b></td></tr>`,
      )
      .join("")
    const html = `
<h2 style="margin:0">${escapeHTML(db.conta.nomeClinica || "")}</h2>
<h3 style="margin:4px 0 2px">Comissões internas — ${escapeHTML(mesLabel(mes))}</h3>
<p style="margin:0 0 12px;color:#555">Profissional: ${escapeHTML(prestador === "todos" ? "Todos" : prestNome(prestador))} · Unidade: ${escapeHTML(unidNome)}</p>
<h4>Resumo por profissional</h4>
<table><thead><tr><th>Profissional</th><th style="text-align:right">Produção</th><th style="text-align:right">Comissão</th><th style="text-align:right">Pago</th><th style="text-align:right">Saldo</th></tr></thead>
<tbody>${resumoHTML || `<tr><td colspan="5">Nenhum valor no período.</td></tr>`}</tbody>
<tfoot><tr><th>Total</th><th style="text-align:right">${money(sum(resumo, (r) => r.bruto))}</th><th style="text-align:right">${money(totComissao)}</th><th style="text-align:right">${money(totPago)}</th><th style="text-align:right">${money(totComissao - totPago)}</th></tr></tfoot></table>
<h4>Detalhamento</h4>
<table><thead><tr><th>Data</th><th>Profissional</th><th>Paciente</th><th>Procedimento</th><th style="text-align:right">Vl bruto</th><th style="text-align:right">Base</th><th style="text-align:right">%</th><th style="text-align:right">Comissão</th></tr></thead>
<tbody>${linhasHTML || `<tr><td colspan="8">Nenhum procedimento realizado no período.</td></tr>`}</tbody></table>
<p style="margin-top:16px;color:#555;font-size:11px">Emitido em ${dateBR(todayISO())}</p>`
    printHTML(`Comissões ${mes}`, html)
  }

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Mês" htmlFor="co-mes">
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-sm" aria-label="Mês anterior" title="Mês anterior" onClick={() => mesOk && setMes(somaMes(mes, -1))}>
              <ChevronLeft />
            </Button>
            <Input id="co-mes" type="month" value={mes} onChange={(e) => setMes(e.target.value)} className="w-[200px]" />
            <Button variant="outline" size="icon-sm" aria-label="Próximo mês" title="Próximo mês" onClick={() => mesOk && setMes(somaMes(mes, 1))}>
              <ChevronRight />
            </Button>
          </div>
        </Field>
        <Field label="Profissional" htmlFor="co-prest" className="w-[180px]">
          <PrestadorSelect id="co-prest" value={prestador} onChange={(v) => setPrestador(v || "todos")} allLabel="Todos" />
        </Field>
        <Field label="Unidade" htmlFor="co-unid" className="w-[180px]">
          <SimpleSelect
            id="co-unid"
            value={unidade}
            onChange={(v) => setUnidade(v || "todas")}
            options={[{ value: "todas", label: "Todas" }, ...db.unidades.map((u) => ({ value: u.id, label: u.nome }))]}
          />
        </Field>
        <Button variant="outline" size="sm" onClick={imprimir} disabled={!mesOk}>
          <Printer /> Imprimir
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2">
        <StatTile label={`Comissões de ${mesLabel(mes) || "—"}`} value={money(totComissao)} icon={<Percent />} />
        <StatTile label="Já pago" value={money(totPago)} icon={<Wallet />} tone="ok" />
        <StatTile label="Saldo a pagar" value={money(totComissao - totPago)} icon={<Wallet />} tone={totComissao - totPago > 0.004 ? "warn" : "ok"} />
      </div>

      {semRegra > 0 && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          {semRegra} procedimento(s) sem regra de comissão válida para o profissional (comissão 0%). Cadastre as regras na aba “Regras”.
        </p>
      )}

      <h2 className="text-sm font-semibold">Resumo por profissional</h2>
      <div className="overflow-x-auto rounded-xl border bg-card">
        {resumo.length === 0 ? (
          <EmptyState text="Nenhum procedimento realizado nem pagamento de comissão neste mês." />
        ) : (
          <>
            <div className="hidden lg:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Profissional</TableHead>
                    <TableHead className="text-right">Produção</TableHead>
                    <TableHead className="text-right">Comissão</TableHead>
                    <TableHead className="text-right">Já pago</TableHead>
                    <TableHead className="text-right">Saldo</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resumo.map((r) => (
                    <TableRow key={r.prestadorId}>
                      <TableCell className="font-semibold">
                        {r.nome}
                        {r.semRegra > 0 && (
                          <span className="ml-2">
                            <StatusPill tone="warn">{r.semRegra} sem regra</StatusPill>
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">{money(r.bruto)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">{money(r.comissao)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap text-success">{money(r.pago)}</TableCell>
                      <TableCell className={r.saldo > 0.004 ? "text-right font-semibold whitespace-nowrap text-destructive" : "text-right font-semibold whitespace-nowrap"}>
                        {money(r.saldo)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" disabled={r.saldo <= 0.004} onClick={() => setPagar(r)}>
                          <Wallet /> Registrar pagamento
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow className="text-sm">
                    <TableCell>Total</TableCell>
                    <TableCell className="text-right font-semibold whitespace-nowrap">{money(sum(resumo, (r) => r.bruto))}</TableCell>
                    <TableCell className="text-right font-semibold whitespace-nowrap">{money(totComissao)}</TableCell>
                    <TableCell className="text-right font-semibold whitespace-nowrap">{money(totPago)}</TableCell>
                    <TableCell className="text-right font-semibold whitespace-nowrap">{money(totComissao - totPago)}</TableCell>
                    <TableCell />
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
            <ListaMovel
              rodape={
                <span className="flex justify-between gap-3">
                  <span>Comissão <b>{money(totComissao)}</b> · pago <b className="text-success">{money(totPago)}</b></span>
                  <span className="shrink-0">Saldo <b>{money(totComissao - totPago)}</b></span>
                </span>
              }
            >
              {resumo.map((r) => (
                <ItemMovel
                  key={r.prestadorId}
                  titulo={r.nome}
                  detalhe={
                    <>
                      Produção {money(r.bruto)}
                      <span className="block">Comissão {money(r.comissao)} · pago {money(r.pago)}</span>
                    </>
                  }
                  valor={<span className={r.saldo > 0.004 ? "text-destructive" : undefined}>Saldo {money(r.saldo)}</span>}
                  status={r.semRegra > 0 && <StatusPill tone="warn">{r.semRegra} sem regra</StatusPill>}
                  acoes={
                    r.saldo > 0.004 && (
                      <div className="flex justify-end">
                        <Button variant="outline" size="sm" onClick={() => setPagar(r)}>
                          <Wallet /> Registrar pagamento
                        </Button>
                      </div>
                    )
                  }
                />
              ))}
            </ListaMovel>
          </>
        )}
      </div>

      {pagas.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold text-muted-foreground">Pagamentos registrados neste mês</h3>
          <ul className="flex flex-col gap-1">
            {pagas
              .slice()
              .sort((a, b) => a.pagoEm.localeCompare(b.pagoEm))
              .map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 overflow-hidden rounded-xl border bg-card px-3 py-1 text-sm">
                  <span className="font-semibold">{prestNome(c.prestadorId)}</span>
                  <span>{money(c.valor)}</span>
                  <span className="text-muted-foreground">pago em {dateBR(c.pagoEm)}</span>
                  <span className="ml-auto">
                    <ConfirmDelete what={`o pagamento de ${money(c.valor)} (e a conta a pagar vinculada)`} onConfirm={() => estornar(c)} />
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}

      <h2 className="text-sm font-semibold">Detalhamento</h2>
      <div className="overflow-x-auto rounded-xl border bg-card">
        {linhas.length === 0 ? (
          <EmptyState text="Nenhum procedimento realizado neste mês com os filtros atuais." />
        ) : (
          <>
            <div className="hidden lg:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Prestador</TableHead>
                    <TableHead>Paciente / procedimento</TableHead>
                    <TableHead className="text-right">Vl bruto</TableHead>
                    <TableHead className="text-right">Base</TableHead>
                    <TableHead className="text-right">% comissão</TableHead>
                    <TableHead className="text-right">Vl comissão</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {linhas.map((l) => (
                    <TableRow key={l.item.id}>
                      <TableCell className="whitespace-nowrap">{dateBR(l.item.data)}</TableCell>
                      <TableCell>{prestNome(l.prestadorId)}</TableCell>
                      <TableCell className="w-full max-w-0 whitespace-normal wrap-anywhere">
                        <span className="block font-medium">{pacNome(l.item.pacienteId)}</span>
                        <span className="block text-xs text-muted-foreground">
                          {procNome(l.item)}
                          {l.item.dente && ` · ${l.item.dente}`}
                        </span>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">{money(l.bruto)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap" title={l.regra?.base === "liquido" ? "Líquido (descontado o desconto do tratamento)" : "Bruto"}>
                        {money(l.base)}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {l.regra ? `${l.percentual.toLocaleString("pt-BR")}%` : <StatusPill tone="warn">sem regra</StatusPill>}
                      </TableCell>
                      <TableCell className="text-right font-semibold whitespace-nowrap">{money(l.comissao)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow className="text-sm">
                    <TableCell colSpan={3}>{linhas.length} procedimento(s)</TableCell>
                    <TableCell className="text-right font-semibold whitespace-nowrap">{money(sum(linhas, (l) => l.bruto))}</TableCell>
                    <TableCell className="text-right font-semibold whitespace-nowrap">{money(sum(linhas, (l) => l.base))}</TableCell>
                    <TableCell />
                    <TableCell className="text-right font-semibold whitespace-nowrap">{money(sum(linhas, (l) => l.comissao))}</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
            <ListaMovel
              rodape={
                <span className="flex justify-between gap-3">
                  <span>{linhas.length} procedimento(s) · {money(sum(linhas, (l) => l.bruto))}</span>
                  <span className="shrink-0">Comissão <b>{money(sum(linhas, (l) => l.comissao))}</b></span>
                </span>
              }
            >
              {linhas.map((l) => (
                <ItemMovel
                  key={l.item.id}
                  titulo={procNome(l.item) + (l.item.dente ? ` · ${l.item.dente}` : "")}
                  detalhe={
                    <>
                      {pacNome(l.item.pacienteId)}
                      <span className="block">{dateBR(l.item.data)} · {prestNome(l.prestadorId)}</span>
                      {l.regra && <span className="block">{l.percentual.toLocaleString("pt-BR")}% de {money(l.base)}</span>}
                    </>
                  }
                  valor={money(l.comissao)}
                  status={!l.regra && <StatusPill tone="warn">sem regra</StatusPill>}
                />
              ))}
            </ListaMovel>
          </>
        )}
      </div>

      <PagamentoDialog resumo={pagar} mes={mes} onClose={() => setPagar(null)} />
    </>
  )
}

function PagamentoDialog({ resumo, mes, onClose }: { resumo: Resumo | null; mes: string; onClose: () => void }) {
  const db = useDB()
  const [valor, setValor] = React.useState("")
  const [forma, setForma] = React.useState("Pix")
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (resumo) {
      setValor(moneyInput(resumo.saldo))
      setErro("")
    }
  }, [resumo])

  const confirmar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!resumo) return
    const v = round2(parseMoney(valor))
    if (!(v > 0)) return setErro("Informe um valor maior que zero.")
    const hoje = todayISO()
    const p = db.prestadores.find((x) => x.id === resumo.prestadorId)
    const conta: ContaPagar = {
      id: uid(),
      fornecedor: p?.nome ?? resumo.nome,
      categoria: "Comissões",
      descricao: `Comissão ${mesLabel(mes)} — ${p?.apelido || p?.nome || resumo.nome}`,
      valor: v,
      vencimento: hoje,
      pagoEm: hoje,
      formaPagamento: forma || undefined,
    }
    const comissao: ComissaoPaga = { id: uid(), prestadorId: resumo.prestadorId, periodo: mes, valor: v, pagoEm: hoje, contaPagarId: conta.id }
    upsert("pagar", conta)
    upsert("comissoesPagas", comissao)
    toast.success("Pagamento de comissão registrado e lançado em contas a pagar.")
    onClose()
  }

  return (
    <Dialog open={!!resumo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={confirmar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Registrar pagamento</DialogTitle>
            {resumo && (
              <DialogDescription>
                <b className="text-foreground">{resumo.nome}</b> — {mesLabel(mes)}
                <br />
                Comissão {money(resumo.comissao)} · já pago {money(resumo.pago)} · saldo <b className="text-foreground">{money(resumo.saldo)}</b>
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Valor (R$)" htmlFor="cpg-valor">
              <Input id="cpg-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
            </Field>
            <Field label="Forma de pagamento" htmlFor="cpg-forma">
              <SimpleSelect id="cpg-forma" value={forma} onChange={setForma} options={FORMAS_PAGAMENTO.map((f) => ({ value: f, label: f }))} />
            </Field>
          </div>
          <p className="text-sm text-muted-foreground">
            Será lançada uma conta a pagar já paga hoje ({dateBR(todayISO())}) na categoria “Comissões”.
          </p>
          {erro && <p className="text-sm text-destructive">{erro}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
            <Button type="submit">Confirmar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Regras tab

function regraNova(): RegraComissao {
  return { id: uid(), prestadorId: "", percentual: 0, base: "bruto", especialidade: "", procedimentoId: "", vigenciaInicio: "" }
}

function RegrasTab({ nova, onNova }: { nova: RegraComissao | null; onNova: (r: RegraComissao | null) => void }) {
  const db = useDB()
  const [prestador, setPrestador] = React.useState("todos")

  const prestNome = (id?: ID) => {
    const p = id ? db.prestadores.find((x) => x.id === id) : undefined
    return p ? p.apelido || p.nome : "Profissional removido"
  }
  const procNome = (id?: ID) => (id ? db.procedimentos.find((p) => p.id === id)?.nome ?? "Procedimento removido" : "")

  const lista = db.regrasComissao
    .filter((r) => prestador === "todos" || r.prestadorId === prestador)
    .sort(
      (a, b) =>
        prestNome(a.prestadorId).localeCompare(prestNome(b.prestadorId)) ||
        Number(!!b.procedimentoId) - Number(!!a.procedimentoId) ||
        Number(!!b.especialidade) - Number(!!a.especialidade) ||
        (b.vigenciaInicio ?? "").localeCompare(a.vigenciaInicio ?? ""),
    )

  const acoes = (r: RegraComissao) => (
    <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      <Button variant="ghost" size="icon-sm" title="Editar" aria-label="Editar" onClick={() => onNova({ ...r })}>
        <Pencil />
      </Button>
      <ConfirmDelete
        what="esta regra de comissão"
        onConfirm={() => {
          remove("regrasComissao", r.id)
          toast.success("Regra excluída.")
        }}
      />
    </div>
  )

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Profissional" htmlFor="rg-prest" className="w-[180px]">
          <PrestadorSelect id="rg-prest" value={prestador} onChange={(v) => setPrestador(v || "todos")} allLabel="Todos" />
        </Field>
        <p className="max-w-xl text-sm text-muted-foreground">
          Para cada procedimento vale a regra mais específica em vigor na data: a do procedimento, depois a da especialidade e, por fim, a regra geral do
          profissional.
        </p>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        {lista.length === 0 ? (
          <EmptyState text="Nenhuma regra de comissão cadastrada.">
            <Button size="sm" variant="outline" onClick={() => onNova({ ...regraNova(), prestadorId: prestador === "todos" ? "" : prestador })}>
              <Plus /> Cadastrar regra
            </Button>
          </EmptyState>
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Profissional</TableHead>
                    <TableHead>Especialidade</TableHead>
                    <TableHead>Procedimento</TableHead>
                    <TableHead className="text-right">%</TableHead>
                    <TableHead>Base</TableHead>
                    <TableHead>Vigência a partir de</TableHead>
                    <TableHead className="w-20 text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lista.map((r) => (
                    <TableRow key={r.id} className="cursor-pointer" onClick={() => onNova({ ...r })}>
                      <TableCell className="font-semibold">{prestNome(r.prestadorId)}</TableCell>
                      <TableCell>{r.especialidade || <span className="text-muted-foreground">Todas</span>}</TableCell>
                      <TableCell className="max-w-[220px] truncate">{procNome(r.procedimentoId) || <span className="text-muted-foreground">Todos</span>}</TableCell>
                      <TableCell className="text-right font-semibold">{r.percentual.toLocaleString("pt-BR")}%</TableCell>
                      <TableCell>{r.base === "liquido" ? "Líquido" : "Bruto"}</TableCell>
                      <TableCell>{r.vigenciaInicio ? dateBR(r.vigenciaInicio) : <span className="text-muted-foreground">Sempre</span>}</TableCell>
                      <TableCell className="text-right">{acoes(r)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ListaMovel ate="md">
              {lista.map((r) => (
                <ItemMovel
                  key={r.id}
                  titulo={prestNome(r.prestadorId)}
                  detalhe={
                    <>
                      {procNome(r.procedimentoId) || "Todos os procedimentos"}
                      <span className="block">{r.especialidade || "Todas as especialidades"}</span>
                      <span className="block">Sobre o valor {r.base === "liquido" ? "líquido" : "bruto"} · {r.vigenciaInicio ? `desde ${dateBR(r.vigenciaInicio)}` : "sempre"}</span>
                    </>
                  }
                  valor={`${r.percentual.toLocaleString("pt-BR")}%`}
                  acoes={acoes(r)}
                  onAbrir={() => onNova({ ...r })}
                />
              ))}
            </ListaMovel>
          </>
        )}
      </div>
      <RegraDialog item={nova} onClose={() => onNova(null)} />
    </>
  )
}

function RegraDialog({ item, onClose }: { item: RegraComissao | null; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState<RegraComissao>(item ?? regraNova())
  const [perc, setPerc] = React.useState("")
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (item) {
      setF(item)
      setPerc(item.percentual ? String(item.percentual).replace(".", ",") : "")
      setErro("")
    }
  }, [item])

  const isNovo = !!item && !db.regrasComissao.some((x) => x.id === item.id)
  const set = <K extends keyof RegraComissao>(k: K, v: RegraComissao[K]) => setF((s) => ({ ...s, [k]: v }))

  const especialidades = React.useMemo(() => {
    const nomes = db.auxiliares.filter((a) => a.tabela === "especialidades").map((a) => a.nome)
    if (f.especialidade && !nomes.includes(f.especialidade)) nomes.push(f.especialidade)
    return [{ value: "*", label: "Todas" }, ...nomes.map((n) => ({ value: n, label: n }))]
  }, [db.auxiliares, f.especialidade])

  const procedimentos = React.useMemo(
    () => [
      { value: "*", label: "Todos" },
      ...db.procedimentos
        .filter((p) => !f.especialidade || p.categoria === f.especialidade || p.id === f.procedimentoId)
        .sort((a, b) => a.nome.localeCompare(b.nome))
        .map((p) => ({ value: p.id, label: p.categoria ? `${p.nome} (${p.categoria})` : p.nome })),
    ],
    [db.procedimentos, f.especialidade, f.procedimentoId],
  )

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    const p = parseMoney(perc)
    if (!f.prestadorId) return setErro("Selecione o profissional.")
    if (!(p > 0 && p <= 100)) return setErro("Informe um percentual entre 0 e 100.")
    upsert("regrasComissao", {
      ...f,
      percentual: p,
      especialidade: f.especialidade || undefined,
      procedimentoId: f.procedimentoId || undefined,
      vigenciaInicio: f.vigenciaInicio || undefined,
    })
    toast.success(isNovo ? "Regra cadastrada." : "Regra atualizada.")
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={salvar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{isNovo ? "Nova regra de comissão" : "Editar regra de comissão"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Profissional *" htmlFor="rgd-prest" className="sm:col-span-2">
              <PrestadorSelect id="rgd-prest" value={f.prestadorId} onChange={(v) => set("prestadorId", v)} />
            </Field>
            <Field label="Especialidade" htmlFor="rgd-esp">
              <SimpleSelect
                id="rgd-esp"
                value={f.especialidade || "*"}
                onChange={(v) => set("especialidade", v === "*" ? "" : v)}
                options={especialidades}
              />
            </Field>
            <Field label="Procedimento (opcional)" htmlFor="rgd-proc">
              <SimpleSelect
                id="rgd-proc"
                value={f.procedimentoId || "*"}
                onChange={(v) => set("procedimentoId", v === "*" ? "" : v)}
                options={procedimentos}
              />
            </Field>
            <Field label="Comissão (%) *" htmlFor="rgd-perc">
              <Input id="rgd-perc" inputMode="decimal" value={perc} onChange={(e) => setPerc(e.target.value)} placeholder="Ex.: 30" />
            </Field>
            <Field label="Base de cálculo" htmlFor="rgd-base">
              <SimpleSelect
                id="rgd-base"
                value={f.base}
                onChange={(v) => set("base", (v || "bruto") as RegraComissao["base"])}
                options={[
                  { value: "bruto", label: "Valor bruto" },
                  { value: "liquido", label: "Líquido (menos descontos)" },
                ]}
              />
            </Field>
            <Field label="Vigência a partir de" htmlFor="rgd-vig">
              <Input id="rgd-vig" type="date" value={f.vigenciaInicio ?? ""} onChange={(e) => set("vigenciaInicio", e.target.value)} />
            </Field>
          </div>
          <p className="text-sm text-muted-foreground">
            Deixe especialidade e procedimento como “Todas/Todos” para a regra geral do profissional. Sem vigência, a regra vale para qualquer data.
          </p>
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
