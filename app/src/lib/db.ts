import { useSyncExternalStore } from "react"
import { syncChanges } from "./sync"

/**
 * Local data store. Everything lives in the browser (localStorage) so the app
 * runs as static files. Swap `load`/`persist` for API calls to use a real backend.
 */

export type ID = string

export type Sexo = "F" | "M" | ""

export interface Usuario {
  id: ID
  nome: string
  login: string
  senhaHash: string
  senhaTemporaria?: boolean
  admin: boolean
  prestadorId?: ID
  /** Access profile (Configuração → Perfis). Admins see everything. */
  perfilId?: ID
}

export interface Paciente {
  id: ID
  nome: string
  /** How the patient likes to be called; shown where the full name would not fit. */
  nomePreferido?: string
  nascimento?: string // YYYY-MM-DD
  sexo?: Sexo
  cpf?: string
  telefone?: string
  celular?: string
  email?: string
  endereco?: string
  cidade?: string
  convenio?: string
  observacoes?: string
  ativo: boolean
  criadoEm: string
  /** Where the patient heard about the clinic (Tabelas auxiliares → origens). */
  origem?: string
  /** Main provider responsible for the patient. */
  prestadorId?: ID
  /** Answers to the clinic's custom fields (Configuração → Campos livres), keyed by field id. */
  camposLivres?: Record<ID, string>
}

export interface Prestador {
  id: ID
  nome: string
  apelido: string
  cro?: string
  especialidade?: string
  cor: string
  ativo: boolean
}

export interface Procedimento {
  id: ID
  nome: string
  categoria?: string
  valor: number
}

export type StatusAgenda = "agendado" | "confirmado" | "atendido" | "faltou" | "desmarcado"

export interface Agendamento {
  id: ID
  /** Missing when created in Google Calendar and no patient was chosen yet. */
  pacienteId?: ID
  prestadorId: ID
  data: string // YYYY-MM-DD
  hora: string // HH:mm
  duracao: number // minutes
  status: StatusAgenda
  observacao?: string
}

export type RespostaAnamnese = { resp: "sim" | "nao" | ""; obs?: string }

export interface Anamnese {
  id: ID
  pacienteId: ID
  data: string
  respostas: Record<string, RespostaAnamnese>
  observacoes?: string
}

export type StatusItemFicha = "planejado" | "aprovado" | "realizado"

export interface ItemFicha {
  id: ID
  pacienteId: ID
  dente?: string // FDI number, e.g. "11"
  faces?: string // e.g. "MOD"
  procedimentoId?: ID
  descricao: string
  valor: number
  status: StatusItemFicha
  prestadorId?: ID
  data: string
  /** Receivable generated from this item, if it was already billed. */
  contaReceberId?: ID
  /** Treatment plan this item belongs to (Gerenciar tratamentos). */
  tratamentoId?: ID
}

export interface Evolucao {
  id: ID
  pacienteId: ID
  data: string
  texto: string
  prestadorId?: ID
}

export interface ContaReceber {
  id: ID
  pacienteId?: ID
  descricao: string
  valor: number
  vencimento: string
  pagoEm?: string
  formaPagamento?: string
}

export interface ContaPagar {
  id: ID
  fornecedorId?: ID
  fornecedor: string
  categoria: string
  descricao: string
  valor: number
  vencimento: string
  pagoEm?: string
  formaPagamento?: string
}

export interface Produto {
  id: ID
  nome: string
  unidade: string
  quantidade: number
  minimo: number
  custo: number
}

export interface MovEstoque {
  id: ID
  produtoId: ID
  tipo: "entrada" | "saida"
  quantidade: number
  data: string
  obs?: string
}

export interface ModeloTexto {
  id: ID
  titulo: string
  tipo: "receita" | "atestado" | "outro"
  conteudo: string
}

export type EtapaLead = "novo" | "contato" | "orcamento" | "ganho" | "perdido"

export interface Lead {
  id: ID
  nome: string
  telefone?: string
  email?: string
  interesse?: string
  valor?: number
  etapa: EtapaLead
  criadoEm: string
  obs?: string
}

export type MetodoCobranca = "pix" | "link" | "boleto" | "cartao"
export type StatusCobranca = "pendente" | "pago" | "cancelado"

/** A payment request sent to a patient (Pix QR code, payment link, boleto or card). */
export interface Cobranca {
  id: ID // random UUID: also used in the public payment link
  pacienteId?: ID
  contaReceberId?: ID
  descricao: string
  valor: number
  metodo: MetodoCobranca
  status: StatusCobranca
  vencimento: string
  criadoEm: string
  pagoEm?: string
  pixCopiaCola?: string
  linkUrl?: string
  gateway?: string
  gatewayId?: string
  obs?: string
}

// ---- Atendimento -------------------------------------------------------------

/** Planned recall (Controle de retornos). */
export interface Retorno {
  id: ID
  pacienteId: ID
  prestadorId?: ID
  /** Expected date of the recall. */
  previsao: string
  motivo?: string
  /** Set when the patient came back (or a recall appointment was made). */
  realizadoEm?: string
  obs?: string
}

export type SituacaoTratamento = "pendente" | "aprovado" | "finalizado" | "interrompido"

/** Treatment plan / budget (Gerenciar tratamentos). Items are ItemFicha with tratamentoId. */
export interface Tratamento {
  id: ID
  pacienteId: ID
  prestadorId?: ID
  titulo: string
  abertura: string
  situacao: SituacaoTratamento
  /** "Particular" or an insurance id from `convenios`. */
  convenioId?: ID
  guia?: string
  unidadeId?: ID
  desconto?: number
  /** Number of instalments offered in the budget. */
  parcelas?: number
  aprovadoEm?: string
  finalizadoEm?: string
  motivoFinalizacao?: string
  obs?: string
}

/** Entry in a patient's timeline: a note or an uploaded file (Timeline do paciente / Documentos). */
export interface HistoricoPaciente {
  id: ID
  pacienteId: ID
  data: string
  tipo: "nota" | "arquivo"
  titulo: string
  texto?: string
  arquivoNome?: string
  arquivoTipo?: string
  /** File content as a data: URL (kept small; large files should go to object storage). */
  arquivoDados?: string
  usuario?: string
}

/** Patient instruction (Orientação ao paciente): text and/or a video link per specialty. */
export interface Orientacao {
  id: ID
  especialidade: string
  titulo: string
  texto: string
  videoUrl?: string
}

// ---- Cadastro ------------------------------------------------------------------

export interface Fornecedor {
  id: ID
  nome: string
  segmento?: string
  documento?: string
  telefone?: string
  email?: string
  endereco?: string
  obs?: string
  ativo: boolean
}

/** Insurance plan accepted by the clinic (Convênios atendidos). */
export interface Convenio {
  id: ID
  nome: string
  codigo?: string
  /** Fee table name used for this plan. */
  tabela?: string
  /** Value of one "US" (unidade de serviço) in R$. */
  valorUS?: number
  prestadorId?: ID
  unidadeId?: ID
  telefone?: string
  ativo: boolean
}

// ---- Financeiro ----------------------------------------------------------------

export interface Recibo {
  id: ID
  numero: number
  emissao: string
  pacienteId?: ID
  /** Name of who paid, when different from the patient. */
  responsavel?: string
  cpfResponsavel?: string
  prestadorId?: ID
  valor: number
  referente: string
  contaReceberId?: ID
}

/** Commission rule for a provider (Regras de comissão). */
export interface RegraComissao {
  id: ID
  prestadorId: ID
  percentual: number
  /** Empty = any specialty / procedure. */
  especialidade?: string
  procedimentoId?: ID
  vigenciaInicio?: string
  /** Base: gross value or value minus card/charge fees. */
  base: "bruto" | "liquido"
}

/** Commission paid to a provider for a period (Comissões internas). */
export interface ComissaoPaga {
  id: ID
  prestadorId: ID
  /** YYYY-MM */
  periodo: string
  valor: number
  pagoEm: string
  contaPagarId?: ID
}

export type SituacaoProtetico = "envio_pendente" | "aguardando_retorno" | "entregue" | "pago"

/** Prosthetic lab work (Serviços protéticos). */
export interface ServicoProtetico {
  id: ID
  criacao: string
  pacienteId: ID
  servico: string
  prestadorId?: ID
  /** Lab (fornecedor). */
  fornecedorId?: ID
  situacao: SituacaoProtetico
  valor: number
  envio?: string
  previsao?: string
  entrega?: string
  /** Bill created when the lab was paid. */
  contaPagarId?: ID
  obs?: string
}

// ---- Configuração --------------------------------------------------------------

/** Generic lookup table row (Tabelas auxiliares, medicamentos, CID, serviços de prótese…). */
export interface ItemAuxiliar {
  id: ID
  /** Which table it belongs to, e.g. "tipos-agendamento", "medicamentos", "cid". */
  tabela: string
  codigo?: string
  nome: string
  descricao?: string
  valor?: number
}

export interface CategoriaFinanceira {
  id: ID
  tipo: "receita" | "despesa"
  grupo: string
  nome: string
  tributavel: boolean
  carneLeao: boolean
  codigo?: string
}

export interface Unidade {
  id: ID
  nome: string
  endereco?: string
  bairro?: string
  cidade?: string
  uf?: string
  telefone?: string
}

export interface ContaBancaria {
  id: ID
  nome: string
  prestadorId?: ID
  banco?: string
  agencia?: string
  conta?: string
  saldoInicial?: number
}

export interface Perfil {
  id: ID
  nome: string
  descricao?: string
  /** Module ids (from the menu) this profile can open. */
  modulos: string[]
}

export interface PerguntaAnamnese {
  id: ID
  ordem: number
  pergunta: string
  /** Show a red alert on the patient when answered "sim". */
  alerta: boolean
  soFeminino?: boolean
}

export interface CampoLivre {
  id: ID
  ordem: number
  nome: string
  dica?: string
}

export interface TaxaCobranca {
  id: ID
  formaPagamento: string
  calculo: "percentual" | "fixo"
  valor: number
}

/** Working hours of a provider's schedule (Configuração → Agendas). */
export interface AgendaConfig {
  id: ID
  prestadorId: ID
  unidadeId?: ID
  inicio: string // HH:mm
  fim: string // HH:mm
  duracao: number // minutes per slot
  /** 0 = Sunday … 6 = Saturday */
  dias: number[]
}

// ---- Ferramentas ---------------------------------------------------------------

/** Notice shown on the dashboard (Gerenciar avisos). */
export interface Aviso {
  id: ID
  titulo: string
  texto: string
  inicio?: string
  fim?: string
  ativo: boolean
}

/** Log of messages sent (Mensagens enviadas). */
export interface MensagemEnviada {
  id: ID
  /** ISO date-time */
  quando: string
  canal: "email" | "whatsapp" | "sms"
  destinatario: string
  endereco: string
  assunto?: string
  texto?: string
  pacienteId?: ID
}

/** Audit trail entry (Trilha de auditoria), written automatically on every change. */
export interface Auditoria {
  id: ID
  /** ISO date-time */
  quando: string
  usuario: string
  modulo: string
  ocorrencia: string
}

export interface Conta {
  nomeClinica: string
  /** Pix key (CPF/CNPJ, e-mail, phone +55… or random key) used for QR-code charges. */
  pixChave?: string
  /** Name of the account holder, as registered at the bank (max 25 chars in the code). */
  pixNome?: string
  /** City of the account holder (max 15 chars in the code). */
  pixCidade?: string
  documento?: string
  telefone?: string
  endereco?: string
  cidade?: string
  duracaoPadrao: number
  horaInicio: string
  horaFim: string
  prazoRetornoDias: number
  /** IANA time zone of the schedule (default America/Sao_Paulo); used by Google Calendar. */
  fusoHorario?: string
}

export interface DB {
  version: 1
  conta: Conta
  usuarios: Usuario[]
  pacientes: Paciente[]
  prestadores: Prestador[]
  procedimentos: Procedimento[]
  agendamentos: Agendamento[]
  anamneses: Anamnese[]
  fichaItens: ItemFicha[]
  evolucoes: Evolucao[]
  receber: ContaReceber[]
  pagar: ContaPagar[]
  produtos: Produto[]
  movimentos: MovEstoque[]
  modelos: ModeloTexto[]
  leads: Lead[]
  cobrancas: Cobranca[]
  fornecedores: Fornecedor[]
  convenios: Convenio[]
  unidades: Unidade[]
  tratamentos: Tratamento[]
  retornos: Retorno[]
  historico: HistoricoPaciente[]
  orientacoes: Orientacao[]
  recibos: Recibo[]
  regrasComissao: RegraComissao[]
  comissoesPagas: ComissaoPaga[]
  proteticos: ServicoProtetico[]
  auxiliares: ItemAuxiliar[]
  planoContas: CategoriaFinanceira[]
  contasBancarias: ContaBancaria[]
  perfis: Perfil[]
  perguntasAnamnese: PerguntaAnamnese[]
  camposLivres: CampoLivre[]
  taxas: TaxaCobranca[]
  agendas: AgendaConfig[]
  avisos: Aviso[]
  mensagens: MensagemEnviada[]
  auditoria: Auditoria[]
}

/** Collections in parent-first order (used when syncing with the server). */
export const COLLECTIONS = [
  "usuarios",
  "prestadores",
  "procedimentos",
  "pacientes",
  "agendamentos",
  "anamneses",
  "fichaItens",
  "evolucoes",
  "receber",
  "pagar",
  "produtos",
  "movimentos",
  "modelos",
  "leads",
  "cobrancas",
  "unidades",
  "fornecedores",
  "convenios",
  "tratamentos",
  "retornos",
  "historico",
  "orientacoes",
  "recibos",
  "regrasComissao",
  "comissoesPagas",
  "proteticos",
  "auxiliares",
  "planoContas",
  "contasBancarias",
  "perfis",
  "perguntasAnamnese",
  "camposLivres",
  "taxas",
  "agendas",
  "avisos",
  "mensagens",
  "auditoria",
] as const

/** Names of the array collections in the DB. */
export type Collection = {
  [K in keyof DB]: DB[K] extends Array<unknown> ? K : never
}[keyof DB]

export type ItemOf<C extends Collection> = DB[C] extends Array<infer T> ? T : never

const KEY = "odn-db-v1"

export function uid(): ID {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export function todayISO(offsetDays = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return toISODate(d)
}

export function toISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

/** SHA-256 hex of a password (local-only; a real backend should hash server-side). */
export async function hashPassword(senha: string): Promise<string> {
  const data = new TextEncoder().encode("odn:" + senha)
  const buf = await crypto.subtle.digest("SHA-256", data)
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
}

// SHA-256("odn:demo1234"), precomputed so the seed is synchronous.
export const DEMO_LOGIN = "demo@clinica.com"
export const DEMO_SENHA = "demo1234"
const DEMO_HASH = "5d81b1d07eac24eca19b22044e5a9a89dc26152a07a62317c2451c86c1734f13"

function seed(): DB {
  const p1 = uid(), p2 = uid()
  const prestadores: Prestador[] = [
    { id: p1, nome: "Dra. Ana Souza", apelido: "Dra. Ana", cro: "12345", especialidade: "Clínica geral", cor: "#21aaad", ativo: true },
    { id: p2, nome: "Dr. Bruno Lima", apelido: "Dr. Bruno", cro: "67890", especialidade: "Ortodontia", cor: "#8e44ad", ativo: true },
  ]
  const nomes = [
    ["Carla Mendes", "1988-03-12", "F"],
    ["Diego Ferreira", "1975-11-02", "M"],
    ["Elisa Rocha", "1992-07-21", "F"],
    ["Fábio Teixeira", "1969-01-30", "M"],
    ["Gabriela Nunes", "2001-12-05", "F"],
    ["Henrique Alves", "1983-05-17", "M"],
  ] as const
  const pacientes: Paciente[] = nomes.map(([nome, nasc, sexo], i) => ({
    id: uid(),
    nome,
    nascimento: nasc,
    sexo,
    celular: `(11) 9${String(8000 + i * 137).padStart(4, "0")}-${String(1000 + i * 311).slice(0, 4)}`,
    email: nome.toLowerCase().split(" ")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "") + "@exemplo.com",
    cidade: "São Paulo",
    ativo: true,
    criadoEm: todayISO(-60 + i * 5),
  }))
  const procedimentos: Procedimento[] = [
    { id: uid(), nome: "Consulta / avaliação", categoria: "Clínica", valor: 150 },
    { id: uid(), nome: "Limpeza (profilaxia)", categoria: "Prevenção", valor: 180 },
    { id: uid(), nome: "Restauração em resina", categoria: "Dentística", valor: 250 },
    { id: uid(), nome: "Tratamento de canal", categoria: "Endodontia", valor: 900 },
    { id: uid(), nome: "Extração simples", categoria: "Cirurgia", valor: 300 },
    { id: uid(), nome: "Clareamento", categoria: "Estética", valor: 1200 },
    { id: uid(), nome: "Manutenção ortodôntica", categoria: "Ortodontia", valor: 200 },
  ]
  const ag = (pi: number, pr: ID, off: number, hora: string, status: StatusAgenda = "agendado"): Agendamento => ({
    id: uid(), pacienteId: pacientes[pi].id, prestadorId: pr, data: todayISO(off), hora, duracao: 30, status,
  })
  const agendamentos: Agendamento[] = [
    ag(0, p1, 0, "09:00", "confirmado"),
    ag(1, p1, 0, "10:30"),
    ag(2, p2, 0, "14:00"),
    ag(3, p1, 1, "08:30"),
    ag(4, p2, 2, "16:00"),
    ag(5, p1, -1, "11:00", "atendido"),
  ]
  const receber: ContaReceber[] = [
    { id: uid(), pacienteId: pacientes[0].id, descricao: "Restauração em resina", valor: 250, vencimento: todayISO(-3), pagoEm: todayISO(-3), formaPagamento: "Pix" },
    { id: uid(), pacienteId: pacientes[1].id, descricao: "Tratamento de canal (1/3)", valor: 300, vencimento: todayISO(5) },
    { id: uid(), pacienteId: pacientes[3].id, descricao: "Limpeza", valor: 180, vencimento: todayISO(-10) },
  ]
  const pagar: ContaPagar[] = [
    { id: uid(), fornecedor: "Dental Distribuidora", categoria: "Materiais", descricao: "Resinas e adesivos", valor: 640, vencimento: todayISO(7) },
    { id: uid(), fornecedor: "Imobiliária Centro", categoria: "Aluguel", descricao: "Aluguel do consultório", valor: 3200, vencimento: todayISO(-2), pagoEm: todayISO(-2), formaPagamento: "Boleto" },
  ]
  const produtos: Produto[] = [
    { id: uid(), nome: "Luvas de procedimento (cx)", unidade: "cx", quantidade: 12, minimo: 5, custo: 38 },
    { id: uid(), nome: "Resina composta A2", unidade: "un", quantidade: 3, minimo: 4, custo: 89 },
    { id: uid(), nome: "Anestésico (tubete)", unidade: "un", quantidade: 60, minimo: 30, custo: 4.5 },
  ]
  const modelos: ModeloTexto[] = [
    {
      id: uid(), titulo: "Receita simples", tipo: "receita",
      conteudo: "RECEITUÁRIO\n\nPaciente: {paciente}\n\nUso oral:\n1. ____________________ — tomar ____ a cada ____ horas por ____ dias.\n\n{cidade}, {data}\n\n______________________________\n{prestador}",
    },
    {
      id: uid(), titulo: "Atestado de comparecimento", tipo: "atestado",
      conteudo: "ATESTADO\n\nAtesto, para os devidos fins, que {paciente} esteve em atendimento odontológico nesta data, das ____ às ____ horas.\n\n{cidade}, {data}\n\n______________________________\n{prestador}",
    },
  ]
  const leads: Lead[] = [
    { id: uid(), nome: "Igor Batista", telefone: "(11) 97777-1234", interesse: "Implante", valor: 4500, etapa: "novo", criadoEm: todayISO(-1) },
    { id: uid(), nome: "Júlia Prado", telefone: "(11) 96666-4321", interesse: "Clareamento", valor: 1200, etapa: "orcamento", criadoEm: todayISO(-6) },
  ]
  return {
    version: 1,
    conta: {
      nomeClinica: "Minha Clínica",
      cidade: "São Paulo",
      duracaoPadrao: 30,
      horaInicio: "08:00",
      horaFim: "18:00",
      prazoRetornoDias: 180,
    },
    usuarios: [
      { id: uid(), nome: "Usuário Demonstração", login: DEMO_LOGIN, senhaHash: DEMO_HASH, admin: true, prestadorId: p1 },
    ],
    pacientes,
    prestadores,
    procedimentos,
    agendamentos,
    anamneses: [],
    fichaItens: [],
    evolucoes: [],
    receber,
    pagar,
    produtos,
    movimentos: [],
    modelos,
    leads,
    cobrancas: [],
    ...starterCatalogs(p1),
  }
}

/** Lookup tables and settings every clinic starts with (seed and first server sign-up). */
export function starterCatalogs(prestadorId?: ID): Pick<
  DB,
  | "fornecedores" | "convenios" | "unidades" | "tratamentos" | "retornos" | "historico" | "orientacoes"
  | "recibos" | "regrasComissao" | "comissoesPagas" | "proteticos" | "auxiliares" | "planoContas"
  | "contasBancarias" | "perfis" | "perguntasAnamnese" | "camposLivres" | "taxas" | "agendas" | "avisos"
  | "mensagens" | "auditoria"
> {
  const aux = (tabela: string, nomes: string[]): ItemAuxiliar[] =>
    nomes.map((nome, i) => ({ id: uid(), tabela, codigo: String(i + 1), nome }))
  const cat = (tipo: "receita" | "despesa", grupo: string, nomes: string[], tributavel = false): CategoriaFinanceira[] =>
    nomes.map((nome) => ({ id: uid(), tipo, grupo, nome, tributavel, carneLeao: tributavel }))
  const unidade: Unidade = { id: uid(), nome: "Unidade principal", cidade: "São Paulo", uf: "SP" }
  return {
    fornecedores: [],
    convenios: [],
    unidades: [unidade],
    tratamentos: [],
    retornos: [],
    historico: [],
    orientacoes: [],
    recibos: [],
    regrasComissao: [],
    comissoesPagas: [],
    proteticos: [],
    auxiliares: [
      ...aux("tipos-agendamento", ["Avaliação", "Consulta", "Retorno", "Urgência", "Manutenção"]),
      ...aux("origens", ["Indicação de paciente", "Instagram", "Google", "Convênio", "Passou na frente"]),
      ...aux("motivos-retorno", ["Revisão periódica", "Limpeza", "Manutenção ortodôntica", "Controle pós-tratamento"]),
      ...aux("segmentos-fornecedor", ["Materiais odontológicos", "Laboratório de prótese", "Serviços", "Equipamentos"]),
      ...aux("formas-pagamento", [
        "Boleto", "Cartão de crédito", "Cartão de débito", "Cheque", "Cheque pré-datado", "Débito em conta",
        "Depósito", "Dinheiro", "Pix", "Transferência", "Outro",
      ]),
      ...aux("especialidades", [
        "Cirurgia", "Dentística", "Endodontia", "Estética", "Implantodontia", "Odontopediatria", "Ortodontia",
        "Periodontia", "Prevenção", "Prótese", "Radiologia", "Clínica",
      ]),
      ...aux("grupos-material", ["Consumo", "Instrumental", "Medicamentos", "Descartáveis"]),
      ...aux("motivos-finalizacao", ["Tratamento concluído", "Desistência do paciente", "Mudança de clínica", "Outro"]),
    ],
    planoContas: [
      ...cat("receita", "Receitas clínicas", ["Tratamentos particulares", "Convênios"], true),
      ...cat("receita", "Outras receitas", ["Rendimentos", "Outras receitas"]),
      ...cat("despesa", "Despesas fixas", ["Aluguel", "Energia elétrica", "Água", "Internet e telefone", "Salários"], true),
      ...cat("despesa", "Despesas variáveis", ["Materiais", "Laboratório de prótese", "Comissões", "Marketing", "Impostos", "Outras despesas"], true),
    ],
    contasBancarias: [{ id: uid(), nome: "Caixa da clínica", saldoInicial: 0 }],
    perfis: [
      { id: uid(), nome: "Recepção", descricao: "Agenda, pacientes e recebimentos", modulos: ["dashboard", "agenda", "pacientes", "retornos", "receber", "recibos", "mala-direta", "mensagens"] },
      { id: uid(), nome: "Dentista", descricao: "Atendimento clínico", modulos: ["dashboard", "agenda", "pacientes", "anamnese", "ficha", "tratamentos", "retornos", "timeline", "orientacoes", "editor"] },
    ],
    perguntasAnamnese: [],
    camposLivres: [],
    taxas: [
      { id: uid(), formaPagamento: "Cartão de crédito", calculo: "percentual", valor: 3.5 },
      { id: uid(), formaPagamento: "Cartão de débito", calculo: "percentual", valor: 1.5 },
    ],
    agendas: prestadorId
      ? [{ id: uid(), prestadorId, unidadeId: unidade.id, inicio: "08:00", fim: "18:00", duracao: 30, dias: [1, 2, 3, 4, 5] }]
      : [],
    avisos: [
      { id: uid(), titulo: "Bem-vindo(a)!", texto: "Use Ferramentas → Gerenciar avisos para deixar recados para a equipe aqui no painel.", ativo: true },
    ],
    mensagens: [],
    auditoria: [],
  }
}

/** An empty database (used with the server before the data arrives). */
export function emptyDB(): DB {
  const s = seed()
  return {
    ...s,
    conta: { ...s.conta, nomeClinica: "" },
    usuarios: [],
    pacientes: [],
    prestadores: [],
    procedimentos: [],
    agendamentos: [],
    anamneses: [],
    fichaItens: [],
    evolucoes: [],
    receber: [],
    pagar: [],
    produtos: [],
    movimentos: [],
    modelos: [],
    leads: [],
    cobrancas: [],
    fornecedores: [],
    convenios: [],
    unidades: [],
    tratamentos: [],
    retornos: [],
    historico: [],
    orientacoes: [],
    recibos: [],
    regrasComissao: [],
    comissoesPagas: [],
    proteticos: [],
    auxiliares: [],
    planoContas: [],
    contasBancarias: [],
    perfis: [],
    perguntasAnamnese: [],
    camposLivres: [],
    taxas: [],
    agendas: [],
    avisos: [],
    mensagens: [],
    auditoria: [],
  }
}

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DB
      if (parsed && parsed.version === 1) {
        // Older saves lack the newer collections: add the starter ones once and save.
        const missing = COLLECTIONS.some((c) => !Array.isArray((parsed as unknown as Record<string, unknown>)[c]))
        const merged: DB = { ...emptyDB(), ...starterCatalogs(parsed.prestadores?.[0]?.id), ...parsed }
        if (missing) persist(merged)
        return merged
      }
    }
  } catch {
    /* fall through to seed */
  }
  const fresh = seed()
  persist(fresh)
  return fresh
}

function persist(db: DB) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db))
  } catch {
    /* storage full or blocked: keep in memory */
  }
}

let state: DB = typeof window === "undefined" ? seed() : load()
const listeners = new Set<() => void>()

/** True when the app runs against the PostgreSQL server instead of browser storage. */
let remote = false

export function isRemote() {
  return remote
}

function notify() {
  listeners.forEach((l) => l())
}

function emit() {
  if (!remote) persist(state)
  notify()
}

/** Switch to server mode: start empty; data arrives with `applyRemoteSnapshot` after sign-in. */
export function enterRemoteMode() {
  remote = true
  state = emptyDB()
  notify()
}

/** Replace local state with what the server sent, without sending it back. */
export function applyRemoteSnapshot(snap: Partial<DB>) {
  const base = emptyDB()
  state = { ...base, ...snap, conta: { ...base.conta, ...(snap.conta ?? {}) }, version: 1 } as DB
  notify()
}

/** Replace the appointments from a date on with the server's, without sending them back. */
export function applyRemoteAgenda(desde: string, itens: Agendamento[]) {
  const antigos = state.agendamentos.filter((a) => a.data < desde)
  const ids = new Set(itens.map((a) => a.id)) // one may have moved from before the date to after it
  state = { ...state, agendamentos: [...antigos.filter((a) => !ids.has(a.id)), ...itens] }
  notify()
}

/** Replace one item with the server's copy, without sending it back. */
export function applyRemoteItem<C extends Collection>(col: C, item: ItemOf<C>) {
  const list = state[col] as unknown as Array<{ id: ID }>
  const it = item as unknown as { id: ID }
  const next = list.some((x) => x.id === it.id) ? list.map((x) => (x.id === it.id ? it : x)) : [...list, it]
  state = { ...state, [col]: next } as DB
  notify()
}

/** Random, unguessable id (for public payment links). */
export function uuid(): ID {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : uid() + uid()
}

export function getDB(): DB {
  return state
}

/** Replace the whole DB immutably. */
export function setDB(next: DB) {
  const prev = state
  state = next
  emit()
  if (remote) syncChanges(prev, next)
}

/** Apply an immutable update: `updateDB(db => ({ ...db, conta: {...} }))`. */
export function updateDB(fn: (db: DB) => DB) {
  setDB(fn(state))
}

// ---- Audit trail ---------------------------------------------------------------

/** Readable names for the audit trail. */
const NOMES_COLECAO: Partial<Record<Collection, string>> = {
  usuarios: "Usuários", pacientes: "Pacientes", prestadores: "Corpo clínico", procedimentos: "Procedimentos",
  agendamentos: "Agenda", anamneses: "Anamnese", fichaItens: "Ficha clínica", evolucoes: "Evolução",
  receber: "Contas a receber", pagar: "Contas a pagar", produtos: "Estoque", movimentos: "Estoque",
  modelos: "Editor de textos", leads: "CRM de vendas", cobrancas: "Pagamentos", unidades: "Unidades",
  fornecedores: "Fornecedores", convenios: "Convênios", tratamentos: "Tratamentos", retornos: "Retornos",
  historico: "Timeline do paciente", orientacoes: "Orientação ao paciente", recibos: "Recibos",
  regrasComissao: "Regras de comissão", comissoesPagas: "Comissões", proteticos: "Serviços protéticos",
  auxiliares: "Tabelas auxiliares", planoContas: "Plano de contas", contasBancarias: "Contas bancárias",
  perfis: "Perfis", perguntasAnamnese: "Questionário de anamnese", camposLivres: "Campos livres",
  taxas: "Taxas de cobrança", agendas: "Agendas", avisos: "Avisos", mensagens: "Mensagens enviadas",
}

let auditUser: () => string = () => ""
/** Tells the store who is signed in, so changes can be logged under their name. */
export function setAuditUser(fn: () => string) {
  auditUser = fn
}

const MAX_AUDITORIA = 2000

function descreve(item: Record<string, unknown> | undefined): string {
  if (!item) return ""
  for (const k of ["nome", "titulo", "descricao", "servico", "pergunta", "referente", "formaPagamento", "texto"]) {
    const v = item[k]
    if (typeof v === "string" && v.trim()) return v.length > 60 ? v.slice(0, 57) + "…" : v
  }
  return ""
}

function comAuditoria(db: DB, col: Collection, acao: string, item?: Record<string, unknown>): DB {
  if (col === "auditoria" || col === "mensagens") return db
  const nome = descreve(item)
  const entrada: Auditoria = {
    id: uid(),
    quando: new Date().toISOString(),
    usuario: auditUser() || "—",
    modulo: NOMES_COLECAO[col] ?? col,
    ocorrencia: acao + (nome ? `: ${nome}` : ""),
  }
  const lista = [...db.auditoria, entrada]
  // In the browser, keep the newest entries only; the server keeps them all.
  return { ...db, auditoria: !remote && lista.length > MAX_AUDITORIA ? lista.slice(-MAX_AUDITORIA) : lista }
}

/** Insert or replace an item (matched by id) in a collection. */
export function upsert<C extends Collection>(col: C, item: ItemOf<C>) {
  updateDB((db) => {
    const list = db[col] as unknown as Array<{ id: ID }>
    const it = item as unknown as { id: ID }
    const exists = list.some((x) => x.id === it.id)
    const next = exists ? list.map((x) => (x.id === it.id ? it : x)) : [...list, it]
    return comAuditoria({ ...db, [col]: next } as DB, col, exists ? "Alterou" : "Incluiu", it as Record<string, unknown>)
  })
}

/** Remove an item by id from a collection. */
export function remove<C extends Collection>(col: C, id: ID) {
  updateDB((db) => {
    const list = db[col] as unknown as Array<{ id: ID }>
    const antes = list.find((x) => x.id === id) as Record<string, unknown> | undefined
    return comAuditoria({ ...db, [col]: list.filter((x) => x.id !== id) } as DB, col, "Excluiu", antes)
  })
}

/** Log something that isn't a plain insert/change/delete (e.g. "Exportou pacientes"). */
export function registrarAuditoria(modulo: string, ocorrencia: string) {
  updateDB((db) => ({
    ...db,
    auditoria: [...db.auditoria, { id: uid(), quando: new Date().toISOString(), usuario: auditUser() || "—", modulo, ocorrencia }].slice(remote ? 0 : -MAX_AUDITORIA),
  }))
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  const onStorage = (e: StorageEvent) => {
    if (!remote && e.key === KEY) {
      state = load()
      cb()
    }
  }
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(cb)
    window.removeEventListener("storage", onStorage)
  }
}

/** Subscribe a component to the whole DB. */
export function useDB(): DB {
  return useSyncExternalStore(subscribe, getDB, getDB)
}

/** Download the whole DB as JSON (backup). */
export function exportBackup(): string {
  return JSON.stringify(state, null, 2)
}

/** Restore a backup; throws if the file isn't a backup. */
export function importBackup(json: string) {
  const parsed = JSON.parse(json) as DB
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.pacientes)) {
    throw new Error("Arquivo de backup inválido.")
  }
  if (remote) {
    // On the server, keep the current users (their passwords live only there).
    setDB({ ...emptyDB(), ...parsed, usuarios: state.usuarios, version: 1 })
    return
  }
  setDB({ ...seed(), ...parsed })
}

/** Wipe everything and start again with the sample data (on the server: empty, users kept). */
export function resetDB() {
  if (remote) {
    setDB({ ...emptyDB(), conta: state.conta, usuarios: state.usuarios })
    return
  }
  setDB(seed())
}
