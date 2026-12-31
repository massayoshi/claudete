import * as React from "react"
import { DatabaseBackup, Download, Eye, EyeOff, FileDown } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  EmptyState,
  ItemMovel,
  ListaMovel,
  PageHeader,
} from "@/components/common"
import { exportBackup, registrarAuditoria, toISODate, todayISO, useDB, type DB } from "@/lib/db"
import { age, dateBR } from "@/lib/format"
import { downloadCSV, downloadText, slug, type CSVValue } from "@/lib/csv"
import { STATUS_AGENDA } from "@/lib/agenda"
import { cn } from "@/lib/utils"
import { lk, valorTratamento } from "@/pages/relatorios/helpers"
import { SITUACOES_TRATAMENTO } from "@/pages/relatorios/atendimento"

type Campo<T> = [label: string, get: (x: T, db: DB) => CSVValue]

type Conjunto = {
  id: string
  grupo: string
  titulo: string
  campos: (db: DB) => string[]
  dados: (db: DB) => CSVValue[][]
}

function conj<T>(id: string, grupo: string, titulo: string, rows: (db: DB) => T[], campos: (db: DB) => Campo<T>[]): Conjunto {
  return {
    id,
    grupo,
    titulo,
    campos: (db) => campos(db).map((c) => c[0]),
    dados: (db) => {
      const cs = campos(db)
      return rows(db).map((x) => cs.map((c) => c[1](x, db)))
    },
  }
}

const d = (iso?: string) => (iso ? dateBR(iso) : "")
const SEXO: Record<string, string> = { F: "Feminino", M: "Masculino" }
const STATUS_ITEM: Record<string, string> = { planejado: "Planejado", aprovado: "Aprovado", realizado: "Realizado" }

function anosAtras(n: number) {
  const t = new Date()
  t.setFullYear(t.getFullYear() - n)
  return toISODate(t)
}

const camposAgenda = (): Campo<DB["agendamentos"][number]>[] => [
  ["Data", (a) => d(a.data)],
  ["Hora", (a) => a.hora],
  ["Duração (min)", (a) => a.duracao],
  ["Paciente", (a, db) => (a.pacienteId ? lk(db).pacNome(a.pacienteId) : "Paciente a definir")],
  ["Celular", (a, db) => { const p = lk(db).pac.get(a.pacienteId ?? ""); return p?.celular || p?.telefone || "" }],
  ["Profissional", (a, db) => lk(db).prestNome(a.prestadorId)],
  ["Situação", (a) => STATUS_AGENDA[a.status]?.label ?? a.status],
  ["Observação", (a) => a.observacao ?? ""],
]

const camposRetorno = (): Campo<DB["retornos"][number]>[] => [
  ["Previsão", (r) => d(r.previsao)],
  ["Paciente", (r, db) => lk(db).pacNome(r.pacienteId)],
  ["Celular", (r, db) => { const p = lk(db).pac.get(r.pacienteId); return p?.celular || p?.telefone || "" }],
  ["Profissional", (r, db) => lk(db).prestNome(r.prestadorId)],
  ["Motivo", (r) => r.motivo ?? ""],
  ["Realizado em", (r) => d(r.realizadoEm)],
  ["Observação", (r) => r.obs ?? ""],
]

const camposReceber = (): Campo<DB["receber"][number]>[] => [
  ["Vencimento", (c) => d(c.vencimento)],
  ["Paciente", (c, db) => lk(db).pacNome(c.pacienteId)],
  ["CPF", (c, db) => lk(db).pac.get(c.pacienteId ?? "")?.cpf ?? ""],
  ["Descrição", (c) => c.descricao],
  ["Valor", (c) => c.valor],
  ["Pago em", (c) => d(c.pagoEm)],
  ["Forma de pagamento", (c) => c.formaPagamento ?? ""],
]

const camposItem = (): Campo<DB["fichaItens"][number]>[] => [
  ["Data", (i) => d(i.data)],
  ["Paciente", (i, db) => lk(db).pacNome(i.pacienteId)],
  ["Procedimento", (i, db) => i.descricao || lk(db).procNome(i.procedimentoId)],
  ["Especialidade", (i, db) => lk(db).procCategoria(i.procedimentoId)],
  ["Dente", (i) => i.dente ?? ""],
  ["Faces", (i) => i.faces ?? ""],
  ["Profissional", (i, db) => lk(db).prestNome(i.prestadorId)],
  ["Situação", (i) => STATUS_ITEM[i.status] ?? i.status],
  ["Valor", (i) => i.valor],
  ["Tratamento", (i, db) => (i.tratamentoId ? db.tratamentos.find((t) => t.id === i.tratamentoId)?.titulo ?? "" : "")],
]

const camposTratamento = (): Campo<DB["tratamentos"][number]>[] => [
  ["Abertura", (t) => d(t.abertura)],
  ["Paciente", (t, db) => lk(db).pacNome(t.pacienteId)],
  ["Tratamento", (t) => t.titulo],
  ["Profissional", (t, db) => lk(db).prestNome(t.prestadorId)],
  ["Situação", (t) => SITUACOES_TRATAMENTO[t.situacao] ?? t.situacao],
  ["Convênio", (t, db) => (t.convenioId ? lk(db).convNome(t.convenioId) : "Particular")],
  ["Guia", (t) => t.guia ?? ""],
  ["Itens", (t, db) => valorTratamento(db, t).itens],
  ["Valor bruto", (t, db) => valorTratamento(db, t).bruto],
  ["Desconto", (t, db) => valorTratamento(db, t).desconto],
  ["Valor final", (t, db) => valorTratamento(db, t).liquido],
  ["Aprovado em", (t) => d(t.aprovadoEm)],
  ["Finalizado em", (t) => d(t.finalizadoEm)],
  ["Motivo da finalização", (t) => t.motivoFinalizacao ?? ""],
]

type MovCaixa = { data: string; tipo: string; situacao: string; quem: string; descricao: string; categoria: string; forma: string; valor: number }

const CONJUNTOS: Conjunto[] = [
  conj("pac-completo", "Pacientes", "Pacientes — dados completos", (db) => [...db.pacientes].sort((a, b) => a.nome.localeCompare(b.nome)), (db) => [
    ["Nome", (p) => p.nome],
    ["Nome preferido", (p) => p.nomePreferido ?? ""],
    ["Nascimento", (p) => d(p.nascimento)],
    ["Idade", (p) => age(p.nascimento) ?? ""],
    ["Sexo", (p) => SEXO[p.sexo ?? ""] ?? ""],
    ["CPF", (p) => p.cpf ?? ""],
    ["Telefone", (p) => p.telefone ?? ""],
    ["Celular", (p) => p.celular ?? ""],
    ["E-mail", (p) => p.email ?? ""],
    ["Endereço", (p) => p.endereco ?? ""],
    ["Cidade", (p) => p.cidade ?? ""],
    ["Convênio", (p) => p.convenio ?? ""],
    ["Origem", (p) => p.origem ?? ""],
    ["Profissional", (p, db2) => lk(db2).prestNome(p.prestadorId)],
    ["Observações", (p) => p.observacoes ?? ""],
    ["Situação", (p) => (p.ativo ? "Ativo" : "Inativo")],
    ["Cadastro", (p) => d(p.criadoEm)],
    ...[...db.camposLivres].sort((a, b) => a.ordem - b.ordem).map((c): Campo<DB["pacientes"][number]> => [c.nome, (p) => p.camposLivres?.[c.id] ?? ""]),
  ]),
  conj("pac-contato", "Pacientes", "Pacientes — contato", (db) => db.pacientes.filter((p) => p.ativo).sort((a, b) => a.nome.localeCompare(b.nome)), () => [
    ["Nome", (p) => p.nome],
    ["Telefone", (p) => p.telefone ?? ""],
    ["Celular", (p) => p.celular ?? ""],
    ["E-mail", (p) => p.email ?? ""],
    ["Endereço", (p) => p.endereco ?? ""],
    ["Cidade", (p) => p.cidade ?? ""],
  ]),
  conj(
    "pac-marketing",
    "Pacientes",
    "Pacientes — e-mail marketing",
    (db) => db.pacientes.filter((p) => p.ativo && p.email?.includes("@")).sort((a, b) => a.nome.localeCompare(b.nome)),
    () => [
      ["Nome", (p) => p.nome],
      ["Primeiro nome", (p) => p.nome.trim().split(/\s+/)[0] ?? ""],
      ["E-mail", (p) => p.email?.trim() ?? ""],
      ["Aniversário", (p) => (p.nascimento ? dateBR(p.nascimento).slice(0, 5) : "")],
      ["Cidade", (p) => p.cidade ?? ""],
    ],
  ),
  conj("ag-futuros", "Agendamentos", "Agendamentos futuros", (db) => {
    const hoje = todayISO()
    return db.agendamentos.filter((a) => a.data >= hoje && a.status !== "desmarcado").sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))
  }, camposAgenda),
  conj("ag-passados", "Agendamentos", "Agendamentos passados (últimos 5 anos)", (db) => {
    const hoje = todayISO()
    const ini = anosAtras(5)
    return db.agendamentos
      .filter((a) => a.data < hoje && a.data >= ini && a.status !== "desmarcado")
      .sort((a, b) => (b.data + b.hora).localeCompare(a.data + a.hora))
  }, camposAgenda),
  conj("ag-eliminados", "Agendamentos", "Agendamentos eliminados (desmarcados)", (db) =>
    db.agendamentos.filter((a) => a.status === "desmarcado").sort((a, b) => (b.data + b.hora).localeCompare(a.data + a.hora)), camposAgenda),
  conj("ret-futuros", "Retornos", "Retornos futuros", (db) => {
    const hoje = todayISO()
    return db.retornos.filter((r) => r.previsao >= hoje).sort((a, b) => a.previsao.localeCompare(b.previsao))
  }, camposRetorno),
  conj("ret-passados", "Retornos", "Retornos passados", (db) => {
    const hoje = todayISO()
    return db.retornos.filter((r) => r.previsao < hoje).sort((a, b) => b.previsao.localeCompare(a.previsao))
  }, camposRetorno),
  conj("rec-previsto", "Contas a receber", "Contas a receber — previsto", (db) =>
    db.receber.filter((c) => !c.pagoEm).sort((a, b) => a.vencimento.localeCompare(b.vencimento)), camposReceber),
  conj("rec-realizado", "Contas a receber", "Contas a receber — realizado", (db) =>
    db.receber.filter((c) => !!c.pagoEm).sort((a, b) => a.pagoEm!.localeCompare(b.pagoEm!)), camposReceber),
  conj("pagamentos", "Pagamentos", "Pagamentos (contas a pagar)", (db) => [...db.pagar].sort((a, b) => a.vencimento.localeCompare(b.vencimento)), () => [
    ["Vencimento", (c) => d(c.vencimento)],
    ["Fornecedor", (c) => c.fornecedor],
    ["Categoria", (c) => c.categoria],
    ["Descrição", (c) => c.descricao],
    ["Valor", (c) => c.valor],
    ["Pago em", (c) => d(c.pagoEm)],
    ["Forma de pagamento", (c) => c.formaPagamento ?? ""],
  ]),
  conj("proc-finalizados", "Procedimentos", "Procedimentos finalizados", (db) =>
    db.fichaItens.filter((i) => i.status === "realizado").sort((a, b) => a.data.localeCompare(b.data)), camposItem),
  conj("proc-abertos", "Procedimentos", "Procedimentos não finalizados", (db) =>
    db.fichaItens.filter((i) => i.status !== "realizado").sort((a, b) => a.data.localeCompare(b.data)), camposItem),
  conj("trat-finalizados", "Tratamentos", "Tratamentos finalizados", (db) =>
    db.tratamentos.filter((t) => t.situacao === "finalizado").sort((a, b) => a.abertura.localeCompare(b.abertura)), camposTratamento),
  conj("trat-abertos", "Tratamentos", "Tratamentos não finalizados", (db) =>
    db.tratamentos.filter((t) => t.situacao !== "finalizado").sort((a, b) => a.abertura.localeCompare(b.abertura)), camposTratamento),
  conj("tab-procedimentos", "Tabelas", "Tabela de procedimentos", (db) =>
    [...db.procedimentos].sort((a, b) => (a.categoria ?? "").localeCompare(b.categoria ?? "") || a.nome.localeCompare(b.nome)), () => [
    ["Procedimento", (p) => p.nome],
    ["Especialidade", (p) => p.categoria ?? ""],
    ["Valor", (p) => p.valor],
  ]),
  conj<MovCaixa>("fluxo", "Financeiro", "Fluxo de caixa", (db) => {
    const l = lk(db)
    const out: MovCaixa[] = [
      ...db.receber.map((c) => ({
        data: c.pagoEm ?? c.vencimento, tipo: "Entrada", situacao: c.pagoEm ? "Realizado" : "Previsto", quem: l.pacNome(c.pacienteId),
        descricao: c.descricao, categoria: "", forma: c.formaPagamento ?? "", valor: c.valor,
      })),
      ...db.pagar.map((c) => ({
        data: c.pagoEm ?? c.vencimento, tipo: "Saída", situacao: c.pagoEm ? "Realizado" : "Previsto", quem: c.fornecedor,
        descricao: c.descricao, categoria: c.categoria, forma: c.formaPagamento ?? "", valor: -c.valor,
      })),
    ]
    return out.sort((a, b) => a.data.localeCompare(b.data))
  }, () => [
    ["Data", (m) => d(m.data)],
    ["Tipo", (m) => m.tipo],
    ["Situação", (m) => m.situacao],
    ["Paciente / fornecedor", (m) => m.quem],
    ["Descrição", (m) => m.descricao],
    ["Categoria", (m) => m.categoria],
    ["Forma de pagamento", (m) => m.forma],
    ["Valor", (m) => m.valor],
  ]),
]

const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 })
const show = (v: CSVValue) => (typeof v === "number" ? num.format(v) : v === undefined || v === null ? "" : String(v))

export default function ExportacaoDados() {
  const db = useDB()
  const [sel, setSel] = React.useState(CONJUNTOS[0].id)
  const [preview, setPreview] = React.useState(false)
  const atual = CONJUNTOS.find((c) => c.id === sel) ?? CONJUNTOS[0]
  const campos = React.useMemo(() => atual.campos(db), [atual, db])
  const dados = React.useMemo(() => atual.dados(db), [atual, db])

  const grupos = React.useMemo(() => {
    const m = new Map<string, Conjunto[]>()
    for (const c of CONJUNTOS) m.set(c.grupo, [...(m.get(c.grupo) ?? []), c])
    return [...m.entries()]
  }, [])

  function exportar() {
    if (!dados.length) {
      toast.error("Este conjunto não tem registros para exportar.")
      return
    }
    downloadCSV(`${slug(atual.titulo)}-${todayISO()}.csv`, campos, dados)
    registrarAuditoria("Exportação de dados", `Exportou ${atual.titulo}`)
    toast.success(`${dados.length} registro(s) exportado(s).`)
  }

  function backup() {
    downloadText(`backup-completo-${todayISO()}.json`, exportBackup(), "application/json")
    registrarAuditoria("Exportação de dados", "Exportou backup completo")
    toast.success("Backup completo gerado.")
  }

  return (
    <div>
      <PageHeader title="Exportação de dados" subtitle="Baixe seus dados em planilhas (CSV) ou gere um backup completo" icon={<FileDown />}>
        <Button variant="outline" onClick={backup}>
          <DatabaseBackup /> Backup completo
        </Button>
      </PageHeader>

      <div className="grid gap-4 page-body pb-4! md:grid-cols-[260px_minmax(0,1fr)]">
        <nav aria-label="Conjuntos de dados" className="overflow-hidden rounded-xl border bg-card">
          {grupos.map(([g, cs]) => (
            <div key={g} className="border-b last:border-b-0">
              <p className="bg-panel px-3 py-1.5 text-xs font-medium text-label">{g}</p>
              <ul>
                {cs.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSel(c.id)
                        setPreview(false)
                      }}
                      aria-current={c.id === sel ? "true" : undefined}
                      className={cn(
                        "w-full px-3 py-1.5 text-left text-sm hover:bg-muted",
                        c.id === sel && "bg-accent font-semibold text-accent-foreground hover:bg-accent",
                      )}
                    >
                      {c.titulo}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="flex min-w-0 flex-col gap-3">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="text-sm font-semibold">{atual.titulo}</CardTitle>
                <p className="text-sm text-muted-foreground">
                  <b className="text-foreground">{dados.length}</b> registro(s) · {campos.length} campo(s)
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setPreview((p) => !p)} disabled={!dados.length}>
                  {preview ? <EyeOff /> : <Eye />} {preview ? "Ocultar" : "Visualizar"}
                </Button>
                <Button size="sm" onClick={exportar} disabled={!dados.length}>
                  <Download /> Exportar
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <p className="mb-2 text-sm font-semibold text-label">Campos exportados</p>
              <ul className="flex flex-wrap gap-1">
                {campos.map((c) => (
                  <li key={c} className="rounded-lg border bg-muted px-2 py-0.5 text-xs">
                    {c}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">
                Arquivo CSV separado por ponto e vírgula, pronto para abrir no Excel ou em outras planilhas.
              </p>
            </CardContent>
          </Card>

          {preview && (
            <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
              <p className="border-b px-3 py-2 text-sm text-muted-foreground">
                Pré-visualização: {Math.min(50, dados.length)} de {dados.length} registro(s)
              </p>
              {dados.length === 0 ? (
                <EmptyState text="Nenhum registro." />
              ) : (
                <>
                  <div className="hidden lg:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          {campos.map((c) => (
                            <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {dados.slice(0, 50).map((r, i) => (
                          <TableRow key={i}>
                            {r.map((v, j) => (
                              <TableCell key={j} className={cn("max-w-[260px] truncate", typeof v === "number" && "text-right")} title={typeof v === "string" ? v : undefined}>
                                {show(v)}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <ListaMovel>
                    {dados.slice(0, 50).map((r, i) => (
                      <ItemMovel
                        key={i}
                        titulo={`${campos[0]}: ${show(r[0]) || "—"}`}
                        detalhe={r.map((v, j) => j > 0 && show(v) && <span key={j} className="block">{campos[j]}: {show(v)}</span>)}
                      />
                    ))}
                  </ListaMovel>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
