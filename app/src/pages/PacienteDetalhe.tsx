import * as React from "react"
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CalendarPlus,
  ClipboardCheck,
  ClipboardList,
  HandCoins,
  History,
  Mail,
  Pencil,
  Phone,
  Stethoscope,
  UserRound,
  UserX,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ConfirmDelete, EmptyState, PageHeader, StatTile, StatusPill } from "@/components/common"
import { STATUS_AGENDA } from "@/lib/agenda"
import { todayISO, updateDB, useDB, type Agendamento, type Paciente } from "@/lib/db"
import { age, dateBR, money, weekdayBR } from "@/lib/format"
import { appSegments, navigate, usePath, useQuery } from "@/lib/router"
import { cn } from "@/lib/utils"
import { AnamneseEditor } from "@/pages/Anamnese"
import { FichaClinicaEditor } from "@/pages/FichaClinica"
import { PacienteFormDialog } from "@/pages/PacienteForm"
import { alertasAnamnese, cpfValido, ultimaAnamnese, ultimoProximo } from "@/pages/paciente/util"

const TABS = ["dados", "anamnese", "ficha", "agendamentos", "financeiro"] as const
type Tab = (typeof TABS)[number]

export default function PacienteDetalhe() {
  const path = usePath()
  const id = appSegments(path)[1]
  const tabQuery = useQuery().get("tab")
  const db = useDB()
  const paciente = db.pacientes.find((p) => p.id === id)
  const [tab, setTab] = React.useState<Tab>(TABS.includes(tabQuery as Tab) ? (tabQuery as Tab) : "dados")
  const [editOpen, setEditOpen] = React.useState(false)

  if (!paciente) {
    return (
      <div>
        <PageHeader title="Paciente não encontrado" icon={<UserX />}>
          <Button variant="outline" size="sm" onClick={() => navigate("/app/pacientes")}>
            <ArrowLeft /> Voltar à lista
          </Button>
        </PageHeader>
        <EmptyState text="Este paciente não existe ou foi excluído.">
          <Button variant="outline" size="sm" onClick={() => navigate("/app/pacientes")}>
            Ir para o cadastro de pacientes
          </Button>
        </EmptyState>
      </div>
    )
  }

  const idade = age(paciente.nascimento)
  const fone = paciente.celular || paciente.telefone
  const alertas = alertasAnamnese(ultimaAnamnese(paciente.id, db.anamneses))

  function excluir(p: Paciente) {
    updateDB((d) => ({
      ...d,
      pacientes: d.pacientes.filter((x) => x.id !== p.id),
      anamneses: d.anamneses.filter((x) => x.pacienteId !== p.id),
      fichaItens: d.fichaItens.filter((x) => x.pacienteId !== p.id),
      evolucoes: d.evolucoes.filter((x) => x.pacienteId !== p.id),
      agendamentos: d.agendamentos.filter((x) => x.pacienteId !== p.id || x.data < todayISO()),
    }))
    toast.success(`Paciente ${p.nome} excluído.`)
    navigate("/app/pacientes")
  }

  return (
    <div>
      <PageHeader
        title={paciente.nome}
        icon={<UserRound />}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            {idade != null && <span>{idade} anos</span>}
            {fone && (
              <a href={`tel:${fone.replace(/\D/g, "")}`} className="flex items-center gap-1 hover:text-primary">
                <Phone className="size-3" /> {fone}
              </a>
            )}
            {paciente.convenio && <span>{paciente.convenio}</span>}
            {!paciente.ativo && <StatusPill tone="muted">Inativo</StatusPill>}
          </span>
        }
      >
        <Button variant="ghost" size="sm" onClick={() => navigate("/app/pacientes")}>
          <ArrowLeft /> Lista
        </Button>
        <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
          <Pencil /> Editar
        </Button>
        <Button variant="outline" size="sm" onClick={() => navigate("/app/tratamentos?paciente=" + paciente.id)}>
          <ClipboardCheck /> Tratamentos
        </Button>
        <Button variant="outline" size="sm" onClick={() => navigate("/app/retornos?paciente=" + paciente.id)}>
          <CalendarClock /> Retornos
        </Button>
        <Button variant="outline" size="sm" onClick={() => navigate("/app/timeline?paciente=" + paciente.id)}>
          <History /> Timeline
        </Button>
        <Button size="sm" onClick={() => navigate("/app/agenda?paciente=" + paciente.id)}>
          <CalendarPlus /> Agendar
        </Button>
        <ConfirmDelete
          size="sm"
          what={`o paciente ${paciente.nome} (anamneses, ficha clínica e evoluções também serão excluídas; lançamentos financeiros são mantidos)`}
          onConfirm={() => excluir(paciente)}
        />
      </PageHeader>

      {alertas.length > 0 && (
        <div className="mx-4 mt-4 flex flex-wrap items-center gap-2 rounded-[3px] border border-destructive/40 bg-destructive/5 px-3 py-2 text-[12px]">
          <span className="flex items-center gap-1 font-bold text-destructive">
            <AlertTriangle className="size-4" /> Alertas da anamnese:
          </span>
          {alertas.map((a) => (
            <StatusPill key={a.label} tone="bad">
              {a.label}
            </StatusPill>
          ))}
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="gap-0 p-4">
        <div className="-mx-4 overflow-x-auto px-4 pb-1">
          <TabsList>
            <TabsTrigger value="dados" className="px-3 text-[12px]">
              <UserRound /> Dados
            </TabsTrigger>
            <TabsTrigger value="anamnese" className="px-3 text-[12px]">
              <ClipboardList /> Anamnese
            </TabsTrigger>
            <TabsTrigger value="ficha" className="px-3 text-[12px]">
              <Stethoscope /> Ficha clínica
            </TabsTrigger>
            <TabsTrigger value="agendamentos" className="px-3 text-[12px]">
              <CalendarPlus /> Agendamentos
            </TabsTrigger>
            <TabsTrigger value="financeiro" className="px-3 text-[12px]">
              <HandCoins /> Financeiro
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="dados" className="pt-3">
          <DadosTab paciente={paciente} onEdit={() => setEditOpen(true)} />
        </TabsContent>
        <TabsContent value="anamnese" className="pt-3">
          <AnamneseEditor pacienteId={paciente.id} />
        </TabsContent>
        <TabsContent value="ficha" className="pt-3">
          <FichaClinicaEditor pacienteId={paciente.id} />
        </TabsContent>
        <TabsContent value="agendamentos" className="pt-3">
          <AgendamentosTab pacienteId={paciente.id} />
        </TabsContent>
        <TabsContent value="financeiro" className="pt-3">
          <FinanceiroTab pacienteId={paciente.id} />
        </TabsContent>
      </Tabs>

      <PacienteFormDialog open={editOpen} onOpenChange={setEditOpen} pacienteId={paciente.id} />
    </div>
  )
}

function Info({ label, children, className }: { label: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[11px] font-bold text-label">{label}</dt>
      <dd className="text-[13px] break-words text-foreground">{children || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  )
}

function DadosTab({ paciente: p, onEdit }: { paciente: Paciente; onEdit: () => void }) {
  const db = useDB()
  const idade = age(p.nascimento)
  const { ultimo, proximo } = ultimoProximo(p.id, db.agendamentos)
  const cpfInvalido = !!p.cpf && !cpfValido(p.cpf)
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <Card className="rounded-[3px] lg:col-span-2">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-[13px] font-bold">Dados cadastrais</CardTitle>
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Pencil /> Editar
          </Button>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
            <Info label="Nome" className="sm:col-span-2 xl:col-span-3">{p.nome}</Info>
            <Info label="Nascimento">{p.nascimento ? `${dateBR(p.nascimento)}${idade != null ? ` (${idade} anos)` : ""}` : ""}</Info>
            <Info label="Sexo">{p.sexo === "F" ? "Feminino" : p.sexo === "M" ? "Masculino" : ""}</Info>
            <Info label="CPF">
              {p.cpf && (
                <span className="flex items-center gap-1">
                  {p.cpf}
                  {cpfInvalido && (
                    <span className="flex items-center gap-0.5 text-[11px] text-destructive">
                      <AlertTriangle className="size-3" /> inválido
                    </span>
                  )}
                </span>
              )}
            </Info>
            <Info label="Celular">{p.celular}</Info>
            <Info label="Telefone">{p.telefone}</Info>
            <Info label="E-mail">
              {p.email && (
                <a href={`mailto:${p.email}`} className="flex items-center gap-1 text-link hover:underline">
                  <Mail className="size-3 shrink-0" /> <span className="truncate">{p.email}</span>
                </a>
              )}
            </Info>
            <Info label="Endereço" className="sm:col-span-2">{p.endereco}</Info>
            <Info label="Cidade">{p.cidade}</Info>
            <Info label="Convênio">{p.convenio || "Particular"}</Info>
            <Info label="Situação">{p.ativo ? "Ativo" : "Inativo"}</Info>
            <Info label="Cadastrado em">{dateBR(p.criadoEm)}</Info>
            <Info label="Observações" className="sm:col-span-2 xl:col-span-3">
              {p.observacoes && <span className="whitespace-pre-wrap">{p.observacoes}</span>}
            </Info>
          </dl>
        </CardContent>
      </Card>
      <Card className="h-fit rounded-[3px]">
        <CardHeader>
          <CardTitle className="text-[13px] font-bold">Resumo</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3">
            <Info label="Próximo agendamento">
              {proximo && (
                <span className="font-bold text-primary">
                  {dateBR(proximo.data)} às {proximo.hora} ({weekdayBR(proximo.data, "short")})
                </span>
              )}
            </Info>
            <Info label="Último agendamento">{ultimo && `${dateBR(ultimo.data)} às ${ultimo.hora} — ${STATUS_AGENDA[ultimo.status].label}`}</Info>
            <Info label="Procedimentos na ficha">
              {String(db.fichaItens.filter((i) => i.pacienteId === p.id).length)}
            </Info>
            <Info label="Em aberto no financeiro">
              {money(db.receber.filter((c) => c.pacienteId === p.id && !c.pagoEm).reduce((s, c) => s + c.valor, 0))}
            </Info>
          </dl>
        </CardContent>
      </Card>
    </div>
  )
}

function AgendamentosTab({ pacienteId }: { pacienteId: string }) {
  const db = useDB()
  const hoje = todayISO()
  const todos = db.agendamentos
    .filter((a) => a.pacienteId === pacienteId)
    .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))
  const futuros = todos.filter((a) => a.data >= hoje)
  const passados = todos.filter((a) => a.data < hoje).reverse()

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <ListaAgendamentos titulo={`Próximos (${futuros.length})`} lista={futuros} vazio="Nenhum agendamento futuro.">
        <Button size="sm" onClick={() => navigate("/app/agenda?paciente=" + pacienteId)}>
          <CalendarPlus /> Agendar
        </Button>
      </ListaAgendamentos>
      <ListaAgendamentos titulo={`Histórico (${passados.length})`} lista={passados} vazio="Nenhum agendamento anterior." />
    </div>
  )
}

function ListaAgendamentos({
  titulo,
  lista,
  vazio,
  children,
}: {
  titulo: string
  lista: Agendamento[]
  vazio: string
  children?: React.ReactNode
}) {
  const db = useDB()
  return (
    <Card className="h-fit rounded-[3px]">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-[13px] font-bold">{titulo}</CardTitle>
        {children}
      </CardHeader>
      <CardContent className="px-0">
        {lista.length === 0 ? (
          <p className="px-4 text-[12px] text-muted-foreground">{vazio}</p>
        ) : (
          <ul className="divide-y border-y">
            {lista.map((a) => {
              const st = STATUS_AGENDA[a.status]
              const pr = db.prestadores.find((p) => p.id === a.prestadorId)
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => navigate("/app/agenda?data=" + a.data)}
                    className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted"
                  >
                    <span className="w-24 shrink-0">
                      <span className="block text-[13px] font-bold text-foreground">{dateBR(a.data)}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        {weekdayBR(a.data, "short")} · {a.hora}
                      </span>
                    </span>
                    <span className="h-7 w-1 shrink-0 rounded-full" style={{ background: pr?.cor ?? "#ccc" }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px]">{pr?.apelido || pr?.nome || "—"}</span>
                      {a.observacao && <span className="block truncate text-[11px] text-muted-foreground">{a.observacao}</span>}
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
  )
}

function FinanceiroTab({ pacienteId }: { pacienteId: string }) {
  const db = useDB()
  const hoje = todayISO()
  const contas = db.receber
    .filter((c) => c.pacienteId === pacienteId)
    .sort((a, b) => b.vencimento.localeCompare(a.vencimento))
  const abertas = contas.filter((c) => !c.pagoEm)
  const vencidas = abertas.filter((c) => c.vencimento < hoje)
  const pagas = contas.filter((c) => c.pagoEm)
  const soma = (l: typeof contas) => l.reduce((s, c) => s + c.valor, 0)

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label={`Em aberto (${abertas.length})`} value={money(soma(abertas))} tone="warn" />
        <StatTile label={`Vencido (${vencidas.length})`} value={money(soma(vencidas))} tone={vencidas.length ? "bad" : "ok"} />
        <StatTile label={`Pago (${pagas.length})`} value={money(soma(pagas))} tone="ok" />
      </div>
      <Card className="rounded-[3px]">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-[13px] font-bold">Contas a receber do paciente</CardTitle>
          <Button variant="outline" size="sm" onClick={() => navigate("/app/receber")}>
            <HandCoins /> Abrir contas a receber
          </Button>
        </CardHeader>
        <CardContent className="px-0">
          {contas.length === 0 ? (
            <EmptyState text="Nenhum lançamento financeiro para este paciente.">
              <p className="max-w-sm text-[12px]">
                Gere contas a partir do plano de tratamento na aba Ficha clínica.
              </p>
            </EmptyState>
          ) : (
            <Table className="text-[12px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4 font-bold text-label">Descrição</TableHead>
                  <TableHead className="font-bold text-label">Vencimento</TableHead>
                  <TableHead className="text-right font-bold text-label">Valor</TableHead>
                  <TableHead className="font-bold text-label">Situação</TableHead>
                  <TableHead className="pr-4 font-bold text-label">Pagamento</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contas.map((c) => {
                  const vencida = !c.pagoEm && c.vencimento < hoje
                  return (
                    <TableRow key={c.id}>
                      <TableCell className="max-w-[280px] truncate pl-4">{c.descricao}</TableCell>
                      <TableCell className={cn(vencida && "font-bold text-destructive")}>{dateBR(c.vencimento)}</TableCell>
                      <TableCell className="text-right font-bold">{money(c.valor)}</TableCell>
                      <TableCell>
                        {c.pagoEm ? (
                          <StatusPill tone="ok">Pago</StatusPill>
                        ) : vencida ? (
                          <StatusPill tone="bad">Vencido</StatusPill>
                        ) : (
                          <StatusPill tone="warn">Em aberto</StatusPill>
                        )}
                      </TableCell>
                      <TableCell className="pr-4 text-muted-foreground">
                        {c.pagoEm ? `${dateBR(c.pagoEm)}${c.formaPagamento ? ` · ${c.formaPagamento}` : ""}` : "—"}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
