import * as React from "react"
import { ArrowDownCircle, ArrowUpCircle, ChevronDown, ChevronLeft, ChevronRight, Printer, Scale, TrendingUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  EmptyState,
  escapeHTML,
  Field,
  ItemMovel,
  ListaMovel,
  PageHeader,
  printHTML,
  StatTile,
  StatusPill,
} from "@/components/common"
import { toISODate, useDB } from "@/lib/db"
import { dateBR, money, parseISO, weekdayBR } from "@/lib/format"
import { cn } from "@/lib/utils"
import { inRange, monthRange, sum } from "@/pages/financeiro/shared"

type Mov = {
  id: string
  data: string
  tipo: "entrada" | "saida"
  previsto: boolean
  quem: string
  descricao: string
  forma: string
  valor: number
}

type Dia = { data: string; entradas: number; saidas: number; saldo: number; acumulado: number; movs: Mov[] }

const mesLabel = (iso: string) => {
  const s = parseISO(iso).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export default function FluxoCaixa() {
  const db = useDB()
  const [modo, setModo] = React.useState<"mes" | "periodo">("mes")
  const [offset, setOffset] = React.useState(0)
  const atual = monthRange(0)
  const [cFrom, setCFrom] = React.useState(atual.from)
  const [cTo, setCTo] = React.useState(atual.to)
  const [incluirPrevistos, setIncluirPrevistos] = React.useState(false)
  const [abertos, setAbertos] = React.useState<Set<string>>(new Set())

  const mesRange = monthRange(offset)
  let from = modo === "mes" ? mesRange.from : cFrom
  let to = modo === "mes" ? mesRange.to : cTo
  if (from && to && from > to) [from, to] = [to, from]
  const validRange = !!from && !!to

  const pacNome = React.useCallback(
    (id?: string) => (id ? db.pacientes.find((p) => p.id === id)?.nome ?? "Paciente removido" : ""),
    [db.pacientes],
  )

  const { realizados, previstos } = React.useMemo(() => {
    const realizados: Mov[] = []
    const previstos: Mov[] = []
    if (!validRange) return { realizados, previstos }
    for (const c of db.receber) {
      const base = { id: "r" + c.id, tipo: "entrada" as const, quem: pacNome(c.pacienteId), descricao: c.descricao, valor: c.valor }
      if (c.pagoEm && inRange(c.pagoEm, from, to)) realizados.push({ ...base, data: c.pagoEm, previsto: false, forma: c.formaPagamento ?? "" })
      else if (!c.pagoEm && inRange(c.vencimento, from, to)) previstos.push({ ...base, data: c.vencimento, previsto: true, forma: "" })
    }
    for (const c of db.pagar) {
      const base = { id: "p" + c.id, tipo: "saida" as const, quem: c.fornecedor, descricao: c.descricao, valor: c.valor }
      if (c.pagoEm && inRange(c.pagoEm, from, to)) realizados.push({ ...base, data: c.pagoEm, previsto: false, forma: c.formaPagamento ?? "" })
      else if (!c.pagoEm && inRange(c.vencimento, from, to)) previstos.push({ ...base, data: c.vencimento, previsto: true, forma: "" })
    }
    return { realizados, previstos }
  }, [db.receber, db.pagar, from, to, validRange, pacNome])

  const saldoAnterior = React.useMemo(() => {
    if (!from) return 0
    const e = sum(db.receber.filter((c) => c.pagoEm && c.pagoEm < from), (c) => c.valor)
    const s = sum(db.pagar.filter((c) => c.pagoEm && c.pagoEm < from), (c) => c.valor)
    return e - s
  }, [db.receber, db.pagar, from])

  const entradas = sum(realizados.filter((m) => m.tipo === "entrada"), (m) => m.valor)
  const saidas = sum(realizados.filter((m) => m.tipo === "saida"), (m) => m.valor)
  const entPrev = sum(previstos.filter((m) => m.tipo === "entrada"), (m) => m.valor)
  const saiPrev = sum(previstos.filter((m) => m.tipo === "saida"), (m) => m.valor)

  const movs = React.useMemo(
    () =>
      (incluirPrevistos ? [...realizados, ...previstos] : realizados).sort(
        (a, b) => a.data.localeCompare(b.data) || a.tipo.localeCompare(b.tipo) || Number(a.previsto) - Number(b.previsto),
      ),
    [realizados, previstos, incluirPrevistos],
  )

  const dias: Dia[] = React.useMemo(() => {
    const map = new Map<string, Dia>()
    for (const m of movs) {
      let d = map.get(m.data)
      if (!d) {
        d = { data: m.data, entradas: 0, saidas: 0, saldo: 0, acumulado: 0, movs: [] }
        map.set(m.data, d)
      }
      if (m.tipo === "entrada") d.entradas += m.valor
      else d.saidas += m.valor
      d.movs.push(m)
    }
    let acc = saldoAnterior
    return Array.from(map.values())
      .sort((a, b) => a.data.localeCompare(b.data))
      .map((d) => {
        d.saldo = d.entradas - d.saidas
        acc += d.saldo
        d.acumulado = acc
        return d
      })
  }, [movs, saldoAnterior])

  const totEnt = sum(dias, (d) => d.entradas)
  const totSai = sum(dias, (d) => d.saidas)

  const toggle = (data: string) =>
    setAbertos((s) => {
      const n = new Set(s)
      if (n.has(data)) n.delete(data)
      else n.add(data)
      return n
    })

  const periodoLabel = validRange ? `${dateBR(from)} a ${dateBR(to)}` : "Selecione o período"

  const imprimir = () => {
    const linhasDias = dias
      .map(
        (d) =>
          `<tr><td>${dateBR(d.data)}</td><td style="text-align:right">${money(d.entradas)}</td><td style="text-align:right">${money(d.saidas)}</td><td style="text-align:right">${money(d.saldo)}</td><td style="text-align:right">${money(d.acumulado)}</td></tr>`,
      )
      .join("")
    const linhasMovs = movs
      .map(
        (m) =>
          `<tr><td>${dateBR(m.data)}</td><td>${m.tipo === "entrada" ? "Entrada" : "Saída"}${m.previsto ? " (prevista)" : ""}</td><td>${escapeHTML([m.quem, m.descricao].filter(Boolean).join(" — "))}</td><td>${escapeHTML(m.forma)}</td><td style="text-align:right;color:${m.tipo === "entrada" ? "#1e8449" : "#c0392b"}">${m.tipo === "saida" ? "-" : ""}${money(m.valor)}</td></tr>`,
      )
      .join("")
    const html = `
<h2 style="margin:0">${escapeHTML(db.conta.nomeClinica)}</h2>
<h3 style="margin:4px 0 16px">Fluxo de caixa — ${periodoLabel}${incluirPrevistos ? " (inclui previstos)" : ""}</h3>
<table style="margin-bottom:16px;width:auto">
<tr><th>Entradas</th><td style="text-align:right">${money(entradas)}</td><th>Entradas previstas</th><td style="text-align:right">${money(entPrev)}</td></tr>
<tr><th>Saídas</th><td style="text-align:right">${money(saidas)}</td><th>Saídas previstas</th><td style="text-align:right">${money(saiPrev)}</td></tr>
<tr><th>Saldo do período</th><td style="text-align:right">${money(entradas - saidas)}</td><th>Saldo previsto</th><td style="text-align:right">${money(entradas + entPrev - saidas - saiPrev)}</td></tr>
<tr><th>Saldo anterior</th><td style="text-align:right">${money(saldoAnterior)}</td><th>Saldo final</th><td style="text-align:right">${money(saldoAnterior + entradas - saidas)}</td></tr>
</table>
<h4>Resumo por dia</h4>
<table><thead><tr><th>Data</th><th>Entradas</th><th>Saídas</th><th>Saldo do dia</th><th>Saldo acumulado</th></tr></thead>
<tbody>${linhasDias || `<tr><td colspan="5">Sem movimentação.</td></tr>`}</tbody></table>
<h4>Movimentações</h4>
<table><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th>Forma</th><th>Valor</th></tr></thead>
<tbody>${linhasMovs || `<tr><td colspan="5">Sem movimentação.</td></tr>`}</tbody></table>`
    printHTML(`Fluxo de caixa ${periodoLabel}`, html)
  }

  return (
    <div>
      <PageHeader title="Fluxo de caixa" subtitle={periodoLabel} icon={<TrendingUp />}>
        <Button variant="outline" onClick={imprimir} disabled={!validRange}>
          <Printer /> Imprimir
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-end gap-3">
          <Tabs value={modo} onValueChange={(v) => setModo(v as "mes" | "periodo")}>
            <TabsList>
              <TabsTrigger value="mes">Mês</TabsTrigger>
              <TabsTrigger value="periodo">Período</TabsTrigger>
            </TabsList>
          </Tabs>
          {modo === "mes" ? (
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon-sm" aria-label="Mês anterior" title="Mês anterior" onClick={() => setOffset((o) => o - 1)}>
                <ChevronLeft />
              </Button>
              <span className="min-w-[150px] text-center text-sm font-semibold">{mesLabel(mesRange.from)}</span>
              <Button variant="outline" size="icon-sm" aria-label="Próximo mês" title="Próximo mês" onClick={() => setOffset((o) => o + 1)}>
                <ChevronRight />
              </Button>
              {offset !== 0 && (
                <Button variant="ghost" size="sm" onClick={() => setOffset(0)}>
                  Mês atual
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <Field label="De" htmlFor="fc-from" className="w-[150px]">
                <Input id="fc-from" type="date" value={cFrom} onChange={(e) => setCFrom(e.target.value)} />
              </Field>
              <Field label="Até" htmlFor="fc-to" className="w-[150px]">
                <Input id="fc-to" type="date" value={cTo} onChange={(e) => setCTo(e.target.value)} />
              </Field>
            </div>
          )}
          <label className="flex h-9 items-center gap-2 text-sm text-muted-foreground">
            <Checkbox checked={incluirPrevistos} onCheckedChange={(c) => setIncluirPrevistos(!!c)} />
            Incluir previstos (em aberto) na tabela e no gráfico
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2">
          <StatTile label="Entradas (recebidas)" value={money(entradas)} icon={<ArrowDownCircle />} tone="ok" />
          <StatTile label="Saídas (pagas)" value={money(saidas)} icon={<ArrowUpCircle />} tone="bad" />
          <StatTile label="Saldo do período" value={money(entradas - saidas)} icon={<Scale />} tone={entradas - saidas < 0 ? "bad" : "info"} />
          <StatTile label="Entradas previstas (em aberto)" value={money(entPrev)} icon={<ArrowDownCircle />} tone="info" />
          <StatTile label="Saídas previstas (em aberto)" value={money(saiPrev)} icon={<ArrowUpCircle />} tone="warn" />
          <StatTile
            label="Saldo previsto (realizado + em aberto)"
            value={money(entradas + entPrev - saidas - saiPrev)}
            icon={<Scale />}
            tone={entradas + entPrev - saidas - saiPrev < 0 ? "bad" : "info"}
          />
        </div>

        {validRange && <Grafico from={from} to={to} movs={movs} />}

        <Tabs defaultValue="dias" className="gap-3">
          <TabsList>
            <TabsTrigger value="dias">Por dia</TabsTrigger>
            <TabsTrigger value="movs">Movimentações ({movs.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="dias">
            <div className="overflow-hidden rounded-xl border bg-card">
              {dias.length === 0 ? (
                <EmptyState text="Nenhuma movimentação no período." />
              ) : (
                <>
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-8" />
                          <TableHead>Data</TableHead>
                          <TableHead className="text-right">Entradas</TableHead>
                          <TableHead className="text-right">Saídas</TableHead>
                          <TableHead className="text-right">Saldo do dia</TableHead>
                          <TableHead className="text-right">Saldo acumulado</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        <TableRow className="text-muted-foreground hover:bg-transparent">
                          <TableCell />
                          <TableCell colSpan={4} className="text-sm">Saldo anterior a {dateBR(from)} (realizado)</TableCell>
                          <TableCell className={cn("text-right", saldoAnterior < 0 && "text-destructive")}>{money(saldoAnterior)}</TableCell>
                        </TableRow>
                        {dias.map((d) => {
                          const open = abertos.has(d.data)
                          return (
                            <React.Fragment key={d.data}>
                              <TableRow className="cursor-pointer" onClick={() => toggle(d.data)} aria-expanded={open}>
                                <TableCell>
                                  <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", !open && "-rotate-90")} />
                                </TableCell>
                                <TableCell>
                                  <span className="font-semibold">{dateBR(d.data)}</span>{" "}
                                  <span className="text-xs text-muted-foreground">{weekdayBR(d.data, "short")}</span>
                                </TableCell>
                                <TableCell className="text-right text-success">{d.entradas ? money(d.entradas) : "—"}</TableCell>
                                <TableCell className="text-right text-destructive">{d.saidas ? money(d.saidas) : "—"}</TableCell>
                                <TableCell className={cn("text-right font-semibold", d.saldo < 0 ? "text-destructive" : "text-success")}>{money(d.saldo)}</TableCell>
                                <TableCell className={cn("text-right font-semibold", d.acumulado < 0 && "text-destructive")}>{money(d.acumulado)}</TableCell>
                              </TableRow>
                              {open &&
                                d.movs.map((m) => (
                                  <TableRow key={m.id} className="bg-muted/30 text-sm hover:bg-muted/40">
                                    <TableCell />
                                    <TableCell colSpan={3} className="whitespace-normal wrap-anywhere">
                                      <TipoPill m={m} /> {m.quem && <b>{m.quem}</b>}
                                      {m.quem && " — "}
                                      {m.descricao}
                                      {m.forma && <span className="text-muted-foreground"> · {m.forma}</span>}
                                    </TableCell>
                                    <TableCell className={cn("text-right", m.tipo === "entrada" ? "text-success" : "text-destructive")}>
                                      {m.tipo === "saida" ? "−" : "+"}
                                      {money(m.valor)}
                                    </TableCell>
                                    <TableCell />
                                  </TableRow>
                                ))}
                            </React.Fragment>
                          )
                        })}
                      </TableBody>
                      <TableFooter>
                        <TableRow className="text-sm">
                          <TableCell />
                          <TableCell className="font-semibold">Total ({dias.length} dia(s))</TableCell>
                          <TableCell className="text-right font-semibold text-success">{money(totEnt)}</TableCell>
                          <TableCell className="text-right font-semibold text-destructive">{money(totSai)}</TableCell>
                          <TableCell className={cn("text-right font-semibold", totEnt - totSai < 0 && "text-destructive")}>{money(totEnt - totSai)}</TableCell>
                          <TableCell className="text-right font-semibold">{money(saldoAnterior + totEnt - totSai)}</TableCell>
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </div>
                  <ListaMovel
                    ate="md"
                    rodape={
                      <span className="flex flex-col gap-1">
                        <span>Total ({dias.length} dia(s)): <b className="text-success">{money(totEnt)}</b> − <b className="text-destructive">{money(totSai)}</b></span>
                        <span>Saldo acumulado <b>{money(saldoAnterior + totEnt - totSai)}</b></span>
                      </span>
                    }
                  >
                    <li className="flex justify-between gap-3 px-4 py-3 text-sm text-muted-foreground">
                      <span>Saldo anterior a {dateBR(from)}</span>
                      <span className={cn("shrink-0 tabular-nums", saldoAnterior < 0 && "text-destructive")}>{money(saldoAnterior)}</span>
                    </li>
                    {dias.map((d) => {
                      const open = abertos.has(d.data)
                      return (
                        <li key={d.data} className="text-sm">
                          <button type="button" onClick={() => toggle(d.data)} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-left">
                            <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")} />
                            <span className="min-w-0 flex-1">
                              <span className="font-semibold">{dateBR(d.data)}</span>{" "}
                              <span className="text-xs text-muted-foreground">{weekdayBR(d.data, "short")}</span>
                              <span className="block text-muted-foreground">
                                {[d.entradas && `Entradas ${money(d.entradas)}`, d.saidas && `Saídas ${money(d.saidas)}`].filter(Boolean).join(" · ")}
                              </span>
                              <span className="block text-muted-foreground">Acumulado {money(d.acumulado)}</span>
                            </span>
                            <span className={cn("shrink-0 font-semibold tabular-nums", d.saldo < 0 ? "text-destructive" : "text-success")}>{money(d.saldo)}</span>
                          </button>
                          {open && (
                            <ul className="divide-y border-t bg-muted/30 pl-7">
                              {d.movs.map((m) => (
                                <ItemMovel key={m.id} {...movMovel(m)} />
                              ))}
                            </ul>
                          )}
                        </li>
                      )
                    })}
                  </ListaMovel>
                </>
              )}
            </div>
          </TabsContent>

          <TabsContent value="movs">
            <div className="overflow-hidden rounded-xl border bg-card">
              {movs.length === 0 ? (
                <EmptyState text="Nenhuma movimentação no período." />
              ) : (
                <>
                  <div className="hidden lg:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Data</TableHead>
                          <TableHead>Tipo</TableHead>
                          <TableHead>Paciente / fornecedor</TableHead>
                          <TableHead>Descrição</TableHead>
                          <TableHead>Forma</TableHead>
                          <TableHead className="text-right">Valor</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {movs.map((m) => (
                          <TableRow key={m.id} className={cn(m.previsto && "text-muted-foreground")}>
                            <TableCell>{dateBR(m.data)}</TableCell>
                            <TableCell>
                              <TipoPill m={m} />
                            </TableCell>
                            <TableCell className="min-w-[160px] whitespace-normal wrap-anywhere">{m.quem || "—"}</TableCell>
                            <TableCell className="max-w-[260px] truncate" title={m.descricao}>{m.descricao}</TableCell>
                            <TableCell className="text-sm">{m.forma || "—"}</TableCell>
                            <TableCell className={cn("text-right font-semibold", m.tipo === "entrada" ? "text-success" : "text-destructive")}>
                              {m.tipo === "saida" ? "−" : "+"}
                              {money(m.valor)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                      <TableFooter>
                        <TableRow className="text-sm">
                          <TableCell colSpan={5}>
                            Entradas <b className="text-success">{money(totEnt)}</b> · Saídas <b className="text-destructive">{money(totSai)}</b>
                          </TableCell>
                          <TableCell className={cn("text-right font-semibold", totEnt - totSai < 0 && "text-destructive")}>{money(totEnt - totSai)}</TableCell>
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </div>
                  <ListaMovel
                    rodape={
                      <span className="flex flex-wrap justify-between gap-x-3">
                        <span>Entradas <b className="text-success">{money(totEnt)}</b> · Saídas <b className="text-destructive">{money(totSai)}</b></span>
                        <b className={cn(totEnt - totSai < 0 && "text-destructive")}>{money(totEnt - totSai)}</b>
                      </span>
                    }
                  >
                    {movs.map((m) => (
                      <ItemMovel key={m.id} {...movMovel(m, true)} />
                    ))}
                  </ListaMovel>
                </>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}

/** One movement in the phone lists. */
function movMovel(m: Mov, comData = false) {
  return {
    titulo: m.quem || m.descricao,
    detalhe: (
      <>
        {m.quem && <span className="block">{m.descricao}</span>}
        {[comData && dateBR(m.data), m.forma].filter(Boolean).join(" · ")}
      </>
    ),
    valor: (
      <span className={m.tipo === "entrada" ? "text-success" : "text-destructive"}>
        {m.tipo === "saida" ? "−" : "+"}
        {money(m.valor)}
      </span>
    ),
    status: <TipoPill m={m} />,
  }
}

function TipoPill({ m }: { m: Mov }) {
  const label = m.tipo === "entrada" ? (m.previsto ? "Entrada prevista" : "Entrada") : m.previsto ? "Saída prevista" : "Saída"
  return <StatusPill tone={m.previsto ? "muted" : m.tipo === "entrada" ? "ok" : "bad"}>{label}</StatusPill>
}

type Bucket = { key: string; label: string; title: string; entradas: number; saidas: number }

/** Bar chart (divs only): per day for short ranges, per week up to ~6 months, per month beyond. */
function Grafico({ from, to, movs }: { from: string; to: string; movs: Mov[] }) {
  const buckets = React.useMemo(() => {
    const start = parseISO(from)
    const end = parseISO(to)
    const days = Math.round((end.getTime() - start.getTime()) / 86400000) + 1
    const escala: "dia" | "semana" | "mes" = days <= 45 ? "dia" : days <= 190 ? "semana" : "mes"
    const list: Bucket[] = []
    const keyOf = (iso: string): string => {
      if (escala === "dia") return iso
      if (escala === "mes") return iso.slice(0, 7)
      const d = parseISO(iso)
      const idx = Math.floor((d.getTime() - start.getTime()) / (7 * 86400000))
      return "w" + idx
    }
    if (escala === "dia") {
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const iso = toISODate(d)
        list.push({ key: iso, label: String(d.getDate()), title: dateBR(iso), entradas: 0, saidas: 0 })
      }
    } else if (escala === "semana") {
      for (let i = 0; i * 7 < days; i++) {
        const a = new Date(start)
        a.setDate(a.getDate() + i * 7)
        const b = new Date(a)
        b.setDate(b.getDate() + 6)
        const fim = b > end ? end : b
        list.push({
          key: "w" + i,
          label: `${String(a.getDate()).padStart(2, "0")}/${String(a.getMonth() + 1).padStart(2, "0")}`,
          title: `${dateBR(toISODate(a))} a ${dateBR(toISODate(fim))}`,
          entradas: 0,
          saidas: 0,
        })
      }
    } else {
      for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d <= end; d.setMonth(d.getMonth() + 1)) {
        const key = toISODate(d).slice(0, 7)
        list.push({
          key,
          label: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
          title: d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }),
          entradas: 0,
          saidas: 0,
        })
      }
    }
    const idx = new Map(list.map((b) => [b.key, b]))
    for (const m of movs) {
      const b = idx.get(keyOf(m.data))
      if (!b) continue
      if (m.tipo === "entrada") b.entradas += m.valor
      else b.saidas += m.valor
    }
    return { list, escala }
  }, [from, to, movs])

  const { list, escala } = buckets
  const max = Math.max(1, ...list.flatMap((b) => [b.entradas, b.saidas]))
  const step = Math.ceil(list.length / 16)
  const titulo = { dia: "por dia", semana: "por semana", mes: "por mês" }[escala]

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Entradas × saídas {titulo}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex h-[170px] items-end gap-px sm:gap-0.5" role="img" aria-label={`Gráfico de entradas e saídas ${titulo}`}>
          {list.map((b, i) => (
            <div key={b.key} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <div
                className="flex h-[148px] w-full items-end justify-center gap-px rounded-[2px] hover:bg-muted"
                title={`${b.title}\nEntradas ${money(b.entradas)}\nSaídas ${money(b.saidas)}`}
              >
                <div className="w-[45%] max-w-4 rounded-t-[2px] bg-primary" style={{ height: `${(b.entradas / max) * 100}%` }} />
                <div className="w-[45%] max-w-4 rounded-t-[2px] bg-destructive/70" style={{ height: `${(b.saidas / max) * 100}%` }} />
              </div>
              <span className="h-3 text-xs leading-3 text-muted-foreground">{i % step === 0 ? b.label : ""}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-primary" /> Entradas</span>
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-destructive/70" /> Saídas</span>
          <span>Maior valor: {money(max === 1 && list.every((b) => !b.entradas && !b.saidas) ? 0 : max)}</span>
        </div>
      </CardContent>
    </Card>
  )
}
