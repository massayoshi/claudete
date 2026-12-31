import * as React from "react"
import { toast } from "sonner"
import { Download, ListTree } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader, SimpleSelect } from "@/components/common"
import { remove, uid, updateDB, upsert, useDB, registrarAuditoria, type ItemAuxiliar } from "@/lib/db"
import { navigate, usePath, useQuery } from "@/lib/router"
import { cn } from "@/lib/utils"
import { CrudTabela, type ColunaCrud } from "./CrudTabela"

type Exemplo = Omit<ItemAuxiliar, "id" | "tabela">

interface DefTabela {
  id: string
  nome: string
  descricao: string
  /** Singular noun for the dialog title. */
  item: string
  /** Columns in display order. Omitted keys are not used by this table. */
  campos: { key: "codigo" | "nome" | "descricao" | "valor"; label: string }[]
  /** Fills `codigo` with the next number for new rows. */
  codigoSequencial?: boolean
  exemplos?: Exemplo[]
}

const SIMPLES = (id: string, nome: string, item: string, descricao: string): DefTabela => ({
  id,
  nome,
  item,
  descricao,
  codigoSequencial: true,
  campos: [
    { key: "codigo", label: "Código" },
    { key: "nome", label: "Nome" },
    { key: "descricao", label: "Descrição" },
  ],
})

const TABELAS: DefTabela[] = [
  SIMPLES("tipos-agendamento", "Tipos de agendamento", "tipo de agendamento", "Classificação dos horários marcados na agenda."),
  SIMPLES("origens", "Origem / indicação", "origem", "Como o paciente conheceu a clínica."),
  SIMPLES("motivos-retorno", "Motivos de retorno", "motivo de retorno", "Motivos usados no controle de retornos."),
  SIMPLES("segmentos-fornecedor", "Segmentos de fornecedor", "segmento", "Ramos de atividade dos fornecedores."),
  SIMPLES("formas-pagamento", "Formas de pagamento", "forma de pagamento", "Usadas em recebimentos, pagamentos e taxas."),
  SIMPLES("especialidades", "Especialidades", "especialidade", "Especialidades odontológicas."),
  SIMPLES("grupos-material", "Grupos de material", "grupo de material", "Agrupamento dos itens de estoque."),
  SIMPLES("motivos-finalizacao", "Motivos de finalização", "motivo de finalização", "Motivos para encerrar um tratamento."),
  {
    id: "procedimentos-genericos",
    nome: "Procedimentos genéricos",
    item: "procedimento genérico",
    descricao: "Catálogo de procedimentos de referência.",
    campos: [
      { key: "codigo", label: "Código" },
      { key: "nome", label: "Nome" },
      { key: "descricao", label: "Especialidade" },
    ],
  },
  {
    id: "medicamentos",
    nome: "Medicamentos",
    item: "medicamento",
    descricao: "Medicamentos usados em receitas, com posologia sugerida.",
    campos: [
      { key: "nome", label: "Nome" },
      { key: "codigo", label: "Classe terapêutica" },
      { key: "descricao", label: "Posologia" },
    ],
    exemplos: [
      { nome: "Amoxicilina 500 mg", codigo: "Antibiótico", descricao: "1 cápsula a cada 8 horas por 7 dias." },
      { nome: "Amoxicilina 875 mg + clavulanato 125 mg", codigo: "Antibiótico", descricao: "1 comprimido a cada 12 horas por 7 dias." },
      { nome: "Azitromicina 500 mg", codigo: "Antibiótico", descricao: "1 comprimido ao dia por 3 dias." },
      { nome: "Clindamicina 300 mg", codigo: "Antibiótico", descricao: "1 cápsula a cada 6 horas por 7 dias." },
      { nome: "Metronidazol 400 mg", codigo: "Antibiótico", descricao: "1 comprimido a cada 8 horas por 7 dias." },
      { nome: "Ibuprofeno 600 mg", codigo: "Anti-inflamatório", descricao: "1 comprimido a cada 8 horas por 3 dias, após as refeições." },
      { nome: "Nimesulida 100 mg", codigo: "Anti-inflamatório", descricao: "1 comprimido a cada 12 horas por 3 dias, após as refeições." },
      { nome: "Dexametasona 4 mg", codigo: "Corticoide", descricao: "1 comprimido ao dia por 3 dias." },
      { nome: "Dipirona 500 mg", codigo: "Analgésico", descricao: "1 comprimido a cada 6 horas, se houver dor." },
      { nome: "Paracetamol 750 mg", codigo: "Analgésico", descricao: "1 comprimido a cada 6 horas, se houver dor." },
      { nome: "Clorexidina 0,12% solução bucal", codigo: "Antisséptico bucal", descricao: "Bochechar 15 mL por 1 minuto, 2 vezes ao dia, por 7 dias." },
    ],
  },
  {
    id: "servicos-protese",
    nome: "Serviços de prótese",
    item: "serviço de prótese",
    descricao: "Serviços enviados ao laboratório de prótese, com valor de referência.",
    campos: [
      { key: "codigo", label: "Código" },
      { key: "nome", label: "Nome" },
      { key: "valor", label: "Valor" },
    ],
    exemplos: [
      { codigo: "PR01", nome: "Coroa metalocerâmica", valor: 450 },
      { codigo: "PR02", nome: "Coroa cerâmica pura", valor: 700 },
      { codigo: "PR03", nome: "Provisório em resina", valor: 80 },
      { codigo: "PR04", nome: "Prótese total (por arcada)", valor: 600 },
      { codigo: "PR05", nome: "Prótese parcial removível", valor: 550 },
      { codigo: "PR06", nome: "Núcleo metálico fundido", valor: 150 },
      { codigo: "PR07", nome: "Faceta cerâmica", valor: 650 },
      { codigo: "PR08", nome: "Placa miorrelaxante", valor: 250 },
    ],
  },
  {
    id: "cid",
    nome: "CID",
    item: "CID",
    descricao: "Classificação internacional de doenças (códigos usados em atestados).",
    campos: [
      { key: "codigo", label: "Código" },
      { key: "nome", label: "Nome da doença" },
    ],
    exemplos: [
      { codigo: "K01.1", nome: "Dentes impactados" },
      { codigo: "K02.1", nome: "Cárie da dentina" },
      { codigo: "K03.0", nome: "Atrito excessivo dos dentes" },
      { codigo: "K04.0", nome: "Pulpite" },
      { codigo: "K04.1", nome: "Necrose da polpa" },
      { codigo: "K04.7", nome: "Abscesso periapical sem fístula" },
      { codigo: "K05.0", nome: "Gengivite aguda" },
      { codigo: "K05.1", nome: "Gengivite crônica" },
      { codigo: "K05.3", nome: "Periodontite crônica" },
      { codigo: "K07.6", nome: "Transtornos da articulação temporomandibular" },
      { codigo: "K08.1", nome: "Perda de dentes devida a acidente, extração ou doença periodontal localizada" },
      { codigo: "S02.5", nome: "Fratura de dente" },
    ],
  },
]

export default function TabelasAuxiliares() {
  const db = useDB()
  const path = usePath().split("?")[0]
  const t = useQuery().get("t") ?? ""
  const def = TABELAS.find((x) => x.id === t) ?? TABELAS[0]
  const contagem = React.useMemo(() => {
    const m = new Map<string, number>()
    db.auxiliares.forEach((a) => m.set(a.tabela, (m.get(a.tabela) ?? 0) + 1))
    return m
  }, [db.auxiliares])

  const abrir = (id: string) => navigate(`${path}?t=${encodeURIComponent(id)}`)

  return (
    <div>
      <PageHeader title="Tabelas auxiliares" subtitle="Listas de apoio usadas nos cadastros" icon={<ListTree />} />
      <div className="grid gap-4 page-body pb-4! md:grid-cols-[220px_minmax(0,1fr)]">
        {/* Phones: select */}
        <div className="md:hidden">
          <SimpleSelect
            value={def.id}
            onChange={(v) => v && abrir(v)}
            options={TABELAS.map((x) => ({ value: x.id, label: `${x.nome} (${contagem.get(x.id) ?? 0})` }))}
            className="h-9 text-sm"
          />
        </div>
        {/* Larger screens: list */}
        <nav aria-label="Tabelas" className="hidden h-fit overflow-hidden rounded-xl border bg-card py-1 md:block">
          {TABELAS.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => abrir(x.id)}
              aria-current={x.id === def.id ? "page" : undefined}
              className={cn(
                "flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted",
                x.id === def.id && "bg-accent font-semibold text-accent-foreground",
              )}
            >
              <span className="min-w-0 truncate">{x.nome}</span>
              <span className="text-xs text-muted-foreground">{contagem.get(x.id) ?? 0}</span>
            </button>
          ))}
        </nav>
        <section className="flex min-w-0 flex-col gap-2">
          <div>
            <h2 className="text-sm font-semibold">{def.nome}</h2>
            <p className="text-sm text-muted-foreground">{def.descricao}</p>
          </div>
          <Tabela key={def.id} def={def} itens={db.auxiliares.filter((a) => a.tabela === def.id)} especialidades={db.auxiliares.filter((a) => a.tabela === "especialidades").map((a) => a.nome)} />
        </section>
      </div>
    </div>
  )
}

function Tabela({ def, itens, especialidades }: { def: DefTabela; itens: ItemAuxiliar[]; especialidades: string[] }) {
  const rows = [...itens].sort((a, b) => {
    const na = Number(a.codigo), nb = Number(b.codigo)
    if (def.codigoSequencial && !Number.isNaN(na) && !Number.isNaN(nb) && a.codigo && b.codigo) return na - nb
    return a.nome.localeCompare(b.nome)
  })

  const columns: ColunaCrud<ItemAuxiliar>[] = def.campos.map((c) => {
    const base: ColunaCrud<ItemAuxiliar> = { key: c.key, label: c.label, required: c.key === "nome" }
    if (c.key === "valor") return { ...base, type: "money" }
    if (c.key === "codigo") return { ...base, className: "whitespace-nowrap", maxLength: 40 }
    if (c.key === "descricao") {
      if (def.id === "procedimentos-genericos")
        return { ...base, type: "select", optional: true, options: especialidades.map((e) => ({ value: e, label: e })), hideOnMobile: true }
      return { ...base, type: "textarea", hideOnMobile: true, className: "max-w-[360px] text-muted-foreground" }
    }
    return { ...base, className: "font-semibold" }
  })

  const novo = (): ItemAuxiliar => {
    let codigo: string | undefined
    if (def.codigoSequencial) {
      const max = itens.reduce((m, a) => Math.max(m, Number(a.codigo) || 0), 0)
      codigo = String(max + 1)
    }
    return { id: uid(), tabela: def.id, nome: "", codigo }
  }

  const carregarExemplos = () => {
    if (!def.exemplos) return
    const novos = def.exemplos.map((e) => ({ ...e, id: uid(), tabela: def.id }))
    updateDB((db) => ({ ...db, auxiliares: [...db.auxiliares, ...novos] }))
    registrarAuditoria("Tabelas auxiliares", `Carregou exemplos: ${def.nome}`)
    toast.success(`${novos.length} exemplos incluídos.`)
  }

  return (
    <CrudTabela<ItemAuxiliar>
      columns={columns}
      rows={rows}
      item={def.item}
      novo={novo}
      searchPlaceholder={`Buscar em ${def.nome.toLowerCase()}…`}
      emptyText="Esta tabela está vazia."
      emptyExtra={
        def.exemplos && (
          <Button size="sm" variant="outline" onClick={carregarExemplos}>
            <Download /> Carregar exemplos
          </Button>
        )
      }
      deleteWhat={(r) => `"${r.nome}"`}
      validate={(r) =>
        itens.some((x) => x.id !== r.id && x.nome.trim().toLowerCase() === r.nome.trim().toLowerCase())
          ? "Já existe um registro com este nome nesta tabela."
          : undefined
      }
      onSave={(r) => upsert("auxiliares", { ...r, tabela: def.id })}
      onDelete={(r) => remove("auxiliares", r.id)}
    />
  )
}
