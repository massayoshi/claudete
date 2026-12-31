import * as React from "react"
import { toast } from "sonner"
import { Pencil, Plus, Search, ShieldCheck } from "lucide-react"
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  ConfirmDelete,
  EmptyState,
  Field,
  ItemMovel,
  ListaMovel,
  PageHeader,
  PrestadorSelect,
  SimpleSelect,
  StatusPill,
} from "@/components/common"
import { remove, uid, upsert, useDB, type Convenio } from "@/lib/db"
import { matches, money, parseMoney } from "@/lib/format"
import { cn } from "@/lib/utils"
import { moneyInput } from "@/pages/financeiro/shared"

function novo(): Convenio {
  return { id: uid(), nome: "", codigo: "", tabela: "", ativo: true }
}

export default function Convenios() {
  const db = useDB()
  const [q, setQ] = React.useState("")
  const [inativos, setInativos] = React.useState(false)
  const [edit, setEdit] = React.useState<Convenio | null>(null)

  const prestNome = (id?: string) => {
    if (!id) return ""
    const p = db.prestadores.find((x) => x.id === id)
    return p ? p.apelido || p.nome : "—"
  }
  const unidNome = (id?: string) => (id ? db.unidades.find((u) => u.id === id)?.nome ?? "—" : "")

  const emUso = React.useMemo(() => new Set(db.tratamentos.map((t) => t.convenioId).filter(Boolean) as string[]), [db.tratamentos])

  const lista = db.convenios
    .filter((c) => inativos || c.ativo)
    .filter((c) => matches(c.nome, q) || matches(c.codigo, q) || matches(c.tabela, q))
    .sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome))

  const acoes = (c: Convenio) => (
    <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      <Button variant="ghost" size="icon-sm" title="Editar" aria-label="Editar" onClick={() => setEdit({ ...c })}>
        <Pencil />
      </Button>
      {!emUso.has(c.id) && (
        <ConfirmDelete
          what={`o convênio "${c.nome}"`}
          onConfirm={() => {
            remove("convenios", c.id)
            toast.success("Convênio excluído.")
          }}
        />
      )}
    </div>
  )

  return (
    <div className="min-w-0">
      <PageHeader title="Convênios atendidos" subtitle={`${db.convenios.filter((c) => c.ativo).length} ativo(s)`} icon={<ShieldCheck />}>
        <Button onClick={() => setEdit(novo())}>
          <Plus /> Novo convênio
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por operadora, código, tabela…"
              className="pl-8"
              aria-label="Buscar convênios"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Checkbox checked={inativos} onCheckedChange={(c) => setInativos(!!c)} />
            Visualizar inativos
          </label>
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text={q ? "Nenhum convênio encontrado." : "Nenhum convênio cadastrado."}>
              {!q && (
                <Button size="sm" variant="outline" onClick={() => setEdit(novo())}>
                  <Plus /> Cadastrar convênio
                </Button>
              )}
            </EmptyState>
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Operadora</TableHead>
                      <TableHead>Código</TableHead>
                      <TableHead>Tabela</TableHead>
                      <TableHead className="text-right">Valor US</TableHead>
                      <TableHead>Prestador</TableHead>
                      <TableHead>Unidade</TableHead>
                      <TableHead>Ativo</TableHead>
                      <TableHead className="w-20 text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.map((c) => (
                      <TableRow key={c.id} className={cn("cursor-pointer", !c.ativo && "opacity-60")} onClick={() => setEdit({ ...c })}>
                        <TableCell className="min-w-[160px] whitespace-normal wrap-anywhere font-semibold">{c.nome}</TableCell>
                        <TableCell>{c.codigo}</TableCell>
                        <TableCell className="text-sm">{c.tabela}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{c.valorUS ? money(c.valorUS) : <span className="text-muted-foreground">—</span>}</TableCell>
                        <TableCell>{prestNome(c.prestadorId) || <span className="text-muted-foreground">Todos</span>}</TableCell>
                        <TableCell className="text-sm">{unidNome(c.unidadeId) || <span className="text-muted-foreground">Todas</span>}</TableCell>
                        <TableCell>
                          <StatusPill tone={c.ativo ? "ok" : "muted"}>{c.ativo ? "Sim" : "Não"}</StatusPill>
                        </TableCell>
                        <TableCell className="text-right">{acoes(c)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ListaMovel>
                {lista.map((c) => (
                  <ItemMovel
                    key={c.id}
                    titulo={c.nome}
                    detalhe={
                      <>
                        {[c.codigo && `Código ${c.codigo}`, c.tabela, c.valorUS && `US ${money(c.valorUS)}`].filter(Boolean).join(" · ")}
                        <span className="block">{prestNome(c.prestadorId) || "Todos os profissionais"} · {unidNome(c.unidadeId) || "Todas as unidades"}</span>
                      </>
                    }
                    status={<StatusPill tone={c.ativo ? "ok" : "muted"}>{c.ativo ? "Ativo" : "Inativo"}</StatusPill>}
                    acoes={acoes(c)}
                    onAbrir={() => setEdit({ ...c })}
                  />
                ))}
              </ListaMovel>
            </>
          )}
        </div>
        {lista.some((c) => emUso.has(c.id)) && (
          <p className="text-xs text-muted-foreground">Convênios usados em tratamentos não podem ser excluídos; desative-os.</p>
        )}
      </div>

      <ConvenioDialog item={edit} onClose={() => setEdit(null)} />
    </div>
  )
}

function ConvenioDialog({ item, onClose }: { item: Convenio | null; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState<Convenio>(item ?? novo())
  const [valorUS, setValorUS] = React.useState("")
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (item) {
      setF(item)
      setValorUS(moneyInput(item.valorUS))
      setErro("")
    }
  }, [item])

  const isNovo = !!item && !db.convenios.some((x) => x.id === item.id)
  const set = <K extends keyof Convenio>(k: K, v: Convenio[K]) => setF((s) => ({ ...s, [k]: v }))

  const tabelas = React.useMemo(
    () => Array.from(new Set(db.convenios.map((c) => c.tabela?.trim()).filter(Boolean) as string[])).sort(),
    [db.convenios],
  )

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    const nome = f.nome.trim()
    if (!nome) return setErro("Informe o nome da operadora.")
    const v = parseMoney(valorUS)
    if (v < 0) return setErro("Valor US inválido.")
    upsert("convenios", {
      ...f,
      nome,
      codigo: f.codigo?.trim() || undefined,
      tabela: f.tabela?.trim() || undefined,
      valorUS: v || undefined,
      telefone: f.telefone?.trim() || undefined,
      prestadorId: f.prestadorId || undefined,
      unidadeId: f.unidadeId || undefined,
    })
    toast.success(isNovo ? "Convênio cadastrado." : "Convênio atualizado.")
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={salvar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{isNovo ? "Novo convênio" : "Editar convênio"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Operadora *" htmlFor="cv-nome" className="sm:col-span-2">
              <Input id="cv-nome" value={f.nome} onChange={(e) => set("nome", e.target.value)} autoFocus />
            </Field>
            <Field label="Código" htmlFor="cv-cod">
              <Input id="cv-cod" value={f.codigo ?? ""} onChange={(e) => set("codigo", e.target.value)} />
            </Field>
            <Field label="Telefone" htmlFor="cv-tel">
              <Input id="cv-tel" type="tel" value={f.telefone ?? ""} onChange={(e) => set("telefone", e.target.value)} />
            </Field>
            <Field label="Tabela" htmlFor="cv-tab">
              <Input
                id="cv-tab"
                list="cv-tab-list"
                value={f.tabela ?? ""}
                onChange={(e) => set("tabela", e.target.value)}
                autoComplete="off"
               
              />
              <datalist id="cv-tab-list">
                {tabelas.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </Field>
            <Field label="Valor US (R$)" htmlFor="cv-us">
              <Input id="cv-us" inputMode="decimal" value={valorUS} onChange={(e) => setValorUS(e.target.value)} placeholder="0,00" />
            </Field>
            <Field label="Prestador" htmlFor="cv-prest">
              <div className="flex gap-2">
                <PrestadorSelect id="cv-prest" value={f.prestadorId ?? ""} onChange={(v) => set("prestadorId", v || undefined)} />
                {f.prestadorId && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => set("prestadorId", undefined)}>
                    Limpar
                  </Button>
                )}
              </div>
            </Field>
            <Field label="Unidade" htmlFor="cv-unid">
              <SimpleSelect
                id="cv-unid"
                value={f.unidadeId ?? ""}
                onChange={(v) => set("unidadeId", v === "todas" ? undefined : v || undefined)}
                options={[{ value: "todas", label: "Todas" }, ...db.unidades.map((u) => ({ value: u.id, label: u.nome }))]}
                placeholder="Todas"
              />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Checkbox checked={f.ativo} onCheckedChange={(c) => set("ativo", !!c)} />
              Ativo
            </label>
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
