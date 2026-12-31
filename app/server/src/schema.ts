/**
 * How each front-end collection maps to a table. Column names are the snake_case of the
 * field names; fields not listed here go to the row's "extra" JSONB column, so the front
 * end can grow without a migration (add a real column later when you need to query it).
 */

export type ColType = "text" | "num" | "int" | "bool" | "date" | "json"

export interface CollectionDef {
  table: string
  cols: Record<string, ColType>
}

export const COLLECTIONS: Record<string, CollectionDef> = {
  usuarios: {
    table: "usuarios",
    cols: { nome: "text", login: "text", senhaTemporaria: "bool", admin: "bool", prestadorId: "text" },
  },
  prestadores: {
    table: "prestadores",
    cols: { nome: "text", apelido: "text", cro: "text", especialidade: "text", cor: "text", ativo: "bool" },
  },
  procedimentos: { table: "procedimentos", cols: { nome: "text", categoria: "text", valor: "num" } },
  pacientes: {
    table: "pacientes",
    cols: {
      nome: "text", nascimento: "date", sexo: "text", cpf: "text", telefone: "text", celular: "text",
      email: "text", endereco: "text", cidade: "text", convenio: "text", observacoes: "text",
      ativo: "bool", criadoEm: "date",
    },
  },
  agendamentos: {
    table: "agendamentos",
    cols: {
      pacienteId: "text", prestadorId: "text", data: "date", hora: "text", duracao: "int",
      status: "text", observacao: "text",
    },
  },
  anamneses: {
    table: "anamneses",
    cols: { pacienteId: "text", data: "date", respostas: "json", observacoes: "text" },
  },
  fichaItens: {
    table: "ficha_itens",
    cols: {
      pacienteId: "text", dente: "text", faces: "text", procedimentoId: "text", descricao: "text",
      valor: "num", status: "text", prestadorId: "text", data: "date", contaReceberId: "text",
    },
  },
  evolucoes: { table: "evolucoes", cols: { pacienteId: "text", data: "date", texto: "text", prestadorId: "text" } },
  receber: {
    table: "contas_receber",
    cols: { pacienteId: "text", descricao: "text", valor: "num", vencimento: "date", pagoEm: "date", formaPagamento: "text" },
  },
  pagar: {
    table: "contas_pagar",
    cols: {
      fornecedor: "text", categoria: "text", descricao: "text", valor: "num", vencimento: "date",
      pagoEm: "date", formaPagamento: "text",
    },
  },
  produtos: { table: "produtos", cols: { nome: "text", unidade: "text", quantidade: "num", minimo: "num", custo: "num" } },
  movimentos: {
    table: "movimentos_estoque",
    cols: { produtoId: "text", tipo: "text", quantidade: "num", data: "date", obs: "text" },
  },
  modelos: { table: "modelos_texto", cols: { titulo: "text", tipo: "text", conteudo: "text" } },
  leads: {
    table: "leads",
    cols: {
      nome: "text", telefone: "text", email: "text", interesse: "text", valor: "num", etapa: "text",
      criadoEm: "date", obs: "text",
    },
  },
  cobrancas: {
    table: "cobrancas",
    cols: {
      pacienteId: "text", contaReceberId: "text", descricao: "text", valor: "num", metodo: "text",
      status: "text", vencimento: "date", criadoEm: "date", pagoEm: "date", pixCopiaCola: "text",
      linkUrl: "text", gateway: "text", gatewayId: "text", obs: "text",
    },
  },
  unidades: { table: "unidades", cols: { nome: "text", endereco: "text", bairro: "text", cidade: "text", uf: "text", telefone: "text" } },
  fornecedores: {
    table: "fornecedores",
    cols: { nome: "text", segmento: "text", documento: "text", telefone: "text", email: "text", ativo: "bool" },
  },
  convenios: {
    table: "convenios",
    cols: { nome: "text", codigo: "text", tabela: "text", valorUS: "num", prestadorId: "text", unidadeId: "text", ativo: "bool" },
  },
  tratamentos: {
    table: "tratamentos",
    cols: {
      pacienteId: "text", prestadorId: "text", titulo: "text", abertura: "date", situacao: "text",
      convenioId: "text", guia: "text", unidadeId: "text", desconto: "num", aprovadoEm: "date", finalizadoEm: "date",
    },
  },
  retornos: {
    table: "retornos",
    cols: { pacienteId: "text", prestadorId: "text", previsao: "date", motivo: "text", realizadoEm: "date" },
  },
  historico: {
    table: "historico_paciente",
    cols: { pacienteId: "text", data: "date", tipo: "text", titulo: "text", texto: "text", arquivoNome: "text" },
  },
  orientacoes: { table: "orientacoes", cols: { especialidade: "text", titulo: "text", texto: "text", videoUrl: "text" } },
  recibos: {
    table: "recibos",
    cols: {
      numero: "int", emissao: "date", pacienteId: "text", responsavel: "text", cpfResponsavel: "text",
      prestadorId: "text", valor: "num", referente: "text", contaReceberId: "text",
    },
  },
  regrasComissao: {
    table: "regras_comissao",
    cols: { prestadorId: "text", percentual: "num", especialidade: "text", procedimentoId: "text", vigenciaInicio: "date", base: "text" },
  },
  comissoesPagas: {
    table: "comissoes_pagas",
    cols: { prestadorId: "text", periodo: "text", valor: "num", pagoEm: "date", contaPagarId: "text" },
  },
  proteticos: {
    table: "servicos_proteticos",
    cols: {
      criacao: "date", pacienteId: "text", servico: "text", prestadorId: "text", fornecedorId: "text",
      situacao: "text", valor: "num", envio: "date", previsao: "date", entrega: "date",
    },
  },
  auxiliares: { table: "tabelas_auxiliares", cols: { tabela: "text", codigo: "text", nome: "text", descricao: "text", valor: "num" } },
  planoContas: {
    table: "plano_contas",
    cols: { tipo: "text", grupo: "text", nome: "text", tributavel: "bool", carneLeao: "bool", codigo: "text" },
  },
  contasBancarias: {
    table: "contas_bancarias",
    cols: { nome: "text", prestadorId: "text", banco: "text", agencia: "text", conta: "text", saldoInicial: "num" },
  },
  perfis: { table: "perfis", cols: { nome: "text", descricao: "text", modulos: "json" } },
  perguntasAnamnese: { table: "perguntas_anamnese", cols: { ordem: "int", pergunta: "text", alerta: "bool", soFeminino: "bool" } },
  camposLivres: { table: "campos_livres", cols: { ordem: "int", nome: "text", dica: "text" } },
  taxas: { table: "taxas_cobranca", cols: { formaPagamento: "text", calculo: "text", valor: "num" } },
  agendas: {
    table: "agendas",
    cols: { prestadorId: "text", unidadeId: "text", inicio: "text", fim: "text", duracao: "int", dias: "json" },
  },
  avisos: { table: "avisos", cols: { titulo: "text", texto: "text", inicio: "date", fim: "date", ativo: "bool" } },
  mensagens: {
    table: "mensagens_enviadas",
    cols: { quando: "text", canal: "text", destinatario: "text", endereco: "text", assunto: "text", pacienteId: "text" },
  },
  auditoria: { table: "auditoria", cols: { quando: "text", usuario: "text", modulo: "text", ocorrencia: "text" } },
}

/** Snapshot order (parents first). */
export const ORDER = Object.keys(COLLECTIONS)

export const snake = (k: string) => k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase())

function toDateString(v: unknown): string | undefined {
  if (v == null || v === "") return undefined
  if (v instanceof Date) {
    // Drivers return DATE either at UTC midnight (PGlite) or local midnight (pg without a parser).
    const utc = v.getUTCHours() === 0 && v.getUTCMinutes() === 0
    const y = utc ? v.getUTCFullYear() : v.getFullYear()
    const m = String((utc ? v.getUTCMonth() : v.getMonth()) + 1).padStart(2, "0")
    const d = String(utc ? v.getUTCDate() : v.getDate()).padStart(2, "0")
    return `${y}-${m}-${d}`
  }
  return String(v).slice(0, 10)
}

/** Database row -> front-end object. Nulls become absent fields. */
export function rowToItem(def: CollectionDef, row: Record<string, unknown>): Record<string, unknown> {
  const extra = (typeof row.extra === "string" ? JSON.parse(row.extra) : row.extra) ?? {}
  const out: Record<string, unknown> = { ...(extra as object), id: row.id }
  for (const [key, type] of Object.entries(def.cols)) {
    let v = row[snake(key)]
    if (v == null) continue
    if (type === "num" || type === "int") v = Number(v)
    else if (type === "date") v = toDateString(v)
    else if (type === "json" && typeof v === "string") v = JSON.parse(v)
    if (v !== undefined) out[key] = v
  }
  return out
}

/** Front-end object -> column values (in `def.cols` order) plus the extra JSON. */
export function itemToValues(def: CollectionDef, item: Record<string, unknown>): { values: unknown[]; extra: string } {
  const values: unknown[] = []
  for (const [key, type] of Object.entries(def.cols)) {
    let v = item[key]
    if (v === undefined || v === null || (v === "" && (type === "date" || type === "num" || type === "int"))) v = null
    else if (type === "num" || type === "int") v = Number(v)
    else if (type === "bool") v = Boolean(v)
    else if (type === "date") v = toDateString(v) ?? null
    else if (type === "json") v = JSON.stringify(v)
    else if (type === "text") v = String(v)
    values.push(v)
  }
  const extra: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(item)) {
    if (k === "id" || k === "senhaHash" || k in def.cols || v === undefined) continue
    extra[k] = v
  }
  return { values, extra: JSON.stringify(extra) }
}

/** INSERT … ON CONFLICT (id) DO UPDATE for a collection; params: id, columns…, extra. */
export function upsertSQL(def: CollectionDef): string {
  const cols = Object.keys(def.cols).map(snake)
  const all = ["id", ...cols, "extra"]
  const params = all.map((c, i) => {
    const key = Object.keys(def.cols).find((k) => snake(k) === c)
    return key && def.cols[key] === "json" ? `$${i + 1}::jsonb` : c === "extra" ? `$${i + 1}::jsonb` : `$${i + 1}`
  })
  const updates = [...Object.keys(def.cols).map(snake), "extra"].map((c) => `${c} = EXCLUDED.${c}`)
  return `INSERT INTO ${def.table} (${all.join(", ")}) VALUES (${params.join(", ")})
    ON CONFLICT (id) DO UPDATE SET ${updates.join(", ")}`
}
