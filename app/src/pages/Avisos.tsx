import * as React from "react"
import { Megaphone, Pencil, Plus, Search } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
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
import { remove, todayISO, uid, upsert, useDB, type Aviso } from "@/lib/db"
import { dateBR, matches } from "@/lib/format"

type Form = { id: string; titulo: string; texto: string; inicio: string; fim: string; ativo: boolean; novo: boolean }

/** Whether a notice shows on the dashboard today. */
function avisoVigente(a: Aviso, hoje = todayISO()): boolean {
  return a.ativo && (!a.inicio || a.inicio <= hoje) && (!a.fim || a.fim >= hoje)
}

function situacao(a: Aviso, hoje: string): { tone: "ok" | "info" | "muted" | "warn"; label: string } {
  if (!a.ativo) return { tone: "muted", label: "Inativo" }
  if (a.inicio && a.inicio > hoje) return { tone: "info", label: "Agendado" }
  if (a.fim && a.fim < hoje) return { tone: "warn", label: "Expirado" }
  return { tone: "ok", label: "Em exibição" }
}

export default function Avisos() {
  const db = useDB()
  const hoje = todayISO()
  const [q, setQ] = React.useState("")
  const [form, setForm] = React.useState<Form | null>(null)

  const lista = db.avisos
    .filter((a) => matches(a.titulo, q) || matches(a.texto, q))
    .sort((a, b) => Number(avisoVigente(b, hoje)) - Number(avisoVigente(a, hoje)) || (b.inicio ?? "").localeCompare(a.inicio ?? ""))

  const novo = () => setForm({ id: uid(), titulo: "", texto: "", inicio: hoje, fim: "", ativo: true, novo: true })
  const editar = (a: Aviso) =>
    setForm({ id: a.id, titulo: a.titulo, texto: a.texto, inicio: a.inicio ?? "", fim: a.fim ?? "", ativo: a.ativo, novo: false })

  function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!form) return
    if (!form.titulo.trim()) {
      toast.error("Informe o título do aviso.")
      return
    }
    if (form.inicio && form.fim && form.fim < form.inicio) {
      toast.error("A data final deve ser igual ou posterior à data inicial.")
      return
    }
    upsert("avisos", {
      id: form.id,
      titulo: form.titulo.trim(),
      texto: form.texto.trim(),
      inicio: form.inicio || undefined,
      fim: form.fim || undefined,
      ativo: form.ativo,
    })
    toast.success(form.novo ? "Aviso incluído." : "Aviso alterado.")
    setForm(null)
  }

  const acoes = (a: Aviso) => (
    <div className="flex justify-end gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Editar"
        title="Editar"
        onClick={(e) => {
          e.stopPropagation()
          editar(a)
        }}
      >
        <Pencil />
      </Button>
      <ConfirmDelete what={`o aviso "${a.titulo}"`} onConfirm={() => remove("avisos", a.id)} />
    </div>
  )

  return (
    <div>
      <PageHeader title="Gerenciar avisos" subtitle="Recados exibidos para a equipe no painel inicial" icon={<Megaphone />}>
        <Button onClick={novo}>
          <Plus /> Novo aviso
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar aviso…" className="pl-8" aria-label="Buscar aviso" />
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text={db.avisos.length ? "Nenhum aviso corresponde à busca." : "Nenhum aviso cadastrado."}>
              {!db.avisos.length && (
                <Button size="sm" variant="outline" onClick={novo}>
                  <Plus /> Criar o primeiro aviso
                </Button>
              )}
            </EmptyState>
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Título</TableHead>
                      <TableHead>Texto</TableHead>
                      <TableHead className="whitespace-nowrap">Início</TableHead>
                      <TableHead className="whitespace-nowrap">Fim</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead className="w-20" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.map((a) => {
                      const st = situacao(a, hoje)
                      return (
                        <TableRow key={a.id} className="cursor-pointer" onClick={() => editar(a)}>
                          <TableCell className="max-w-[220px] truncate font-semibold">{a.titulo}</TableCell>
                          <TableCell className="max-w-[360px] truncate text-muted-foreground" title={a.texto}>{a.texto}</TableCell>
                          <TableCell className="whitespace-nowrap">{a.inicio ? dateBR(a.inicio) : "—"}</TableCell>
                          <TableCell className="whitespace-nowrap">{a.fim ? dateBR(a.fim) : "Sem prazo"}</TableCell>
                          <TableCell>
                            <StatusPill tone={st.tone}>{st.label}</StatusPill>
                          </TableCell>
                          <TableCell>{acoes(a)}</TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
              <ListaMovel>
                {lista.map((a) => {
                  const st = situacao(a, hoje)
                  return (
                    <ItemMovel
                      key={a.id}
                      titulo={a.titulo}
                      detalhe={
                        <>
                          <span className="line-clamp-2">{a.texto}</span>
                          {a.inicio ? `De ${dateBR(a.inicio)}` : "Sem data inicial"} · {a.fim ? `até ${dateBR(a.fim)}` : "sem prazo"}
                        </>
                      }
                      status={<StatusPill tone={st.tone}>{st.label}</StatusPill>}
                      acoes={acoes(a)}
                      onAbrir={() => editar(a)}
                    />
                  )
                })}
              </ListaMovel>
            </>
          )}
        </div>
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="sm:max-w-lg">
          {form && (
            <form onSubmit={salvar} className="flex flex-col gap-3">
              <DialogHeader>
                <DialogTitle>{form.novo ? "Novo aviso" : "Editar aviso"}</DialogTitle>
              </DialogHeader>
              <Field label="Título" htmlFor="av-titulo">
                <Input id="av-titulo" value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} autoFocus maxLength={120} />
              </Field>
              <Field label="Texto" htmlFor="av-texto">
                <Textarea id="av-texto" value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} className="min-h-[110px]" />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Exibir a partir de" htmlFor="av-inicio">
                  <Input id="av-inicio" type="date" value={form.inicio} onChange={(e) => setForm({ ...form, inicio: e.target.value })} />
                </Field>
                <Field label="Exibir até (opcional)" htmlFor="av-fim">
                  <Input id="av-fim" type="date" value={form.fim} onChange={(e) => setForm({ ...form, fim: e.target.value })} />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={form.ativo} onCheckedChange={(v) => setForm({ ...form, ativo: !!v })} />
                Aviso ativo
              </label>
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
                <Button type="submit">Salvar</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
