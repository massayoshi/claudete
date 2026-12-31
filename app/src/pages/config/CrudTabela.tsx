import * as React from "react"
import { toast } from "sonner"
import { ArrowDown, ArrowUp, Pencil, Plus, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ConfirmDelete, EmptyState, Field, SimpleSelect, type Option, ItemMovel, ListaMovel } from "@/components/common"
import { upsert, type ItemOf } from "@/lib/db"
import { matches, money, parseMoney } from "@/lib/format"
import { cn } from "@/lib/utils"

export type TipoCampo = "text" | "number" | "money" | "checkbox" | "select" | "textarea" | "time"

export interface ColunaCrud<T> {
  key: Extract<keyof T, string>
  label: string
  type?: TipoCampo
  /** For "select". Plain-text labels are also used by the search box. */
  options?: { value: string; label: string }[]
  /** For "select": adds a "— Nenhum —" choice that clears the value. */
  optional?: boolean
  required?: boolean
  placeholder?: string
  /** Suggestions for "text" fields (datalist). */
  suggestions?: string[]
  /** Takes the whole form row (textarea always does). */
  full?: boolean
  hideInTable?: boolean
  hideInForm?: boolean
  /** Hide the table column on phones. */
  hideOnMobile?: boolean
  /** Custom table cell. */
  render?: (row: T) => React.ReactNode
  /** Extra classes for the table cells of this column. */
  className?: string
  min?: number
  max?: number
  step?: number
  maxLength?: number
}

export interface CrudTabelaProps<T extends { id: string }> {
  columns: ColunaCrud<T>[]
  rows: T[]
  /** Called with the converted row; return an error message to keep the dialog open. */
  onSave: (row: T, isNew: boolean) => void | string
  /** Return an error message to refuse (shown as a toast). */
  onDelete: (row: T) => void | string
  /** New empty row for the "Novo" button. */
  novo: () => T
  /** Singular noun used in titles and messages, e.g. "unidade". */
  item?: string
  emptyText?: string
  /** Shown under the empty-state text (e.g. "Carregar exemplos"). */
  emptyExtra?: React.ReactNode
  /** Extra buttons next to "Novo". */
  toolbar?: React.ReactNode
  searchPlaceholder?: string
  /** Extra row actions before the edit/delete buttons (receives the index in `rows`). */
  rowActions?: (row: T, index: number, filtered: boolean) => React.ReactNode
  /** Extra form content below the generated fields. */
  extraForm?: (row: T, set: (fn: (r: T) => T) => void) => React.ReactNode
  /** Validation after conversion; return an error message. */
  validate?: (row: T) => string | undefined
  /** Groups rows under header lines (rows should already be sorted by group). */
  groupBy?: (row: T) => string
  dialogClassName?: string
  /** Text for the delete confirmation, e.g. row => `a unidade "${row.nome}"`. */
  deleteWhat?: (row: T) => string
  /** Hides the toasts this component shows after saving/deleting. */
  silent?: boolean
}

const NENHUM = "__nenhum__"

function get<T>(row: T, key: string): unknown {
  return (row as Record<string, unknown>)[key]
}

function toText(v: unknown, type: TipoCampo): string {
  if (v == null || v === "") return ""
  if (type === "money") return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (type === "number") return String(v).replace(".", ",")
  return String(v)
}

/** Plain-text version of a cell, for the search box. */
function cellText<T>(row: T, c: ColunaCrud<T>): string {
  const v = get(row, c.key)
  if (c.type === "select") return c.options?.find((o) => o.value === v)?.label ?? String(v ?? "")
  if (c.type === "checkbox") return ""
  if (c.type === "money") return v == null ? "" : money(Number(v))
  return v == null ? "" : String(v)
}

function defaultCell<T>(row: T, c: ColunaCrud<T>): React.ReactNode {
  const v = get(row, c.key)
  switch (c.type) {
    case "checkbox":
      return v ? "Sim" : "Não"
    case "money":
      return v == null || v === "" ? "" : money(Number(v))
    case "number":
      return v == null || v === "" ? "" : Number(v).toLocaleString("pt-BR")
    case "select":
      return c.options?.find((o) => o.value === v)?.label ?? String(v ?? "")
    default:
      return v == null ? "" : String(v)
  }
}

/** Reusable list + search + new/edit dialog over a set of rows. */
export function CrudTabela<T extends { id: string }>(props: CrudTabelaProps<T>) {
  const { columns, rows, item = "registro", groupBy } = props
  const [q, setQ] = React.useState("")
  const [edit, setEdit] = React.useState<{ row: T; isNew: boolean } | null>(null)

  const visiveis = columns.filter((c) => !c.hideInTable)
  const lista = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => !q || columns.some((c) => matches(cellText(r, c), q)) || (groupBy ? matches(groupBy(r), q) : false))

  const abrir = (row: T, isNew: boolean) => setEdit({ row: { ...row }, isNew })

  const excluir = (row: T) => {
    const r = props.onDelete(row)
    if (typeof r === "string" && r) toast.error(r)
    else if (!props.silent) toast.success("Registro excluído.")
  }

  const acoes = (r: T, i: number) => (
    <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
      {props.rowActions?.(r, i, !!q)}
      <Button variant="ghost" size="icon-sm" aria-label="Alterar" title="Alterar" onClick={() => abrir(r, false)}>
        <Pencil />
      </Button>
      <ConfirmDelete
        what={props.deleteWhat ? props.deleteWhat(r) : "este registro"}
        onConfirm={() => {
          excluir(r)
        }}
      />
    </div>
  )
  const valorDe = (r: T, c: ColunaCrud<T>) => (c.render ? c.render(r) : defaultCell(r, c))

  // Phones: the main column is the title, amounts go to the right, the rest becomes "label: value".
  const principal = visiveis.find((c) => c.className?.includes("font-semibold")) ?? visiveis[0]
  const dinheiro = visiveis.find((c) => c.type === "money" && c !== principal)
  const outras = visiveis.filter((c) => c !== principal && c !== dinheiro && !c.hideOnMobile)

  let ultimoGrupo: string | undefined
  const itens: React.ReactNode[] = []
  const linhas: React.ReactNode[] = []
  for (const { r, i } of lista) {
    if (groupBy) {
      const g = groupBy(r)
      if (g !== ultimoGrupo) {
        ultimoGrupo = g
        linhas.push(
          <TableRow key={"g:" + g} className="bg-muted/60 hover:bg-muted/60">
            <TableCell colSpan={visiveis.length + 1} className="py-1.5 text-sm font-semibold text-label">
              {g || "Sem grupo"}
            </TableCell>
          </TableRow>,
        )
        itens.push(
          <li key={"g:" + g} className="bg-muted/60 px-4 py-1.5 text-sm font-semibold text-label">
            {g || "Sem grupo"}
          </li>,
        )
      }
    }
    itens.push(
      <ItemMovel
        key={r.id}
        titulo={valorDe(r, principal)}
        detalhe={outras.map((c) => {
          const v = valorDe(r, c)
          return v == null || v === "" ? null : (
            <span key={c.key} className="block">
              {c.label}: {v}
            </span>
          )
        })}
        valor={dinheiro && valorDe(r, dinheiro)}
        acoes={acoes(r, i)}
        onAbrir={() => abrir(r, false)}
      />,
    )
    linhas.push(
      <TableRow key={r.id} className="cursor-pointer" onClick={() => abrir(r, false)}>
        {visiveis.map((c) => (
          <TableCell
            key={c.key}
            className={cn(
              "whitespace-normal",
              c.hideOnMobile && "hidden sm:table-cell",
              (c.type === "money" || c.type === "number") && "text-right tabular-nums",
              c.type === "checkbox" && "text-center",
              c.className,
            )}
          >
            {c.render ? c.render(r) : defaultCell(r, c)}
          </TableCell>
        ))}
        <TableCell className="text-right">
          {acoes(r, i)}
        </TableCell>
      </TableRow>,
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={props.searchPlaceholder ?? "Buscar…"}
            className="pl-8"
            aria-label="Buscar"
          />
        </div>
        <div className="flex flex-1 flex-wrap justify-end gap-2">
          {props.toolbar}
          <Button size="sm" onClick={() => abrir(props.novo(), true)}>
            <Plus /> Novo
          </Button>
        </div>
      </div>

      <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
        {lista.length === 0 ? (
          <EmptyState text={q ? "Nenhum registro encontrado." : (props.emptyText ?? "Nenhum registro cadastrado.")}>
            {!q && props.emptyExtra}
          </EmptyState>
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    {visiveis.map((c) => (
                      <TableHead
                        key={c.key}
                        className={cn(
                          c.hideOnMobile && "hidden sm:table-cell",
                          (c.type === "money" || c.type === "number") && "text-right",
                          c.type === "checkbox" && "text-center",
                        )}
                      >
                        {c.label}
                      </TableHead>
                    ))}
                    <TableHead className="w-24 text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>{linhas}</TableBody>
              </Table>
            </div>
            <ListaMovel ate="md">{itens}</ListaMovel>
          </>
        )}
      </div>

      <CrudDialog
        key={edit ? edit.row.id + String(edit.isNew) : "fechado"}
        estado={edit}
        props={props}
        item={item}
        onClose={() => setEdit(null)}
      />
    </div>
  )
}

function CrudDialog<T extends { id: string }>({
  estado,
  props,
  item,
  onClose,
}: {
  estado: { row: T; isNew: boolean } | null
  props: CrudTabelaProps<T>
  item: string
  onClose: () => void
}) {
  const campos = props.columns.filter((c) => !c.hideInForm)
  const [row, setRow] = React.useState<T | null>(estado?.row ?? null)
  const [textos, setTextos] = React.useState<Record<string, string>>(() => {
    const t: Record<string, string> = {}
    if (estado) for (const c of campos) if (c.type === "number" || c.type === "money") t[c.key] = toText(get(estado.row, c.key), c.type)
    return t
  })
  const [erro, setErro] = React.useState("")
  const idBase = React.useId()

  if (!estado || !row) return null

  const setCampo = (key: string, v: unknown) => setRow((r) => (r ? ({ ...r, [key]: v } as T) : r))

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    const out = { ...row } as Record<string, unknown>
    for (const c of campos) {
      const type = c.type ?? "text"
      if (type === "number" || type === "money") {
        const t = (textos[c.key] ?? "").trim()
        out[c.key] = t === "" ? undefined : type === "money" ? parseMoney(t) : Number(t.replace(",", "."))
        if (t !== "" && Number.isNaN(out[c.key] as number)) return setErro(`"${c.label}" deve ser um número.`)
      } else if (type === "text" || type === "textarea" || type === "time" || type === "select") {
        const v = out[c.key]
        out[c.key] = typeof v === "string" ? v.trim() || undefined : v
      }
      if (c.required && (out[c.key] == null || out[c.key] === "")) return setErro(`Preencha o campo "${c.label}".`)
    }
    const final = out as T
    const invalido = props.validate?.(final)
    if (invalido) return setErro(invalido)
    const r = props.onSave(final, estado.isNew)
    if (typeof r === "string" && r) return setErro(r)
    if (!props.silent) toast.success(estado.isNew ? "Registro incluído." : "Registro alterado.")
    onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cn("sm:max-w-lg", props.dialogClassName)}>
        <form onSubmit={salvar} className="grid min-w-0 gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>
              {estado.isNew ? "Incluir" : "Alterar"} {item}
            </DialogTitle>
            <DialogDescription className="text-sm">Campos marcados com * são obrigatórios.</DialogDescription>
          </DialogHeader>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            {campos.map((c, idx) => {
              const type = c.type ?? "text"
              const id = `${idBase}-${c.key}`
              const label = c.label + (c.required ? " *" : "")
              const v = get(row, c.key)
              const full = c.full || type === "textarea"
              if (type === "checkbox") {
                return (
                  <Label key={c.key} className={cn("flex items-center gap-2 text-sm font-normal", full && "sm:col-span-2")}>
                    <Checkbox checked={!!v} onCheckedChange={(ch) => setCampo(c.key, !!ch)} />
                    {c.label}
                  </Label>
                )
              }
              let control: React.ReactNode
              if (type === "select") {
                const opts: Option[] = [...(c.options ?? [])]
                if (typeof v === "string" && v && !opts.some((o) => o.value === v)) opts.unshift({ value: v, label: v })
                if (c.optional) opts.unshift({ value: NENHUM, label: "— Nenhum —" })
                control = (
                  <SimpleSelect
                    id={id}
                    value={typeof v === "string" ? v : ""}
                    onChange={(nv) => setCampo(c.key, nv === NENHUM ? "" : nv)}
                    options={opts}
                    placeholder={c.placeholder}
                   
                  />
                )
              } else if (type === "textarea") {
                control = (
                  <Textarea
                    id={id}
                    rows={3}
                    value={typeof v === "string" ? v : ""}
                    onChange={(e) => setCampo(c.key, e.target.value)}
                    placeholder={c.placeholder}
                    maxLength={c.maxLength}
                    className="text-sm"
                  />
                )
              } else if (type === "number" || type === "money") {
                control = (
                  <Input
                    id={id}
                    inputMode="decimal"
                    value={textos[c.key] ?? ""}
                    onChange={(e) => setTextos((t) => ({ ...t, [c.key]: e.target.value }))}
                    placeholder={c.placeholder ?? (type === "money" ? "0,00" : undefined)}
                   
                  />
                )
              } else {
                const listId = c.suggestions?.length ? id + "-list" : undefined
                control = (
                  <>
                    <Input
                      id={id}
                      type={type === "time" ? "time" : "text"}
                      list={listId}
                      value={typeof v === "string" ? v : v == null ? "" : String(v)}
                      onChange={(e) => setCampo(c.key, e.target.value)}
                      placeholder={c.placeholder}
                      maxLength={c.maxLength}
                      autoFocus={idx === 0}
                     
                    />
                    {listId && (
                      <datalist id={listId}>
                        {c.suggestions!.map((s) => (
                          <option key={s} value={s} />
                        ))}
                      </datalist>
                    )}
                  </>
                )
              }
              return (
                <Field key={c.key} label={label} htmlFor={id} className={cn("min-w-0", full && "sm:col-span-2")}>
                  {control}
                </Field>
              )
            })}
          </div>
          {props.extraForm?.(row, (fn) => setRow((r) => (r ? fn(r) : r)))}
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

/** Up/down buttons for lists ordered by an `ordem` field. */
export function BotoesOrdem({
  index,
  total,
  onMove,
  disabled,
}: {
  index: number
  total: number
  onMove: (delta: -1 | 1) => void
  disabled?: boolean
}) {
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Mover para cima"
        title={disabled ? "Limpe a busca para reordenar" : "Mover para cima"}
        disabled={disabled || index === 0}
        onClick={() => onMove(-1)}
      >
        <ArrowUp />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Mover para baixo"
        title={disabled ? "Limpe a busca para reordenar" : "Mover para baixo"}
        disabled={disabled || index >= total - 1}
        onClick={() => onMove(1)}
      >
        <ArrowDown />
      </Button>
    </>
  )
}

type ColOrdenavel = "perguntasAnamnese" | "camposLivres"

/**
 * Moves the item at `index` of the (already sorted) list up or down and renumbers
 * `ordem` as 1..n, saving only the items whose number changed.
 */
export function moverOrdem<C extends ColOrdenavel>(col: C, sorted: ItemOf<C>[], index: number, delta: -1 | 1) {
  const j = index + delta
  if (j < 0 || j >= sorted.length) return
  const lista = [...sorted]
  ;[lista[index], lista[j]] = [lista[j], lista[index]]
  lista.forEach((it, i) => {
    const x = it as { ordem: number }
    if (x.ordem !== i + 1) upsert(col, { ...x, ordem: i + 1 } as unknown as ItemOf<C>)
  })
}

/** Next `ordem` value for a list. */
export function proximaOrdem(lista: { ordem: number }[]): number {
  return lista.reduce((m, x) => Math.max(m, x.ordem || 0), 0) + 1
}
