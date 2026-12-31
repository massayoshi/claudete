import * as React from "react"
import { nomeSaudacao, nomeBusca } from "@/pages/paciente/util"
import { Copy, Download, Info, Mail, MessageCircle, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import {
  EmptyState,
  Field,
  ItemMovel,
  ListaMovel,
  PageHeader,
  SimpleSelect,
} from "@/components/common"
import { todayISO, uid, upsert, useDB, type Agendamento, type DB, type MensagemEnviada, type Paciente } from "@/lib/db"
import { dateBR, matches, parseISO } from "@/lib/format"
import { cn } from "@/lib/utils"

type Publico = "ativos" | "aniv-mes" | "aniv-hoje" | "amanha" | "retorno" | "faltosos"

type Destinatario = { paciente: Paciente; consulta?: Agendamento }

const PLACEHOLDERS = ["{nome}", "{primeiro_nome}", "{data_consulta}", "{hora_consulta}", "{clinica}"]

const PRESETS: Record<Publico, string> = {
  ativos:
    "Olá, {primeiro_nome}! Aqui é da {clinica}. Passando para lembrar que estamos à disposição para cuidar do seu sorriso. Qualquer dúvida, é só responder esta mensagem.",
  "aniv-mes":
    "Olá, {primeiro_nome}! A equipe da {clinica} deseja um feliz aniversário neste mês! 🎉 Que seu sorriso continue brilhando. Conte sempre conosco.",
  "aniv-hoje":
    "Feliz aniversário, {primeiro_nome}! 🎂 Toda a equipe da {clinica} deseja um dia muito especial, cheio de sorrisos.",
  amanha:
    "Olá, {primeiro_nome}! Lembramos da sua consulta na {clinica} amanhã, {data_consulta}, às {hora_consulta}. Por favor, responda CONFIRMO para confirmar ou nos avise se precisar remarcar.",
  retorno:
    "Olá, {primeiro_nome}! Já faz algum tempo desde a sua última consulta na {clinica}. Que tal agendar uma revisão? Responda esta mensagem para escolher o melhor horário.",
  faltosos:
    "Olá, {primeiro_nome}! Sentimos sua falta na consulta marcada na {clinica}. Gostaria de remarcar? Responda esta mensagem e encontramos um novo horário para você.",
}

function fone(p: Paciente) {
  return p.celular || p.telefone || ""
}

function waDigits(p: Paciente) {
  const d = fone(p).replace(/\D/g, "")
  if (!d) return ""
  return d.startsWith("55") && d.length >= 12 ? d : "55" + d
}

function render(msg: string, d: Destinatario, clinica: string) {
  const values: Record<string, string> = {
    nome: d.paciente.nome,
    primeiro_nome: nomeSaudacao(d.paciente),
    data_consulta: d.consulta ? dateBR(d.consulta.data) : "",
    hora_consulta: d.consulta?.hora ?? "",
    clinica,
  }
  return msg.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? values[k] : m))
}

function destinatarios(db: DB, publico: Publico): Destinatario[] {
  const hoje = todayISO()
  const ativos = db.pacientes.filter((p) => p.ativo)
  const validos = db.agendamentos.filter((a) => a.status !== "desmarcado" && a.status !== "faltou")
  const proxima = (pid: string) =>
    validos
      .filter((a) => a.pacienteId === pid && a.data >= hoje)
      .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))[0]
  const withNext = (p: Paciente): Destinatario => ({ paciente: p, consulta: proxima(p.id) })

  switch (publico) {
    case "ativos":
      return ativos.map(withNext)
    case "aniv-mes": {
      const mes = new Date().getMonth()
      return ativos
        .filter((p) => p.nascimento && parseISO(p.nascimento).getMonth() === mes)
        .sort((a, b) => a.nascimento!.slice(8).localeCompare(b.nascimento!.slice(8)))
        .map(withNext)
    }
    case "aniv-hoje": {
      const md = hoje.slice(5)
      return ativos.filter((p) => p.nascimento?.slice(5, 10) === md).map(withNext)
    }
    case "amanha": {
      const amanha = todayISO(1)
      const ags = db.agendamentos
        .filter((a) => a.data === amanha && (a.status === "agendado" || a.status === "confirmado"))
        .sort((a, b) => a.hora.localeCompare(b.hora))
      const seen = new Set<string>()
      const out: Destinatario[] = []
      for (const a of ags) {
        const p = db.pacientes.find((x) => x.id === a.pacienteId)
        if (!p || seen.has(p.id)) continue
        seen.add(p.id)
        out.push({ paciente: p, consulta: a })
      }
      return out
    }
    case "retorno": {
      const corte = todayISO(-Math.max(1, db.conta.prazoRetornoDias || 180))
      return ativos
        .filter((p) => {
          if (proxima(p.id)) return false
          const passadas = db.agendamentos
            .filter((a) => a.pacienteId === p.id && a.data <= hoje && (a.status === "atendido" || a.status === "confirmado" || a.status === "agendado"))
            .map((a) => a.data)
            .sort()
          const ultima = passadas[passadas.length - 1] ?? p.criadoEm
          return !!ultima && ultima < corte
        })
        .map(withNext)
    }
    case "faltosos": {
      const ini = todayISO(-90)
      const ids = new Set(db.agendamentos.filter((a) => a.status === "faltou" && a.data >= ini && a.data <= hoje).map((a) => a.pacienteId))
      return db.pacientes.filter((p) => ids.has(p.id)).map(withNext)
    }
  }
}

function csvCell(s: string) {
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export default function MalaDireta() {
  const db = useDB()
  const [publico, setPublico] = React.useState<Publico>("aniv-mes")
  const [mensagem, setMensagem] = React.useState(PRESETS["aniv-mes"])
  const [busca, setBusca] = React.useState("")
  const lista = React.useMemo(() => destinatarios(db, publico), [db, publico])
  const [desmarcados, setDesmarcados] = React.useState<Set<string>>(new Set())
  const textRef = React.useRef<HTMLTextAreaElement>(null)

  const prazo = db.conta.prazoRetornoDias || 180
  const publicos: { value: Publico; label: string }[] = [
    { value: "ativos", label: "Todos os pacientes ativos" },
    { value: "aniv-mes", label: "Aniversariantes do mês" },
    { value: "aniv-hoje", label: "Aniversariantes de hoje" },
    { value: "amanha", label: "Pacientes com consulta amanhã (confirmação)" },
    { value: "retorno", label: `Sem consulta há mais de ${prazo} dias (retorno)` },
    { value: "faltosos", label: "Faltosos (últimos 90 dias)" },
  ]

  const visiveis = lista.filter((d) => matches(nomeBusca(d.paciente), busca) || matches(fone(d.paciente), busca) || matches(d.paciente.email, busca))
  const selecionados = lista.filter((d) => !desmarcados.has(d.paciente.id))
  const visSel = visiveis.filter((d) => !desmarcados.has(d.paciente.id))
  const todosVis = visiveis.length > 0 && visSel.length === visiveis.length
  const algunsVis = visSel.length > 0 && !todosVis
  const primeiro = selecionados[0]
  const clinica = db.conta.nomeClinica

  function trocarPublico(v: string) {
    if (!v) return
    const p = v as Publico
    setPublico(p)
    setDesmarcados(new Set())
    setMensagem(PRESETS[p])
  }

  function toggle(id: string, on: boolean) {
    setDesmarcados((prev) => {
      const next = new Set(prev)
      if (on) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleTodos(on: boolean) {
    setDesmarcados((prev) => {
      const next = new Set(prev)
      visiveis.forEach((d) => (on ? next.delete(d.paciente.id) : next.add(d.paciente.id)))
      return next
    })
  }

  function inserir(tag: string) {
    const el = textRef.current
    const start = el?.selectionStart ?? mensagem.length
    const end = el?.selectionEnd ?? mensagem.length
    setMensagem(mensagem.slice(0, start) + tag + mensagem.slice(end))
    requestAnimationFrame(() => {
      if (!el) return
      el.focus()
      el.setSelectionRange(start + tag.length, start + tag.length)
    })
  }

  async function copiarEmails() {
    const emails = selecionados.map((d) => d.paciente.email?.trim()).filter(Boolean) as string[]
    if (emails.length === 0) {
      toast.error("Nenhum destinatário selecionado possui e-mail.")
      return
    }
    try {
      await navigator.clipboard.writeText(emails.join("; "))
      toast.success(`${emails.length} e-mail(s) copiado(s). Cole no campo "Cco" do seu e-mail.`)
    } catch {
      toast.error("Não foi possível copiar para a área de transferência.")
    }
  }

  function exportarCSV() {
    if (selecionados.length === 0) {
      toast.error("Selecione ao menos um destinatário.")
      return
    }
    const header = ["Nome", "Telefone", "E-mail", "Data consulta", "Hora consulta", "Mensagem"]
    const rows = selecionados.map((d) => [
      d.paciente.nome,
      fone(d.paciente),
      d.paciente.email ?? "",
      d.consulta ? dateBR(d.consulta.data) : "",
      d.consulta?.hora ?? "",
      render(mensagem, d, clinica),
    ])
    const csv = [header, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n")
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `mala-direta-${publico}-${todayISO()}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    toast.success(`Lista exportada com ${selecionados.length} destinatário(s).`)
  }

  /** Logs the message in "Mensagens enviadas" when its WhatsApp / e-mail link is opened. */
  function registrarEnvio(canal: MensagemEnviada["canal"], d: Destinatario, endereco: string, texto: string) {
    upsert("mensagens", {
      id: uid(),
      quando: new Date().toISOString(),
      canal,
      destinatario: d.paciente.nome,
      endereco,
      assunto: canal === "email" ? clinica : publicos.find((p) => p.value === publico)?.label,
      texto,
      pacienteId: d.paciente.id,
    })
  }

  const linkCls = cn(buttonVariants({ variant: "outline", size: "xs" }), "text-xs")
  const linkOff = "pointer-events-none opacity-40"
  const envio = (d: (typeof visiveis)[number]) => {
    const p = d.paciente
    const texto = render(mensagem, d, clinica)
    const wa = waDigits(p)
    const waHref = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(texto)}` : undefined
    const mailHref = p.email
      ? `mailto:${encodeURIComponent(p.email)}?subject=${encodeURIComponent(clinica)}&body=${encodeURIComponent(texto)}`
      : undefined
    return (
      <div className="flex justify-end gap-1">
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={!waHref}
          title={waHref ? "Abrir conversa no WhatsApp" : "Paciente sem telefone"}
          onClick={() => waHref && registrarEnvio("whatsapp", d, fone(p), texto)}
          className={cn(linkCls, "text-success", !waHref && linkOff)}
        >
          <MessageCircle /> WhatsApp
        </a>
        <a
          href={mailHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={!mailHref}
          title={mailHref ? "Abrir no programa de e-mail" : "Paciente sem e-mail"}
          onClick={() => mailHref && registrarEnvio("email", d, p.email ?? "", texto)}
          className={cn(linkCls, !mailHref && linkOff)}
        >
          <Mail /> E-mail
        </a>
      </div>
    )
  }
  const mostrarConsulta = publico === "amanha" || lista.some((d) => d.consulta)

  return (
    <div>
      <PageHeader title="Mala direta" subtitle="Mensagens para grupos de pacientes por WhatsApp ou e-mail" icon={<Mail />}>
        <Button variant="outline" onClick={copiarEmails}>
          <Copy /> Copiar lista de e-mails
        </Button>
        <Button variant="outline" onClick={exportarCSV}>
          <Download /> Exportar CSV
        </Button>
      </PageHeader>

      <div className="grid gap-4 page-body 2xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card className="min-w-0">
          <CardHeader className="flex flex-col gap-3">
            <CardTitle className="text-sm font-semibold">Destinatários</CardTitle>
            <div className="grid w-full gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
              <Field label="Público" htmlFor="md-publico">
                <SimpleSelect id="md-publico" value={publico} onChange={trocarPublico} options={publicos} />
              </Field>
              <Field label="Filtrar lista" htmlFor="md-busca">
                <Input
                  id="md-busca"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Nome, telefone ou e-mail"
                  className="text-sm md:text-sm"
                />
              </Field>
            </div>
            <p className="text-sm text-muted-foreground">
              {lista.length} paciente(s) encontrado(s) · <strong className="text-foreground">{selecionados.length}</strong> selecionado(s)
            </p>
          </CardHeader>
          <CardContent className="px-0">
            {visiveis.length === 0 ? (
              <EmptyState text={lista.length === 0 ? "Nenhum paciente neste público." : "Nenhum paciente corresponde ao filtro."} />
            ) : (
              <>
                <div className="hidden lg:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8 pl-4">
                          <Checkbox
                            checked={todosVis}
                            indeterminate={algunsVis}
                            onCheckedChange={(v) => toggleTodos(!!v)}
                            aria-label="Selecionar todos"
                          />
                        </TableHead>
                        <TableHead>Paciente</TableHead>
                        <TableHead>Telefone</TableHead>
                        <TableHead>E-mail</TableHead>
                        {mostrarConsulta && <TableHead>Consulta</TableHead>}
                        <TableHead className="pr-4 text-right">Enviar</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visiveis.map((d) => {
                        const p = d.paciente
                        const sel = !desmarcados.has(p.id)
                        return (
                          <TableRow key={p.id} data-state={sel ? "selected" : undefined}>
                            <TableCell className="pl-4">
                              <Checkbox checked={sel} onCheckedChange={(v) => toggle(p.id, !!v)} aria-label={`Selecionar ${p.nome}`} />
                            </TableCell>
                            <TableCell className="min-w-[160px] whitespace-normal wrap-anywhere font-semibold">
                              <a href={"#/app/pacientes/" + p.id} className="text-link hover:underline">
                                {p.nome}
                              </a>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{fone(p) || <span className="text-muted-foreground">—</span>}</TableCell>
                            <TableCell className="min-w-[160px] whitespace-normal wrap-anywhere">{p.email || <span className="text-muted-foreground">—</span>}</TableCell>
                            {mostrarConsulta && (
                              <TableCell className="whitespace-nowrap">
                                {d.consulta ? `${dateBR(d.consulta.data)} ${d.consulta.hora}` : <span className="text-muted-foreground">—</span>}
                              </TableCell>
                            )}
                            <TableCell className="pr-4">{envio(d)}</TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
                <ListaMovel>
                  <li>
                    <label className="flex min-h-11 items-center gap-3 px-4 text-sm font-medium">
                      <Checkbox checked={todosVis} indeterminate={algunsVis} onCheckedChange={(v) => toggleTodos(!!v)} />
                      Selecionar todos
                    </label>
                  </li>
                  {visiveis.map((d) => {
                    const p = d.paciente
                    return (
                      <ItemMovel
                        key={p.id}
                        inicio={
                          <span className="mt-0.5">
                            <Checkbox checked={!desmarcados.has(p.id)} onCheckedChange={(v) => toggle(p.id, !!v)} aria-label={`Selecionar ${p.nome}`} />
                          </span>
                        }
                        titulo={
                          <a href={"#/app/pacientes/" + p.id} className="text-link hover:underline">
                            {p.nome}
                          </a>
                        }
                        detalhe={
                          <>
                            {[fone(p), p.email].filter(Boolean).join(" · ") || "Sem contato"}
                            {mostrarConsulta && d.consulta && <span className="block">Consulta {dateBR(d.consulta.data)} {d.consulta.hora}</span>}
                          </>
                        }
                        acoes={envio(d)}
                      />
                    )
                  })}
                </ListaMovel>
              </>
            )}
          </CardContent>
        </Card>

        <div className="flex min-w-0 flex-col gap-3">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-sm font-semibold">Mensagem</CardTitle>
              <Button size="xs" variant="ghost" onClick={() => setMensagem(PRESETS[publico])} title="Restaurar a mensagem sugerida para este público">
                <RotateCcw /> Usar modelo sugerido
              </Button>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-1">
                {PLACEHOLDERS.map((tag) => (
                  <Button
                    key={tag}
                    type="button"
                    variant="outline"
                    size="xs"
                    className="font-mono text-xs text-primary"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => inserir(tag)}
                  >
                    {tag}
                  </Button>
                ))}
              </div>
              <Textarea
                ref={textRef}
                value={mensagem}
                onChange={(e) => setMensagem(e.target.value)}
                aria-label="Texto da mensagem"
                className="min-h-[150px] text-sm md:text-sm"
              />
              <div>
                <p className="mb-1 text-sm font-semibold text-label">
                  Pré-visualização {primeiro ? `— ${primeiro.paciente.nome}` : ""}
                </p>
                {primeiro ? (
                  <div className="rounded-lg border bg-success/10 p-3 text-sm whitespace-pre-wrap">{render(mensagem, primeiro, clinica)}</div>
                ) : (
                  <p className="text-sm text-muted-foreground">Selecione ao menos um destinatário para ver a mensagem.</p>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="flex gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" />
            <p>
              Os botões <strong>WhatsApp</strong> e <strong>E-mail</strong> abrem uma nova aba com a mensagem já preenchida para cada paciente;
              basta conferir e enviar. Cada mensagem aberta fica registrada em <strong>Mensagens enviadas</strong>. O envio automático em massa exige a contratação de um provedor de mensagens (API do WhatsApp Business,
              SMS ou serviço de e-mail).
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
