import * as React from "react"
import { nomesCurtos } from "@/pages/paciente/util"
import {
  AlertTriangle,
  BarChart3,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  Cake,
  ClipboardList,
  HandCoins,
  Megaphone,
  Percent,
  ReceiptText,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  EmptyState,
  ItemMovel,
  ListaMovel,
  PageHeader,
  PrestadorSelect,
  StatTile,
  StatusPill,
} from "@/components/common"
import { BarChart, DonutChart, HBarChart, LineChart } from "@/components/charts"
import { STATUS_AGENDA, nomeNaAgenda } from "@/lib/agenda"
import { toISODate, todayISO, useDB, type Aviso, type DB, type StatusAgenda } from "@/lib/db"
import { dateBR, longDateBR, money, parseISO } from "@/lib/format"
import { navigate } from "@/lib/router"
import { cn } from "@/lib/utils"
import { groupBy, pct, sum, ultimosMeses, valorTratamento } from "@/pages/relatorios/helpers"

const STATUS_LIST = Object.keys(STATUS_AGENDA) as StatusAgenda[]
const fmtPct = (v: number) => v.toFixed(1).replace(".", ",") + "%"
const fmtMoney = (v: number) => money(v)

function avisoVigente(a: Aviso, hoje: string): boolean {
  return a.ativo && (!a.inicio || a.inicio <= hoje) && (!a.fim || a.fim >= hoje)
}

/** Sunday..Saturday of the current week. */
function semanaAtual(): { de: string; ate: string } {
  const d = new Date()
  const ini = new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay())
  const fim = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + 6)
  return { de: toISODate(ini), ate: toISODate(fim) }
}

function CardBox({ title, sub, icon, action, children, className }: { title: string; sub?: string; icon?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex flex-wrap items-center gap-x-2 [&_svg]:size-4">
          {icon}
          {title}
          {sub && <span className="font-normal text-muted-foreground">{sub}</span>}
        </CardTitle>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function SimpleList<T>({ items, empty, render }: { items: T[]; empty: string; render: (x: T) => React.ReactNode }) {
  if (!items.length) return <p className="text-muted-foreground">{empty}</p>
  return <ul className="flex flex-col gap-2.5">{items.map(render)}</ul>
}

export default function Dashboard() {
  const db = useDB()
  const hoje = todayISO()
  const [prestadorId, setPrestadorId] = React.useState("")
  const filtroPrest = (
    <div className="w-full sm:w-[240px]">
      <PrestadorSelect value={prestadorId || "todos"} onChange={(v) => setPrestadorId(v === "todos" ? "" : v)} allLabel="Todos os profissionais" />
    </div>
  )

  return (
    <div>
      <PageHeader title="Início" subtitle={longDateBR(hoje)} icon={<BarChart3 />} />
      <Tabs defaultValue="avisos" className="gap-0">
        <div className="page-body overflow-x-auto pb-4!">
          <TabsList className="w-max">
            <TabsTrigger value="avisos">Avisos</TabsTrigger>
            <TabsTrigger value="painel">Painel</TabsTrigger>
            <TabsTrigger value="agenda">Análise de agenda</TabsTrigger>
            <TabsTrigger value="vendas">Análise de vendas</TabsTrigger>
            <TabsTrigger value="financeira">Análise financeira</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="avisos">
          <AbaAvisos db={db} hoje={hoje} />
        </TabsContent>
        <TabsContent value="painel">
          <AbaPainel db={db} hoje={hoje} prestadorId={prestadorId} filtro={filtroPrest} />
        </TabsContent>
        <TabsContent value="agenda">
          <AbaAgenda db={db} prestadorId={prestadorId} filtro={filtroPrest} />
        </TabsContent>
        <TabsContent value="vendas">
          <AbaVendas db={db} prestadorId={prestadorId} filtro={filtroPrest} />
        </TabsContent>
        <TabsContent value="financeira">
          <AbaFinanceira db={db} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ---- Avisos -------------------------------------------------------------------

function AbaAvisos({ db, hoje }: { db: DB; hoje: string }) {
  const nomeCurto = React.useMemo(() => nomesCurtos(db.pacientes), [db.pacientes])
  const pac = (id?: string) => db.pacientes.find((p) => p.id === id)
  const prest = (id?: string) => db.prestadores.find((p) => p.id === id)
  const semana = semanaAtual()
  const ontem = todayISO(-1)
  const mesKey = hoje.slice(0, 7)

  const avisos = db.avisos.filter((a) => avisoVigente(a, hoje))
  const agHoje = db.agendamentos.filter((a) => a.data === hoje && a.status !== "desmarcado").sort((a, b) => a.hora.localeCompare(b.hora))
  const receberAberto = db.receber.filter((c) => !c.pagoEm)
  const receberVencido = receberAberto.filter((c) => c.vencimento < hoje)
  const pagarAberto = db.pagar.filter((c) => !c.pagoEm)
  const pagar7 = pagarAberto.filter((c) => c.vencimento <= todayISO(7))
  const estoqueBaixo = db.produtos.filter((p) => p.quantidade <= p.minimo)
  const mes = new Date().getMonth()
  const aniversariantes = db.pacientes
    .filter((p) => p.ativo && p.nascimento && parseISO(p.nascimento).getMonth() === mes)
    .sort((a, b) => a.nascimento!.slice(8).localeCompare(b.nascimento!.slice(8)))

  // Birthdays this week (month-day falls between Sunday and Saturday).
  const diasSemana = new Map<string, string>()
  for (let i = 0; i < 7; i++) {
    const d = parseISO(semana.de)
    d.setDate(d.getDate() + i)
    const iso = toISODate(d)
    diasSemana.set(iso.slice(5), iso)
  }
  const anivSemana = db.pacientes
    .filter((p) => p.ativo && p.nascimento && diasSemana.has(p.nascimento.slice(5, 10)))
    .map((p) => ({ p, data: diasSemana.get(p.nascimento!.slice(5, 10))! }))
    .sort((a, b) => a.data.localeCompare(b.data))

  const atendidosOntem = db.agendamentos.filter((a) => a.data === ontem && a.status === "atendido").sort((a, b) => a.hora.localeCompare(b.hora))
  const despSemana = pagarAberto.filter((c) => c.vencimento >= semana.de && c.vencimento <= semana.ate).sort((a, b) => a.vencimento.localeCompare(b.vencimento))
  const recSemana = receberAberto.filter((c) => c.vencimento >= semana.de && c.vencimento <= semana.ate).sort((a, b) => a.vencimento.localeCompare(b.vencimento))
  const retornosMes = db.retornos.filter((r) => !r.realizadoEm && r.previsao.startsWith(mesKey)).sort((a, b) => a.previsao.localeCompare(b.previsao))

  const meses = ultimosMeses(6)
  const entradas = meses.map((m) => sum(db.receber.filter((c) => c.pagoEm?.startsWith(m.key)), (c) => c.valor))
  const saidas = meses.map((m) => sum(db.pagar.filter((c) => c.pagoEm?.startsWith(m.key)), (c) => c.valor))
  const semanaLabel = `${dateBR(semana.de).slice(0, 5)} a ${dateBR(semana.ate).slice(0, 5)}`

  return (
    <div className="flex flex-col gap-4 page-body">
      {avisos.length > 0 && (
        <div className="flex flex-col gap-2">
          {avisos.map((a) => (
            <div key={a.id} className="flex gap-3 rounded-xl bg-accent p-4">
              <Megaphone className="mt-0.5 size-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="text-sm font-semibold">{a.titulo}</p>
                {a.texto && <p className="text-sm break-words whitespace-pre-wrap text-foreground/75">{a.texto}</p>}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Agendados hoje" value={agHoje.length} icon={<CalendarDays />} onClick={() => navigate("/app/agenda")} />
        <StatTile label="Pacientes ativos" value={db.pacientes.filter((p) => p.ativo).length} icon={<Users />} onClick={() => navigate("/app/pacientes")} />
        <StatTile
          label={`A receber (${receberVencido.length} vencidas)`}
          value={money(sum(receberAberto, (c) => c.valor))}
          icon={<HandCoins />}
          tone={receberVencido.length ? "bad" : "ok"}
          onClick={() => navigate("/app/receber")}
        />
        <StatTile label="A pagar nos próximos 7 dias" value={money(sum(pagar7, (c) => c.valor))} icon={<ReceiptText />} tone="warn" onClick={() => navigate("/app/pagar")} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Agenda de hoje</CardTitle>
            <Button variant="outline" size="sm" onClick={() => navigate("/app/agenda")}>
              Abrir agenda
            </Button>
          </CardHeader>
          <CardContent className="px-0">
            {agHoje.length === 0 ? (
              <EmptyState text="Nenhum paciente agendado para hoje." />
            ) : (
              <ul className="divide-y">
                {agHoje.map((a) => {
                  const st = STATUS_AGENDA[a.status]
                  const pr = prest(a.prestadorId)
                  return (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => navigate(a.pacienteId ? "/app/pacientes/" + a.pacienteId : "/app/agenda?data=" + a.data)}
                        className="flex w-full items-center gap-4 px-5 py-3 text-left transition-colors hover:bg-muted"
                      >
                        <span className="w-11 font-medium text-foreground tabular-nums">{a.hora}</span>
                        <span className="h-6 w-1 rounded-full" style={{ background: pr?.cor ?? "#ccc" }} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium wrap-anywhere" title={pac(a.pacienteId)?.nome}>{nomeNaAgenda(a, nomeCurto(a.pacienteId))}</span>
                          <span className="block text-xs text-muted-foreground">{pr?.apelido}</span>
                        </span>
                        <StatusPill tone={st.tone}>{st.label}</StatusPill>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <CardBox title="Entradas e saídas" sub="6 meses" className="h-fit">
          <BarChart
            labels={meses.map((m) => m.label)}
            height={170}
            format={fmtMoney}
            ariaLabel="Gráfico de entradas e saídas por mês"
            series={[
              { name: "Entradas", values: entradas, color: "var(--primary)" },
              { name: "Saídas", values: saidas, color: "var(--destructive)" },
            ]}
          />
        </CardBox>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CardBox title="Aniversários da semana" sub={semanaLabel} icon={<Cake className="text-primary" />}>
          <SimpleList
            items={anivSemana}
            empty="Nenhum aniversariante nesta semana."
            render={({ p, data }) => (
              <li key={p.id} className="flex justify-between gap-2">
                <a className="min-w-0 text-link wrap-anywhere hover:underline" title={p.nome} href={"#/app/pacientes/" + p.id}>{nomeCurto(p.id)}</a>
                <span className={data === hoje ? "shrink-0 font-semibold text-primary" : "shrink-0 text-muted-foreground"}>
                  {data === hoje ? "Hoje!" : dateBR(data).slice(0, 5)}
                </span>
              </li>
            )}
          />
        </CardBox>

        <CardBox title="Aniversariantes do mês" icon={<Cake className="text-primary" />}>
          <SimpleList
            items={aniversariantes}
            empty="Nenhum aniversariante este mês."
            render={(p) => (
              <li key={p.id} className="flex justify-between gap-2">
                <a className="min-w-0 text-link wrap-anywhere hover:underline" title={p.nome} href={"#/app/pacientes/" + p.id}>{nomeCurto(p.id)}</a>
                <span className="shrink-0 text-muted-foreground">{dateBR(p.nascimento).slice(0, 5)}</span>
              </li>
            )}
          />
        </CardBox>

        <CardBox title="Atendidos ontem" icon={<UserCheck className="text-success" />}>
          <SimpleList
            items={atendidosOntem}
            empty="Nenhum atendimento registrado ontem."
            render={(a) => (
              <li key={a.id} className="flex justify-between gap-2">
                <a className="min-w-0 text-link wrap-anywhere hover:underline" title={pac(a.pacienteId)?.nome} href={"#/app/pacientes/" + a.pacienteId}>{nomeCurto(a.pacienteId)}</a>
                <span className="shrink-0 text-muted-foreground">{a.hora} · {prest(a.prestadorId)?.apelido}</span>
              </li>
            )}
          />
        </CardBox>

        <CardBox title="Retornos do mês" sub={String(retornosMes.length)} icon={<CalendarClock className="text-primary" />}>
          <SimpleList
            items={retornosMes.slice(0, 12)}
            empty="Nenhum retorno pendente neste mês."
            render={(r) => (
              <li key={r.id} className="flex justify-between gap-2">
                <a className="min-w-0 text-link wrap-anywhere hover:underline" title={pac(r.pacienteId)?.nome} href={"#/app/pacientes/" + r.pacienteId}>{nomeCurto(r.pacienteId)}</a>
                <span className={r.previsao < hoje ? "shrink-0 text-destructive" : "shrink-0 text-muted-foreground"}>{dateBR(r.previsao).slice(0, 5)}</span>
              </li>
            )}
          />
        </CardBox>

        <CardBox title="A pagar na semana" sub={semanaLabel} icon={<ReceiptText className="text-warning" />}>
          <SimpleList
            items={despSemana}
            empty="Nenhuma conta a pagar nesta semana."
            render={(c) => (
              <li key={c.id} className="flex justify-between gap-2">
                <span className="min-w-0 wrap-anywhere">{dateBR(c.vencimento).slice(0, 5)} · {c.fornecedor || c.descricao}</span>
                <span className={c.vencimento < hoje ? "shrink-0 font-semibold text-destructive" : "shrink-0 font-semibold"}>{money(c.valor)}</span>
              </li>
            )}
          />
        </CardBox>

        <CardBox title="A receber na semana" sub={semanaLabel} icon={<HandCoins className="text-success" />}>
          <SimpleList
            items={recSemana}
            empty="Nenhum recebimento previsto nesta semana."
            render={(c) => (
              <li key={c.id} className="flex justify-between gap-2">
                <span className="min-w-0 wrap-anywhere" title={pac(c.pacienteId)?.nome}>{dateBR(c.vencimento).slice(0, 5)} · {c.pacienteId ? nomeCurto(c.pacienteId) : c.descricao}</span>
                <span className={c.vencimento < hoje ? "shrink-0 font-semibold text-destructive" : "shrink-0 font-semibold text-success"}>{money(c.valor)}</span>
              </li>
            )}
          />
        </CardBox>

        <CardBox title="Estoque baixo" icon={<AlertTriangle className="text-warning" />}>
          <SimpleList
            items={estoqueBaixo}
            empty="Todos os itens acima do mínimo."
            render={(p) => (
              <li key={p.id} className="flex justify-between gap-2">
                <span className="min-w-0 wrap-anywhere">{p.nome}</span>
                <span className="shrink-0 font-semibold text-destructive">{p.quantidade} {p.unidade}</span>
              </li>
            )}
          />
        </CardBox>

        <CardBox title="Recebimentos vencidos" icon={<HandCoins className="text-destructive" />}>
          <SimpleList
            items={receberVencido}
            empty="Nenhuma conta vencida."
            render={(c) => (
              <li key={c.id} className="flex justify-between gap-2">
                <span className="min-w-0 wrap-anywhere" title={pac(c.pacienteId)?.nome}>{c.pacienteId ? nomeCurto(c.pacienteId) : c.descricao}</span>
                <span className="shrink-0 font-semibold text-destructive">{money(c.valor)}</span>
              </li>
            )}
          />
        </CardBox>
      </div>
    </div>
  )
}

// ---- Painel -------------------------------------------------------------------

function AbaPainel({ db, hoje, prestadorId, filtro }: { db: DB; hoje: string; prestadorId: string; filtro: React.ReactNode }) {
  const nomeCurto = React.useMemo(() => nomesCurtos(db.pacientes), [db.pacientes])
  const mesKey = hoje.slice(0, 7)
  const doPrest = (id?: string) => !prestadorId || id === prestadorId
  const pacientes = db.pacientes.filter((p) => p.ativo && doPrest(p.prestadorId))
  const novos = db.pacientes.filter((p) => p.criadoEm.startsWith(mesKey) && doPrest(p.prestadorId))
  const agMes = db.agendamentos.filter((a) => a.data.startsWith(mesKey) && doPrest(a.prestadorId))
  const atendidos = agMes.filter((a) => a.status === "atendido").length
  const faltas = agMes.filter((a) => a.status === "faltou").length
  const taxa = atendidos + faltas ? pct(atendidos, atendidos + faltas) : 0
  const recebido = sum(db.receber.filter((c) => c.pagoEm?.startsWith(mesKey)), (c) => c.valor)
  const orcAbertos = db.tratamentos.filter((t) => t.situacao === "pendente" && doPrest(t.prestadorId))
  const valorOrc = sum(orcAbertos, (t) => valorTratamento(db, t).liquido)
  const producao = sum(db.fichaItens.filter((i) => i.status === "realizado" && i.data.startsWith(mesKey) && doPrest(i.prestadorId)), (i) => i.valor)
  const aReceber = sum(db.receber.filter((c) => !c.pagoEm && c.vencimento.startsWith(mesKey)), (c) => c.valor)

  return (
    <div className="flex flex-col gap-4 page-body">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Indicadores do mês atual. O filtro de profissional vale para pacientes, agenda, produção e orçamentos.</p>
        {filtro}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Pacientes ativos" value={pacientes.length} icon={<Users />} onClick={() => navigate("/app/pacientes")} />
        <StatTile label="Novos pacientes no mês" value={novos.length} icon={<UserPlus />} tone="ok" />
        <StatTile label="Agendamentos no mês" value={agMes.filter((a) => a.status !== "desmarcado").length} icon={<CalendarCheck2 />} onClick={() => navigate("/app/agenda")} />
        <StatTile label={`Comparecimento (${atendidos} de ${atendidos + faltas})`} value={fmtPct(taxa)} icon={<Percent />} tone={taxa >= 80 || !(atendidos + faltas) ? "ok" : taxa >= 60 ? "warn" : "bad"} />
        <StatTile label="Recebido no mês" value={money(recebido)} icon={<Wallet />} tone="ok" onClick={() => navigate("/app/receber")} />
        <StatTile label="A receber no mês (em aberto)" value={money(aReceber)} icon={<HandCoins />} tone="warn" />
        <StatTile label="Produção realizada no mês" value={money(producao)} icon={<BarChart3 />} />
        <StatTile label={`Orçamentos em aberto (${orcAbertos.length})`} value={money(valorOrc)} icon={<ClipboardList />} tone="warn" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CardBox title="Agendamentos do mês por situação">
          <DonutChart
            data={STATUS_LIST.map((s) => ({ label: STATUS_AGENDA[s].label, value: agMes.filter((a) => a.status === s).length, color: STATUS_AGENDA[s].color }))}
          />
        </CardBox>
        <CardBox title="Orçamentos em aberto mais recentes">
          <SimpleList
            items={[...orcAbertos].sort((a, b) => b.abertura.localeCompare(a.abertura)).slice(0, 8)}
            empty="Nenhum orçamento pendente."
            render={(t) => (
              <li key={t.id} className="flex justify-between gap-2">
                <a className="min-w-0 text-link wrap-anywhere hover:underline" title={db.pacientes.find((p) => p.id === t.pacienteId)?.nome} href={"#/app/pacientes/" + t.pacienteId}>
                  {nomeCurto(t.pacienteId)} · {t.titulo}
                </a>
                <span className="shrink-0 font-semibold">{money(valorTratamento(db, t).liquido)}</span>
              </li>
            )}
          />
        </CardBox>
      </div>
    </div>
  )
}

// ---- Análise de agenda --------------------------------------------------------

function AbaAgenda({ db, prestadorId, filtro }: { db: DB; prestadorId: string; filtro: React.ReactNode }) {
  const meses = ultimosMeses(6)
  const ags = db.agendamentos.filter((a) => a.data >= meses[0].de && a.data <= meses[5].ate && (!prestadorId || a.prestadorId === prestadorId))
  const porPrest = groupBy(ags, (a) => a.prestadorId)
  const linhas = [...porPrest.entries()]
    .map(([id, as]) => {
      const p = db.prestadores.find((x) => x.id === id)
      const at = as.filter((a) => a.status === "atendido").length
      const fa = as.filter((a) => a.status === "faltou").length
      return { id, nome: p ? p.apelido || p.nome : "Profissional removido", cor: p?.cor, total: as.length, at, fa, de: as.filter((a) => a.status === "desmarcado").length, taxa: at + fa ? pct(at, at + fa) : 0 }
    })
    .sort((a, b) => b.total - a.total)
  const comparec = meses.map((m) => {
    const doMes = ags.filter((a) => a.data.startsWith(m.key))
    const at = doMes.filter((a) => a.status === "atendido").length
    const fa = doMes.filter((a) => a.status === "faltou").length
    return at + fa ? Math.round(pct(at, at + fa) * 10) / 10 : 0
  })

  return (
    <div className="flex flex-col gap-4 page-body">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Últimos 6 meses ({dateBR(meses[0].de)} a {dateBR(meses[5].ate)}).</p>
        {filtro}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CardBox title="Agendamentos por mês e situação" className="lg:col-span-2">
          <BarChart
            stacked
            height={220}
            labels={meses.map((m) => m.label)}
            series={STATUS_LIST.map((s) => ({ name: STATUS_AGENDA[s].label, color: STATUS_AGENDA[s].color, values: meses.map((m) => ags.filter((a) => a.data.startsWith(m.key) && a.status === s).length) }))}
            ariaLabel="Agendamentos por mês e situação"
          />
        </CardBox>
        <CardBox title="Agendamentos por profissional">
          <BarChart
            height={200}
            labels={linhas.map((l) => l.nome)}
            series={[
              { name: "Atendidos", values: linhas.map((l) => l.at), color: STATUS_AGENDA.atendido.color },
              { name: "Faltas", values: linhas.map((l) => l.fa), color: STATUS_AGENDA.faltou.color },
              { name: "Desmarcados", values: linhas.map((l) => l.de), color: STATUS_AGENDA.desmarcado.color },
            ]}
            ariaLabel="Agendamentos por profissional"
          />
        </CardBox>
        <CardBox title="Taxa de comparecimento por mês">
          <LineChart height={200} labels={meses.map((m) => m.label)} series={[{ name: "Comparecimento", values: comparec, color: "var(--success)" }]} format={fmtPct} ariaLabel="Comparecimento por mês" />
        </CardBox>
        <CardBox title="Resumo por profissional" className="lg:col-span-2">
          {linhas.length === 0 ? (
            <p className="text-muted-foreground">Nenhum agendamento no período.</p>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Profissional</TableHead>
                      <TableHead className="text-right">Agendamentos</TableHead>
                      <TableHead className="text-right">Atendidos</TableHead>
                      <TableHead className="text-right">Faltas</TableHead>
                      <TableHead className="text-right">Desmarcados</TableHead>
                      <TableHead className="text-right">Comparecimento</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {linhas.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell>
                          <span className="flex items-center gap-2">
                            <span className="size-2.5 shrink-0 rounded-full" style={{ background: l.cor ?? "#ccc" }} />
                            {l.nome}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">{l.total}</TableCell>
                        <TableCell className="text-right">{l.at}</TableCell>
                        <TableCell className="text-right">{l.fa}</TableCell>
                        <TableCell className="text-right">{l.de}</TableCell>
                        <TableCell className="text-right font-semibold">{l.at + l.fa ? fmtPct(l.taxa) : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="-mx-4">
                <ListaMovel ate="md">
                  {linhas.map((l) => (
                    <ItemMovel
                      key={l.id}
                      inicio={<span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: l.cor ?? "#ccc" }} />}
                      titulo={l.nome}
                      detalhe={`${l.total} agendamentos · ${l.at} atendidos · ${l.fa} faltas · ${l.de} desmarcados`}
                      valor={l.at + l.fa ? fmtPct(l.taxa) : "—"}
                      status={<span className="text-xs text-muted-foreground">comparecimento</span>}
                    />
                  ))}
                </ListaMovel>
              </div>
            </>
          )}
        </CardBox>
      </div>
    </div>
  )
}

// ---- Análise de vendas --------------------------------------------------------

function AbaVendas({ db, prestadorId, filtro }: { db: DB; prestadorId: string; filtro: React.ReactNode }) {
  const meses = ultimosMeses(6)
  const trats = db.tratamentos.filter((t) => !prestadorId || t.prestadorId === prestadorId)
  const foiAprovado = (t: (typeof trats)[number]) => !!t.aprovadoEm || t.situacao === "aprovado" || t.situacao === "finalizado"
  const dataAprov = (t: (typeof trats)[number]) => t.aprovadoEm || (foiAprovado(t) ? t.abertura : "")
  const abertos = meses.map((m) => trats.filter((t) => t.abertura.startsWith(m.key)).length)
  const aprovados = meses.map((m) => trats.filter((t) => dataAprov(t).startsWith(m.key)).length)
  const valorAprov = meses.map((m) => sum(trats.filter((t) => dataAprov(t).startsWith(m.key)), (t) => valorTratamento(db, t).liquido))

  const periodo = trats.filter((t) => t.abertura >= meses[0].de && t.abertura <= meses[5].ate)
  const porPrest = groupBy(periodo, (t) => t.prestadorId ?? "")
  const linhas = [...porPrest.entries()]
    .map(([id, ts]) => {
      const p = db.prestadores.find((x) => x.id === id)
      const ap = ts.filter(foiAprovado)
      const orcado = sum(ts, (t) => valorTratamento(db, t).liquido)
      const aprovado = sum(ap, (t) => valorTratamento(db, t).liquido)
      return { id, nome: p ? p.apelido || p.nome : id ? "Profissional removido" : "Sem profissional", qtd: ts.length, ap: ap.length, conv: pct(ap.length, ts.length), orcado, aprovado }
    })
    .sort((a, b) => b.aprovado - a.aprovado)
  const totQtd = sum(linhas, (l) => l.qtd)
  const totAp = sum(linhas, (l) => l.ap)

  return (
    <div className="flex flex-col gap-4 page-body">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Tratamentos (orçamentos) dos últimos 6 meses.</p>
        {filtro}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Orçamentos abertos (6 meses)" value={totQtd} icon={<ClipboardList />} />
        <StatTile label="Aprovados (6 meses)" value={totAp} icon={<CalendarCheck2 />} tone="ok" />
        <StatTile label="Conversão" value={fmtPct(pct(totAp, totQtd))} icon={<Percent />} tone="info" />
        <StatTile label="Valor aprovado (6 meses)" value={money(sum(valorAprov, (v) => v))} icon={<Wallet />} tone="ok" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CardBox title="Tratamentos abertos × aprovados por mês">
          <BarChart
            height={210}
            labels={meses.map((m) => m.label)}
            series={[
              { name: "Abertos", values: abertos, color: "var(--chart-3)" },
              { name: "Aprovados", values: aprovados, color: "var(--primary)" },
            ]}
            ariaLabel="Tratamentos abertos e aprovados por mês"
          />
        </CardBox>
        <CardBox title="Valor aprovado por mês">
          <LineChart height={210} labels={meses.map((m) => m.label)} series={[{ name: "Valor aprovado", values: valorAprov, color: "var(--success)" }]} format={fmtMoney} ariaLabel="Valor aprovado por mês" />
        </CardBox>
        <CardBox title="Conversão por profissional" className="lg:col-span-2">
          {linhas.length === 0 ? (
            <p className="text-muted-foreground">Nenhum tratamento aberto no período.</p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
              <>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Profissional</TableHead>
                        <TableHead className="text-right">Orçamentos</TableHead>
                        <TableHead className="text-right">Aprovados</TableHead>
                        <TableHead className="text-right">Conversão</TableHead>
                        <TableHead className="text-right">Valor orçado</TableHead>
                        <TableHead className="text-right">Valor aprovado</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {linhas.map((l) => (
                        <TableRow key={l.id}>
                          <TableCell>{l.nome}</TableCell>
                          <TableCell className="text-right">{l.qtd}</TableCell>
                          <TableCell className="text-right">{l.ap}</TableCell>
                          <TableCell className="text-right font-semibold">{fmtPct(l.conv)}</TableCell>
                          <TableCell className="text-right whitespace-nowrap">{money(l.orcado)}</TableCell>
                          <TableCell className="text-right whitespace-nowrap">{money(l.aprovado)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="-mx-4 md:hidden">
                  <ListaMovel ate="md">
                    {linhas.map((l) => (
                      <ItemMovel
                        key={l.id}
                        titulo={l.nome}
                        detalhe={
                          <>
                            {l.ap} de {l.qtd} orçamento(s) aprovado(s)
                            <span className="block">{money(l.aprovado)} de {money(l.orcado)}</span>
                          </>
                        }
                        valor={fmtPct(l.conv)}
                        status={<span className="text-xs text-muted-foreground">conversão</span>}
                      />
                    ))}
                  </ListaMovel>
                </div>
              </>
              <HBarChart data={linhas.map((l) => ({ label: l.nome, value: Math.round(l.conv * 10) / 10 }))} format={fmtPct} />
            </div>
          )}
        </CardBox>
      </div>
    </div>
  )
}

// ---- Análise financeira -------------------------------------------------------

function AbaFinanceira({ db }: { db: DB }) {
  const meses = ultimosMeses(6)
  const receitas = meses.map((m) => sum(db.receber.filter((c) => c.pagoEm?.startsWith(m.key)), (c) => c.valor))
  const despesas = meses.map((m) => sum(db.pagar.filter((c) => c.pagoEm?.startsWith(m.key)), (c) => c.valor))
  const resultado = receitas.map((r, i) => r - despesas[i])
  const despPeriodo = db.pagar.filter((c) => c.pagoEm && c.pagoEm >= meses[0].de && c.pagoEm <= meses[5].ate)
  const porCat = [...groupBy(despPeriodo, (c) => c.categoria?.trim() || "Sem categoria").entries()].map(([k, cs]) => ({ label: k, value: sum(cs, (c) => c.valor) }))
  const totRec = sum(receitas, (v) => v)
  const totDesp = sum(despesas, (v) => v)

  return (
    <div className="flex flex-col gap-4 page-body">
      <p className="text-sm text-muted-foreground">Valores efetivamente recebidos e pagos nos últimos 6 meses ({dateBR(meses[0].de)} a {dateBR(meses[5].ate)}).</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 max-sm:[&>:last-child:nth-child(odd)]:col-span-2">
        <StatTile label="Receitas (6 meses)" value={money(totRec)} icon={<HandCoins />} tone="ok" />
        <StatTile label="Despesas (6 meses)" value={money(totDesp)} icon={<ReceiptText />} tone="bad" />
        <StatTile label="Resultado (6 meses)" value={money(totRec - totDesp)} icon={<Wallet />} tone={totRec - totDesp < 0 ? "bad" : "info"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CardBox title="Receitas × despesas por mês">
          <BarChart
            height={220}
            labels={meses.map((m) => m.label)}
            format={fmtMoney}
            series={[
              { name: "Receitas", values: receitas, color: "var(--primary)" },
              { name: "Despesas", values: despesas, color: "var(--destructive)" },
            ]}
            ariaLabel="Receitas e despesas por mês"
          />
        </CardBox>
        <CardBox title="Despesas por categoria (6 meses)">
          <DonutChart data={porCat.sort((a, b) => b.value - a.value)} format={fmtMoney} />
        </CardBox>
        <CardBox title="Resultado mensal" className="lg:col-span-2">
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mês</TableHead>
                    <TableHead className="text-right">Receitas</TableHead>
                    <TableHead className="text-right">Despesas</TableHead>
                    <TableHead className="text-right">Resultado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {meses.map((m, i) => (
                    <TableRow key={m.key}>
                      <TableCell>{m.label}</TableCell>
                      <TableCell className="text-right whitespace-nowrap text-success">{money(receitas[i])}</TableCell>
                      <TableCell className="text-right whitespace-nowrap text-destructive">{money(despesas[i])}</TableCell>
                      <TableCell className={"text-right font-semibold whitespace-nowrap " + (resultado[i] < 0 ? "text-destructive" : "")}>{money(resultado[i])}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="-mx-4">
              <ListaMovel ate="md">
                {meses.map((m, i) => (
                  <ItemMovel
                    key={m.key}
                    titulo={m.label}
                    detalhe={
                      <>
                        Receitas {money(receitas[i])}
                        <span className="block">Despesas {money(despesas[i])}</span>
                      </>
                    }
                    valor={<span className={resultado[i] < 0 ? "text-destructive" : undefined}>{money(resultado[i])}</span>}
                  />
                ))}
              </ListaMovel>
            </div>
        </CardBox>
      </div>
    </div>
  )
}
