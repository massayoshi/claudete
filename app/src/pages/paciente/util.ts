import type { Agendamento, Anamnese, Paciente, PerguntaAnamnese, StatusItemFicha } from "@/lib/db"
import { getDB, todayISO } from "@/lib/db"
import { matches, semAcento } from "@/lib/format"

/** Keeps only digits. */
export function digits(s: string | undefined): string {
  return (s ?? "").replace(/\D/g, "")
}

/** "12345678909" -> "123.456.789-09" (partial input is formatted as far as possible). */
export function formatCPF(s: string): string {
  const d = digits(s).slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
}

/** Validates CPF check digits. */
export function cpfValido(s: string): boolean {
  const d = digits(s)
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const calc = (len: number) => {
    let sum = 0
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i)
    const r = (sum * 10) % 11
    return r === 10 ? 0 : r
  }
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10])
}

/** Formats Brazilian phone numbers: "11987654321" -> "(11) 98765-4321". */
export function formatFone(s: string): string {
  const d = digits(s).slice(0, 11)
  if (d.length <= 2) return d ? `(${d}` : ""
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

/** Whether a patient matches a search by name (full or preferred), e-mail, CPF or phone (digits alone also work). */
export function pacienteCombina(p: Paciente, busca: string): boolean {
  const termo = busca.trim()
  if (!termo) return true
  if ([p.nome, p.nomePreferido, p.email, p.cpf, p.celular, p.telefone].some((v) => matches(v, termo))) return true
  // "123456" finds "123.456...".
  const dig = digits(termo)
  return dig.length >= 3 && [p.cpf, p.celular, p.telefone].some((v) => digits(v).includes(dig))
}

/** Text used by the screens that search records by patient name. */
export function nomeBusca(p?: Paciente): string {
  return p ? `${p.nome} ${p.nomePreferido ?? ""}` : ""
}

/** How to greet the patient in a message: the preferred name, else the first name. */
export function nomeSaudacao(p: Paciente): string {
  return p.nomePreferido || (p.nome.trim().split(/\s+/)[0] ?? "")
}

/**
 * Short name for lists and the agenda, by patient id: the preferred name when there is one.
 * If two patients like to be called the same, both keep the full name so they are not mixed up.
 */
export function nomesCurtos(pacientes: Paciente[]): (id?: string) => string {
  const chave = (s: string) => semAcento(s.trim())
  const usos = new Map<string, number>()
  for (const p of pacientes) {
    // A patient whose full name equals someone's preferred name also counts.
    for (const n of new Set([chave(p.nome), chave(p.nomePreferido || p.nome)])) usos.set(n, (usos.get(n) ?? 0) + 1)
  }
  const nomes = new Map(
    pacientes.map((p) => [p.id, p.nomePreferido && usos.get(chave(p.nomePreferido)) === 1 ? p.nomePreferido : p.nome]),
  )
  return (id) => (id && nomes.get(id)) || "Paciente removido"
}

/** "Carla Souza Mendes" -> "CM". */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/)
  return ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase()
}

// ---------------------------------------------------------------- agendamentos

const FEITO = new Set(["atendido", "faltou"])

/** Last past appointment and next upcoming one for a patient. */
export function ultimoProximo(pacienteId: string, agendamentos: Agendamento[]) {
  const hoje = todayISO()
  const meus = agendamentos
    .filter((a) => a.pacienteId === pacienteId && a.status !== "desmarcado")
    .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))
  const passados = meus.filter((a) => a.data < hoje || FEITO.has(a.status))
  const futuros = meus.filter((a) => a.data >= hoje && !FEITO.has(a.status))
  return { ultimo: passados[passados.length - 1], proximo: futuros[0] }
}

// ---------------------------------------------------------------- anamnese

export type Pergunta = { id: string; texto: string; alerta?: string; soFeminino?: boolean }

/** Fixed dental health questionnaire. `alerta` marks answers that must be highlighted when "Sim". */
export const PERGUNTAS_ANAMNESE: Pergunta[] = [
  { id: "tratamento", texto: "Está em tratamento médico?" },
  { id: "medicamento", texto: "Toma algum medicamento?" },
  { id: "alergia", texto: "Tem alergia a algum medicamento?", alerta: "Alergia a medicamento" },
  { id: "anestesia", texto: "Já teve reação à anestesia odontológica?", alerta: "Reação à anestesia" },
  { id: "diabetes", texto: "É diabético?", alerta: "Diabetes" },
  { id: "pressao", texto: "Tem pressão alta?", alerta: "Hipertensão" },
  { id: "cardiaco", texto: "Tem problemas cardíacos?", alerta: "Problema cardíaco" },
  { id: "hemorragia", texto: "Já teve hemorragia após extração ou corte?", alerta: "Histórico de hemorragia" },
  { id: "anticoagulante", texto: "Usa anticoagulante (AAS, varfarina...)?", alerta: "Usa anticoagulante" },
  { id: "doencas", texto: "Tem hepatite, HIV ou outra doença infecciosa?", alerta: "Doença infecciosa" },
  { id: "gravidez", texto: "Está grávida?", alerta: "Gestante", soFeminino: true },
  { id: "fuma", texto: "Fuma?" },
  { id: "sensibilidade", texto: "Tem sensibilidade nos dentes?" },
  { id: "sangramento", texto: "Tem sangramento na gengiva?" },
  { id: "bruxismo", texto: "Range ou aperta os dentes?" },
  { id: "dor", texto: "Sente dor ou estalos na articulação (ATM)?" },
]

const PADRAO_POR_ID = new Map(PERGUNTAS_ANAMNESE.map((p) => [p.id, p]))

/**
 * The clinic's questionnaire (Configuração → Questionários de anamnese), sorted by `ordem`,
 * or the built-in PERGUNTAS_ANAMNESE when none was set up. Defaults to the current store.
 * Built-in ids are kept when copied, so their alert labels stay the same.
 */
export function perguntasAnamnese(lista: PerguntaAnamnese[] = getDB().perguntasAnamnese): Pergunta[] {
  if (!lista || lista.length === 0) return PERGUNTAS_ANAMNESE
  return [...lista]
    .sort((a, b) => a.ordem - b.ordem)
    .map((p) => ({
      id: p.id,
      texto: p.pergunta,
      alerta: p.alerta ? (PADRAO_POR_ID.get(p.id)?.alerta ?? p.pergunta.trim().replace(/\?+$/, "")) : undefined,
      soFeminino: p.soFeminino,
    }))
}

/**
 * Alert labels for the "Sim" answers of an anamnese that deserve attention.
 * `perguntas` defaults to the clinic's questionnaire (see `perguntasAnamnese`).
 */
export function alertasAnamnese(
  a: Pick<Anamnese, "respostas"> | undefined,
  perguntas?: PerguntaAnamnese[],
): { label: string; obs?: string }[] {
  if (!a) return []
  return perguntasAnamnese(perguntas).filter((p) => p.alerta && a.respostas[p.id]?.resp === "sim").map((p) => ({
    label: p.alerta!,
    obs: a.respostas[p.id]?.obs,
  }))
}

/** Latest anamnese of a patient (by date, then insertion order). */
export function ultimaAnamnese(pacienteId: string, anamneses: Anamnese[]): Anamnese | undefined {
  const lista = anamneses.filter((a) => a.pacienteId === pacienteId)
  let best: Anamnese | undefined
  for (const a of lista) if (!best || a.data >= best.data) best = a
  return best
}

// ---------------------------------------------------------------- ficha clínica

export const STATUS_FICHA: Record<StatusItemFicha, { label: string; tone: "bad" | "warn" | "info"; color: string }> = {
  planejado: { label: "Planejado", tone: "bad", color: "#d63b2f" },
  aprovado: { label: "Aprovado", tone: "warn", color: "#e6a100" },
  realizado: { label: "Realizado", tone: "info", color: "#1f7fd1" },
}

export const FACES = ["V", "L", "M", "D", "O"] as const
export type Face = (typeof FACES)[number]

export const FACE_NOME: Record<Face, string> = {
  V: "Vestibular",
  L: "Lingual/Palatina",
  M: "Mesial",
  D: "Distal",
  O: "Oclusal/Incisal",
}
