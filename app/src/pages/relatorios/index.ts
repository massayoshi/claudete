import { relAtendimento } from "./atendimento"
import { relEstoque } from "./estoque"
import { relFinanceiros } from "./financeiros"
import { relGerenciais } from "./gerenciais"
import { relPacientes } from "./pacientes"
import { relTabelas } from "./tabelas"
import type { GrupoId, ReportDef } from "./types"

export * from "./types"

export const GRUPOS: { id: GrupoId; titulo: string }[] = [
  { id: "pacientes", titulo: "Pacientes" },
  { id: "atendimento", titulo: "Atendimento" },
  { id: "financeiros", titulo: "Financeiros" },
  { id: "gerenciais", titulo: "Gerenciais" },
  { id: "estoque", titulo: "Estoque" },
  { id: "tabelas", titulo: "Tabelas" },
]

export const RELATORIOS: ReportDef[] = [...relPacientes, ...relAtendimento, ...relFinanceiros, ...relGerenciais, ...relEstoque, ...relTabelas]

export const relatorioPorId = (id: string) => RELATORIOS.find((r) => r.id === id)
