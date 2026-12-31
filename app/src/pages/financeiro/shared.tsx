import * as React from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, SimpleSelect, StatusPill } from "@/components/common"
import { todayISO, toISODate } from "@/lib/db"
import { dateBR, money, parseISO } from "@/lib/format"
import { cn } from "@/lib/utils"

export const FORMAS_PAGAMENTO = [
  "Dinheiro",
  "Pix",
  "Cartão de débito",
  "Cartão de crédito",
  "Boleto",
  "Transferência",
  "Cheque",
]

export const CATEGORIAS_PAGAR = [
  "Aluguel",
  "Materiais",
  "Laboratório",
  "Salários",
  "Impostos",
  "Marketing",
  "Equipamentos",
  "Serviços",
  "Outros",
]

export type StatusConta = "paga" | "vencida" | "aberta"

export function statusConta(c: { pagoEm?: string; vencimento: string }, hoje = todayISO()): StatusConta {
  if (c.pagoEm) return "paga"
  return c.vencimento < hoje ? "vencida" : "aberta"
}

export function StatusContaPill({ status, pagaLabel }: { status: StatusConta; pagaLabel: string }) {
  if (status === "paga") return <StatusPill tone="ok">{pagaLabel}</StatusPill>
  if (status === "vencida") return <StatusPill tone="bad">Vencida</StatusPill>
  return <StatusPill tone="info">Em aberto</StatusPill>
}

/** Adds n months to an ISO date keeping the day (clamped to the month's last day). */
export function addMonthsISO(iso: string, n: number): string {
  const d = parseISO(iso)
  const day = d.getDate()
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(day, last))
  return toISODate(target)
}

/** First/last day of the current month shifted by `offset` months. */
export function monthRange(offset = 0, base = new Date()): { from: string; to: string } {
  const first = new Date(base.getFullYear(), base.getMonth() + offset, 1)
  const last = new Date(base.getFullYear(), base.getMonth() + offset + 1, 0)
  return { from: toISODate(first), to: toISODate(last) }
}

/** Splits a total into n parts in cents; the last part absorbs rounding. */
export function splitValor(total: number, n: number): number[] {
  const cents = Math.round(total * 100)
  const base = Math.floor(cents / n)
  const parts = Array.from({ length: n }, () => base)
  parts[n - 1] = cents - base * (n - 1)
  return parts.map((c) => c / 100)
}

/** 1234.5 -> "1234,50" for editing in a text input. */
export function moneyInput(v: number | undefined): string {
  return v ? v.toFixed(2).replace(".", ",") : ""
}

export function inRange(iso: string | undefined, from: string, to: string): boolean {
  if (!iso) return false
  if (from && iso < from) return false
  if (to && iso > to) return false
  return true
}

export function sum<T>(list: T[], f: (x: T) => number): number {
  return list.reduce((s, x) => s + f(x), 0)
}

/** Vencimento period filter with quick buttons. Empty from/to means "no limit". */
export function PeriodoFilter({
  from,
  to,
  onChange,
  label = "Vencimento",
}: {
  from: string
  to: string
  onChange: (from: string, to: string) => void
  label?: string
}) {
  const esteMes = monthRange(0)
  const proxMes = monthRange(1)
  const active = (r: { from: string; to: string }) => from === r.from && to === r.to
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label={`${label} de`} htmlFor="per-from" className="w-[150px]">
        <Input id="per-from" type="date" value={from} onChange={(e) => onChange(e.target.value, to)} className="h-8 text-[12px]" />
      </Field>
      <Field label="até" htmlFor="per-to" className="w-[150px]">
        <Input id="per-to" type="date" value={to} onChange={(e) => onChange(from, e.target.value)} className="h-8 text-[12px]" />
      </Field>
      <div className="flex flex-wrap gap-1">
        <Button size="sm" variant={active(esteMes) ? "secondary" : "outline"} onClick={() => onChange(esteMes.from, esteMes.to)}>
          Este mês
        </Button>
        <Button size="sm" variant={active(proxMes) ? "secondary" : "outline"} onClick={() => onChange(proxMes.from, proxMes.to)}>
          Próximo mês
        </Button>
        <Button size="sm" variant={!from && !to ? "secondary" : "outline"} onClick={() => onChange("", "")}>
          Tudo
        </Button>
      </div>
    </div>
  )
}

/** "Receber"/"Pagar" dialog: payment date + method. */
export function BaixaDialog({
  item,
  titulo,
  dataLabel,
  onConfirm,
  onClose,
}: {
  item: { descricao: string; valor: number; vencimento: string; quem?: string } | null
  titulo: string
  dataLabel: string
  onConfirm: (data: string, forma: string) => void
  onClose: () => void
}) {
  const [data, setData] = React.useState(todayISO())
  const [forma, setForma] = React.useState("Pix")
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (item) {
      setData(todayISO())
      setErro("")
    }
  }, [item])

  const confirmar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!data) return setErro("Informe a data.")
    if (!forma) return setErro("Selecione a forma de pagamento.")
    onConfirm(data, forma)
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={confirmar} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{titulo}</DialogTitle>
            {item && (
              <DialogDescription>
                {item.quem ? <b className="text-foreground">{item.quem}</b> : null}
                {item.quem ? " — " : ""}
                {item.descricao}
                <br />
                Valor: <b className="text-foreground">{money(item.valor)}</b> · vencimento {dateBR(item.vencimento)}
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={dataLabel} htmlFor="baixa-data">
              <Input id="baixa-data" type="date" value={data} onChange={(e) => setData(e.target.value)} className="h-8 text-[13px]" />
            </Field>
            <Field label="Forma de pagamento" htmlFor="baixa-forma">
              <SimpleSelect id="baixa-forma" value={forma} onChange={setForma} options={FORMAS_PAGAMENTO.map((f) => ({ value: f, label: f }))} />
            </Field>
          </div>
          {erro && <p className="text-[12px] text-destructive">{erro}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
            <Button type="submit">Confirmar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Installment option shown on create: checkbox-like toggle + count + preview. */
export function ParcelasPreview({ total, n, vencimento }: { total: number; n: number; vencimento: string }) {
  if (n < 2 || total <= 0) return null
  const partes = splitValor(total, n)
  const ultimo = vencimento ? addMonthsISO(vencimento, n - 1) : ""
  const iguais = partes.every((p) => p === partes[0])
  return (
    <p className={cn("text-[12px] text-muted-foreground")}>
      {iguais ? `${n}× de ${money(partes[0])}` : `${n - 1}× de ${money(partes[0])} + 1× de ${money(partes[n - 1])}`}
      {ultimo && ` · última parcela em ${dateBR(ultimo)}`}
    </p>
  )
}

// ---------------------------------------------------------------------------
// Valor por extenso (pt-BR), used on receipts.

const UNID = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"]
const DEZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"]
const CEM = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"]

function ate999(n: number): string {
  if (n === 100) return "cem"
  const parts: string[] = []
  const c = Math.floor(n / 100)
  const r = n % 100
  if (c) parts.push(CEM[c])
  if (r > 0 && r < 20) parts.push(UNID[r])
  else if (r >= 20) {
    const t = Math.floor(r / 10)
    const u = r % 10
    parts.push(u ? `${DEZ[t]} e ${UNID[u]}` : DEZ[t])
  }
  return parts.join(" e ")
}

function inteiroExtenso(n: number): string {
  if (n === 0) return "zero"
  const mi = Math.floor(n / 1_000_000)
  const mil = Math.floor((n % 1_000_000) / 1000)
  const un = n % 1000
  const groups: { txt: string; val: number }[] = []
  if (mi) groups.push({ txt: ate999(mi) + (mi === 1 ? " milhão" : " milhões"), val: mi })
  if (mil) groups.push({ txt: mil === 1 ? "mil" : ate999(mil) + " mil", val: mil })
  if (un) groups.push({ txt: ate999(un), val: un })
  if (groups.length === 1) return groups[0].txt
  const last = groups.pop()!
  const conj = last.val < 100 || last.val % 100 === 0 ? " e " : " "
  return groups.map((g) => g.txt).join(" ") + conj + last.txt
}

export function valorExtenso(valor: number): string {
  const cents = Math.round(Math.abs(valor) * 100)
  const reais = Math.floor(cents / 100)
  const cent = cents % 100
  const parts: string[] = []
  if (reais) {
    const semResto = reais >= 1_000_000 && reais % 1_000_000 === 0
    parts.push(`${inteiroExtenso(reais)}${semResto ? " de" : ""} ${reais === 1 ? "real" : "reais"}`)
  }
  if (cent) parts.push(`${inteiroExtenso(cent)} ${cent === 1 ? "centavo" : "centavos"}`)
  return parts.length ? parts.join(" e ") : "zero reais"
}
