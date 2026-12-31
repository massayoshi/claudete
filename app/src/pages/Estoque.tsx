import * as React from "react"
import { toast } from "sonner"
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Boxes, DollarSign, Package, Pencil, Plus, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ConfirmDelete, EmptyState, Field, ItemMovel, ListaMovel, PageHeader, SimpleSelect, StatTile, StatusPill } from "@/components/common"
import { todayISO, uid, updateDB, useDB, type MovEstoque, type Produto } from "@/lib/db"
import { dateBR, matches, money, parseMoney } from "@/lib/format"
import { cn } from "@/lib/utils"

const UNIDADES = ["un", "cx", "pct", "kit", "fr", "tubete", "rolo", "ml", "g", "par"]

const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })

/** "1,5" or "1.5" -> 1.5 (quantities). */
function parseQtd(s: string): number {
  const t = s.trim().replace(",", ".")
  if (!t) return NaN
  return Number(t)
}

type MovTarget = { produto: Produto; tipo: "entrada" | "saida" }

export default function Estoque() {
  const db = useDB()
  const [tab, setTab] = React.useState("produtos")
  const [q, setQ] = React.useState("")
  const [soBaixo, setSoBaixo] = React.useState(false)
  const [edit, setEdit] = React.useState<Produto | null>(null)
  const [mov, setMov] = React.useState<MovTarget | null>(null)
  const [filtroProd, setFiltroProd] = React.useState("todos")

  const baixos = db.produtos.filter((p) => p.quantidade <= p.minimo)
  const valorTotal = db.produtos.reduce((s, p) => s + p.quantidade * p.custo, 0)

  const lista = db.produtos
    .filter((p) => !soBaixo || p.quantidade <= p.minimo)
    .filter((p) => matches(p.nome, q))
    .sort((a, b) => a.nome.localeCompare(b.nome))

  const prodById = React.useMemo(() => new Map(db.produtos.map((p) => [p.id, p])), [db.produtos])

  const movimentos = db.movimentos
    .filter((m) => filtroProd === "todos" || m.produtoId === filtroProd)
    .sort((a, b) => b.data.localeCompare(a.data))

  const excluir = (p: Produto) => {
    updateDB((d) => ({
      ...d,
      produtos: d.produtos.filter((x) => x.id !== p.id),
      movimentos: d.movimentos.filter((m) => m.produtoId !== p.id),
    }))
    if (filtroProd === p.id) setFiltroProd("todos")
    toast.success("Produto excluído.")
  }

  const verHistorico = (p: Produto) => {
    setFiltroProd(p.id)
    setTab("movs")
  }

  const acoes = (p: Produto) => (
    <div className="flex justify-end gap-1">
      <Button variant="outline" size="sm" onClick={() => setMov({ produto: p, tipo: "entrada" })} title="Registrar entrada">
        <ArrowDownToLine /> Entrada
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setMov({ produto: p, tipo: "saida" })}
        disabled={p.quantidade <= 0}
        title="Registrar saída"
      >
        <ArrowUpFromLine /> Saída
      </Button>
      <Button variant="ghost" size="icon-sm" title="Editar" aria-label="Editar" onClick={() => setEdit({ ...p })}>
        <Pencil />
      </Button>
      <ConfirmDelete what={`o produto "${p.nome}" e todas as suas movimentações`} onConfirm={() => excluir(p)} />
    </div>
  )

  return (
    <div>
      <PageHeader title="Controle de estoque" subtitle={`${db.produtos.length} itens cadastrados`} icon={<Boxes />}>
        <Button onClick={() => setEdit(novo())}>
          <Plus /> Novo produto
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 page-body pb-4! sm:grid-cols-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2">
        <StatTile label="Itens cadastrados" value={db.produtos.length} icon={<Package />} onClick={() => { setTab("produtos"); setSoBaixo(false) }} />
        <StatTile
          label="Itens abaixo do mínimo"
          value={baixos.length}
          icon={<AlertTriangle />}
          tone={baixos.length ? "bad" : "ok"}
          onClick={() => {
            setTab("produtos")
            setSoBaixo(true)
          }}
        />
        <StatTile label="Valor total em estoque" value={money(valorTotal)} icon={<DollarSign />} tone="ok" />
      </div>

      <div className="page-body">
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-3">
          <TabsList>
            <TabsTrigger value="produtos">Produtos</TabsTrigger>
            <TabsTrigger value="movs">Movimentações ({db.movimentos.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="produtos" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar produto…" className="pl-8" aria-label="Buscar produto" />
              </div>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <Checkbox checked={soBaixo} onCheckedChange={(c) => setSoBaixo(!!c)} />
                Só itens abaixo do mínimo
              </label>
            </div>

            <div className="overflow-hidden rounded-xl border bg-card">
              {lista.length === 0 ? (
                <EmptyState text={db.produtos.length ? "Nenhum produto encontrado." : "Nenhum produto cadastrado."}>
                  {!db.produtos.length && (
                    <Button size="sm" variant="outline" onClick={() => setEdit(novo())}>
                      <Plus /> Cadastrar produto
                    </Button>
                  )}
                </EmptyState>
              ) : (
                <>
                  <div className="hidden lg:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Produto</TableHead>
                          <TableHead className="text-right">Quantidade</TableHead>
                          <TableHead className="text-right">Mínimo</TableHead>
                          <TableHead className="text-right">Custo unitário</TableHead>
                          <TableHead className="text-right">Valor em estoque</TableHead>
                          <TableHead>Situação</TableHead>
                          <TableHead className="text-right">Ações</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {lista.map((p) => {
                          const baixo = p.quantidade <= p.minimo
                          return (
                            <TableRow key={p.id}>
                              <TableCell className="w-full max-w-0 truncate font-semibold" title={p.nome}>
                                <button type="button" className="block max-w-full truncate text-left hover:underline" onClick={() => verHistorico(p)} title="Ver movimentações">
                                  {p.nome}
                                </button>
                              </TableCell>
                              <TableCell className={cn("text-right font-semibold", baixo && "text-destructive")}>{qtd(p.quantidade)} <span className="font-normal text-muted-foreground">{p.unidade}</span></TableCell>
                              <TableCell className="text-right">{qtd(p.minimo)}</TableCell>
                              <TableCell className="text-right">{money(p.custo)}</TableCell>
                              <TableCell className="text-right">{money(p.quantidade * p.custo)}</TableCell>
                              <TableCell>
                                {baixo ? <StatusPill tone="bad">Baixo</StatusPill> : <StatusPill tone="ok">OK</StatusPill>}
                              </TableCell>
                              <TableCell className="text-right">
                                {acoes(p)}
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                      <TableFooter>
                        <TableRow className="text-sm">
                          <TableCell colSpan={4}>
                            {lista.length} item(ns) · {lista.filter((p) => p.quantidade <= p.minimo).length} abaixo do mínimo
                          </TableCell>
                          <TableCell className="text-right font-semibold">{money(lista.reduce((s, p) => s + p.quantidade * p.custo, 0))}</TableCell>
                          <TableCell colSpan={2} />
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </div>
                  <ListaMovel
                    rodape={
                      <span className="flex justify-between font-semibold">
                        {lista.length} item(ns) <span>{money(lista.reduce((s, p) => s + p.quantidade * p.custo, 0))}</span>
                      </span>
                    }
                  >
                    {lista.map((p) => (
                      <ItemMovel
                        key={p.id}
                        titulo={p.nome}
                        onAbrir={() => verHistorico(p)}
                        detalhe={
                          <>
                            Mínimo {qtd(p.minimo)} · {money(p.custo)} por {p.unidade}
                          </>
                        }
                        valor={`${qtd(p.quantidade)} ${p.unidade}`}
                        status={p.quantidade <= p.minimo ? <StatusPill tone="bad">Baixo</StatusPill> : <StatusPill tone="ok">OK</StatusPill>}
                        acoes={acoes(p)}
                      />
                    ))}
                  </ListaMovel>
                </>
              )}
            </div>
          </TabsContent>

          <TabsContent value="movs" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Produto" htmlFor="mov-prod" className="w-full sm:w-72">
                <SimpleSelect
                  id="mov-prod"
                  value={filtroProd}
                  onChange={(v) => setFiltroProd(v || "todos")}
                  options={[
                    { value: "todos", label: "Todos os produtos" },
                    ...[...db.produtos].sort((a, b) => a.nome.localeCompare(b.nome)).map((p) => ({ value: p.id, label: p.nome })),
                  ]}
                />
              </Field>
            </div>
            <div className="overflow-hidden rounded-xl border bg-card">
              {movimentos.length === 0 ? (
                <EmptyState text="Nenhuma movimentação registrada." />
              ) : (
                <>
                  <div className="hidden lg:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Data</TableHead>
                          <TableHead>Produto</TableHead>
                          <TableHead>Tipo</TableHead>
                          <TableHead className="text-right">Quantidade</TableHead>
                          <TableHead>Observação</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {movimentos.map((m) => {
                          const p = prodById.get(m.produtoId)
                          return (
                            <TableRow key={m.id}>
                              <TableCell>{dateBR(m.data)}</TableCell>
                              <TableCell className="min-w-[160px] whitespace-normal wrap-anywhere">{p?.nome ?? "Produto removido"}</TableCell>
                              <TableCell>
                                {m.tipo === "entrada" ? <StatusPill tone="ok">Entrada</StatusPill> : <StatusPill tone="warn">Saída</StatusPill>}
                              </TableCell>
                              <TableCell className={cn("text-right font-semibold", m.tipo === "entrada" ? "text-success" : "text-destructive")}>
                                {m.tipo === "entrada" ? "+" : "−"}
                                {qtd(m.quantidade)} {p?.unidade}
                              </TableCell>
                              <TableCell className="max-w-[320px] truncate text-muted-foreground" title={m.obs}>{m.obs || "—"}</TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                  <ListaMovel>
                    {movimentos.map((m) => {
                      const p = prodById.get(m.produtoId)
                      return (
                        <ItemMovel
                          key={m.id}
                          titulo={p?.nome ?? "Produto removido"}
                          detalhe={
                            <>
                              {dateBR(m.data)}
                              {m.obs && <span className="block">{m.obs}</span>}
                            </>
                          }
                          valor={
                            <span className={m.tipo === "entrada" ? "text-success" : "text-destructive"}>
                              {m.tipo === "entrada" ? "+" : "−"}
                              {qtd(m.quantidade)} {p?.unidade}
                            </span>
                          }
                          status={m.tipo === "entrada" ? <StatusPill tone="ok">Entrada</StatusPill> : <StatusPill tone="warn">Saída</StatusPill>}
                        />
                      )
                    })}
                  </ListaMovel>
                </>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <ProdutoDialog item={edit} onClose={() => setEdit(null)} />
      <MovDialog target={mov} onClose={() => setMov(null)} />
    </div>
  )
}

function novo(): Produto {
  return { id: uid(), nome: "", unidade: "un", quantidade: 0, minimo: 0, custo: 0 }
}

function ProdutoDialog({ item, onClose }: { item: Produto | null; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState({ nome: "", unidade: "un", quantidade: "", minimo: "", custo: "" })
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (item) {
      setF({
        nome: item.nome,
        unidade: item.unidade,
        quantidade: item.quantidade ? String(item.quantidade).replace(".", ",") : "",
        minimo: item.minimo ? String(item.minimo).replace(".", ",") : "",
        custo: item.custo ? item.custo.toFixed(2).replace(".", ",") : "",
      })
      setErro("")
    }
  }, [item])

  const isNovo = !!item && !db.produtos.some((p) => p.id === item.id)
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }))

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!item) return
    const nome = f.nome.trim()
    const unidade = f.unidade.trim() || "un"
    const quantidade = f.quantidade.trim() ? parseQtd(f.quantidade) : 0
    const minimo = f.minimo.trim() ? parseQtd(f.minimo) : 0
    const custo = parseMoney(f.custo)
    if (!nome) return setErro("Informe o nome do produto.")
    if (db.produtos.some((p) => p.id !== item.id && p.nome.trim().toLowerCase() === nome.toLowerCase()))
      return setErro("Já existe um produto com esse nome.")
    if (isNovo && (!Number.isFinite(quantidade) || quantidade < 0)) return setErro("Quantidade inicial inválida.")
    if (!Number.isFinite(minimo) || minimo < 0) return setErro("Estoque mínimo inválido.")
    if (custo < 0) return setErro("Custo inválido.")

    if (isNovo) {
      const prod: Produto = { id: item.id, nome, unidade, quantidade, minimo, custo }
      const movs: MovEstoque[] =
        quantidade > 0 ? [{ id: uid(), produtoId: item.id, tipo: "entrada", quantidade, data: todayISO(), obs: "Estoque inicial" }] : []
      updateDB((d) => ({ ...d, produtos: [...d.produtos, prod], movimentos: [...d.movimentos, ...movs] }))
      toast.success("Produto cadastrado.")
    } else {
      // Quantity only changes through movements; keep the current stored value.
      updateDB((d) => ({
        ...d,
        produtos: d.produtos.map((p) => (p.id === item.id ? { ...p, nome, unidade, minimo, custo } : p)),
      }))
      toast.success("Produto atualizado.")
    }
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={salvar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{isNovo ? "Novo produto" : "Editar produto"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome *" htmlFor="pd-nome" className="sm:col-span-2">
              <Input id="pd-nome" value={f.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Luvas de procedimento (cx)" />
            </Field>
            <Field label="Unidade" htmlFor="pd-un">
              <Input id="pd-un" list="pd-un-list" value={f.unidade} onChange={(e) => set("unidade", e.target.value)} autoComplete="off" />
              <datalist id="pd-un-list">
                {UNIDADES.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </Field>
            {isNovo ? (
              <Field label="Quantidade inicial" htmlFor="pd-qtd">
                <Input id="pd-qtd" inputMode="decimal" value={f.quantidade} onChange={(e) => set("quantidade", e.target.value)} placeholder="0" />
              </Field>
            ) : (
              <Field label="Quantidade atual" htmlFor="pd-qtd">
                <Input id="pd-qtd" value={qtd(item?.quantidade ?? 0)} disabled />
              </Field>
            )}
            <Field label="Estoque mínimo" htmlFor="pd-min">
              <Input id="pd-min" inputMode="decimal" value={f.minimo} onChange={(e) => set("minimo", e.target.value)} placeholder="0" />
            </Field>
            <Field label="Custo unitário (R$)" htmlFor="pd-custo">
              <Input id="pd-custo" inputMode="decimal" value={f.custo} onChange={(e) => set("custo", e.target.value)} placeholder="0,00" />
            </Field>
            {!isNovo && (
              <p className="text-sm text-muted-foreground sm:col-span-2">
                A quantidade é alterada pelas ações de Entrada e Saída, para manter o histórico de movimentações.
              </p>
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

function MovDialog({ target, onClose }: { target: MovTarget | null; onClose: () => void }) {
  const db = useDB()
  const [quantidade, setQuantidade] = React.useState("")
  const [data, setData] = React.useState(todayISO())
  const [obs, setObs] = React.useState("")
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (target) {
      setQuantidade("")
      setData(todayISO())
      setObs("")
      setErro("")
    }
  }, [target])

  const atual = target ? db.produtos.find((p) => p.id === target.produto.id) ?? target.produto : null
  const entrada = target?.tipo === "entrada"
  const n = parseQtd(quantidade)
  const depois = atual && Number.isFinite(n) ? atual.quantidade + (entrada ? n : -n) : null

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!target || !atual) return
    if (!Number.isFinite(n) || n <= 0) return setErro("Informe uma quantidade maior que zero.")
    if (!data) return setErro("Informe a data.")
    if (!entrada && n > atual.quantidade) return setErro(`Saída maior que o estoque atual (${qtd(atual.quantidade)} ${atual.unidade}).`)

    let bloqueado = false
    updateDB((d) => {
      const p = d.produtos.find((x) => x.id === target.produto.id)
      if (!p || (!entrada && n > p.quantidade)) {
        bloqueado = true
        return d
      }
      const novaQtd = Math.round((p.quantidade + (entrada ? n : -n)) * 1000) / 1000
      const mov: MovEstoque = { id: uid(), produtoId: p.id, tipo: target.tipo, quantidade: n, data, obs: obs.trim() || undefined }
      return {
        ...d,
        produtos: d.produtos.map((x) => (x.id === p.id ? { ...x, quantidade: novaQtd } : x)),
        movimentos: [...d.movimentos, mov],
      }
    })
    if (bloqueado) return setErro("Não foi possível registrar: estoque insuficiente ou produto removido.")
    toast.success(entrada ? "Entrada registrada." : "Saída registrada.")
    onClose()
  }

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={salvar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{entrada ? "Entrada de estoque" : "Saída de estoque"}</DialogTitle>
            {atual && (
              <DialogDescription>
                <b className="text-foreground">{atual.nome}</b> · estoque atual {qtd(atual.quantidade)} {atual.unidade}
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`Quantidade${atual ? ` (${atual.unidade})` : ""} *`} htmlFor="mv-qtd">
              <Input id="mv-qtd" inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} placeholder="0" autoFocus />
            </Field>
            <Field label="Data *" htmlFor="mv-data">
              <Input id="mv-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
            </Field>
            <Field label="Observação" htmlFor="mv-obs" className="sm:col-span-2">
              <Textarea
                id="mv-obs"
                value={obs}
                onChange={(e) => setObs(e.target.value)}
                placeholder={entrada ? "Ex.: NF 1234 — Dental Distribuidora" : "Ex.: Uso em atendimento"}
                className="min-h-16 text-sm"
              />
            </Field>
          </div>
          {depois !== null && n > 0 && (
            <p className={cn("text-sm", depois < 0 ? "text-destructive" : "text-muted-foreground")}>
              Estoque após a movimentação: <b>{qtd(depois)} {atual?.unidade}</b>
              {atual && depois >= 0 && depois <= atual.minimo && <span className="text-destructive"> (abaixo do mínimo)</span>}
            </p>
          )}
          {erro && <p className="text-sm text-destructive">{erro}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
            <Button type="submit" disabled={!entrada && depois !== null && depois < 0}>
              {entrada ? "Registrar entrada" : "Registrar saída"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
