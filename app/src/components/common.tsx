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

/** Title bar of every screen: title, optional subtitle and action buttons on the right. */
export function PageHeader({
  title,
  subtitle,
  icon,
  children,
}: {
  title: string
  subtitle?: React.ReactNode
  icon?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-background px-4 py-3">
      <div className="flex min-w-0 items-center gap-2">
        {icon && <span className="text-primary [&_svg]:size-5">{icon}</span>}
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-bold text-foreground">{title}</h1>
          {subtitle && <p className="text-[12px] text-muted-foreground">{subtitle}</p>}
        </div>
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
    <div className={cn("flex flex-col gap-1", className)}>
      <Label htmlFor={htmlFor} className="text-[12px] font-bold text-label">
        {label}
      </Label>
      {children}
    </div>
  )
}

export function EmptyState({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-muted-foreground">
      <Inbox className="size-8 opacity-50" />
      <p className="text-[13px]">{text}</p>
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
      <SelectTrigger id={id} className={cn("h-8 w-full bg-background text-[12px]", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="text-[12px]">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Patient picker over the local patient list (active patients, by name). */
export function PacienteSelect(props: { value: string; onChange: (v: string) => void; id?: string; className?: string }) {
  const db = useDB()
  const options = db.pacientes
    .filter((p) => p.ativo || p.id === props.value)
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .map((p) => ({ value: p.id, label: p.nome }))
  return <SimpleSelect {...props} options={options} placeholder="Selecione o paciente" />
}

/** Provider (dentist) picker. */
export function PrestadorSelect(props: { value: string; onChange: (v: string) => void; id?: string; className?: string; allLabel?: string }) {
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
      <Dialog open={open} onOpenChange={setOpen}>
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
                setOpen(false)
              }}
            >
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Coloured status pill. */
export function StatusPill({ tone, children }: { tone: "ok" | "warn" | "bad" | "info" | "muted"; children: React.ReactNode }) {
  const tones: Record<string, string> = {
    ok: "bg-success/15 text-success",
    warn: "bg-warning/15 text-[#9a6b00]",
    bad: "bg-destructive/15 text-destructive",
    info: "bg-primary/15 text-[#0d6e70]",
    muted: "bg-muted text-muted-foreground",
  }
  return <Badge className={cn("rounded-[3px] border-0 text-[11px] font-bold", tones[tone])}>{children}</Badge>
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
  const color = { info: "text-primary", ok: "text-success", bad: "text-destructive", warn: "text-warning" }[tone]
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="flex items-center gap-3 rounded-[3px] border bg-background p-4 text-left transition-colors enabled:hover:border-primary disabled:cursor-default"
    >
      {icon && <span className={cn("rounded-[3px] bg-muted p-2 [&_svg]:size-5", color)}>{icon}</span>}
      <span className="min-w-0">
        <span className="block text-[12px] text-muted-foreground">{label}</span>
        <span className={cn("block truncate text-[18px] font-bold", color)}>{value}</span>
      </span>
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
