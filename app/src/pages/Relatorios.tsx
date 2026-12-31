import * as React from "react"
import { ArrowLeft, ChevronRight, Download, FileChartColumn, Printer, Search, Star } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  EmptyState,
  escapeHTML,
  Field,
  ItemMovel,
  ListaMovel,
  PageHeader,
  PrestadorSelect,
  printHTML,
  SimpleSelect,
} from "@/components/common"
import { useDB } from "@/lib/db"
import { dateBR, matches } from "@/lib/format"
import { navigate, usePath, useQuery } from "@/lib/router"
import { downloadCSV, slug } from "@/lib/csv"
import { cn } from "@/lib/utils"
import { GRUPOS, RELATORIOS, relatorioPorId, type Filtros, type ReportDef, type Row } from "@/pages/relatorios/index"
import { lk, mesRelativo, periodoPadrao } from "@/pages/relatorios/helpers"
import { ChartView, csvCell, formatCell, isNumeric, totalsRow } from "@/pages/relatorios/view"

const FAV_KEY = "odn-rel-fav"

function lerFavoritos(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(FAV_KEY) || "[]")
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

function useFavoritos() {
  const [fav, setFav] = React.useState<string[]>(lerFavoritos)
  const toggle = React.useCallback((id: string) => {
    setFav((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify(next))
      } catch {
        /* storage blocked */
      }
      return next
    })
  }, [])
  return { fav, toggle }
}

function useBasePath() {
  return usePath().split("?")[0]
}

export default function Relatorios() {
  const q = useQuery()
  const id = q.get("r")
  const def = id ? relatorioPorId(id) : undefined
  const favs = useFavoritos()
  if (def) return <ReportView key={def.id} def={def} favs={favs} />
  return <ReportList favs={favs} naoEncontrado={!!id} />
}

type Favs = ReturnType<typeof useFavoritos>

function StarButton({ id, favs }: { id: string; favs: Favs }) {
  const on = favs.fav.includes(id)
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-pressed={on}
      aria-label={on ? "Remover dos favoritos" : "Adicionar aos favoritos"}
      title={on ? "Remover dos favoritos" : "Adicionar aos favoritos"}
      onClick={(e) => {
        e.stopPropagation()
        favs.toggle(id)
      }}
    >
      <Star className={cn(on ? "fill-warning text-warning" : "text-muted-foreground")} />
    </Button>
  )
}

function ReportList({ favs, naoEncontrado }: { favs: Favs; naoEncontrado: boolean }) {
  const base = useBasePath()
  const [busca, setBusca] = React.useState("")
  const [tab, setTab] = React.useState<string>(() => (lerFavoritos().length ? "favoritos" : "pacientes"))
  const abrir = (id: string) => navigate(`${base}?r=${id}`)

  const lista = (rels: ReportDef[]) =>
    rels.length === 0 ? (
      <EmptyState text="Nenhum relatório aqui." />
    ) : (
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {rels.map((r) => (
          <li key={r.id} className="flex items-center gap-1 pr-2 hover:bg-muted">
            <button type="button" onClick={() => abrir(r.id)} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">{r.titulo}</span>
                <span className="block text-sm text-muted-foreground">{r.descricao}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
            <StarButton id={r.id} favs={favs} />
          </li>
        ))}
      </ul>
    )

  const favoritos = favs.fav.map((id) => relatorioPorId(id)).filter((r): r is ReportDef => !!r)
  const encontrados = busca ? RELATORIOS.filter((r) => matches(r.titulo, busca) || matches(r.descricao, busca)) : []

  return (
    <div>
      <PageHeader title="Relatórios" subtitle={`${RELATORIOS.length} relatórios disponíveis`} icon={<FileChartColumn />} />
      <div className="flex flex-col gap-4 page-body">
        {naoEncontrado && <p className="text-sm text-destructive">O relatório solicitado não foi encontrado.</p>}
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar relatório…" className="pl-8" aria-label="Buscar relatório" />
        </div>
        {busca ? (
          lista(encontrados)
        ) : (
          <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-3">
            <div className="max-w-full overflow-x-auto">
              <TabsList className="w-max">
                <TabsTrigger value="favoritos">
                  <Star /> Favoritos
                </TabsTrigger>
                {GRUPOS.map((g) => (
                  <TabsTrigger key={g.id} value={g.id}>
                    {g.titulo}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            <TabsContent value="favoritos">
              {favoritos.length ? lista(favoritos) : <EmptyState text="Marque a estrela de um relatório para que ele apareça aqui." />}
            </TabsContent>
            {GRUPOS.map((g) => (
              <TabsContent key={g.id} value={g.id}>
                {lista(RELATORIOS.filter((r) => r.grupo === g.id))}
              </TabsContent>
            ))}
          </Tabs>
        )}
      </div>
    </div>
  )
}

const LIMITE = 500

function ReportView({ def, favs }: { def: ReportDef; favs: Favs }) {
  const db = useDB()
  const base = useBasePath()
  const inicial = periodoPadrao(def.periodoPadrao)
  const [f, setF] = React.useState<Filtros>({
    de: def.periodo ? inicial.de : "",
    ate: def.periodo ? inicial.ate : "",
    prestadorId: "",
    opcao: def.opcoes?.padrao ?? "",
    busca: "",
  })
  const [todos, setTodos] = React.useState(false)
  const set = (patch: Partial<Filtros>) => setF((x) => ({ ...x, ...patch }))

  const filtros: Filtros = React.useMemo(() => {
    let { de, ate } = f
    if (de && ate && de > ate) [de, ate] = [ate, de]
    return { ...f, de, ate }
  }, [f])
  const res = React.useMemo(() => def.run(db, filtros), [def, db, filtros])
  const tot = totalsRow(res)
  const opcoes = def.opcoes?.options(db) ?? []
  const visiveis = todos ? res.rows : res.rows.slice(0, LIMITE)
  const qtdDados = res.rows.filter((r) => !r._style).length

  const periodoLabel = typeof def.periodo === "string" ? def.periodo : "Período"
  const descFiltros = [
    def.periodo ? `${periodoLabel}: ${filtros.de || filtros.ate ? `${filtros.de ? dateBR(filtros.de) : "início"} a ${filtros.ate ? dateBR(filtros.ate) : "hoje"}` : "todo o período"}` : "",
    def.prestador ? `Profissional: ${filtros.prestadorId ? lk(db).prestNome(filtros.prestadorId) : "todos"}` : "",
    def.opcoes ? `${def.opcoes.label}: ${opcoes.find((o) => o.value === filtros.opcao)?.label ?? "—"}` : "",
    def.busca && filtros.busca ? `Busca: "${filtros.busca}"` : "",
  ]
    .filter(Boolean)
    .join(" · ")

  const firstLabelCol = res.columns.findIndex((c) => !c.total)
  // Phones: one block per row, with the name as title and the last amount on the right.
  const colTitulo = res.columns.find((c) => c.key === "nome") ?? res.columns.find((c) => !isNumeric(c) && c.type !== "date") ?? res.columns[0]
  const colValor = res.columns.filter((c) => c.type === "money" && c !== colTitulo).at(-1)

  function imprimir() {
    const th = res.columns.map((c) => `<th style="${isNumeric(c) ? "text-align:right" : ""}">${escapeHTML(c.label)}</th>`).join("")
    const linha = (r: Row, bold = false) =>
      `<tr style="${r._style === "header" ? "background:#f0f0f0;font-weight:bold" : bold || r._style === "bold" ? "font-weight:bold" : ""}">${res.columns
        .map((c) => `<td style="${isNumeric(c) ? "text-align:right;white-space:nowrap" : ""}">${escapeHTML(formatCell(c, r[c.key]))}</td>`)
        .join("")}</tr>`
    const totRow = tot
      ? linha({ ...tot, ...(firstLabelCol >= 0 ? { [res.columns[firstLabelCol].key]: `Total (${qtdDados})` } : {}) }, true)
      : ""
    const html = `
<h2 style="margin:0">${escapeHTML(db.conta.nomeClinica || "")}</h2>
<h3 style="margin:4px 0">${escapeHTML(def.titulo)}</h3>
<p style="margin:0 0 12px;color:#555">${escapeHTML(descFiltros || def.descricao)} · ${qtdDados} registro(s) · emitido em ${new Date().toLocaleString("pt-BR")}</p>
<table><thead><tr>${th}</tr></thead><tbody>${res.rows.map((r) => linha(r)).join("") || `<tr><td colspan="${res.columns.length}">Nenhum registro.</td></tr>`}</tbody>
${totRow ? `<tfoot>${totRow}</tfoot>` : ""}</table>
${res.note ? `<p style="margin-top:12px;color:#555">${escapeHTML(res.note)}</p>` : ""}`
    printHTML(def.titulo, html)
  }

  function exportar() {
    if (!res.rows.length) {
      toast.error("Não há registros para exportar.")
      return
    }
    const rows = res.rows.map((r) => res.columns.map((c) => csvCell(c, r[c.key])))
    if (tot) rows.push(res.columns.map((c, i) => (c.total ? csvCell(c, tot[c.key]) : i === firstLabelCol ? "Total" : "")))
    const sufixo = filtros.de || filtros.ate ? `-${filtros.de || "inicio"}-a-${filtros.ate || "hoje"}` : ""
    downloadCSV(`${slug(def.titulo)}${sufixo}.csv`, res.columns.map((c) => c.label), rows)
  }

  const quick = (p: { de: string; ate: string }) => (
    filtros.de === p.de && filtros.ate === p.ate ? "secondary" : "outline"
  ) as "secondary" | "outline"
  const mesAnt = mesRelativo(-1)

  return (
    <div>
      <PageHeader title={def.titulo} subtitle={def.descricao} icon={<FileChartColumn />}>
        <Button variant="ghost" onClick={() => navigate(base)}>
          <ArrowLeft /> Relatórios
        </Button>
        <StarButton id={def.id} favs={favs} />
        <Button variant="outline" onClick={imprimir}>
          <Printer /> Imprimir
        </Button>
        <Button variant="outline" onClick={exportar}>
          <Download /> Exportar CSV
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        {(def.periodo || def.prestador || def.opcoes || def.busca) && (
          <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-panel p-3">
            {def.periodo && (
              <div className="flex flex-wrap items-end gap-2">
                <Field label={`${periodoLabel} de`} htmlFor="rel-de" className="w-[150px]">
                  <Input id="rel-de" type="date" value={f.de} onChange={(e) => set({ de: e.target.value })} className="bg-background" />
                </Field>
                <Field label="até" htmlFor="rel-ate" className="w-[150px]">
                  <Input id="rel-ate" type="date" value={f.ate} onChange={(e) => set({ ate: e.target.value })} className="bg-background" />
                </Field>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant={quick(periodoPadrao("mes"))} onClick={() => set(periodoPadrao("mes"))}>Este mês</Button>
                  <Button size="sm" variant={quick(mesAnt)} onClick={() => set(mesAnt)}>Mês anterior</Button>
                  <Button size="sm" variant={quick(periodoPadrao("ano"))} onClick={() => set(periodoPadrao("ano"))}>Este ano</Button>
                  <Button size="sm" variant={quick({ de: "", ate: "" })} onClick={() => set({ de: "", ate: "" })}>Tudo</Button>
                </div>
              </div>
            )}
            {def.prestador && (
              <Field label="Profissional" htmlFor="rel-prest" className="w-full sm:w-[220px]">
                <PrestadorSelect
                  id="rel-prest"
                  value={f.prestadorId || "todos"}
                  onChange={(v) => set({ prestadorId: v === "todos" ? "" : v })}
                  allLabel="Todos os profissionais"
                />
              </Field>
            )}
            {def.opcoes && (
              <Field label={def.opcoes.label} htmlFor="rel-opcao" className="w-full sm:w-[230px]">
                <SimpleSelect id="rel-opcao" value={f.opcao} onChange={(v) => set({ opcao: v || def.opcoes!.padrao })} options={opcoes} />
              </Field>
            )}
            {def.busca && (
              <Field label="Buscar" htmlFor="rel-busca" className="w-full sm:w-[260px]">
                <Input id="rel-busca" value={f.busca} onChange={(e) => set({ busca: e.target.value })} placeholder={def.busca} className="bg-background" />
              </Field>
            )}
          </div>
        )}

        {res.chart && qtdDados > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">{res.chart.title ?? "Gráfico"}</CardTitle>
            </CardHeader>
            <CardContent>
              <ChartView spec={res.chart} />
            </CardContent>
          </Card>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            <b className="text-foreground">{qtdDados}</b> registro(s){descFiltros ? ` · ${descFiltros}` : ""}
          </span>
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
          {res.rows.length === 0 ? (
            <EmptyState text="Nenhum registro encontrado com estes filtros." />
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {res.columns.map((c) => (
                        <TableHead key={c.key} className={cn("whitespace-normal", isNumeric(c) && "text-right")}>
                          {c.label}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visiveis.map((r, i) => (
                      <TableRow
                        key={i}
                        className={cn(r._style === "header" && "bg-muted/60 font-semibold hover:bg-muted/60", r._style === "bold" && "font-semibold")}
                      >
                        {res.columns.map((c) => {
                          const v = r[c.key]
                          const neg = isNumeric(c) && typeof v === "number" && v < 0
                          return (
                            <TableCell
                              key={c.key}
                              className={cn(isNumeric(c) ? "text-right whitespace-nowrap" : c.type === "date" ? "whitespace-nowrap" : "min-w-[110px] whitespace-normal wrap-anywhere", neg && "text-destructive")}
                            >
                              {formatCell(c, v)}
                            </TableCell>
                          )
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                  {tot && (
                    <TableFooter>
                      <TableRow className="font-semibold">
                        {res.columns.map((c, i) => (
                          <TableCell key={c.key} className={cn(isNumeric(c) && "text-right whitespace-nowrap")}>
                            {c.total ? formatCell(c, tot[c.key]) : i === firstLabelCol ? `Total (${qtdDados})` : ""}
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableFooter>
                  )}
                </Table>
              </div>
              <ListaMovel
                rodape={
                  tot && (
                    <dl className="grid gap-1">
                      <dt className="font-semibold">Total ({qtdDados})</dt>
                      {res.columns.filter((c) => c.total).map((c) => (
                        <dd key={c.key} className="flex justify-between gap-3">
                          <span className="text-muted-foreground">{c.label}</span>
                          <b className="tabular-nums">{formatCell(c, tot[c.key])}</b>
                        </dd>
                      ))}
                    </dl>
                  )
                }
              >
                {visiveis.map((r, i) =>
                  r._style === "header" ? (
                    <li key={i} className="bg-muted/60 px-4 py-1.5 text-sm font-semibold text-label">
                      {formatCell(colTitulo, r[colTitulo.key])}
                    </li>
                  ) : (
                    <ItemMovel
                      key={i}
                      titulo={formatCell(colTitulo, r[colTitulo.key]) || "—"}
                      detalhe={res.columns.map((c) => {
                        const v = c === colTitulo || c === colValor ? "" : formatCell(c, r[c.key])
                        return v && <span key={c.key} className="block">{c.label}: {v}</span>
                      })}
                      valor={colValor && <span className={cn(Number(r[colValor.key]) < 0 && "text-destructive")}>{formatCell(colValor, r[colValor.key])}</span>}
                    />
                  ),
                )}
              </ListaMovel>
            </>
          )}
          {!todos && res.rows.length > LIMITE && (
            <div className="flex flex-wrap items-center justify-center gap-2 border-t p-2 text-sm text-muted-foreground">
              Mostrando {LIMITE} de {res.rows.length} linhas.
              <Button size="xs" variant="outline" onClick={() => setTodos(true)}>
                Mostrar todas
              </Button>
            </div>
          )}
        </div>
        {res.note && <p className="text-sm text-muted-foreground">{res.note}</p>}
      </div>
    </div>
  )
}
