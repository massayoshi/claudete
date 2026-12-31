import * as React from "react"
import { toast } from "sonner"
import { ListChecks, Pencil, Plus, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
  PageHeader,
  SimpleSelect,
} from "@/components/common"
import { remove, uid, upsert, useDB, type Procedimento } from "@/lib/db"
import { matches, money, parseMoney } from "@/lib/format"

const SEM_CATEGORIA = "__sem__"

type Form = { id: string; nome: string; categoria: string; valor: string; novo: boolean }

function valorParaTexto(v: number): string {
  return v ? v.toFixed(2).replace(".", ",") : ""
}

export default function Procedimentos() {
  const db = useDB()
  const [q, setQ] = React.useState("")
  const [cat, setCat] = React.useState("todas")
  const [form, setForm] = React.useState<Form | null>(null)

  const categorias = React.useMemo(
    () =>
      Array.from(new Set(db.procedimentos.map((p) => p.categoria?.trim()).filter((c): c is string => !!c))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [db.procedimentos],
  )
  const temSemCategoria = db.procedimentos.some((p) => !p.categoria?.trim())

  const lista = db.procedimentos
    .filter((p) => (cat === "todas" ? true : cat === SEM_CATEGORIA ? !p.categoria?.trim() : p.categoria?.trim() === cat))
    .filter((p) => matches(p.nome, q) || matches(p.categoria, q))
    .sort((a, b) => (a.categoria ?? "").localeCompare(b.categoria ?? "") || a.nome.localeCompare(b.nome))

  const usos = React.useMemo(() => {
    const m = new Map<string, number>()
    db.fichaItens.forEach((i) => i.procedimentoId && m.set(i.procedimentoId, (m.get(i.procedimentoId) ?? 0) + 1))
    return m
  }, [db.fichaItens])

  const abrirNovo = () =>
    setForm({ id: uid(), nome: "", categoria: cat !== "todas" && cat !== SEM_CATEGORIA ? cat : "", valor: "", novo: true })
  const abrirEdicao = (p: Procedimento) =>
    setForm({ id: p.id, nome: p.nome, categoria: p.categoria ?? "", valor: valorParaTexto(p.valor), novo: false })

  const catOptions = [
    { value: "todas", label: "Todas as categorias" },
    ...categorias.map((c) => ({ value: c, label: c })),
    ...(temSemCategoria ? [{ value: SEM_CATEGORIA, label: "Sem categoria" }] : []),
  ]

  const acoes = (p: Procedimento) => (
    <div className="flex justify-end gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Editar"
        title="Editar"
        onClick={(e) => {
          e.stopPropagation()
          abrirEdicao(p)
        }}
      >
        <Pencil />
      </Button>
      <ConfirmDelete
        what={
          usos.get(p.id)
            ? `o procedimento "${p.nome}" (usado em ${usos.get(p.id)} item(ns) de ficha, que manterão a descrição e o valor)`
            : `o procedimento "${p.nome}"`
        }
        onConfirm={() => {
          remove("procedimentos", p.id)
          toast.success("Procedimento excluído.")
        }}
      />
    </div>
  )

  return (
    <div>
      <PageHeader title="Procedimentos e preços" subtitle={`${db.procedimentos.length} procedimentos cadastrados`} icon={<ListChecks />}>
        <Button onClick={abrirNovo}>
          <Plus /> Novo procedimento
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar procedimento…"
              className="pl-8"
              aria-label="Buscar procedimento"
            />
          </div>
          <SimpleSelect value={cat} onChange={(v) => setCat(v || "todas")} options={catOptions} className="w-full sm:w-56" />
        </div>

        <div className="overflow-hidden rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text={q || cat !== "todas" ? "Nenhum procedimento encontrado." : "Nenhum procedimento cadastrado."}>
              {!q && cat === "todas" && (
                <Button size="sm" variant="outline" onClick={abrirNovo}>
                  <Plus /> Cadastrar procedimento
                </Button>
              )}
            </EmptyState>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Procedimento</TableHead>
                      <TableHead>Categoria</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead className="w-20 text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.map((p) => (
                      <TableRow key={p.id} className="cursor-pointer" onClick={() => abrirEdicao(p)}>
                        <TableCell className="font-semibold whitespace-normal">{p.nome}</TableCell>
                        <TableCell className="text-muted-foreground">{p.categoria || "—"}</TableCell>
                        <TableCell className="text-right font-semibold text-primary">{money(p.valor)}</TableCell>
                        <TableCell className="text-right">{acoes(p)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={4} className="text-sm text-muted-foreground">
                        {lista.length} de {db.procedimentos.length} procedimento(s)
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
              <ListaMovel ate="md" rodape={<span className="text-muted-foreground">{lista.length} de {db.procedimentos.length} procedimento(s)</span>}>
                {lista.map((p) => (
                  <ItemMovel key={p.id} titulo={p.nome} detalhe={p.categoria} valor={money(p.valor)} acoes={acoes(p)} onAbrir={() => abrirEdicao(p)} />
                ))}
              </ListaMovel>
            </>
          )}
        </div>
      </div>

      <ProcedimentoDialog form={form} categorias={categorias} onClose={() => setForm(null)} />
    </div>
  )
}

function ProcedimentoDialog({ form, categorias, onClose }: { form: Form | null; categorias: string[]; onClose: () => void }) {
  const [f, setF] = React.useState<Form | null>(form)
  const [erros, setErros] = React.useState<{ nome?: string; valor?: string }>({})

  React.useEffect(() => {
    if (form) {
      setF(form)
      setErros({})
    }
  }, [form])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((s) => (s ? { ...s, [k]: v } : s))

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!f) return
    const nome = f.nome.trim()
    const valorTxt = f.valor.replace(/R\$\s?/i, "").trim()
    const valor = parseMoney(valorTxt)
    const errs: typeof erros = {}
    if (!nome) errs.nome = "Informe o nome do procedimento."
    if (valorTxt && (!Number.isFinite(valor) || valor < 0 || (valor === 0 && !/^0+([.,]0*)?$/.test(valorTxt))))
      errs.valor = "Valor inválido. Use o formato 1.234,56."
    setErros(errs)
    if (Object.keys(errs).length) return
    upsert("procedimentos", { id: f.id, nome, categoria: f.categoria.trim() || undefined, valor })
    toast.success(f.novo ? "Procedimento cadastrado." : "Procedimento atualizado.")
    onClose()
  }

  return (
    <Dialog open={!!form} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {f && (
          <form onSubmit={salvar} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{f.novo ? "Novo procedimento" : "Editar procedimento"}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nome *" htmlFor="proc-nome" className="sm:col-span-2">
                <Input
                  id="proc-nome"
                  value={f.nome}
                  onChange={(e) => set("nome", e.target.value)}
                  autoFocus
                  aria-invalid={!!erros.nome || undefined}
                 
                />
                {erros.nome && <span className="text-sm text-destructive">{erros.nome}</span>}
              </Field>
              <Field label="Categoria" htmlFor="proc-cat">
                <Input
                  id="proc-cat"
                  value={f.categoria}
                  onChange={(e) => set("categoria", e.target.value)}
                  list="proc-categorias"
                  placeholder="Ex.: Dentística"
                 
                />
                <datalist id="proc-categorias">
                  {categorias.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
              <Field label="Valor (R$)" htmlFor="proc-valor">
                <Input
                  id="proc-valor"
                  value={f.valor}
                  onChange={(e) => set("valor", e.target.value)}
                  inputMode="decimal"
                  placeholder="0,00"
                  aria-invalid={!!erros.valor || undefined}
                  className="text-right"
                />
                {erros.valor ? (
                  <span className="text-sm text-destructive">{erros.valor}</span>
                ) : (
                  f.valor.trim() && <span className="text-right text-xs text-muted-foreground">{money(parseMoney(f.valor.replace(/R\$\s?/i, "")))}</span>
                )}
              </Field>
            </div>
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
