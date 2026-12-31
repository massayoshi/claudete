import * as React from "react"
import { CornerDownLeft, Search, Users } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { useDB } from "@/lib/db"
import { matches } from "@/lib/format"
import type { GrupoMenu } from "@/modules"
import { pacienteCombina, iniciais } from "@/pages/paciente/util"
import { cn } from "@/lib/utils"

export type Acao = { id: string; label: string; icon: React.ReactNode; run: () => void }
type Item = Acao & { grupo: string; sub?: string }

const MAX_PACIENTES = 6

/** Search over patients, screens and quick actions (Ctrl/⌘ + K). */
export function CommandPalette({
  open,
  onOpenChange,
  grupos,
  acoes,
  verPacientes,
  go,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  grupos: GrupoMenu[]
  acoes: Acao[]
  /** False when the user's access profile has no patient list. */
  verPacientes: boolean
  go: (path: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[calc(1rem+env(safe-area-inset-top))] flex max-h-[min(560px,calc(100dvh-2rem))] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:top-[12dvh] sm:max-h-[min(560px,calc(88dvh-1rem))] sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Buscar</DialogTitle>
        {/* Mounted per opening, so the search always starts empty. */}
        <Busca grupos={grupos} acoes={acoes} verPacientes={verPacientes} go={go} fechar={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function Busca({
  grupos,
  acoes,
  verPacientes,
  go,
  fechar,
}: {
  grupos: GrupoMenu[]
  acoes: Acao[]
  verPacientes: boolean
  go: (path: string) => void
  fechar: () => void
}) {
  const db = useDB()
  const [q, setQ] = React.useState("")
  const [sel, setSel] = React.useState(0)
  const lista = React.useRef<HTMLDivElement>(null)
  const termo = q.trim()

  const itens = React.useMemo(() => {
    const out: Item[] = []
    if (termo && verPacientes) {
      const achados = db.pacientes
        .filter((p) => pacienteCombina(p, termo))
        .sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, "pt-BR"))
      for (const p of achados.slice(0, MAX_PACIENTES))
        out.push({
          id: "p-" + p.id,
          grupo: "Pacientes",
          label: p.nomePreferido ? `${p.nome} (${p.nomePreferido})` : p.nome,
          sub: p.ativo ? p.celular || p.telefone : "Inativo",
          icon: <span className="text-xs font-semibold">{iniciais(p.nome)}</span>,
          run: () => go("/app/pacientes/" + p.id),
        })
      if (achados.length > MAX_PACIENTES)
        out.push({
          id: "todos",
          grupo: "Pacientes",
          label: `Ver os ${achados.length} pacientes encontrados`,
          icon: <Users />,
          run: () => go("/app/pacientes?q=" + encodeURIComponent(termo)),
        })
    }
    for (const a of acoes) if (!termo || matches(a.label, termo)) out.push({ ...a, grupo: "Ações" })
    for (const g of grupos)
      for (const m of g.modulos)
        if (!termo || matches(m.title, termo) || matches(g.title, termo))
          out.push({ id: "m-" + m.id, grupo: "Telas", label: m.title, sub: g.title, icon: m.icon, run: () => go("/app/" + m.id) })
    return out
  }, [db.pacientes, termo, verPacientes, acoes, grupos, go])

  const atual = Math.min(sel, itens.length - 1)

  React.useEffect(() => {
    lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" })
  }, [atual])

  const escolher = (i: Item) => {
    fechar()
    i.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || !itens.length) return
    if (e.key === "ArrowDown") setSel((atual + 1) % itens.length)
    else if (e.key === "ArrowUp") setSel((atual - 1 + itens.length) % itens.length)
    else if (e.key === "Enter") escolher(itens[atual])
    else return
    e.preventDefault()
  }

  return (
    <>
      <div className="flex shrink-0 items-center gap-3 border-b px-4">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setSel(0)
          }}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded
          aria-controls="busca-lista"
          aria-activedescendant={itens[atual] ? "busca-" + itens[atual].id : undefined}
          aria-label={verPacientes ? "Buscar paciente ou tela" : "Buscar tela"}
          placeholder={verPacientes ? "Nome, CPF, telefone ou tela" : "Buscar tela"}
          autoComplete="off"
          className="h-13 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <button type="button" onClick={fechar} className="flex h-7 items-center rounded-md border px-2 text-xs text-muted-foreground hover:bg-muted max-sm:-mr-2 max-sm:h-11 max-sm:border-0 max-sm:px-3 max-sm:text-sm">
          <span className="max-sm:hidden">Esc</span>
          <span className="sm:hidden">Fechar</span>
        </button>
      </div>
      <div ref={lista} id="busca-lista" role="listbox" aria-label="Resultados" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        {!itens.length && <p className="py-10 text-center text-sm text-muted-foreground">Nada encontrado para “{termo}”.</p>}
        {itens.map((i, n) => (
          <React.Fragment key={i.id}>
            {i.grupo !== itens[n - 1]?.grupo && (
              <p role="presentation" className="px-3 pt-3 pb-1.5 text-xs font-medium text-muted-foreground first:pt-1">{i.grupo}</p>
            )}
            <div
              id={"busca-" + i.id}
              role="option"
              aria-selected={n === atual}
              onMouseMove={() => n !== atual && setSel(n)}
              onClick={() => escolher(i)}
              className={cn("flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm", n === atual && "bg-accent text-accent-foreground")}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4">{i.icon}</span>
              <span className="min-w-0 flex-1 font-medium wrap-anywhere">{i.label}</span>
              {i.sub && <span className="shrink-0 text-xs text-muted-foreground">{i.sub}</span>}
              {n === atual && <CornerDownLeft className="size-3.5 shrink-0 max-sm:hidden" />}
            </div>
          </React.Fragment>
        ))}
      </div>
    </>
  )
}
