import * as React from "react"
import { toast } from "sonner"
import { Pencil, Plus, Search, Stethoscope, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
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
  StatusPill,
} from "@/components/common"
import { remove, uid, upsert, useDB, type Prestador } from "@/lib/db"
import { matches } from "@/lib/format"
import { cn } from "@/lib/utils"

const CORES_PRESTADOR = ["#21aaad", "#8e44ad", "#2980b9", "#27ae60", "#e67e22", "#c0392b", "#d35490", "#34495e"]

function novo(): Prestador {
  return { id: uid(), nome: "", apelido: "", cro: "", especialidade: "", cor: CORES_PRESTADOR[0], ativo: true }
}

export default function Prestadores() {
  const db = useDB()
  const [q, setQ] = React.useState("")
  const [mostrarInativos, setMostrarInativos] = React.useState(true)
  const [edit, setEdit] = React.useState<Prestador | null>(null)
  const [bloqueado, setBloqueado] = React.useState<Prestador | null>(null)

  const contagem = React.useMemo(() => {
    const m = new Map<string, number>()
    db.agendamentos.forEach((a) => m.set(a.prestadorId, (m.get(a.prestadorId) ?? 0) + 1))
    return m
  }, [db.agendamentos])

  const lista = db.prestadores
    .filter((p) => mostrarInativos || p.ativo)
    .filter((p) => matches(p.nome, q) || matches(p.apelido, q) || matches(p.cro, q) || matches(p.especialidade, q))
    .sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome))

  const excluir = (p: Prestador) => {
    if ((contagem.get(p.id) ?? 0) > 0) {
      setBloqueado(p)
      return
    }
    remove("prestadores", p.id)
    toast.success("Profissional excluído.")
  }

  const acoes = (p: Prestador) => (
    <div className="flex justify-end gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Editar"
        title="Editar"
        onClick={(e) => {
          e.stopPropagation()
          setEdit({ ...p })
        }}
      >
        <Pencil />
      </Button>
      {(contagem.get(p.id) ?? 0) > 0 ? (
        <ConfirmDeleteBlocked onClick={() => setBloqueado(p)} />
      ) : (
        <ConfirmDelete what={`o profissional "${p.nome}"`} onConfirm={() => excluir(p)} />
      )}
    </div>
  )

  return (
    <div>
      <PageHeader title="Profissionais" subtitle={`${db.prestadores.filter((p) => p.ativo).length} ativos`} icon={<Stethoscope />}>
        <Button onClick={() => setEdit(novo())}>
          <Plus /> Novo profissional
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nome, CRO, especialidade…"
              className="pl-8"
              aria-label="Buscar profissionais"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Checkbox checked={mostrarInativos} onCheckedChange={(c) => setMostrarInativos(!!c)} />
            Mostrar inativos
          </label>
        </div>

        <div className="overflow-hidden rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text={q ? "Nenhum profissional encontrado." : "Nenhum profissional cadastrado."}>
              {!q && (
                <Button size="sm" variant="outline" onClick={() => setEdit(novo())}>
                  <Plus /> Cadastrar profissional
                </Button>
              )}
            </EmptyState>
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8" />
                      <TableHead>Nome</TableHead>
                      <TableHead>Apelido</TableHead>
                      <TableHead>CRO</TableHead>
                      <TableHead>Especialidade</TableHead>
                      <TableHead className="text-right">Agendamentos</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead className="w-20 text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.map((p) => (
                      <TableRow key={p.id} className={cn("cursor-pointer", !p.ativo && "opacity-60")} onClick={() => setEdit({ ...p })}>
                        <TableCell>
                          <span className="block size-3.5 rounded-full" style={{ background: p.cor }} />
                        </TableCell>
                        <TableCell className="font-semibold">{p.nome}</TableCell>
                        <TableCell>{p.apelido}</TableCell>
                        <TableCell>{p.cro}</TableCell>
                        <TableCell>{p.especialidade}</TableCell>
                        <TableCell className="text-right">{contagem.get(p.id) ?? 0}</TableCell>
                        <TableCell>
                          <StatusPill tone={p.ativo ? "ok" : "muted"}>{p.ativo ? "Ativo" : "Inativo"}</StatusPill>
                        </TableCell>
                        <TableCell className="text-right">{acoes(p)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ListaMovel>
                {lista.map((p) => (
                  <ItemMovel
                    key={p.id}
                    inicio={<span className="mt-1 size-3.5 shrink-0 rounded-full" style={{ background: p.cor }} />}
                    titulo={p.nome}
                    detalhe={
                      <>
                        {[p.apelido, p.especialidade].filter(Boolean).join(" · ")}
                        <span className="block">{[p.cro, `${contagem.get(p.id) ?? 0} agendamento(s)`].filter(Boolean).join(" · ")}</span>
                      </>
                    }
                    status={<StatusPill tone={p.ativo ? "ok" : "muted"}>{p.ativo ? "Ativo" : "Inativo"}</StatusPill>}
                    acoes={acoes(p)}
                    onAbrir={() => setEdit({ ...p })}
                  />
                ))}
              </ListaMovel>
            </>
          )}
        </div>
      </div>

      <PrestadorDialog item={edit} onClose={() => setEdit(null)} />

      <Dialog open={!!bloqueado} onOpenChange={(o) => !o && setBloqueado(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Não é possível excluir</DialogTitle>
            <DialogDescription>
              {bloqueado?.nome} possui {contagem.get(bloqueado?.id ?? "") ?? 0} agendamento(s) registrados. Para preservar o
              histórico, desative o profissional: ele deixará de aparecer na agenda e nas listas de seleção.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline">Cancelar</Button>} />
            {bloqueado?.ativo && (
              <Button
                onClick={() => {
                  upsert("prestadores", { ...bloqueado, ativo: false })
                  toast.success("Profissional desativado.")
                  setBloqueado(null)
                }}
              >
                Desativar profissional
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Trash button for providers with appointments: opens the "deactivate instead" dialog. */
function ConfirmDeleteBlocked({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
      aria-label="Excluir"
      title="Excluir"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
    >
      <Trash2 />
    </Button>
  )
}

function PrestadorDialog({ item, onClose }: { item: Prestador | null; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState<Prestador>(item ?? novo())
  const [erro, setErro] = React.useState("")
  const [isNovo, setIsNovo] = React.useState(true)

  React.useEffect(() => {
    if (item) {
      setF(item)
      setErro("")
      setIsNovo(!db.prestadores.some((p) => p.id === item.id))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item])

  const set = <K extends keyof Prestador>(k: K, v: Prestador[K]) => setF((s) => ({ ...s, [k]: v }))

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    const nome = f.nome.trim()
    if (!nome) {
      setErro("Informe o nome do profissional.")
      return
    }
    const apelido = f.apelido.trim() || nome.split(" ").slice(0, 2).join(" ")
    upsert("prestadores", { ...f, nome, apelido, cro: f.cro?.trim(), especialidade: f.especialidade?.trim() })
    toast.success(isNovo ? "Profissional cadastrado." : "Profissional atualizado.")
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={salvar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{isNovo ? "Novo profissional" : "Editar profissional"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome *" htmlFor="pr-nome" className="sm:col-span-2">
              <Input
                id="pr-nome"
                value={f.nome}
                onChange={(e) => set("nome", e.target.value)}
                autoFocus
                aria-invalid={!!erro || undefined}
               
              />
            </Field>
            <Field label="Apelido (exibido na agenda)" htmlFor="pr-apelido">
              <Input id="pr-apelido" value={f.apelido} onChange={(e) => set("apelido", e.target.value)} placeholder="Ex.: Dra. Ana" />
            </Field>
            <Field label="CRO" htmlFor="pr-cro">
              <Input id="pr-cro" value={f.cro ?? ""} onChange={(e) => set("cro", e.target.value)} />
            </Field>
            <Field label="Especialidade" htmlFor="pr-esp" className="sm:col-span-2">
              <Input id="pr-esp" value={f.especialidade ?? ""} onChange={(e) => set("especialidade", e.target.value)} />
            </Field>
            <div className="flex flex-col gap-1 sm:col-span-2">
              <Label className="text-sm font-semibold text-label">Cor na agenda</Label>
              <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Cor na agenda">
                {CORES_PRESTADOR.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={f.cor.toLowerCase() === c}
                    aria-label={c}
                    onClick={() => set("cor", c)}
                    className={cn(
                      "size-7 rounded-full border-2 border-transparent outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      f.cor.toLowerCase() === c && "border-foreground ring-2 ring-background ring-inset",
                    )}
                    style={{ background: c }}
                  />
                ))}
                <Input
                  type="color"
                  value={f.cor}
                  onChange={(e) => set("cor", e.target.value)}
                  className="h-9 w-12 cursor-pointer p-1"
                  aria-label="Cor personalizada"
                  title="Cor personalizada"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Checkbox checked={f.ativo} onCheckedChange={(c) => set("ativo", !!c)} />
              Ativo (aparece na agenda e nas listas)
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
