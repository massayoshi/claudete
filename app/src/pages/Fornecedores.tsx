import * as React from "react"
import { toast } from "sonner"
import { Pencil, Plus, Power, PowerOff, Search, Truck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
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
  SimpleSelect,
  StatusPill,
} from "@/components/common"
import { remove, uid, upsert, useDB, type Fornecedor } from "@/lib/db"
import { matches } from "@/lib/format"
import { cn } from "@/lib/utils"

function novo(): Fornecedor {
  return { id: uid(), nome: "", segmento: "", documento: "", telefone: "", email: "", endereco: "", obs: "", ativo: true }
}

export default function Fornecedores() {
  const db = useDB()
  const [q, setQ] = React.useState("")
  const [inativos, setInativos] = React.useState(false)
  const [edit, setEdit] = React.useState<Fornecedor | null>(null)

  const emUso = React.useMemo(() => {
    const s = new Set<string>()
    db.pagar.forEach((c) => c.fornecedorId && s.add(c.fornecedorId))
    db.proteticos.forEach((p) => p.fornecedorId && s.add(p.fornecedorId))
    return s
  }, [db.pagar, db.proteticos])

  const lista = db.fornecedores
    .filter((f) => inativos || f.ativo)
    .filter(
      (f) =>
        matches(f.nome, q) || matches(f.segmento, q) || matches(f.documento, q) || matches(f.telefone, q) || matches(f.email, q),
    )
    .sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome))

  const alternar = (f: Fornecedor) => {
    upsert("fornecedores", { ...f, ativo: !f.ativo })
    toast.success(f.ativo ? "Fornecedor desativado." : "Fornecedor reativado.")
  }

  const ativos = db.fornecedores.filter((f) => f.ativo).length

  const acoes = (f: Fornecedor) => (
    <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      <Button
        variant="ghost"
        size="icon-sm"
        title={f.ativo ? "Desativar" : "Reativar"}
        aria-label={f.ativo ? "Desativar" : "Reativar"}
        onClick={() => alternar(f)}
      >
        {f.ativo ? <PowerOff /> : <Power />}
      </Button>
      <Button variant="ghost" size="icon-sm" title="Editar" aria-label="Editar" onClick={() => setEdit({ ...f })}>
        <Pencil />
      </Button>
      {!emUso.has(f.id) && (
        <ConfirmDelete
          what={`o fornecedor "${f.nome}"`}
          onConfirm={() => {
            remove("fornecedores", f.id)
            toast.success("Fornecedor excluído.")
          }}
        />
      )}
    </div>
  )

  return (
    <div className="min-w-0">
      <PageHeader title="Fornecedores" subtitle={`${ativos} ativo(s)`} icon={<Truck />}>
        <Button onClick={() => setEdit(novo())}>
          <Plus /> Novo fornecedor
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nome, segmento, CPF/CNPJ…"
              className="pl-8"
              aria-label="Buscar fornecedores"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Checkbox checked={inativos} onCheckedChange={(c) => setInativos(!!c)} />
            Visualizar inativos
          </label>
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text={q ? "Nenhum fornecedor encontrado." : "Nenhum fornecedor cadastrado."}>
              {!q && (
                <Button size="sm" variant="outline" onClick={() => setEdit(novo())}>
                  <Plus /> Cadastrar fornecedor
                </Button>
              )}
            </EmptyState>
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome / segmento</TableHead>
                      <TableHead>CPF/CNPJ</TableHead>
                      <TableHead>Contato</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead className="w-28 text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.map((f) => (
                      <TableRow key={f.id} className={cn("cursor-pointer", !f.ativo && "opacity-60")} onClick={() => setEdit({ ...f })}>
                        <TableCell className="w-[50%] max-w-0 whitespace-normal wrap-anywhere">
                          <span className="block font-semibold">{f.nome}</span>
                          {f.segmento && <span className="block text-xs text-muted-foreground">{f.segmento}</span>}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{f.documento}</TableCell>
                        <TableCell className="w-[50%] max-w-0 whitespace-normal wrap-anywhere">
                          {f.telefone && <span className="block">{f.telefone}</span>}
                          {f.email && <span className="block text-xs text-muted-foreground">{f.email}</span>}
                        </TableCell>
                        <TableCell>
                          <StatusPill tone={f.ativo ? "ok" : "muted"}>{f.ativo ? "Ativo" : "Inativo"}</StatusPill>
                        </TableCell>
                        <TableCell className="text-right">{acoes(f)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ListaMovel>
                {lista.map((f) => (
                  <ItemMovel
                    key={f.id}
                    titulo={f.nome}
                    detalhe={
                      <>
                        {[f.segmento, f.documento].filter(Boolean).join(" · ")}
                        <span className="block">{[f.telefone, f.email].filter(Boolean).join(" · ")}</span>
                      </>
                    }
                    status={<StatusPill tone={f.ativo ? "ok" : "muted"}>{f.ativo ? "Ativo" : "Inativo"}</StatusPill>}
                    acoes={acoes(f)}
                    onAbrir={() => setEdit({ ...f })}
                  />
                ))}
              </ListaMovel>
            </>
          )}
        </div>
        {lista.some((f) => emUso.has(f.id)) && (
          <p className="text-xs text-muted-foreground">
            Fornecedores com contas a pagar ou serviços protéticos vinculados não podem ser excluídos; desative-os para tirá-los das listas.
          </p>
        )}
      </div>

      <FornecedorDialog item={edit} onClose={() => setEdit(null)} />
    </div>
  )
}

function FornecedorDialog({ item, onClose }: { item: Fornecedor | null; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState<Fornecedor>(item ?? novo())
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (item) {
      setF(item)
      setErro("")
    }
  }, [item])

  const isNovo = !!item && !db.fornecedores.some((x) => x.id === item.id)
  const set = <K extends keyof Fornecedor>(k: K, v: Fornecedor[K]) => setF((s) => ({ ...s, [k]: v }))

  const segmentos = React.useMemo(() => {
    const nomes = db.auxiliares.filter((a) => a.tabela === "segmentos-fornecedor").map((a) => a.nome)
    if (f.segmento && !nomes.includes(f.segmento)) nomes.push(f.segmento)
    return nomes.map((n) => ({ value: n, label: n }))
  }, [db.auxiliares, f.segmento])

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    const nome = f.nome.trim()
    if (!nome) return setErro("Informe o nome do fornecedor.")
    const email = f.email?.trim()
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return setErro("E-mail inválido.")
    upsert("fornecedores", {
      ...f,
      nome,
      segmento: f.segmento || undefined,
      documento: f.documento?.trim() || undefined,
      telefone: f.telefone?.trim() || undefined,
      email: email || undefined,
      endereco: f.endereco?.trim() || undefined,
      obs: f.obs?.trim() || undefined,
    })
    toast.success(isNovo ? "Fornecedor cadastrado." : "Fornecedor atualizado.")
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={salvar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{isNovo ? "Novo fornecedor" : "Editar fornecedor"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome *" htmlFor="fo-nome" className="sm:col-span-2">
              <Input id="fo-nome" value={f.nome} onChange={(e) => set("nome", e.target.value)} autoFocus />
            </Field>
            <Field label="Segmento" htmlFor="fo-seg">
              <SimpleSelect id="fo-seg" value={f.segmento ?? ""} onChange={(v) => set("segmento", v)} options={segmentos} placeholder="Selecione o segmento" />
            </Field>
            <Field label="CPF/CNPJ" htmlFor="fo-doc">
              <Input id="fo-doc" value={f.documento ?? ""} onChange={(e) => set("documento", e.target.value)} />
            </Field>
            <Field label="Telefone" htmlFor="fo-tel">
              <Input id="fo-tel" type="tel" value={f.telefone ?? ""} onChange={(e) => set("telefone", e.target.value)} />
            </Field>
            <Field label="E-mail" htmlFor="fo-email">
              <Input id="fo-email" type="email" value={f.email ?? ""} onChange={(e) => set("email", e.target.value)} />
            </Field>
            <Field label="Endereço" htmlFor="fo-end" className="sm:col-span-2">
              <Input id="fo-end" value={f.endereco ?? ""} onChange={(e) => set("endereco", e.target.value)} />
            </Field>
            <Field label="Observações" htmlFor="fo-obs" className="sm:col-span-2">
              <Textarea id="fo-obs" value={f.obs ?? ""} onChange={(e) => set("obs", e.target.value)} rows={2} className="text-sm" />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Checkbox checked={f.ativo} onCheckedChange={(c) => set("ativo", !!c)} />
              Ativo (aparece nas listas de seleção)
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
