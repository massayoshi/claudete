import { todayISO, toISODate } from "@/lib/db"
import { age, matches, parseISO } from "@/lib/format"
import { SITUACAO_PACIENTE, diasEntre, filtraSituacao, fone, groupBy, lk, pct, sum } from "./helpers"
import type { ReportDef, Row } from "./types"

const SEXO: Record<string, string> = { F: "Feminino", M: "Masculino" }

export const relPacientes: ReportDef[] = [
  {
    id: "pac-geral",
    grupo: "pacientes",
    titulo: "Pesquisa geral de pacientes",
    descricao: "Lista os pacientes cadastrados com dados pessoais, contato, convênio e origem.",
    prestador: true,
    busca: "Nome, CPF, telefone, e-mail ou cidade",
    opcoes: { label: "Situação", options: () => SITUACAO_PACIENTE, padrao: "ativos" },
    run(db, f) {
      const l = lk(db)
      const rows: Row[] = db.pacientes
        .filter((p) => filtraSituacao(p, f.opcao))
        .filter((p) => !f.prestadorId || p.prestadorId === f.prestadorId)
        .filter((p) => !f.busca || [p.nome, p.cpf, p.celular, p.telefone, p.email, p.cidade].some((v) => matches(v, f.busca)))
        .sort((a, b) => a.nome.localeCompare(b.nome))
        .map((p) => ({
          nome: p.nome,
          idade: age(p.nascimento) ?? undefined,
          sexo: SEXO[p.sexo ?? ""] ?? "",
          cpf: p.cpf ?? "",
          fone: fone(p),
          email: p.email ?? "",
          cidade: p.cidade ?? "",
          convenio: p.convenio ?? "",
          origem: p.origem ?? "",
          prestador: l.prestNome(p.prestadorId),
          cadastro: p.criadoEm,
          situacao: p.ativo ? "Ativo" : "Inativo",
        }))
      return {
        columns: [
          { key: "nome", label: "Paciente" },
          { key: "idade", label: "Idade", type: "number" },
          { key: "sexo", label: "Sexo" },
          { key: "cpf", label: "CPF" },
          { key: "fone", label: "Telefone" },
          { key: "email", label: "E-mail" },
          { key: "cidade", label: "Cidade" },
          { key: "convenio", label: "Convênio" },
          { key: "origem", label: "Origem" },
          { key: "prestador", label: "Profissional" },
          { key: "cadastro", label: "Cadastro", type: "date" },
          { key: "situacao", label: "Situação" },
        ],
        rows,
      }
    },
  },
  {
    id: "pac-aniversariantes",
    grupo: "pacientes",
    titulo: "Aniversariantes no período",
    descricao: "Pacientes que fazem aniversário entre as datas escolhidas, em ordem de data.",
    periodo: "Aniversário",
    opcoes: { label: "Situação", options: () => SITUACAO_PACIENTE, padrao: "ativos" },
    run(db, f) {
      const de = f.de || `${new Date().getFullYear()}-01-01`
      const ate = f.ate || `${new Date().getFullYear()}-12-31`
      // Map "MM-DD" -> first date in the period with that day (max one year).
      const dias = new Map<string, string>()
      const ini = parseISO(de)
      const total = Math.min(366, Math.max(0, diasEntre(de, ate)))
      for (let i = 0; i <= total; i++) {
        const d = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + i)
        const iso = toISODate(d)
        const md = iso.slice(5)
        if (!dias.has(md)) dias.set(md, iso)
        const leap = new Date(d.getFullYear(), 1, 29).getMonth() === 1
        if (md === "02-28" && !leap && !dias.has("02-29")) dias.set("02-29", iso)
      }
      const rows: Row[] = []
      for (const p of db.pacientes) {
        if (!p.nascimento || !filtraSituacao(p, f.opcao)) continue
        const data = dias.get(p.nascimento.slice(5, 10))
        if (!data) continue
        rows.push({
          data,
          nome: p.nome,
          nascimento: p.nascimento,
          idade: Number(data.slice(0, 4)) - Number(p.nascimento.slice(0, 4)),
          fone: fone(p),
          email: p.email ?? "",
        })
      }
      rows.sort((a, b) => String(a.data).localeCompare(String(b.data)) || String(a.nome).localeCompare(String(b.nome)))
      return {
        columns: [
          { key: "data", label: "Aniversário", type: "date" },
          { key: "nome", label: "Paciente" },
          { key: "nascimento", label: "Nascimento", type: "date" },
          { key: "idade", label: "Idade que completa", type: "number" },
          { key: "fone", label: "Telefone" },
          { key: "email", label: "E-mail" },
        ],
        rows,
      }
    },
  },
  {
    id: "pac-cidade",
    grupo: "pacientes",
    titulo: "Pacientes por cidade",
    descricao: "Quantidade de pacientes em cada cidade, com a participação no total.",
    opcoes: { label: "Situação", options: () => SITUACAO_PACIENTE, padrao: "ativos" },
    run(db, f) {
      const lista = db.pacientes.filter((p) => filtraSituacao(p, f.opcao))
      const g = groupBy(lista, (p) => p.cidade?.trim() || "Não informada")
      const rows: Row[] = [...g.entries()]
        .map(([cidade, ps]) => ({ cidade, qtd: ps.length, pct: pct(ps.length, lista.length) }))
        .sort((a, b) => b.qtd - a.qtd || a.cidade.localeCompare(b.cidade))
      return {
        columns: [
          { key: "cidade", label: "Cidade" },
          { key: "qtd", label: "Pacientes", type: "number", total: true },
          { key: "pct", label: "% do total", type: "percent" },
        ],
        rows,
        chart: { type: "hbar", data: rows.map((r) => ({ label: String(r.cidade), value: Number(r.qtd) })), title: "Pacientes por cidade" },
      }
    },
  },
  {
    id: "pac-retorno",
    grupo: "pacientes",
    titulo: "Pacientes com retorno no período",
    descricao: "Retornos previstos entre as datas, com motivo, profissional e se já foram realizados.",
    periodo: "Previsão",
    prestador: true,
    opcoes: {
      label: "Situação",
      options: () => [
        { value: "todos", label: "Todos" },
        { value: "pendentes", label: "Pendentes" },
        { value: "realizados", label: "Realizados" },
      ],
      padrao: "todos",
    },
    run(db, f) {
      const l = lk(db)
      const hoje = todayISO()
      const rows: Row[] = db.retornos
        .filter((r) => (!f.de || r.previsao >= f.de) && (!f.ate || r.previsao <= f.ate))
        .filter((r) => !f.prestadorId || r.prestadorId === f.prestadorId)
        .filter((r) => (f.opcao === "pendentes" ? !r.realizadoEm : f.opcao === "realizados" ? !!r.realizadoEm : true))
        .sort((a, b) => a.previsao.localeCompare(b.previsao))
        .map((r) => ({
          previsao: r.previsao,
          nome: l.pacNome(r.pacienteId),
          fone: fone(l.pac.get(r.pacienteId)),
          prestador: l.prestNome(r.prestadorId),
          motivo: r.motivo ?? "",
          situacao: r.realizadoEm ? "Realizado" : r.previsao < hoje ? "Atrasado" : "Pendente",
          realizado: r.realizadoEm ?? "",
        }))
      return {
        columns: [
          { key: "previsao", label: "Previsão", type: "date" },
          { key: "nome", label: "Paciente" },
          { key: "fone", label: "Telefone" },
          { key: "prestador", label: "Profissional" },
          { key: "motivo", label: "Motivo" },
          { key: "situacao", label: "Situação" },
          { key: "realizado", label: "Realizado em", type: "date" },
        ],
        rows,
      }
    },
  },
  {
    id: "pac-devedores",
    grupo: "pacientes",
    titulo: "Pacientes devedores",
    descricao: "Pacientes com parcelas vencidas e não pagas até hoje, com o total em atraso.",
    run(db) {
      const l = lk(db)
      const hoje = todayISO()
      const vencidas = db.receber.filter((c) => !c.pagoEm && c.vencimento < hoje)
      const g = groupBy(vencidas, (c) => c.pacienteId ?? "")
      const rows: Row[] = [...g.entries()]
        .map(([pid, cs]) => {
          const p = l.pac.get(pid)
          const antigo = cs.map((c) => c.vencimento).sort()[0]
          return {
            nome: pid ? l.pacNome(pid) : "Sem paciente vinculado",
            fone: fone(p),
            email: p?.email ?? "",
            parcelas: cs.length,
            antigo,
            atraso: diasEntre(antigo, hoje),
            valor: sum(cs, (c) => c.valor),
          }
        })
        .sort((a, b) => b.valor - a.valor)
      return {
        columns: [
          { key: "nome", label: "Paciente" },
          { key: "fone", label: "Telefone" },
          { key: "email", label: "E-mail" },
          { key: "parcelas", label: "Parcelas vencidas", type: "number", total: true },
          { key: "antigo", label: "Vencimento mais antigo", type: "date" },
          { key: "atraso", label: "Dias em atraso", type: "number" },
          { key: "valor", label: "Valor em atraso", type: "money", total: true },
        ],
        rows,
      }
    },
  },
  {
    id: "pac-contatos",
    grupo: "pacientes",
    titulo: "Contatos dos pacientes",
    descricao: "Telefones, e-mail e endereço de cada paciente, para contato ou etiquetas.",
    opcoes: {
      label: "Mostrar",
      options: () => [
        { value: "todos", label: "Todos os ativos" },
        { value: "email", label: "Ativos com e-mail" },
        { value: "celular", label: "Ativos com celular" },
        { value: "sem", label: "Ativos sem telefone e sem e-mail" },
      ],
      padrao: "todos",
    },
    run(db, f) {
      const rows: Row[] = db.pacientes
        .filter((p) => p.ativo)
        .filter((p) =>
          f.opcao === "email" ? !!p.email : f.opcao === "celular" ? !!p.celular : f.opcao === "sem" ? !p.email && !p.celular && !p.telefone : true,
        )
        .sort((a, b) => a.nome.localeCompare(b.nome))
        .map((p) => ({
          nome: p.nome,
          celular: p.celular ?? "",
          telefone: p.telefone ?? "",
          email: p.email ?? "",
          endereco: p.endereco ?? "",
          cidade: p.cidade ?? "",
        }))
      return {
        columns: [
          { key: "nome", label: "Paciente" },
          { key: "celular", label: "Celular" },
          { key: "telefone", label: "Telefone" },
          { key: "email", label: "E-mail" },
          { key: "endereco", label: "Endereço" },
          { key: "cidade", label: "Cidade" },
        ],
        rows,
      }
    },
  },
  {
    id: "pac-cadastro",
    grupo: "pacientes",
    titulo: "Pacientes por data de cadastro",
    descricao: "Novos pacientes cadastrados no período, com origem e profissional responsável.",
    periodo: "Cadastro",
    prestador: true,
    run(db, f) {
      const l = lk(db)
      const rows: Row[] = db.pacientes
        .filter((p) => (!f.de || p.criadoEm.slice(0, 10) >= f.de) && (!f.ate || p.criadoEm.slice(0, 10) <= f.ate))
        .filter((p) => !f.prestadorId || p.prestadorId === f.prestadorId)
        .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))
        .map((p) => ({
          cadastro: p.criadoEm,
          nome: p.nome,
          fone: fone(p),
          email: p.email ?? "",
          origem: p.origem ?? "",
          prestador: l.prestNome(p.prestadorId),
        }))
      return {
        columns: [
          { key: "cadastro", label: "Cadastro", type: "date" },
          { key: "nome", label: "Paciente" },
          { key: "fone", label: "Telefone" },
          { key: "email", label: "E-mail" },
          { key: "origem", label: "Origem" },
          { key: "prestador", label: "Profissional" },
        ],
        rows,
      }
    },
  },
]
