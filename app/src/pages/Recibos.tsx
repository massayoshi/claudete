import * as React from "react"
import { nomeBusca } from "@/pages/paciente/util"
import { toast } from "sonner"
import { FileCheck2, Pencil, Plus, Printer, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  ConfirmDelete,
  EmptyState,
  Field,
  PacienteSelect,
  ItemMovel, ListaMovel, PageHeader,
  PrestadorSelect,
  escapeHTML,
  printHTML,
} from "@/components/common"
import { getDB, remove, todayISO, uid, upsert, useDB, type DB, type Recibo } from "@/lib/db"
import { dateBR, longDateBR, matches, money, parseMoney } from "@/lib/format"
import { navigate, useQuery } from "@/lib/router"
import { valorPorExtenso } from "@/lib/extenso"
import { PeriodoFilter, inRange, moneyInput, monthRange, sum } from "@/pages/financeiro/shared"

function proximoNumero(db: DB): number {
  return db.recibos.reduce((m, r) => Math.max(m, Number(r.numero) || 0), 0) + 1
}

function novo(db: DB): Recibo {
  return { id: uid(), numero: proximoNumero(db), emissao: todayISO(), valor: 0, referente: "" }
}

/** New receipt pre-filled from a (paid) receivable. */
function deContaReceber(db: DB, id: string): Recibo | null {
  const c = db.receber.find((x) => x.id === id)
  if (!c) return null
  const item = db.fichaItens.find((i) => i.contaReceberId === c.id && i.prestadorId)
  return {
    ...novo(db),
    emissao: c.pagoEm || todayISO(),
    pacienteId: c.pacienteId,
    prestadorId: item?.prestadorId,
    valor: c.valor,
    referente: c.descricao,
    contaReceberId: c.id,
  }
}

function imprimirRecibo(db: DB, r: Recibo) {
  const conta = db.conta
  const pac = r.pacienteId ? db.pacientes.find((p) => p.id === r.pacienteId) : undefined
  const pagador = r.responsavel?.trim() || pac?.nome || ""
  const cpf = r.responsavel?.trim() ? r.cpfResponsavel : r.cpfResponsavel || pac?.cpf
  const prest = r.prestadorId ? db.prestadores.find((p) => p.id === r.prestadorId) : undefined
  const contaRec = r.contaReceberId ? db.receber.find((c) => c.id === r.contaReceberId) : undefined
  const cidade = conta.cidade ? `${escapeHTML(conta.cidade)}, ` : ""
  const html = `
<div style="max-width:660px;margin:0 auto;border:1px solid #999;padding:28px">
  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:1px solid #ccc;padding-bottom:10px;margin-bottom:18px">
    <div><b style="font-size:16px">${escapeHTML(conta.nomeClinica || "")}</b>
    ${conta.documento ? `<br><span>CPF/CNPJ: ${escapeHTML(conta.documento)}</span>` : ""}
    ${conta.endereco ? `<br><span>${escapeHTML(conta.endereco)}</span>` : ""}
    ${conta.telefone ? `<br><span>${escapeHTML(conta.telefone)}</span>` : ""}</div>
    <div style="text-align:right;white-space:nowrap"><b style="font-size:20px">RECIBO</b><br>
    <span>Nº ${r.numero}</span><br>
    <b style="font-size:16px">${money(r.valor)}</b></div>
  </div>
  <p style="font-size:14px;line-height:1.8">
    Recebemos${pagador ? ` de <b>${escapeHTML(pagador)}</b>` : ""}${cpf ? `, CPF ${escapeHTML(cpf)},` : ""}
    a importância de <b>${money(r.valor)}</b> (${escapeHTML(valorPorExtenso(r.valor))}),
    referente a <b>${escapeHTML(r.referente)}</b>${r.responsavel?.trim() && pac ? `, em favor do(a) paciente <b>${escapeHTML(pac.nome)}</b>` : ""}${
      prest ? `, atendimento realizado por <b>${escapeHTML(prest.nome)}</b>${prest.cro ? ` (CRO ${escapeHTML(prest.cro)})` : ""}` : ""
    }${contaRec?.formaPagamento ? `, pago por meio de ${escapeHTML(contaRec.formaPagamento)}` : ""}.
  </p>
  <p style="font-size:14px;line-height:1.8">Para clareza, firmamos o presente recibo, dando plena e geral quitação do valor acima.</p>
  <p style="font-size:14px;margin-top:24px">${cidade}${escapeHTML(longDateBR(r.emissao || todayISO()))}</p>
  <div style="margin-top:60px;text-align:center">
    <div style="border-top:1px solid #000;width:340px;max-width:100%;margin:0 auto;padding-top:4px">
      ${escapeHTML(conta.nomeClinica || "")}${conta.documento ? `<br><span style="font-size:12px">${escapeHTML(conta.documento)}</span>` : ""}
    </div>
  </div>
</div>`
  printHTML(`Recibo nº ${r.numero}`, html)
}

export default function Recibos() {
  const db = useDB()
  const query = useQuery()
  const receberId = query.get("receber")
  const mes = monthRange(0)
  const [from, setFrom] = React.useState(mes.from)
  const [to, setTo] = React.useState(mes.to)
  const [q, setQ] = React.useState("")
  const [edit, setEdit] = React.useState<Recibo | null>(null)

  // Opened from Contas a receber ("Emitir recibo"): pre-fill a new receipt once, then clear the URL.
  React.useEffect(() => {
    if (!receberId) return
    const d = getDB()
    const existente = d.recibos.find((r) => r.contaReceberId === receberId)
    if (existente) {
      toast.info(`Esta conta já tem o recibo nº ${existente.numero}.`)
      setEdit({ ...existente })
    } else {
      const r = deContaReceber(d, receberId)
      if (r) setEdit(r)
      else toast.error("Conta a receber não encontrada.")
    }
    navigate("/app/recibos")
  }, [receberId])

  const pacNome = (id?: string) => (id ? db.pacientes.find((p) => p.id === id)?.nome ?? "Paciente removido" : "")
  const pacCpf = (id?: string) => (id ? db.pacientes.find((p) => p.id === id)?.cpf ?? "" : "")
  const prestNome = (id?: string) => {
    if (!id) return ""
    const p = db.prestadores.find((x) => x.id === id)
    return p ? p.apelido || p.nome : "—"
  }

  const lista = db.recibos
    .filter((r) => inRange(r.emissao, from, to))
    .filter(
      (r) =>
        !q ||
        String(r.numero) === q.trim() ||
        matches(nomeBusca(db.pacientes.find((p) => p.id === r.pacienteId)), q) ||
        matches(r.responsavel, q) ||
        matches(r.cpfResponsavel, q) ||
        matches(r.referente, q) ||
        matches(prestNome(r.prestadorId), q),
    )
    .sort((a, b) => b.numero - a.numero)

  const total = sum(lista, (r) => r.valor)

  const acoes = (r: Recibo) => (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="icon-sm" title="Imprimir" aria-label="Imprimir" onClick={() => imprimirRecibo(db, r)}>
        <Printer />
      </Button>
      <Button variant="ghost" size="icon-sm" title="Editar" aria-label="Editar" onClick={() => setEdit({ ...r })}>
        <Pencil />
      </Button>
      <ConfirmDelete
        what={`o recibo nº ${r.numero}`}
        onConfirm={() => {
          remove("recibos", r.id)
          toast.success("Recibo excluído.")
        }}
      />
    </div>
  )

  return (
    <div className="min-w-0">
      <PageHeader title="Gerenciar recibos" subtitle={`${db.recibos.length} recibo(s) emitido(s)`} icon={<FileCheck2 />}>
        <Button onClick={() => setEdit(novo(db))}>
          <Plus /> Novo recibo
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-end gap-3">
          <PeriodoFilter
            label="Emissão"
            from={from}
            to={to}
            onChange={(f, t) => {
              setFrom(f)
              setTo(t)
            }}
          />
          <Field label="Busca" htmlFor="rc-q" className="w-full sm:w-64">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="rc-q"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Número, paciente, responsável…"
                className="pl-8"
              />
            </div>
          </Field>
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text="Nenhum recibo encontrado com os filtros atuais.">
              <Button size="sm" variant="outline" onClick={() => setEdit(novo(db))}>
                <Plus /> Emitir recibo
              </Button>
            </EmptyState>
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Número</TableHead>
                      <TableHead>Emissão</TableHead>
                      <TableHead>Paciente</TableHead>
                      <TableHead>Responsável / CPF</TableHead>
                      <TableHead>Prestador</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead className="w-28 text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.map((r) => {
                      const cpf = r.cpfResponsavel || (!r.responsavel ? pacCpf(r.pacienteId) : "")
                      return (
                        <TableRow key={r.id}>
                          <TableCell className="font-semibold">{r.numero}</TableCell>
                          <TableCell className="whitespace-nowrap">{dateBR(r.emissao)}</TableCell>
                          <TableCell className="min-w-[160px] whitespace-normal wrap-anywhere" title={r.referente}>
                            {r.pacienteId ? (
                              <a className="text-link hover:underline" href={"#/app/pacientes/" + r.pacienteId}>
                                {pacNome(r.pacienteId)}
                              </a>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="max-w-[200px] text-sm">
                            <span className="block whitespace-normal wrap-anywhere">{r.responsavel || <span className="text-muted-foreground">O próprio paciente</span>}</span>
                            {cpf && <span className="block text-xs text-muted-foreground">{cpf}</span>}
                          </TableCell>
                          <TableCell>{prestNome(r.prestadorId) || <span className="text-muted-foreground">—</span>}</TableCell>
                          <TableCell className="text-right font-semibold whitespace-nowrap">{money(r.valor)}</TableCell>
                          <TableCell className="text-right">
                            {acoes(r)}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="text-sm">
                      <TableCell colSpan={5}>{lista.length} recibo(s)</TableCell>
                      <TableCell className="text-right font-semibold whitespace-nowrap">{money(total)}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
              <ListaMovel
                rodape={
                  <span className="flex justify-between font-semibold">
                    {lista.length} recibo(s) <span>{money(total)}</span>
                  </span>
                }
              >
                {lista.map((r) => (
                  <ItemMovel
                    key={r.id}
                    titulo={(r.pacienteId && pacNome(r.pacienteId)) || r.responsavel || `Recibo nº ${r.numero}`}
                    detalhe={
                      <>
                        Nº {r.numero} · {dateBR(r.emissao)}
                        <span className="block">
                          {[r.pacienteId && r.responsavel && `Resp.: ${r.responsavel}`, prestNome(r.prestadorId)].filter(Boolean).join(" · ")}
                        </span>
                      </>
                    }
                    valor={money(r.valor)}
                    acoes={acoes(r)}
                  />
                ))}
              </ListaMovel>
            </>
          )}
        </div>
      </div>

      <ReciboDialog item={edit} onClose={() => setEdit(null)} />
    </div>
  )
}

function ReciboDialog({ item, onClose }: { item: Recibo | null; onClose: () => void }) {
  const db = useDB()
  const [f, setF] = React.useState<Recibo>(item ?? novo(db))
  const [valor, setValor] = React.useState("")
  const [numero, setNumero] = React.useState("")
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (item) {
      setF(item)
      setValor(moneyInput(item.valor))
      setNumero(String(item.numero))
      setErro("")
    }
  }, [item])

  const isNovo = !!item && !db.recibos.some((x) => x.id === item.id)
  const set = <K extends keyof Recibo>(k: K, v: Recibo[K]) => setF((s) => ({ ...s, [k]: v }))
  const conta = f.contaReceberId ? db.receber.find((c) => c.id === f.contaReceberId) : undefined
  const v = parseMoney(valor)

  const salvar = (imprimir: boolean) => {
    const referente = f.referente.trim()
    const n = Math.floor(Number(numero))
    if (!(n > 0)) return setErro("Informe um número válido.")
    if (db.recibos.some((r) => r.numero === n && r.id !== f.id)) return setErro(`Já existe um recibo com o número ${n}.`)
    if (!f.emissao) return setErro("Informe a data de emissão.")
    if (!f.pacienteId && !f.responsavel?.trim()) return setErro("Informe o paciente ou o responsável pelo pagamento.")
    if (!(v > 0)) return setErro("Informe um valor maior que zero.")
    if (!referente) return setErro("Informe a que se refere o pagamento.")
    const r: Recibo = {
      ...f,
      numero: n,
      valor: v,
      referente,
      pacienteId: f.pacienteId || undefined,
      prestadorId: f.prestadorId || undefined,
      responsavel: f.responsavel?.trim() || undefined,
      cpfResponsavel: f.cpfResponsavel?.trim() || undefined,
    }
    upsert("recibos", r)
    toast.success(isNovo ? `Recibo nº ${n} emitido.` : "Recibo atualizado.")
    if (imprimir) imprimirRecibo(getDB(), r)
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            salvar(false)
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>{isNovo ? "Novo recibo" : `Recibo nº ${f.numero}`}</DialogTitle>
            {conta && (
              <DialogDescription>
                Vinculado à conta a receber “{conta.descricao}” de {money(conta.valor)}
                {conta.pagoEm ? `, recebida em ${dateBR(conta.pagoEm)}` : " (ainda não recebida)"}.
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Número *" htmlFor="rcd-num">
              <Input id="rcd-num" type="number" min={1} value={numero} onChange={(e) => setNumero(e.target.value)} />
            </Field>
            <Field label="Emissão *" htmlFor="rcd-em">
              <Input id="rcd-em" type="date" value={f.emissao} onChange={(e) => set("emissao", e.target.value)} />
            </Field>
            <Field label="Paciente" htmlFor="rcd-pac" className="sm:col-span-2">
              <div className="flex gap-2">
                <PacienteSelect id="rcd-pac" value={f.pacienteId ?? ""} onChange={(x) => set("pacienteId", x || undefined)} />
                {f.pacienteId && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => set("pacienteId", undefined)}>
                    Limpar
                  </Button>
                )}
              </div>
            </Field>
            <Field label="Responsável (se não for o paciente)" htmlFor="rcd-resp">
              <Input id="rcd-resp" value={f.responsavel ?? ""} onChange={(e) => set("responsavel", e.target.value)} />
            </Field>
            <Field label="CPF do responsável" htmlFor="rcd-cpf">
              <Input id="rcd-cpf" value={f.cpfResponsavel ?? ""} onChange={(e) => set("cpfResponsavel", e.target.value)} placeholder="000.000.000-00" />
            </Field>
            <Field label="Prestador" htmlFor="rcd-prest">
              <div className="flex gap-2">
                <PrestadorSelect id="rcd-prest" value={f.prestadorId ?? ""} onChange={(x) => set("prestadorId", x || undefined)} />
                {f.prestadorId && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => set("prestadorId", undefined)}>
                    Limpar
                  </Button>
                )}
              </div>
            </Field>
            <Field label="Valor (R$) *" htmlFor="rcd-valor">
              <Input id="rcd-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
            </Field>
            {v > 0 && <p className="text-sm text-muted-foreground sm:col-span-2">({valorPorExtenso(v)})</p>}
            <Field label="Referente a *" htmlFor="rcd-ref" className="sm:col-span-2">
              <Textarea id="rcd-ref" value={f.referente} onChange={(e) => set("referente", e.target.value)} rows={2} placeholder="Ex.: tratamento odontológico" className="text-sm" />
            </Field>
          </div>
          {erro && <p className="text-sm text-destructive">{erro}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
            <Button type="button" variant="outline" onClick={() => salvar(true)}>
              <Printer /> Salvar e imprimir
            </Button>
            <Button type="submit">Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
