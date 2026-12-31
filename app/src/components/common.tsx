import * as React from "react"
import { Inbox, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { useDB } from "@/lib/db"
import { cn } from "@/lib/utils"

export { PacienteSelect } from "@/components/PacienteSelect"

/** Title of every screen: title, optional subtitle and action buttons on the right. */
export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: React.ReactNode
  /** Kept so screens can name their icon; the side menu is what shows it. */
  icon?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-start justify-between md:items-end gap-x-6 gap-y-3 px-4 pt-6 pb-5 md:px-8 md:pt-8">
      {/* The title alone decides whether the buttons fit beside it; the subtitle wraps to what is left. */}
      <div className="min-w-0 grow">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-muted-foreground contain-inline-size">{subtitle}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

/** Labelled form field. */
export function Field({
  label,
  htmlFor,
  className,
  children,
}: {
  label: string
  htmlFor?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-sm font-medium text-label">
        {label}
      </Label>
      {children}
    </div>
  )
}

export function EmptyState({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-muted-foreground">
      <span className="mb-1 flex size-11 items-center justify-center rounded-full bg-muted">
        <Inbox className="size-5" />
      </span>
      <p className="max-w-sm px-4 text-sm">{text}</p>
      {children}
    </div>
  )
}

export type Option = { value: string; label: React.ReactNode }

/** shadcn Select with a plain value/onChange API. Empty string means "nothing selected". */
export function SimpleSelect({
  value,
  onChange,
  options,
  placeholder = "Selecione",
  className,
  id,
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  options: Option[]
  placeholder?: string
  className?: string
  id?: string
  disabled?: boolean
}) {
  const items = options.map((o) => ({ value: o.value, label: o.label }))
  return (
    <Select
      items={items}
      value={value || null}
      onValueChange={(v) => onChange((v as string | null) ?? "")}
      disabled={disabled}
    >
      <SelectTrigger id={id} className={cn("w-full contain-inline-size", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Provider (dentist) picker. */
export function PrestadorSelect(props: { value: string; onChange: (v: string) => void; id?: string; className?: string; allLabel?: string; disabled?: boolean }) {
  const db = useDB()
  const options: Option[] = db.prestadores
    .filter((p) => p.ativo || p.id === props.value)
    .map((p) => ({
      value: p.id,
      label: (
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-full" style={{ background: p.cor }} />
          {p.apelido || p.nome}
        </span>
      ),
    }))
  if (props.allLabel) options.unshift({ value: "todos", label: props.allLabel })
  return <SimpleSelect {...props} options={options} placeholder="Selecione o profissional" />
}

/** Phone and tablet version of a wide table: one block per record, with its actions always in view. */
export function ListaMovel({
  children,
  rodape,
  ate = "lg",
}: {
  children: React.ReactNode
  rodape?: React.ReactNode
  /** Breakpoint where the table takes over. */
  ate?: "md" | "lg"
}) {
  return (
    <div className={ate === "md" ? "md:hidden" : "lg:hidden"}>
      <ul className="divide-y">{children}</ul>
      {rodape && <div className="border-t bg-muted/50 px-4 py-3 text-sm">{rodape}</div>}
    </div>
  )
}

export function ItemMovel({
  titulo,
  detalhe,
  valor,
  status,
  inicio,
  acoes,
  onAbrir,
}: {
  titulo: React.ReactNode
  detalhe?: React.ReactNode
  valor?: React.ReactNode
  status?: React.ReactNode
  /** Goes before the title, e.g. a checkbox. */
  inicio?: React.ReactNode
  acoes?: React.ReactNode
  onAbrir?: () => void
}) {
  const texto = (
    <>
      <span className="block font-semibold wrap-anywhere text-foreground">{titulo}</span>
      <span className="block wrap-anywhere text-muted-foreground">{detalhe}</span>
    </>
  )
  return (
    <li className={cn("flex flex-col gap-1 px-4 pt-3 text-sm sm:flex-row sm:items-center sm:gap-4 sm:py-2", acoes ? "pb-1.5" : "pb-3")}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {inicio}
        {onAbrir ? (
          <button type="button" onClick={onAbrir} className="min-w-0 flex-1 text-left">
            {texto}
          </button>
        ) : (
          <div className="min-w-0 flex-1">{texto}</div>
        )}
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="font-semibold tabular-nums">{valor}</span>
          {status}
        </div>
      </div>
      {acoes && <div className="sm:min-w-52 sm:shrink-0 [&_a]:min-h-11 [&_button]:min-h-11 [&_button]:min-w-11">{acoes}</div>}
    </li>
  )
}

/** Delete button that asks for confirmation first. */
export function ConfirmDelete({
  onConfirm,
  what = "este registro",
  size = "icon-sm",
  label,
}: {
  onConfirm: () => void
  what?: string
  size?: "icon-sm" | "sm"
  label?: string
}) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button
        variant="ghost"
        size={size}
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        aria-label={label ?? "Excluir"}
        title={label ?? "Excluir"}
        onClick={(e) => {
          e.stopPropagation()
          setOpen(true)
        }}
      >
        <Trash2 />
        {size === "sm" && (label ?? "Excluir")}
      </Button>
      <ConfirmDeleteDialog open={open} onOpenChange={setOpen} what={what} onConfirm={onConfirm} />
    </>
  )
}

/** The confirmation on its own, for deletes that start from a menu. */
export function ConfirmDeleteDialog({
  open,
  onOpenChange,
  what,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  what: string
  onConfirm: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Confirmar exclusão</DialogTitle>
          <DialogDescription>Deseja realmente excluir {what}? Esta ação não pode ser desfeita.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline">Cancelar</Button>} />
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm()
              onOpenChange(false)
            }}
          >
            Excluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Coloured status pill. */
export function StatusPill({ tone, children }: { tone: "ok" | "warn" | "bad" | "info" | "muted"; children: React.ReactNode }) {
  const tones: Record<string, string> = {
    ok: "bg-success/10 text-success",
    warn: "bg-warning/10 text-warning",
    bad: "bg-destructive/10 text-destructive",
    info: "bg-accent text-accent-foreground",
    muted: "bg-muted text-muted-foreground",
  }
  return <Badge className={cn("h-6 rounded-full border-0 px-2.5 text-xs font-medium", tones[tone])}>{children}</Badge>
}

/** Health alert as a chip that wraps: an allergy must never be cut to fit the screen. */
export function AlertaSaude({ children }: { children: React.ReactNode }) {
  return (
    <span className="max-w-full rounded-xl bg-destructive/10 px-2.5 py-1 text-xs font-medium wrap-anywhere text-destructive">{children}</span>
  )
}

/** Summary tile for dashboards and finance screens. */
export function StatTile({
  label,
  value,
  icon,
  tone = "info",
  onClick,
}: {
  label: string
  value: React.ReactNode
  icon?: React.ReactNode
  tone?: "info" | "ok" | "bad" | "warn"
  onClick?: () => void
}) {
  // Numbers stay neutral; only something that needs attention is coloured.
  const chip = {
    info: "bg-accent text-accent-foreground",
    ok: "bg-success/10 text-success",
    bad: "bg-destructive/10 text-destructive",
    warn: "bg-warning/10 text-warning",
  }[tone]
  const body = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        {icon && <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4", chip)}>{icon}</span>}
      </span>
      <span className={cn("block text-xl font-semibold tracking-tight break-words lg:text-2xl tabular-nums", tone === "bad" ? "text-destructive" : "text-foreground")}>
        {value}
      </span>
    </>
  )
  const base = "flex min-w-0 flex-col justify-between gap-2 rounded-xl border bg-card p-4 text-left sm:p-5"
  if (!onClick) return <div className={base}>{body}</div>
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        base,
        "transition-[border-color,box-shadow,transform] outline-none hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/25 active:translate-y-0",
      )}
    >
      {body}
    </button>
  )
}

/** Opens the browser print dialog for a block of HTML in a clean window. */
export function printHTML(title: string, bodyHTML: string) {
  const w = window.open("", "_blank", "width=800,height=900")
  if (!w) {
    alert("A nova aba foi bloqueada pelo navegador. Por favor, permita os pop-ups e tente novamente.")
    return
  }
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:arial,sans-serif;font-size:13px;margin:40px;color:#000}pre{white-space:pre-wrap;font-family:inherit;font-size:14px;line-height:1.6}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:4px 6px;text-align:left}</style>
</head><body>${bodyHTML}<script>window.onload=function(){window.print()}</script></body></html>`)
  w.document.close()
}

export function escapeHTML(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}
