import type { ComponentType, ReactNode } from "react"
import {
  BarChart3,
  BookOpenText,
  Boxes,
  Building,
  CalendarClock,
  CalendarCog,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileChartColumn,
  FileCheck2,
  FileDown,
  FileText,
  FlaskConical,
  FolderOpen,
  HandCoins,
  Handshake,
  History,
  KeyRound,
  Landmark,
  LayoutDashboard,
  ListTree,
  Mail,
  MailCheck,
  Megaphone,
  Percent,
  QrCode,
  ReceiptText,
  ScrollText,
  Settings,
  ShieldCheck,
  Stethoscope,
  TableProperties,
  TextCursorInput,
  TrendingUp,
  Truck,
  UserRound,
  Users,
  Wallet,
  WalletCards,
  Wrench,
} from "lucide-react"
import Dashboard from "@/pages/Dashboard"
import Agenda from "@/pages/Agenda"
import Prestadores from "@/pages/Prestadores"
import Procedimentos from "@/pages/Procedimentos"
import Pacientes from "@/pages/Pacientes"
import Anamnese from "@/pages/Anamnese"
import FichaClinica from "@/pages/FichaClinica"
import ContasReceber from "@/pages/ContasReceber"
import ContasPagar from "@/pages/ContasPagar"
import FluxoCaixa from "@/pages/FluxoCaixa"
import Estoque from "@/pages/Estoque"
import EditorTextos from "@/pages/EditorTextos"
import MalaDireta from "@/pages/MalaDireta"
import CRM from "@/pages/CRM"
import Preferencias from "@/pages/Preferencias"
import OpcoesConta from "@/pages/OpcoesConta"
import Pagamentos from "@/pages/Pagamentos"
import Tratamentos from "@/pages/Tratamentos"
import Retornos from "@/pages/Retornos"
import Timeline from "@/pages/Timeline"
import Orientacoes from "@/pages/Orientacoes"
import Fornecedores from "@/pages/Fornecedores"
import Convenios from "@/pages/Convenios"
import Recibos from "@/pages/Recibos"
import Comissoes from "@/pages/Comissoes"
import Proteticos from "@/pages/Proteticos"
import TabelasAuxiliares from "@/pages/config/TabelasAuxiliares"
import PlanoContas from "@/pages/config/PlanoContas"
import Unidades from "@/pages/config/Unidades"
import ContasBancarias from "@/pages/config/ContasBancarias"
import Perfis from "@/pages/config/Perfis"
import Questionario from "@/pages/config/Questionario"
import CamposLivres from "@/pages/config/CamposLivres"
import Taxas from "@/pages/config/Taxas"
import Agendas from "@/pages/config/Agendas"
import Relatorios from "@/pages/Relatorios"
import ExportacaoDados from "@/pages/ExportacaoDados"
import Auditoria from "@/pages/Auditoria"
import Avisos from "@/pages/Avisos"
import MensagensEnviadas from "@/pages/MensagensEnviadas"

export interface Modulo {
  id: string // path segment after /app/
  title: string
  icon: ReactNode
  component: ComponentType
  adminOnly?: boolean
}

export interface GrupoMenu {
  id: string
  title: string
  icon: ReactNode
  modulos: Modulo[]
}

/**
 * Side-menu groups, in the same order as the original's menu sections
 * (Atendimento, Cadastro, Financeiro, Tabelas, Relatórios, Configuração, Ferramentas).
 */
export const GRUPOS: GrupoMenu[] = [
  {
    id: "inicio",
    title: "Início",
    icon: <LayoutDashboard />,
    modulos: [{ id: "dashboard", title: "Dashboards", icon: <BarChart3 />, component: Dashboard }],
  },
  {
    id: "atendimento",
    title: "Atendimento",
    icon: <CalendarDays />,
    modulos: [
      { id: "agenda", title: "Agenda", icon: <CalendarDays />, component: Agenda },
      { id: "timeline", title: "Timeline do paciente", icon: <History />, component: Timeline },
      { id: "retornos", title: "Controle de retornos", icon: <CalendarClock />, component: Retornos },
      { id: "tratamentos", title: "Gerenciar tratamentos", icon: <ClipboardCheck />, component: Tratamentos },
      { id: "ficha", title: "Ficha clínica", icon: <Stethoscope />, component: FichaClinica },
      { id: "anamnese", title: "Ficha de anamnese", icon: <ClipboardList />, component: Anamnese },
      { id: "orientacoes", title: "Orientação ao paciente", icon: <BookOpenText />, component: Orientacoes },
    ],
  },
  {
    id: "cadastro",
    title: "Cadastro",
    icon: <Users />,
    modulos: [
      { id: "pacientes", title: "Pacientes", icon: <Users />, component: Pacientes },
      { id: "prestadores", title: "Corpo clínico", icon: <UserRound />, component: Prestadores },
      { id: "convenios", title: "Convênios atendidos", icon: <ShieldCheck />, component: Convenios },
      { id: "fornecedores", title: "Fornecedores", icon: <Truck />, component: Fornecedores },
    ],
  },
  {
    id: "financeiro",
    title: "Financeiro",
    icon: <Wallet />,
    modulos: [
      { id: "receber", title: "Contas a receber", icon: <HandCoins />, component: ContasReceber },
      { id: "pagar", title: "Contas a pagar", icon: <ReceiptText />, component: ContasPagar },
      { id: "caixa", title: "Fluxo de caixa", icon: <TrendingUp />, component: FluxoCaixa },
      { id: "pagamentos", title: "Pagamentos (Pix e links)", icon: <QrCode />, component: Pagamentos },
      { id: "recibos", title: "Gerenciar recibos", icon: <FileCheck2 />, component: Recibos },
      { id: "comissoes", title: "Comissões internas", icon: <Percent />, component: Comissoes },
      { id: "proteticos", title: "Serviços protéticos", icon: <FlaskConical />, component: Proteticos },
      { id: "estoque", title: "Controle de estoque", icon: <Boxes />, component: Estoque },
    ],
  },
  {
    id: "tabelas",
    title: "Tabelas",
    icon: <TableProperties />,
    modulos: [
      { id: "procedimentos", title: "Procedimentos e preços", icon: <TableProperties />, component: Procedimentos },
      { id: "auxiliares", title: "Tabelas auxiliares", icon: <ListTree />, component: TabelasAuxiliares },
    ],
  },
  {
    id: "relatorios",
    title: "Relatórios",
    icon: <FileChartColumn />,
    modulos: [{ id: "relatorios", title: "Relatórios", icon: <FileChartColumn />, component: Relatorios }],
  },
  {
    id: "configuracao",
    title: "Configuração",
    icon: <Settings />,
    modulos: [
      { id: "unidades", title: "Unidades", icon: <Building />, component: Unidades },
      { id: "agendas-config", title: "Agendas", icon: <CalendarCog />, component: Agendas },
      { id: "plano-contas", title: "Plano de contas", icon: <Landmark />, component: PlanoContas },
      { id: "contas-bancarias", title: "Contas bancárias", icon: <WalletCards />, component: ContasBancarias },
      { id: "taxas", title: "Taxas de cobrança", icon: <Percent />, component: Taxas },
      { id: "questionario", title: "Questionário de anamnese", icon: <ClipboardList />, component: Questionario },
      { id: "campos-livres", title: "Campos livres", icon: <TextCursorInput />, component: CamposLivres },
      { id: "perfis", title: "Perfis de acesso", icon: <KeyRound />, component: Perfis, adminOnly: true },
    ],
  },
  {
    id: "ferramentas",
    title: "Ferramentas",
    icon: <Wrench />,
    modulos: [
      { id: "editor", title: "Editor de textos", icon: <FileText />, component: EditorTextos },
      { id: "mala-direta", title: "Mala direta", icon: <Mail />, component: MalaDireta },
      { id: "mensagens", title: "Mensagens enviadas", icon: <MailCheck />, component: MensagensEnviadas },
      { id: "avisos", title: "Gerenciar avisos", icon: <Megaphone />, component: Avisos },
      { id: "crm", title: "CRM de vendas", icon: <Handshake />, component: CRM },
      { id: "exportacao", title: "Exportação de dados", icon: <FileDown />, component: ExportacaoDados },
      { id: "auditoria", title: "Trilha de auditoria", icon: <ScrollText />, component: Auditoria, adminOnly: true },
    ],
  },
]

/** Screens reached from the user menu, not the side menu. */
export const EXTRAS: Modulo[] = [
  { id: "preferencias", title: "Preferências", icon: <UserRound />, component: Preferencias },
  { id: "conta", title: "Opções da conta e usuários", icon: <FolderOpen />, component: OpcoesConta, adminOnly: true },
]

export const TODOS: Modulo[] = [...GRUPOS.flatMap((g) => g.modulos), ...EXTRAS]
