import * as React from "react"
import { toast } from "sonner"
import { AlertTriangle, CheckCircle2, Pencil, Plus, ReceiptText, Search, Undo2, Wallet } from "lucide-react"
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
import { ConfirmDelete, EmptyState, Field, ItemMovel, ListaMovel, PageHeader, SimpleSelect, StatTile } from "@/components/common"
import { remove, todayISO, uid, updateDB, upsert, useDB, type ContaPagar } from "@/lib/db"
import { dateBR, matches, money, parseMoney } from "@/lib/format"
import { cn } from "@/lib/utils"
import {
  BaixaDialog,
  CATEGORIAS_PAGAR,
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
} from "@/pages/financeiro/shared"

type FiltroStatus = "todas" | "aberto" | "vencidas" | "pagas"

export default function ContasPagar() {
  const db = useDB()
  const hoje = todayISO()
  const mes = monthRange(0)
  const [status, setStatus] = React.useState<FiltroStatus>("todas")
  const [categoria, setCategoria] = React.useState("todas")
  const [from, setFrom] = React.useState(mes.from)
  const [to, setTo] = React.useState(mes.to)
  const [q, setQ] = React.useState("")
  const [edit, setEdit] = React.useState<ContaPagar | null>(null)
  const [baixa, setBaixa] = React.useState<ContaPagar | null>(null)

  const categorias = React.useMemo(() => {
    // Expense categories from the chart of accounts (Plano de contas); built-in list when it is empty.
    const plano = db.planoContas.filter((c) => c.tipo === "despesa").map((c) => c.nome.trim()).filter(Boolean)
    const base = plano.length ? Array.from(new Set(plano)) : CATEGORIAS_PAGAR
    const extra = db.pagar.map((c) => c.categoria).filter((c) => c && !base.includes(c))
    return [...base, ...Array.from(new Set(extra)).sort()]
  }, [db.pagar, db.planoContas])

  const noPeriodo = db.pagar.filter((c) => inRange(c.vencimento, from, to))
  const lista = noPeriodo
    .filter((c) => {
      const st = statusConta(c, hoje)
      if (status === "aberto") return st !== "paga"
      if (status === "vencidas") return st === "vencida"
      if (status === "pagas") return st === "paga"
      return true
    })
    .filter((c) => categoria === "todas" || c.categoria === categoria)
    .filter((c) => matches(c.fornecedor, q) || matches(c.descricao, q))
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao))

  const abertoPeriodo = noPeriodo.filter((c) => !c.pagoEm)
  const vencidas = db.pagar.filter((c) => statusConta(c, hoje) === "vencida")
  const pagasPeriodo = db.pagar.filter((c) => c.pagoEm && inRange(c.pagoEm, from, to))

  const totalLista = sum(lista, (c) => c.valor)
  const totalPago = sum(lista.filter((c) => c.pagoEm), (c) => c.valor)

  const estornar = (c: ContaPagar) => {
    upsert("pagar", { ...c, pagoEm: undefined, formaPagamento: undefined })
    toast.success("Pagamento estornado.")
  }

  const acoes = (c: ContaPagar) => (
    <div className="flex justify-end gap-1">
      {c.pagoEm ? (
        <Button variant="ghost" size="icon-sm" title="Estornar pagamento" aria-label="Estornar pagamento" onClick={() => estornar(c)}>
          <Undo2 />
        </Button>
      ) : (
        <Button variant="outline" size="sm" onClick={() => setBaixa(c)}>
          <Wallet /> Pagar
        </Button>
      )}
      <Button variant="ghost" size="icon-sm" title="Editar" aria-label="Editar" onClick={() => setEdit({ ...c })}>
        <Pencil />
      </Button>
      <ConfirmDelete
        what={`a conta "${c.descricao}" de ${money(c.valor)}`}
        onConfirm={() => {
          remove("pagar", c.id)
          toast.success("Conta excluída.")
        }}
      />
    </div>
  )

  return (
    <div>
      <PageHeader title="Contas a pagar" subtitle={`${db.pagar.filter((c) => !c.pagoEm).length} em aberto`} icon={<ReceiptText />}>
        <Button onClick={() => setEdit(nova())}>
          <Plus /> Nova conta
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 page-body pb-4! sm:grid-cols-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2">
        <StatTile
          label={`Em aberto no período (${abertoPeriodo.length})`}
          value={money(sum(abertoPeriodo, (c) => c.valor))}
          icon={<Wallet />}
          tone="warn"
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
          label={`Pagas no período (${pagasPeriodo.length})`}
          value={money(sum(pagasPeriodo, (c) => c.valor))}
          icon={<CheckCircle2 />}
          tone="ok"
          onClick={() => setStatus("pagas")}
        />
      </div>

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Situação" htmlFor="cp-status" className="w-[140px]">
            <SimpleSelect
              id="cp-status"
              value={status}
              onChange={(v) => setStatus((v || "todas") as FiltroStatus)}
              options={[
                { value: "todas", label: "Todas" },
                { value: "aberto", label: "Em aberto" },
                { value: "vencidas", label: "Vencidas" },
                { value: "pagas", label: "Pagas" },
              ]}
            />
          </Field>
          <Field label="Categoria" htmlFor="cp-cat" className="w-[150px]">
            <SimpleSelect
              id="cp-cat"
              value={categoria}
              onChange={(v) => setCategoria(v || "todas")}
              options={[{ value: "todas", label: "Todas" }, ...categorias.map((c) => ({ value: c, label: c }))]}
            />
          </Field>
          <PeriodoFilter
            from={from}
            to={to}
            onChange={(f, t) => {
              setFrom(f)
              setTo(t)
            }}
          />
          <Field label="Fornecedor / descrição" htmlFor="cp-q" className="w-full sm:w-64">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="cp-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar…" className="pl-8" />
            </div>
          </Field>
        </div>

        <div className="overflow-hidden rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text="Nenhuma conta encontrada com os filtros atuais.">
              <Button size="sm" variant="outline" onClick={() => setEdit(nova())}>
                <Plus /> Lançar conta a pagar
              </Button>
            </EmptyState>
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Vencimento</TableHead>
                      <TableHead>Fornecedor</TableHead>
                      <TableHead>Descrição</TableHead>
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
                          <TableCell className="w-[45%] max-w-0 truncate" title={c.fornecedor}>{c.fornecedor || <span className="text-muted-foreground">—</span>}</TableCell>
                          <TableCell className="w-[55%] max-w-0" title={c.descricao}>
                            <span className="block truncate">{c.descricao}</span>
                            <span className="block truncate text-xs text-muted-foreground">{c.categoria}</span>
                          </TableCell>
                          <TableCell className="text-right font-semibold">{money(c.valor)}</TableCell>
                          <TableCell>
                            <StatusContaPill status={st} pagaLabel="Paga" />
                            {c.pagoEm && (
                              <span className="mt-0.5 block text-xs whitespace-normal text-muted-foreground">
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
                      <TableCell colSpan={3}>
                        {lista.length} conta(s) · pago <b className="text-success">{money(totalPago)}</b> · em aberto{" "}
                        <b className="text-destructive">{money(totalLista - totalPago)}</b>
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
                    pago <b className="text-success">{money(totalPago)}</b> · em aberto{" "}
                    <b className="text-destructive">{money(totalLista - totalPago)}</b>
                  </>
                }
              >
                {lista.map((c) => {
                  const st = statusConta(c, hoje)
                  return (
                    <ItemMovel
                      key={c.id}
                      titulo={c.fornecedor || c.descricao}
                      detalhe={
                        <>
                          <span className="block">{[c.fornecedor && c.descricao, c.categoria].filter(Boolean).join(" · ")}</span>
                          <span className={cn("block", st === "vencida" && "font-medium text-destructive")}>
                            {c.pagoEm ? `Paga em ${dateBR(c.pagoEm)}${c.formaPagamento ? ` · ${c.formaPagamento}` : ""}` : `Vence em ${dateBR(c.vencimento)}`}
                          </span>
                        </>
                      }
                      valor={money(c.valor)}
                      status={<StatusContaPill status={st} pagaLabel="Paga" />}
                      acoes={acoes(c)}
                    />
                  )
                })}
              </ListaMovel>
            </>
          )}
        </div>
      </div>

      <ContaPagarDialog item={edit} categorias={categorias} onClose={() => setEdit(null)} />
      <BaixaDialog
        item={baixa ? { ...baixa, quem: baixa.fornecedor } : null}
        titulo="Pagar conta"
        dataLabel="Data do pagamento"
        onClose={() => setBaixa(null)}
        onConfirm={(data, forma) => {
          if (baixa) upsert("pagar", { ...baixa, pagoEm: data, formaPagamento: forma })
          toast.success("Pagamento registrado.")
          setBaixa(null)
        }}
      />
    </div>
  )
}

function nova(): ContaPagar {
  return { id: uid(), fornecedor: "", categoria: "", descricao: "", valor: 0, vencimento: todayISO() }
}

function ContaPagarDialog({ item, categorias, onClose }: { item: ContaPagar | null; categorias: string[]; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState<ContaPagar>(item ?? nova())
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

  // Registered suppliers first (with their segment), then names typed freely in earlier bills.
  const fornecedores = React.useMemo(() => {
    const cadastrados = db.fornecedores
      .filter((x) => x.ativo || x.id === f.fornecedorId)
      .sort((a, b) => a.nome.localeCompare(b.nome))
      .map((x) => ({ value: x.nome, label: x.segmento || "Fornecedor cadastrado" }))
    const nomes = new Set(cadastrados.map((x) => x.value.toLowerCase()))
    const livres = Array.from(new Set(db.pagar.map((c) => c.fornecedor.trim()).filter(Boolean)))
      .filter((x) => !nomes.has(x.toLowerCase()))
      .sort()
      .map((x) => ({ value: x, label: "" }))
    return [...cadastrados, ...livres]
  }, [db.pagar, db.fornecedores, f.fornecedorId])

  /** Registered supplier whose name matches what was typed (case-insensitive). */
  const acharFornecedor = (nome: string) => {
    const n = nome.trim().toLowerCase()
    if (!n) return undefined
    const iguais = db.fornecedores.filter((x) => x.nome.trim().toLowerCase() === n)
    return iguais.find((x) => x.id === f.fornecedorId) ?? iguais.find((x) => x.ativo) ?? iguais[0]
  }
  const mudarFornecedor = (nome: string) => {
    const cad = acharFornecedor(nome)
    setF((s) => ({ ...s, fornecedor: nome, fornecedorId: cad?.id }))
  }
  const vinculado = f.fornecedorId ? db.fornecedores.find((x) => x.id === f.fornecedorId) : undefined

  const isNovo = !!item && !db.pagar.some((c) => c.id === item.id)
  const set = <K extends keyof ContaPagar>(k: K, v: ContaPagar[K]) => setF((s) => ({ ...s, [k]: v }))
  const n = parcelar ? Math.floor(Number(parcelas)) : 1

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    const descricao = f.descricao.trim()
    const fornecedor = f.fornecedor.trim()
    const fornecedorId = acharFornecedor(fornecedor)?.id
    const categoria = f.categoria.trim()
    const v = parseMoney(valor)
    if (!fornecedor) return setErro("Informe o fornecedor.")
    if (!categoria) return setErro("Informe a categoria.")
    if (!descricao) return setErro("Informe a descrição.")
    if (!(v > 0)) return setErro("Informe um valor maior que zero.")
    if (!f.vencimento) return setErro("Informe o vencimento.")
    if (f.pagoEm === "") return setErro("Informe a data do pagamento.")
    const base = { ...f, fornecedor, fornecedorId, categoria, descricao, valor: v }
    if (isNovo && parcelar) {
      if (!(n >= 2 && n <= 120)) return setErro("O número de parcelas deve estar entre 2 e 120.")
      const novas: ContaPagar[] = splitValor(v, n).map((valorParcela, i) => ({
        id: uid(),
        fornecedorId,
        fornecedor,
        categoria,
        descricao: `${descricao} (${i + 1}/${n})`,
        valor: valorParcela,
        vencimento: addMonthsISO(f.vencimento, i),
      }))
      updateDB((d) => ({ ...d, pagar: [...d.pagar, ...novas] }))
      toast.success(`${n} parcelas lançadas.`)
    } else {
      upsert("pagar", base)
      toast.success(isNovo ? "Conta lançada." : "Conta atualizada.")
    }
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={salvar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{isNovo ? "Nova conta a pagar" : "Editar conta a pagar"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Fornecedor *" htmlFor="cpd-forn">
              <Input
                id="cpd-forn"
                list="cpd-forn-list"
                value={f.fornecedor}
                onChange={(e) => mudarFornecedor(e.target.value)}
                placeholder="Escolha ou digite"
               
                autoComplete="off"
              />
              <datalist id="cpd-forn-list">
                {fornecedores.map((x) => (
                  <option key={x.value} value={x.value}>
                    {x.label}
                  </option>
                ))}
              </datalist>
              <span className="text-xs text-muted-foreground">
                {vinculado ? `Vinculado ao cadastro${vinculado.documento ? ` · ${vinculado.documento}` : ""}` : f.fornecedor.trim() ? "Texto livre (não cadastrado)" : "\u00a0"}
              </span>
            </Field>
            <Field label="Categoria *" htmlFor="cpd-cat">
              <Input
                id="cpd-cat"
                list="cpd-cat-list"
                value={f.categoria}
                onChange={(e) => set("categoria", e.target.value)}
                placeholder="Escolha ou digite"
               
                autoComplete="off"
              />
              <datalist id="cpd-cat-list">
                {categorias.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Descrição *" htmlFor="cpd-desc" className="sm:col-span-2">
              <Input id="cpd-desc" value={f.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder="Ex.: Resinas e adesivos" />
            </Field>
            <Field label={isNovo && parcelar ? "Valor total (R$) *" : "Valor (R$) *"} htmlFor="cpd-valor">
              <Input id="cpd-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
            </Field>
            <Field label={isNovo && parcelar ? "1º vencimento *" : "Vencimento *"} htmlFor="cpd-venc">
              <Input id="cpd-venc" type="date" value={f.vencimento} onChange={(e) => set("vencimento", e.target.value)} />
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
                <Field label="Paga em" htmlFor="cpd-pago">
                  <Input id="cpd-pago" type="date" value={f.pagoEm} onChange={(e) => set("pagoEm", e.target.value)} />
                </Field>
                <Field label="Forma de pagamento" htmlFor="cpd-forma">
                  <SimpleSelect
                    id="cpd-forma"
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
