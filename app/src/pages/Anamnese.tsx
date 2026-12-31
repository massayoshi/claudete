import * as React from "react"
import { AlertTriangle, ClipboardList, FilePlus2, History, Printer, Save, UserRound } from "lucide-react"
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
  StatusPill,
  escapeHTML,
  printHTML,
} from "@/components/common"
import { remove, todayISO, uid, upsert, useDB, type Anamnese as AnamneseT, type RespostaAnamnese } from "@/lib/db"
import { age, dateBR } from "@/lib/format"
import { navigate, useQuery } from "@/lib/router"
import { cn } from "@/lib/utils"
import { alertasAnamnese, perguntasAnamnese } from "@/pages/paciente/util"

export default function AnamnesePage() {
  const pacienteId = useQuery().get("paciente") ?? ""
  const db = useDB()
  const paciente = db.pacientes.find((p) => p.id === pacienteId)

  return (
    <div>
      <PageHeader title="Anamnese" subtitle="Questionário de saúde do paciente" icon={<ClipboardList />}>
        {paciente && (
          <Button variant="outline" size="sm" onClick={() => navigate("/app/pacientes/" + paciente.id)}>
            <UserRound /> Abrir paciente
          </Button>
        )}
      </PageHeader>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Paciente" htmlFor="anam-pac" className="w-full max-w-md">
            <PacienteSelect
              id="anam-pac"
              value={pacienteId}
              onChange={(v) => navigate("/app/anamnese" + (v ? "?paciente=" + encodeURIComponent(v) : ""))}
            />
          </Field>
        </div>
        {paciente ? (
          <AnamneseEditor pacienteId={paciente.id} />
        ) : (
          <div className="rounded-[3px] border bg-background">
            <EmptyState text="Selecione um paciente para preencher ou consultar a anamnese." />
          </div>
        )}
      </div>
    </div>
  )
}

/** Health questionnaire of one patient, with history of previous answers. */
export function AnamneseEditor({ pacienteId }: { pacienteId: string }) {
  return <AnamneseEditorInner key={pacienteId} pacienteId={pacienteId} />
}

type Respostas = Record<string, RespostaAnamnese>

function AnamneseEditorInner({ pacienteId }: { pacienteId: string }) {
  const db = useDB()
  const paciente = db.pacientes.find((p) => p.id === pacienteId)
  const historico = React.useMemo(
    () =>
      db.anamneses
        .map((a, i) => ({ a, i }))
        .filter(({ a }) => a.pacienteId === pacienteId)
        .sort((x, y) => y.a.data.localeCompare(x.a.data) || y.i - x.i)
        .map(({ a }) => a),
    [db.anamneses, pacienteId],
  )
  const ultima = historico[0]

  const [carregadaId, setCarregadaId] = React.useState<string | null>(ultima?.id ?? null)
  const [respostas, setRespostas] = React.useState<Respostas>(() => ({ ...(ultima?.respostas ?? {}) }))
  const [observacoes, setObservacoes] = React.useState(ultima?.observacoes ?? "")
  const [alterado, setAlterado] = React.useState(false)

  const carregada = historico.find((a) => a.id === carregadaId)
  const todasPerguntas = perguntasAnamnese(db.perguntasAnamnese)
  const perguntas = todasPerguntas.filter((p) => !(p.soFeminino && paciente?.sexo === "M"))
  const alertas = alertasAnamnese({ respostas }, db.perguntasAnamnese)
  const respondidas = perguntas.filter((p) => respostas[p.id]?.resp).length

  function carregar(a: AnamneseT | undefined) {
    setCarregadaId(a?.id ?? null)
    setRespostas({ ...(a?.respostas ?? {}) })
    setObservacoes(a?.observacoes ?? "")
    setAlterado(false)
  }

  function setResp(id: string, resp: RespostaAnamnese["resp"]) {
    setRespostas((r) => {
      const atual = r[id]
      const nova = atual?.resp === resp ? "" : resp
      return { ...r, [id]: { resp: nova, obs: nova === "sim" ? atual?.obs : undefined } }
    })
    setAlterado(true)
  }

  function setObs(id: string, obs: string) {
    setRespostas((r) => ({ ...r, [id]: { resp: r[id]?.resp ?? "sim", obs } }))
    setAlterado(true)
  }

  function salvar() {
    if (respondidas === 0 && !observacoes.trim()) {
      toast.error("Responda ao menos uma pergunta antes de salvar.")
      return
    }
    const limpas: Respostas = {}
    for (const p of todasPerguntas) {
      const r = respostas[p.id]
      if (r?.resp) limpas[p.id] = r.resp === "sim" && r.obs?.trim() ? { resp: "sim", obs: r.obs.trim() } : { resp: r.resp }
    }
    const nova: AnamneseT = {
      id: uid(),
      pacienteId,
      data: todayISO(),
      respostas: limpas,
      observacoes: observacoes.trim() || undefined,
    }
    upsert("anamneses", nova)
    setCarregadaId(nova.id)
    setAlterado(false)
    toast.success("Anamnese salva.")
  }

  function imprimir() {
    const nome = paciente?.nome ?? ""
    const idade = age(paciente?.nascimento)
    const data = carregada && !alterado ? carregada.data : todayISO()
    const linhas = perguntas
      .map((p) => {
        const r = respostas[p.id]
        const resp = r?.resp === "sim" ? "<b>Sim</b>" : r?.resp === "nao" ? "Não" : "—"
        return `<tr><td>${escapeHTML(p.texto)}</td><td style="width:60px">${resp}</td><td>${escapeHTML(r?.obs ?? "")}</td></tr>`
      })
      .join("")
    const alertasHTML = alertas.length
      ? `<p style="border:1px solid #c0392b;padding:6px 8px;color:#c0392b"><b>Atenção:</b> ${alertas
          .map((a) => escapeHTML(a.label + (a.obs ? ` (${a.obs})` : "")))
          .join("; ")}</p>`
      : ""
    printHTML(
      `Anamnese - ${nome}`,
      `<h2 style="margin:0 0 4px">${escapeHTML(db.conta.nomeClinica)}</h2>
<h3 style="margin:0 0 12px">Anamnese</h3>
<p><b>Paciente:</b> ${escapeHTML(nome)}${idade != null ? ` &nbsp; <b>Idade:</b> ${idade} anos` : ""} &nbsp; <b>Data:</b> ${dateBR(data)}</p>
${alertasHTML}
<table><thead><tr><th>Pergunta</th><th>Resposta</th><th>Observação</th></tr></thead><tbody>${linhas}</tbody></table>
<p><b>Observações gerais:</b> ${escapeHTML(observacoes || "—")}</p>
<p style="margin-top:48px">Declaro que as informações acima são verdadeiras.</p>
<p style="margin-top:40px">______________________________<br>${escapeHTML(nome)}</p>`,
    )
  }

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="flex min-w-0 flex-col gap-3">
        {alertas.length > 0 && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-[3px] border border-destructive/40 bg-destructive/5 p-3 text-[13px]"
          >
            <span className="flex items-center gap-2 font-bold text-destructive">
              <AlertTriangle className="size-4" /> Atenção: condições de saúde relevantes
            </span>
            <div className="flex flex-wrap gap-1.5">
              {alertas.map((a) => (
                <StatusPill key={a.label} tone="bad">
                  {a.label}
                  {a.obs ? `: ${a.obs}` : ""}
                </StatusPill>
              ))}
            </div>
          </div>
        )}

        <Card className="rounded-[3px]">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="text-[13px] font-bold">Questionário de saúde</CardTitle>
              <p className="text-[12px] text-muted-foreground">
                {carregada
                  ? `${alterado ? "Baseado na" : "Exibindo"} anamnese de ${dateBR(carregada.data)}${alterado ? " (alterações não salvas)" : ""}`
                  : alterado
                    ? "Nova anamnese (não salva)"
                    : "Nova anamnese"}
                {" · "}
                {respondidas}/{perguntas.length} respondidas
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => carregar(undefined)}>
                <FilePlus2 /> Em branco
              </Button>
              <Button variant="outline" size="sm" onClick={imprimir}>
                <Printer /> Imprimir
              </Button>
              <Button size="sm" onClick={salvar}>
                <Save /> Salvar
              </Button>
            </div>
          </CardHeader>
          <CardContent className="px-0">
            <ul className="divide-y border-y">
              {perguntas.map((p, idx) => {
                const r = respostas[p.id]
                const sim = r?.resp === "sim"
                const destaque = sim && !!p.alerta
                return (
                  <li key={p.id} className={cn("flex flex-col gap-2 px-4 py-2", destaque && "bg-destructive/5")}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={cn("min-w-0 flex-1 basis-56 text-[13px]", destaque && "font-bold text-destructive")}>
                        <span className="mr-1 text-muted-foreground">{idx + 1}.</span>
                        {p.texto}
                      </span>
                      <div className="flex gap-1" role="group" aria-label={p.texto}>
                        <Button
                          type="button"
                          size="sm"
                          variant={sim ? "default" : "outline"}
                          aria-pressed={sim}
                          className={cn("w-14", sim && p.alerta && "bg-destructive text-white hover:bg-destructive/85")}
                          onClick={() => setResp(p.id, "sim")}
                        >
                          Sim
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={r?.resp === "nao" ? "secondary" : "outline"}
                          aria-pressed={r?.resp === "nao"}
                          className={cn("w-14", r?.resp === "nao" && "border-foreground/20 font-bold")}
                          onClick={() => setResp(p.id, "nao")}
                        >
                          Não
                        </Button>
                      </div>
                    </div>
                    {sim && (
                      <Input
                        value={r?.obs ?? ""}
                        onChange={(e) => setObs(p.id, e.target.value)}
                        placeholder="Detalhes (qual, desde quando, dosagem...)"
                        aria-label={`Detalhes: ${p.texto}`}
                        className="h-7 text-[12px]"
                      />
                    )}
                  </li>
                )
              })}
            </ul>
            <div className="px-4 pt-3">
              <Field label="Observações gerais" htmlFor="anam-obs">
                <Textarea
                  id="anam-obs"
                  rows={3}
                  value={observacoes}
                  onChange={(e) => {
                    setObservacoes(e.target.value)
                    setAlterado(true)
                  }}
                  className="text-[13px]"
                />
              </Field>
              <div className="mt-3 flex justify-end">
                <Button onClick={salvar}>
                  <Save /> Salvar anamnese
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="h-fit rounded-[3px]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[13px] font-bold">
            <History className="size-4 text-primary" /> Histórico
          </CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {historico.length === 0 ? (
            <p className="px-4 text-[12px] text-muted-foreground">Nenhuma anamnese salva para este paciente.</p>
          ) : (
            <ul className="divide-y border-y">
              {historico.map((a, i) => {
                const n = alertasAnamnese(a, db.perguntasAnamnese).length
                const ativa = a.id === carregadaId
                return (
                  <li key={a.id} className={cn("flex items-center gap-1 pr-2", ativa && "bg-primary/10")}>
                    <button
                      type="button"
                      onClick={() => carregar(a)}
                      className="flex min-w-0 flex-1 flex-col px-4 py-2 text-left hover:bg-muted"
                    >
                      <span className={cn("text-[13px]", ativa && "font-bold text-primary")}>
                        {dateBR(a.data)} {i === 0 && <span className="text-[11px] text-muted-foreground">(mais recente)</span>}
                      </span>
                      <span className={cn("text-[11px]", n ? "text-destructive" : "text-muted-foreground")}>
                        {n ? `${n} alerta${n > 1 ? "s" : ""}` : "Sem alertas"}
                      </span>
                    </button>
                    <ConfirmDelete
                      what={`a anamnese de ${dateBR(a.data)}`}
                      onConfirm={() => {
                        remove("anamneses", a.id)
                        if (ativa) setCarregadaId(null)
                        toast.success("Anamnese excluída.")
                      }}
                    />
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
