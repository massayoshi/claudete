import * as React from "react"
import { Copy, FilePlus2, FileText, Printer, RefreshCw, Save } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  ConfirmDelete,
  EmptyState,
  Field,
  PacienteSelect,
  PageHeader,
  PrestadorSelect,
  SimpleSelect,
  StatusPill,
  escapeHTML,
  printHTML,
} from "@/components/common"
import { remove, todayISO, uid, upsert, useDB, type Conta, type ModeloTexto, type Paciente, type Prestador } from "@/lib/db"
import { useSession } from "@/lib/auth"
import { age, dateBR, parseISO } from "@/lib/format"
import { cn } from "@/lib/utils"

const TIPOS: { value: ModeloTexto["tipo"]; label: string }[] = [
  { value: "receita", label: "Receita" },
  { value: "atestado", label: "Atestado" },
  { value: "outro", label: "Outro" },
]
const TIPO_TONE: Record<ModeloTexto["tipo"], "info" | "ok" | "muted"> = { receita: "info", atestado: "ok", outro: "muted" }

const PLACEHOLDERS: { tag: string; hint: string }[] = [
  { tag: "{paciente}", hint: "Nome do paciente" },
  { tag: "{cpf}", hint: "CPF do paciente" },
  { tag: "{idade}", hint: "Idade do paciente" },
  { tag: "{data}", hint: "Data de hoje (dd/mm/aaaa)" },
  { tag: "{data_extenso}", hint: "Data de hoje por extenso" },
  { tag: "{cidade}", hint: "Cidade da clínica" },
  { tag: "{clinica}", hint: "Nome da clínica" },
  { tag: "{prestador}", hint: "Nome do profissional" },
  { tag: "{cro}", hint: "CRO do profissional" },
]

type Draft = Pick<ModeloTexto, "titulo" | "tipo" | "conteudo">

function fill(texto: string, conta: Conta, pac?: Paciente, pr?: Prestador): string {
  const hoje = todayISO()
  const idade = age(pac?.nascimento)
  const values: Record<string, string> = {
    paciente: pac?.nome ?? "",
    cpf: pac?.cpf ?? "",
    idade: idade === null ? "" : `${idade} ${idade === 1 ? "ano" : "anos"}`,
    data: dateBR(hoje),
    data_extenso: parseISO(hoje).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }),
    cidade: conta.cidade ?? pac?.cidade ?? "",
    clinica: conta.nomeClinica ?? "",
    prestador: pr?.nome ?? "",
    cro: pr?.cro ?? "",
  }
  return texto.replace(/\{(\w+)\}/g, (m, key: string) => (key in values ? values[key] : m))
}

export default function EditorTextos() {
  const db = useDB()
  const modelos = React.useMemo(() => [...db.modelos].sort((a, b) => a.titulo.localeCompare(b.titulo)), [db.modelos])
  const [selId, setSelId] = React.useState<string>(() => modelos[0]?.id ?? "")
  const atual = db.modelos.find((m) => m.id === selId)
  const [draft, setDraft] = React.useState<Draft | null>(() => (atual ? { titulo: atual.titulo, tipo: atual.tipo, conteudo: atual.conteudo } : null))
  const dirty = !!atual && !!draft && (draft.titulo !== atual.titulo || draft.tipo !== atual.tipo || draft.conteudo !== atual.conteudo)

  const [pacienteId, setPacienteId] = React.useState("")
  const session = useSession()
  const [prestadorId, setPrestadorId] = React.useState(
    () => db.usuarios.find((u) => u.id === session?.userId)?.prestadorId ?? "",
  )
  const [preview, setPreview] = React.useState("")
  const textRef = React.useRef<HTMLTextAreaElement>(null)

  const pac = db.pacientes.find((p) => p.id === pacienteId)
  const pr = db.prestadores.find((p) => p.id === prestadorId)

  function gerar(conteudo = draft?.conteudo ?? "", p = pac, prest = pr) {
    setPreview(conteudo ? fill(conteudo, db.conta, p, prest) : "")
  }

  function selecionar(m: ModeloTexto) {
    if (m.id === selId) return
    if (dirty && !window.confirm("Há alterações não salvas neste modelo. Descartar e abrir outro?")) return
    setSelId(m.id)
    setDraft({ titulo: m.titulo, tipo: m.tipo, conteudo: m.conteudo })
    gerar(m.conteudo)
  }

  function novo() {
    if (dirty && !window.confirm("Há alterações não salvas neste modelo. Descartar e criar outro?")) return
    const m: ModeloTexto = { id: uid(), titulo: "Novo modelo", tipo: "outro", conteudo: "" }
    upsert("modelos", m)
    setSelId(m.id)
    setDraft({ titulo: m.titulo, tipo: m.tipo, conteudo: m.conteudo })
    setPreview("")
    toast.success("Modelo criado. Edite o título e o conteúdo e clique em Salvar.")
  }

  function salvar() {
    if (!atual || !draft) return
    const titulo = draft.titulo.trim()
    if (!titulo) {
      toast.error("Informe o título do modelo.")
      return
    }
    upsert("modelos", { ...atual, ...draft, titulo })
    setDraft({ ...draft, titulo })
    toast.success("Modelo salvo.")
  }

  function excluir() {
    if (!atual) return
    remove("modelos", atual.id)
    const next = modelos.find((m) => m.id !== atual.id)
    setSelId(next?.id ?? "")
    setDraft(next ? { titulo: next.titulo, tipo: next.tipo, conteudo: next.conteudo } : null)
    setPreview(next ? fill(next.conteudo, db.conta, pac, pr) : "")
    toast.success("Modelo excluído.")
  }

  function inserir(tag: string) {
    if (!draft) return
    const el = textRef.current
    const start = el?.selectionStart ?? draft.conteudo.length
    const end = el?.selectionEnd ?? draft.conteudo.length
    const conteudo = draft.conteudo.slice(0, start) + tag + draft.conteudo.slice(end)
    setDraft({ ...draft, conteudo })
    requestAnimationFrame(() => {
      if (!el) return
      el.focus()
      const pos = start + tag.length
      el.setSelectionRange(pos, pos)
    })
  }

  function imprimir() {
    if (!preview.trim()) {
      toast.error("Gere o documento antes de imprimir.")
      return
    }
    const c = db.conta
    const linha2 = [c.endereco, c.cidade].filter(Boolean).join(" — ")
    const linha3 = [c.telefone && `Tel.: ${c.telefone}`, c.documento && `CNPJ/CPF: ${c.documento}`].filter(Boolean).join(" · ")
    const header = `<div style="text-align:center;border-bottom:1px solid #999;padding-bottom:10px;margin-bottom:24px">
<div style="font-size:18px;font-weight:bold">${escapeHTML(c.nomeClinica || "")}</div>
${linha2 ? `<div>${escapeHTML(linha2)}</div>` : ""}
${linha3 ? `<div>${escapeHTML(linha3)}</div>` : ""}
</div>`
    printHTML(escapeHTML(draft?.titulo || "Documento"), `${header}<pre>${escapeHTML(preview)}</pre>`)
  }

  async function copiar() {
    if (!preview.trim()) {
      toast.error("Gere o documento antes de copiar.")
      return
    }
    try {
      await navigator.clipboard.writeText(preview)
      toast.success("Texto copiado para a área de transferência.")
    } catch {
      toast.error("Não foi possível copiar. Selecione o texto e use Ctrl+C.")
    }
  }

  return (
    <div>
      <PageHeader title="Editor de textos" subtitle="Modelos de receitas, atestados e declarações" icon={<FileText />}>
        <Button size="sm" onClick={novo}>
          <FilePlus2 /> Novo modelo
        </Button>
      </PageHeader>

      <div className="grid gap-3 p-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Template list */}
        <Card className="rounded-[3px] self-start">
          <CardHeader>
            <CardTitle className="text-[13px] font-bold">Modelos ({modelos.length})</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {modelos.length === 0 ? (
              <EmptyState text="Nenhum modelo cadastrado.">
                <Button size="sm" variant="outline" onClick={novo}>
                  <FilePlus2 /> Criar modelo
                </Button>
              </EmptyState>
            ) : (
              <ul className="max-h-[300px] divide-y overflow-y-auto lg:max-h-[calc(100vh-220px)]">
                {modelos.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => selecionar(m)}
                      className={cn(
                        "flex w-full items-center gap-2 border-l-2 px-4 py-2 text-left text-[13px] hover:bg-muted",
                        m.id === selId ? "border-primary bg-primary/5 font-bold text-primary" : "border-transparent",
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate">{m.titulo}</span>
                      <StatusPill tone={TIPO_TONE[m.tipo]}>{TIPOS.find((t) => t.value === m.tipo)?.label}</StatusPill>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {!atual || !draft ? (
          <Card className="rounded-[3px]">
            <CardContent>
              <EmptyState text="Selecione um modelo à esquerda ou crie um novo." />
            </CardContent>
          </Card>
        ) : (
          <div className="flex min-w-0 flex-col gap-3">
            {/* Template editor */}
            <Card className="rounded-[3px]">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-[13px] font-bold">
                  Editar modelo
                  {dirty && <StatusPill tone="warn">Alterações não salvas</StatusPill>}
                </CardTitle>
                <div className="flex items-center gap-1">
                  <ConfirmDelete what={`o modelo "${atual.titulo}"`} onConfirm={excluir} size="sm" />
                  <Button size="sm" onClick={salvar} disabled={!dirty}>
                    <Save /> Salvar
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
                  <Field label="Título" htmlFor="modelo-titulo">
                    <Input
                      id="modelo-titulo"
                      value={draft.titulo}
                      onChange={(e) => setDraft({ ...draft, titulo: e.target.value })}
                      className="text-[13px]"
                    />
                  </Field>
                  <Field label="Tipo" htmlFor="modelo-tipo">
                    <SimpleSelect
                      id="modelo-tipo"
                      value={draft.tipo}
                      onChange={(v) => v && setDraft({ ...draft, tipo: v as ModeloTexto["tipo"] })}
                      options={TIPOS}
                    />
                  </Field>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[12px] font-bold text-label">Inserir campo no cursor</span>
                  <div className="flex flex-wrap gap-1">
                    {PLACEHOLDERS.map((p) => (
                      <Button
                        key={p.tag}
                        type="button"
                        variant="outline"
                        size="xs"
                        title={p.hint}
                        className="font-mono text-[11px] text-primary"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => inserir(p.tag)}
                      >
                        {p.tag}
                      </Button>
                    ))}
                  </div>
                </div>
                <Field label="Conteúdo" htmlFor="modelo-conteudo">
                  <Textarea
                    id="modelo-conteudo"
                    ref={textRef}
                    value={draft.conteudo}
                    onChange={(e) => setDraft({ ...draft, conteudo: e.target.value })}
                    className="min-h-[260px] font-mono text-[13px] leading-relaxed md:text-[13px]"
                    placeholder="Digite o texto do modelo. Use os campos acima para dados que mudam a cada documento."
                  />
                </Field>
              </CardContent>
            </Card>

            {/* Document generation */}
            <Card className="rounded-[3px]">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-[13px] font-bold">Gerar documento</CardTitle>
                <div className="flex flex-wrap items-center gap-1">
                  <Button size="sm" variant="outline" onClick={() => gerar()} title="Preencher novamente a partir do modelo">
                    <RefreshCw /> Atualizar
                  </Button>
                  <Button size="sm" variant="outline" onClick={copiar}>
                    <Copy /> Copiar
                  </Button>
                  <Button size="sm" onClick={imprimir}>
                    <Printer /> Imprimir
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Paciente">
                    <PacienteSelect
                      value={pacienteId}
                      onChange={(v) => {
                        setPacienteId(v)
                        gerar(draft.conteudo, db.pacientes.find((p) => p.id === v), pr)
                      }}
                    />
                  </Field>
                  <Field label="Profissional">
                    <PrestadorSelect
                      value={prestadorId}
                      onChange={(v) => {
                        setPrestadorId(v)
                        gerar(draft.conteudo, pac, db.prestadores.find((p) => p.id === v))
                      }}
                    />
                  </Field>
                </div>
                <Field label="Pré-visualização (pode ser editada antes de imprimir)" htmlFor="doc-preview">
                  <Textarea
                    id="doc-preview"
                    value={preview}
                    onChange={(e) => setPreview(e.target.value)}
                    placeholder="Escolha o paciente e o profissional, ou clique em Atualizar, para gerar o documento."
                    className="min-h-[260px] bg-white text-[14px] leading-relaxed whitespace-pre-wrap md:text-[14px]"
                  />
                </Field>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  )
}
