import * as React from "react"
import QRCode from "qrcode"
import { nomeSaudacao, nomeBusca } from "@/pages/paciente/util"
import { toast } from "sonner"
import {
  Ban,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Settings,
  Wallet,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  ConfirmDelete,
  EmptyState,
  Field,
  PacienteSelect,
  ItemMovel,
  ListaMovel,
  PageHeader,
  SimpleSelect,
  StatTile,
  StatusPill,
} from "@/components/common"
import { api, ApiError, backend } from "@/lib/api"
import {
  applyRemoteItem,
  isRemote,
  todayISO,
  updateDB,
  useDB,
  uuid,
  uid,
  type Cobranca,
  type ContaReceber,
  type DB,
  type MetodoCobranca,
} from "@/lib/db"
import { dateBR, matches, money, parseMoney } from "@/lib/format"
import { pixPayload } from "@/lib/pix"
import { navigate, useQuery } from "@/lib/router"
import { flushSync, refreshFromServer } from "@/lib/sync"
import { cn } from "@/lib/utils"

/* ------------------------------------------------------------- helpers */

export const METODOS: Record<MetodoCobranca, { label: string; curto: string; forma: string; gateway: boolean }> = {
  pix: { label: "Pix (QR code)", curto: "Pix", forma: "Pix", gateway: false },
  link: { label: "Link de pagamento (Pix, boleto ou cartão)", curto: "Link", forma: "Link de pagamento", gateway: true },
  boleto: { label: "Boleto", curto: "Boleto", forma: "Boleto", gateway: true },
  cartao: { label: "Cartão de crédito", curto: "Cartão", forma: "Cartão de crédito", gateway: true },
}

type Situacao = "pendente" | "vencida" | "paga" | "cancelada"

export function situacao(c: Cobranca, hoje = todayISO()): Situacao {
  if (c.status === "pago") return "paga"
  if (c.status === "cancelado") return "cancelada"
  return c.vencimento < hoje ? "vencida" : "pendente"
}

const SITUACAO: Record<Situacao, { label: string; tone: "ok" | "warn" | "bad" | "info" | "muted" }> = {
  pendente: { label: "Pendente", tone: "info" },
  vencida: { label: "Vencida", tone: "bad" },
  paga: { label: "Paga", tone: "ok" },
  cancelada: { label: "Cancelada", tone: "muted" },
}

function pixConfigurado(db: DB) {
  return !!(db.conta.pixChave && db.conta.pixNome && db.conta.pixCidade)
}

function gerarPix(db: DB, c: Pick<Cobranca, "id" | "valor" | "descricao">) {
  return pixPayload({
    chave: db.conta.pixChave!,
    nome: db.conta.pixNome!,
    cidade: db.conta.pixCidade!,
    valor: c.valor,
    txid: c.id.replace(/-/g, "").slice(0, 25),
  })
}

/** Public page for the patient (works when the app runs on the server). */
export function linkPublico(c: Cobranca) {
  return `${window.location.origin}${window.location.pathname}#/pagar/${c.id}`
}

/** Marks a charge as paid and settles its receivable. */
function marcarPago(c: Cobranca, data: string) {
  updateDB((db) => ({
    ...db,
    cobrancas: db.cobrancas.map((x) => (x.id === c.id ? { ...x, status: "pago" as const, pagoEm: data } : x)),
    receber: c.contaReceberId
      ? db.receber.map((r) =>
          r.id === c.contaReceberId && !r.pagoEm ? { ...r, pagoEm: data, formaPagamento: METODOS[c.metodo].forma } : r,
        )
      : db.receber,
  }))
}

async function chamarGateway(c: Cobranca): Promise<boolean> {
  try {
    await flushSync()
    const r = await api<Cobranca>("POST", `/pagamentos/${encodeURIComponent(c.id)}/gateway`)
    applyRemoteItem("cobrancas", r)
    return true
  } catch (e) {
    toast.error("Provedor de pagamento: " + (e instanceof ApiError ? e.message : "sem conexão com o servidor."))
    return false
  }
}

/* ---------------------------------------------------------------- page */

export default function Pagamentos() {
  const db = useDB()
  const query = useQuery()
  const hoje = todayISO()
  const [filtro, setFiltro] = React.useState<"todas" | Situacao>("todas")
  const [busca, setBusca] = React.useState("")
  const [novoOpen, setNovoOpen] = React.useState(false)
  const [receberInicial, setReceberInicial] = React.useState("")
  const [verId, setVerId] = React.useState<string | null>(null)
  const [pixOpen, setPixOpen] = React.useState(false)

  // "?receber=<id>" (from Contas a receber) opens a new charge for that receivable.
  const qReceber = query.get("receber") ?? ""
  React.useEffect(() => {
    if (qReceber) {
      setReceberInicial(qReceber)
      setNovoOpen(true)
      navigate("/app/pagamentos")
    }
  }, [qReceber])

  const pac = (id?: string) => db.pacientes.find((p) => p.id === id)
  const lista = db.cobrancas
    .filter((c) => filtro === "todas" || situacao(c, hoje) === filtro)
    .filter((c) => matches(c.descricao, busca) || matches(nomeBusca(pac(c.pacienteId)), busca))
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || b.vencimento.localeCompare(a.vencimento))

  const mes = hoje.slice(0, 7)
  const pendentes = db.cobrancas.filter((c) => c.status === "pendente")
  const vencidas = pendentes.filter((c) => c.vencimento < hoje)
  const pagasMes = db.cobrancas.filter((c) => c.status === "pago" && c.pagoEm?.startsWith(mes))
  const soma = (l: Cobranca[]) => l.reduce((s, c) => s + c.valor, 0)
  const ver = db.cobrancas.find((c) => c.id === verId) ?? null

  return (
    <div>
      <PageHeader
        title="Pagamentos"
        subtitle="Cobranças por Pix, link de pagamento, boleto ou cartão"
        icon={<Wallet />}
      >
        <Button variant="outline" onClick={() => setPixOpen(true)}>
          <Settings /> Configurar recebimento
        </Button>
        <Button
         
          onClick={() => {
            setReceberInicial("")
            setNovoOpen(true)
          }}
        >
          <Plus /> Nova cobrança
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        {!pixConfigurado(db) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
            <span>Configure a chave Pix da clínica para gerar QR codes de pagamento.</span>
            <Button size="sm" variant="outline" onClick={() => setPixOpen(true)}>
              Configurar Pix
            </Button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2">
          <StatTile label={`Pendentes (${pendentes.length})`} value={money(soma(pendentes))} icon={<QrCode />} onClick={() => setFiltro("pendente")} />
          <StatTile label={`Vencidas (${vencidas.length})`} value={money(soma(vencidas))} icon={<Ban />} tone={vencidas.length ? "bad" : "info"} onClick={() => setFiltro("vencida")} />
          <StatTile label={`Recebidas este mês (${pagasMes.length})`} value={money(soma(pagasMes))} icon={<CheckCircle2 />} tone="ok" onClick={() => setFiltro("paga")} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={filtro} onValueChange={(v) => setFiltro(v as typeof filtro)} className="max-w-full overflow-x-auto">
            <TabsList>
              <TabsTrigger value="todas">Todas</TabsTrigger>
              <TabsTrigger value="pendente">Pendentes</TabsTrigger>
              <TabsTrigger value="vencida">Vencidas</TabsTrigger>
              <TabsTrigger value="paga">Pagas</TabsTrigger>
              <TabsTrigger value="cancelada">Canceladas</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="absolute top-2 left-2 size-4 text-muted-foreground" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar paciente ou descrição" className="pl-8" aria-label="Buscar cobranças" />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text="Nenhuma cobrança encontrada.">
              <Button size="sm" onClick={() => setNovoOpen(true)}>
                <Plus /> Nova cobrança
              </Button>
            </EmptyState>
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Vencimento</TableHead>
                      <TableHead>Paciente</TableHead>
                      <TableHead>Descrição</TableHead>
                      <TableHead>Forma</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.map((c) => {
                      const s = situacao(c, hoje)
                      return (
                        <TableRow key={c.id} className="cursor-pointer" onClick={() => setVerId(c.id)}>
                          <TableCell>{dateBR(c.vencimento)}</TableCell>
                          <TableCell className="min-w-[160px] whitespace-normal wrap-anywhere">{pac(c.pacienteId)?.nome ?? "—"}</TableCell>
                          <TableCell className="max-w-[240px] truncate" title={c.descricao}>{c.descricao}</TableCell>
                          <TableCell>{METODOS[c.metodo].curto}</TableCell>
                          <TableCell className="text-right font-semibold">{money(c.valor)}</TableCell>
                          <TableCell>
                            <StatusPill tone={SITUACAO[s].tone}>{SITUACAO[s].label}</StatusPill>
                          </TableCell>
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <ConfirmDelete what="esta cobrança" onConfirm={() => updateDB((d) => ({ ...d, cobrancas: d.cobrancas.filter((x) => x.id !== c.id) }))} />
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
              <ListaMovel>
                {lista.map((c) => {
                  const s = situacao(c, hoje)
                  return (
                    <ItemMovel
                      key={c.id}
                      titulo={pac(c.pacienteId)?.nome ?? c.descricao}
                      onAbrir={() => setVerId(c.id)}
                      detalhe={
                        <>
                          <span className="block">{c.descricao}</span>
                          {METODOS[c.metodo].curto} · vence em {dateBR(c.vencimento)}
                        </>
                      }
                      valor={money(c.valor)}
                      status={<StatusPill tone={SITUACAO[s].tone}>{SITUACAO[s].label}</StatusPill>}
                    />
                  )
                })}
              </ListaMovel>
            </>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {isRemote()
            ? backend.gateway
              ? "Provedor de pagamento conectado: boletos, cartões e links são confirmados automaticamente."
              : "Sem provedor de pagamento no servidor: use Pix (QR code) e confirme o recebimento manualmente."
            : "Modo local (sem servidor): use Pix (QR code) e confirme o recebimento manualmente. Links públicos e provedores de pagamento exigem o servidor."}
        </p>
      </div>

      <NovaCobrancaDialog
        open={novoOpen}
        onOpenChange={setNovoOpen}
        receberInicial={receberInicial}
        onCreated={(id) => setVerId(id)}
        onConfigurarPix={() => setPixOpen(true)}
      />
      <VerCobrancaDialog cobranca={ver} onClose={() => setVerId(null)} />
      <ConfigPixDialog open={pixOpen} onOpenChange={setPixOpen} />
    </div>
  )
}

/* ------------------------------------------------------- new charge */

function NovaCobrancaDialog({
  open,
  onOpenChange,
  receberInicial,
  onCreated,
  onConfigurarPix,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  receberInicial: string
  onCreated: (id: string) => void
  onConfigurarPix: () => void
}) {
  const db = useDB()
  const [origem, setOrigem] = React.useState<"receber" | "avulsa">("avulsa")
  const [receberId, setReceberId] = React.useState("")
  const [pacienteId, setPacienteId] = React.useState("")
  const [descricao, setDescricao] = React.useState("")
  const [valor, setValor] = React.useState("")
  const [vencimento, setVencimento] = React.useState(todayISO())
  const [metodo, setMetodo] = React.useState<MetodoCobranca>("pix")
  const [lancar, setLancar] = React.useState(true)
  const [erro, setErro] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  const comCobranca = new Set(db.cobrancas.filter((c) => c.status === "pendente" && c.contaReceberId).map((c) => c.contaReceberId))
  const abertas = db.receber.filter((r) => !r.pagoEm && !comCobranca.has(r.id)).sort((a, b) => a.vencimento.localeCompare(b.vencimento))
  const pacNome = (id?: string) => db.pacientes.find((p) => p.id === id)?.nome

  function escolherReceber(id: string) {
    setReceberId(id)
    const r = db.receber.find((x) => x.id === id)
    if (r) {
      setPacienteId(r.pacienteId ?? "")
      setDescricao(r.descricao)
      setValor(String(r.valor).replace(".", ","))
      setVencimento(r.vencimento < todayISO() ? todayISO() : r.vencimento)
    }
  }

  React.useEffect(() => {
    if (!open) return
    setErro("")
    setBusy(false)
    setMetodo(pixConfigurado(db) || !backend.gateway ? "pix" : "link")
    if (receberInicial && db.receber.some((r) => r.id === receberInicial)) {
      setOrigem("receber")
      escolherReceber(receberInicial)
    } else {
      setOrigem(abertas.length ? "receber" : "avulsa")
      setReceberId("")
      setPacienteId("")
      setDescricao("")
      setValor("")
      setVencimento(todayISO())
      setLancar(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, receberInicial])

  const gatewayDisponivel = isRemote() && !!backend.gateway
  const metodoOpts = (Object.keys(METODOS) as MetodoCobranca[]).map((m) => ({
    value: m,
    label: METODOS[m].gateway && !gatewayDisponivel ? `${METODOS[m].label} — requer provedor` : METODOS[m].label,
  }))

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    const v = Math.round(parseMoney(valor) * 100) / 100
    if (origem === "receber" && !receberId) return setErro("Escolha a conta a receber.")
    if (!descricao.trim()) return setErro("Informe a descrição.")
    if (!(v > 0)) return setErro("Informe um valor maior que zero.")
    if (!vencimento) return setErro("Informe o vencimento.")
    if (metodo === "pix" && !pixConfigurado(db)) return setErro("Configure a chave Pix da clínica primeiro.")
    if (METODOS[metodo].gateway && !gatewayDisponivel) return setErro("Esta forma de pagamento requer um provedor configurado no servidor.")
    if (METODOS[metodo].gateway) {
      const p = db.pacientes.find((x) => x.id === pacienteId)
      if (!p) return setErro("Escolha o paciente: o provedor de pagamento precisa dos dados dele.")
      if (!p.cpf) return setErro("Cadastre o CPF do paciente: o provedor de pagamento exige.")
    }

    let contaReceberId = origem === "receber" ? receberId : undefined
    const novasContas: ContaReceber[] = []
    if (origem === "avulsa" && lancar) {
      contaReceberId = uid()
      novasContas.push({ id: contaReceberId, pacienteId: pacienteId || undefined, descricao: descricao.trim(), valor: v, vencimento })
    }
    const base: Cobranca = {
      id: uuid(),
      pacienteId: pacienteId || undefined,
      contaReceberId,
      descricao: descricao.trim(),
      valor: v,
      metodo,
      status: "pendente",
      vencimento,
      criadoEm: todayISO(),
    }
    const cobranca: Cobranca = metodo === "pix" ? { ...base, pixCopiaCola: gerarPix(db, base) } : base
    updateDB((d) => ({ ...d, receber: [...d.receber, ...novasContas], cobrancas: [...d.cobrancas, cobranca] }))

    if (METODOS[metodo].gateway) {
      setBusy(true)
      const ok = await chamarGateway(cobranca)
      setBusy(false)
      if (!ok) toast.info("A cobrança foi salva; tente gerar no provedor novamente pelo detalhe.")
    } else {
      toast.success("Cobrança criada.")
    }
    onOpenChange(false)
    onCreated(cobranca.id)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nova cobrança</DialogTitle>
          <DialogDescription>Gere um Pix ou um link de pagamento para o paciente.</DialogDescription>
        </DialogHeader>
        <form id="nova-cobranca" onSubmit={salvar} className="grid gap-3" noValidate>
          <Tabs value={origem} onValueChange={(v) => setOrigem(v as typeof origem)}>
            <TabsList>
              <TabsTrigger value="receber">Conta a receber</TabsTrigger>
              <TabsTrigger value="avulsa">Cobrança avulsa</TabsTrigger>
            </TabsList>
          </Tabs>

          {origem === "receber" && (
            <Field label="Conta a receber em aberto">
              <SimpleSelect
                value={receberId}
                onChange={escolherReceber}
                placeholder={abertas.length ? "Selecione" : "Nenhuma conta em aberto"}
                options={abertas.map((r) => ({
                  value: r.id,
                  label: `${dateBR(r.vencimento)} · ${pacNome(r.pacienteId) ?? r.descricao} · ${money(r.valor)}`,
                }))}
              />
            </Field>
          )}

          <Field label="Paciente">
            <PacienteSelect value={pacienteId} onChange={setPacienteId} />
          </Field>
          <Field label="Descrição" htmlFor="cb-desc">
            <Input id="cb-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Valor (R$)" htmlFor="cb-valor">
              <Input id="cb-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
            </Field>
            <Field label="Vencimento" htmlFor="cb-venc">
              <Input id="cb-venc" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
            </Field>
          </div>
          <Field label="Forma de pagamento">
            <SimpleSelect value={metodo} onChange={(v) => setMetodo((v || "pix") as MetodoCobranca)} options={metodoOpts} />
          </Field>
          {metodo === "pix" && !pixConfigurado(db) && (
            <button type="button" onClick={onConfigurarPix} className="text-left text-sm text-link hover:underline">
              Configurar a chave Pix da clínica
            </button>
          )}
          {origem === "avulsa" && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={lancar} onCheckedChange={(c) => setLancar(!!c)} />
              Lançar também em Contas a receber
            </label>
          )}
          {erro && <p role="alert" className="text-sm font-semibold text-destructive">{erro}</p>}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form="nova-cobranca" disabled={busy}>
            {busy ? "Gerando…" : "Gerar cobrança"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------- view charge */

function useQr(text?: string) {
  const [src, setSrc] = React.useState("")
  React.useEffect(() => {
    let alive = true
    if (!text) {
      setSrc("")
      return
    }
    QRCode.toDataURL(text, { margin: 1, width: 240, errorCorrectionLevel: "M" })
      .then((u) => alive && setSrc(u))
      .catch(() => alive && setSrc(""))
    return () => {
      alive = false
    }
  }, [text])
  return src
}

function VerCobrancaDialog({ cobranca, onClose }: { cobranca: Cobranca | null; onClose: () => void }) {
  const db = useDB()
  const c = cobranca
  const qr = useQr(c?.pixCopiaCola)
  const [pagoEm, setPagoEm] = React.useState(todayISO())
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (c) setPagoEm(todayISO())
  }, [c?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!c) return <Dialog open={false} />

  const p = db.pacientes.find((x) => x.id === c.pacienteId)
  const s = situacao(c)
  const link = c.linkUrl || (isRemote() ? linkPublico(c) : "")
  const fone = (p?.celular || p?.telefone || "").replace(/\D/g, "")
  const msg =
    `Olá${p ? ", " + nomeSaudacao(p) : ""}! Segue a cobrança de ${money(c.valor)} referente a "${c.descricao}", ` +
    `com vencimento em ${dateBR(c.vencimento)}.` +
    (link ? `\nPague por aqui: ${link}` : c.pixCopiaCola ? `\nPix copia e cola:\n${c.pixCopiaCola}` : "") +
    `\n${db.conta.nomeClinica}`
  const wa = fone ? `https://wa.me/${fone.startsWith("55") ? fone : "55" + fone}?text=${encodeURIComponent(msg)}` : ""

  const copiar = (t: string, o: string) =>
    navigator.clipboard.writeText(t).then(
      () => toast.success(o + " copiado."),
      () => toast.error("Não foi possível copiar."),
    )

  async function atualizarStatus() {
    setBusy(true)
    try {
      await flushSync()
      await api("POST", `/pagamentos/${encodeURIComponent(c!.id)}/sync`)
      await refreshFromServer()
      toast.success("Situação atualizada.")
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Sem conexão com o servidor.")
    } finally {
      setBusy(false)
    }
  }

  async function cancelar() {
    if (c!.gatewayId && isRemote()) {
      setBusy(true)
      try {
        await flushSync()
        await api("POST", `/pagamentos/${encodeURIComponent(c!.id)}/cancel`)
        await refreshFromServer()
      } catch (e) {
        toast.error(e instanceof ApiError ? e.message : "Sem conexão com o servidor.")
      } finally {
        setBusy(false)
      }
      return
    }
    updateDB((d) => ({ ...d, cobrancas: d.cobrancas.map((x) => (x.id === c!.id ? { ...x, status: "cancelado" as const } : x)) }))
    toast.success("Cobrança cancelada.")
  }

  async function gerarNoProvedor() {
    setBusy(true)
    if (await chamarGateway(c!)) toast.success("Cobrança gerada no provedor.")
    setBusy(false)
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Cobrança <StatusPill tone={SITUACAO[s].tone}>{SITUACAO[s].label}</StatusPill>
          </DialogTitle>
          <DialogDescription>
            {p?.nome ?? "Sem paciente"} · vence em {dateBR(c.vencimento)}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-1 rounded-lg border bg-muted p-3 text-center">
          <span className="text-[22px] font-semibold text-foreground">{money(c.valor)}</span>
          <span className="text-sm text-muted-foreground">{c.descricao}</span>
          <span className="text-xs text-muted-foreground">
            {METODOS[c.metodo].label}
            {c.gateway ? ` · via ${c.gateway}` : ""}
            {c.pagoEm ? ` · paga em ${dateBR(c.pagoEm)}` : ""}
          </span>
        </div>

        {c.pixCopiaCola && s !== "paga" && s !== "cancelada" && (
          <div className="flex flex-col items-center gap-2">
            {qr ? (
              <img src={qr} alt="QR code Pix" className="size-[200px] rounded-lg border bg-white p-1" />
            ) : (
              <div className="size-[200px] animate-pulse rounded-lg bg-muted" />
            )}
            <Textarea readOnly value={c.pixCopiaCola} className="h-16 resize-none font-mono text-xs" aria-label="Pix copia e cola" />
            <Button variant="outline" size="sm" onClick={() => copiar(c.pixCopiaCola!, "Código Pix")}>
              <Copy /> Copiar Pix copia e cola
            </Button>
          </div>
        )}

        {link && s !== "cancelada" && (
          <div className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-label">Link de pagamento</span>
            <div className="flex gap-2">
              <Input readOnly value={link} aria-label="Link de pagamento" />
              <Button variant="outline" size="icon-sm" aria-label="Copiar link" onClick={() => copiar(link, "Link")}>
                <Copy />
              </Button>
              <Button variant="outline" size="icon-sm" aria-label="Abrir link" render={<a href={link} target="_blank" rel="noreferrer" />}>
                <ExternalLink />
              </Button>
            </div>
          </div>
        )}

        {s !== "paga" && s !== "cancelada" && (
          <div className="flex flex-wrap gap-2">
            {wa ? (
              <Button size="sm" variant="outline" render={<a href={wa} target="_blank" rel="noreferrer" />}>
                <Send /> Enviar por WhatsApp
              </Button>
            ) : (
              <Button size="sm" variant="outline" disabled title="Paciente sem celular">
                <Send /> Enviar por WhatsApp
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => copiar(msg, "Mensagem")}>
              <Copy /> Copiar mensagem
            </Button>
            {METODOS[c.metodo].gateway && !c.gatewayId && isRemote() && backend.gateway && (
              <Button size="sm" variant="outline" disabled={busy} onClick={gerarNoProvedor}>
                <CreditCard /> Gerar no provedor
              </Button>
            )}
            {c.gatewayId && isRemote() && (
              <Button size="sm" variant="outline" disabled={busy} onClick={atualizarStatus}>
                <RefreshCw /> Atualizar situação
              </Button>
            )}
          </div>
        )}

        {s !== "paga" && s !== "cancelada" && (
          <div className={cn("flex flex-wrap items-end gap-2 border-t pt-3")}>
            <Field label="Recebido em" htmlFor="cb-pago" className="w-40">
              <Input id="cb-pago" type="date" value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} />
            </Field>
            <Button
              size="sm"
              onClick={() => {
                marcarPago(c, pagoEm || todayISO())
                toast.success("Pagamento confirmado" + (c.contaReceberId ? " e conta a receber baixada." : "."))
              }}
            >
              <CheckCircle2 /> Confirmar recebimento
            </Button>
            <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={cancelar}>
              <Ban /> Cancelar cobrança
            </Button>
          </div>
        )}

        <DialogFooter>
          {c.contaReceberId && (
            <Button variant="outline" onClick={() => { onClose(); navigate("/app/receber") }}>
              Ver contas a receber
            </Button>
          )}
          <Button onClick={onClose}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------- Pix settings */

function ConfigPixDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const db = useDB()
  const [chave, setChave] = React.useState("")
  const [nome, setNome] = React.useState("")
  const [cidade, setCidade] = React.useState("")
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (open) {
      setChave(db.conta.pixChave ?? "")
      setNome(db.conta.pixNome ?? db.conta.nomeClinica ?? "")
      setCidade(db.conta.pixCidade ?? db.conta.cidade ?? "")
      setErro("")
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!chave.trim() || !nome.trim() || !cidade.trim()) return setErro("Preencha a chave, o nome e a cidade.")
    updateDB((d) => ({ ...d, conta: { ...d.conta, pixChave: chave.trim(), pixNome: nome.trim(), pixCidade: cidade.trim() } }))
    toast.success("Dados de recebimento salvos.")
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Configurar recebimento</DialogTitle>
          <DialogDescription>Dados da conta que recebe os pagamentos por Pix. Use exatamente o nome cadastrado no banco.</DialogDescription>
        </DialogHeader>
        <form id="cfg-pix" onSubmit={salvar} className="grid gap-3" noValidate>
          <Field label="Chave Pix" htmlFor="px-chave">
            <Input id="px-chave" value={chave} onChange={(e) => setChave(e.target.value)} placeholder="CPF/CNPJ, e-mail, +55 celular ou chave aleatória" />
          </Field>
          <Field label="Nome do recebedor" htmlFor="px-nome">
            <Input id="px-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} />
          </Field>
          <Field label="Cidade do recebedor" htmlFor="px-cidade">
            <Input id="px-cidade" value={cidade} onChange={(e) => setCidade(e.target.value)} maxLength={40} />
          </Field>
          <p className="text-xs text-muted-foreground">
            Telefone como chave: escreva com +55 e DDD (ex.: +5511999998888).
            {isRemote()
              ? backend.gateway
                ? " Boleto, cartão e links usam o provedor configurado no servidor."
                : " Para boleto, cartão e links automáticos, configure um provedor no servidor (veja o README)."
              : ""}
          </p>
          {erro && <p role="alert" className="text-sm font-semibold text-destructive">{erro}</p>}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form="cfg-pix">
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
