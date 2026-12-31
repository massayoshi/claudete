import * as React from "react"
import { toast } from "sonner"
import { BookOpenText, MessageCircle, Pencil, Plus, Printer, Sparkles, Video } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ConfirmDelete, EmptyState, Field, PacienteSelect, PageHeader, SimpleSelect, escapeHTML, printHTML } from "@/components/common"
import { remove, uid, updateDB, upsert, useDB, type Orientacao, type Paciente } from "@/lib/db"

const ESPECIALIDADES = [
  "Cirurgia",
  "Dentística",
  "Endodontia",
  "Implantodontia",
  "Oclusão",
  "Ortodontia",
  "Periodontia",
  "Prevenção",
  "Prótese",
] as const

/** Generic starter instructions, written for this app. */
const SUGERIDAS: Omit<Orientacao, "id">[] = [
  {
    especialidade: "Cirurgia",
    titulo: "Cuidados após extração dentária",
    texto:
      "• Mantenha a gaze mordida por cerca de 30 minutos.\n" +
      "• Nas primeiras 24 horas, não faça bochechos, não cuspa e não use canudo.\n" +
      "• Prefira alimentos frios ou mornos e pastosos nos primeiros dias.\n" +
      "• Aplique compressa fria no rosto, 15 minutos sim e 15 minutos não, no primeiro dia.\n" +
      "• Evite esforço físico, cigarro e bebidas alcoólicas.\n" +
      "• Escove os outros dentes normalmente, com cuidado perto do local.\n" +
      "• Use apenas os medicamentos indicados pelo seu dentista.\n" +
      "• Em caso de sangramento forte, febre ou dor que aumenta, entre em contato com a clínica.",
  },
  {
    especialidade: "Dentística",
    titulo: "Cuidados após clareamento",
    texto:
      "• Durante o tratamento, evite alimentos e bebidas com muita cor: café, chá preto, vinho, refrigerante de cola, açaí, beterraba e molhos escuros.\n" +
      "• Não fume durante o período do clareamento.\n" +
      "• Uma sensibilidade leve é comum e costuma passar em poucos dias. Avise a clínica se ficar forte.\n" +
      "• Use o creme dental indicado pelo seu dentista.\n" +
      "• Siga exatamente o tempo de uso da moldeira que foi combinado.",
  },
  {
    especialidade: "Endodontia",
    titulo: "Cuidados após tratamento de canal",
    texto:
      "• É normal sentir o dente um pouco dolorido por alguns dias ao mastigar.\n" +
      "• Evite mastigar alimentos duros do lado tratado até a restauração definitiva.\n" +
      "• Se o dente estiver com restauração provisória, não use fio dental com força nessa região.\n" +
      "• Tome os medicamentos apenas conforme a orientação do seu dentista.\n" +
      "• Volte à clínica para fazer a restauração definitiva no prazo combinado.\n" +
      "• Se houver inchaço, febre ou dor intensa, entre em contato.",
  },
  {
    especialidade: "Ortodontia",
    titulo: "Cuidados com o aparelho ortodôntico",
    texto:
      "• Escove os dentes depois de todas as refeições, com atenção ao redor dos bráquetes.\n" +
      "• Use escova interdental e passa-fio para limpar entre os fios.\n" +
      "• Evite alimentos duros ou grudentos: balas, caramelos, pipoca, gelo e chiclete.\n" +
      "• Corte frutas e alimentos firmes em pedaços pequenos.\n" +
      "• Se algum bráquete soltar ou um fio machucar, avise a clínica.\n" +
      "• Não falte às consultas de manutenção.",
  },
  {
    especialidade: "Prevenção",
    titulo: "Escovação e uso do fio dental",
    texto:
      "• Escove os dentes pelo menos três vezes ao dia, sempre antes de dormir.\n" +
      "• Use escova de cerdas macias e pouca quantidade de creme dental com flúor.\n" +
      "• Faça movimentos suaves, limpando todas as faces dos dentes e a língua.\n" +
      "• Passe o fio dental entre todos os dentes uma vez por dia, de preferência à noite.\n" +
      "• Troque a escova a cada três meses ou quando as cerdas estiverem abertas.\n" +
      "• Visite o dentista regularmente para revisão e limpeza.",
  },
  {
    especialidade: "Implantodontia",
    titulo: "Cuidados após colocação de implante",
    texto:
      "• Nas primeiras 24 horas, não faça bochechos e evite cuspir.\n" +
      "• Use compressa fria no rosto no primeiro dia para reduzir o inchaço.\n" +
      "• Alimente-se com comidas pastosas e frias ou mornas nos primeiros dias, sem mastigar do lado operado.\n" +
      "• Não fume: o cigarro atrapalha a cicatrização do implante.\n" +
      "• Faça a higiene com escova macia e com cuidado na região.\n" +
      "• Compareça às consultas de controle e à retirada dos pontos.",
  },
]

/** Phone digits with Brazil's country code, or "" when the patient has no usable number. */
function waNumero(p?: Paciente): string {
  let d = (p?.celular || p?.telefone || "").replace(/\D/g, "")
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2)
  if (d.startsWith("0")) d = d.replace(/^0+/, "")
  return d.length >= 10 ? "55" + d : ""
}

const videoValido = (u?: string) => !!u && /^https?:\/\/\S+$/i.test(u.trim())

export default function Orientacoes() {
  const db = useDB()
  const [tab, setTab] = React.useState<string>(ESPECIALIDADES[0])
  const [edit, setEdit] = React.useState<Orientacao | null>(null)
  const [enviar, setEnviar] = React.useState<Orientacao | null>(null)

  // Specialties used in saved rows but not in the fixed list still get a tab.
  const extras = Array.from(new Set(db.orientacoes.map((o) => o.especialidade))).filter(
    (e) => e && !(ESPECIALIDADES as readonly string[]).includes(e),
  )
  const abas = [...ESPECIALIDADES, ...extras.sort()]

  const carregarSugeridas = () => {
    const novas = SUGERIDAS.map((s) => ({ ...s, id: uid() }))
    updateDB((d) => ({ ...d, orientacoes: [...d.orientacoes, ...novas] }))
    toast.success(`${novas.length} orientações sugeridas carregadas. Revise e adapte à sua clínica.`)
  }

  const imprimir = (o: Orientacao) => {
    printHTML(
      o.titulo,
      `<h2 style="margin:0">${escapeHTML(db.conta.nomeClinica || "Clínica odontológica")}</h2>
       ${db.conta.telefone ? `<div>${escapeHTML(db.conta.telefone)}</div>` : ""}
       <h3 style="margin-top:24px">${escapeHTML(o.titulo)}</h3>
       <p style="font-size:12px;color:#555">${escapeHTML(o.especialidade)}</p>
       <pre>${escapeHTML(o.texto)}</pre>
       ${videoValido(o.videoUrl) ? `<p>Vídeo explicativo: ${escapeHTML(o.videoUrl!.trim())}</p>` : ""}
       <p style="margin-top:32px;font-size:12px">Em caso de dúvidas, entre em contato com a clínica.</p>`,
    )
  }

  return (
    <div>
      <PageHeader title="Orientação ao paciente" subtitle="Instruções de cuidados por especialidade" icon={<BookOpenText />}>
        <Button size="sm" onClick={() => setEdit({ id: uid(), especialidade: tab, titulo: "", texto: "" })}>
          <Plus /> Nova orientação
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-3 p-4">
        {db.orientacoes.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[3px] border border-primary/40 bg-primary/5 px-3 py-2 text-[13px]">
            <span>Nenhuma orientação cadastrada. Comece com alguns textos prontos e adapte-os depois.</span>
            <Button size="sm" variant="outline" onClick={carregarSugeridas}>
              <Sparkles /> Carregar orientações sugeridas
            </Button>
          </div>
        )}

        <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-0">
          <div className="-mx-4 overflow-x-auto px-4 pb-1">
            <TabsList>
              {abas.map((e) => {
                const n = db.orientacoes.filter((o) => o.especialidade === e).length
                return (
                  <TabsTrigger key={e} value={e} className="px-3 text-[12px]">
                    {e}
                    {n > 0 && <span className="rounded-full bg-muted px-1.5 text-[10px] text-muted-foreground">{n}</span>}
                  </TabsTrigger>
                )
              })}
            </TabsList>
          </div>
          {abas.map((e) => {
            const lista = db.orientacoes.filter((o) => o.especialidade === e).sort((a, b) => a.titulo.localeCompare(b.titulo))
            return (
              <TabsContent key={e} value={e} className="pt-3">
                {lista.length === 0 ? (
                  <div className="rounded-[3px] border bg-background">
                    <EmptyState text={`Nenhuma orientação de ${e} cadastrada.`}>
                      <Button size="sm" variant="outline" onClick={() => setEdit({ id: uid(), especialidade: e, titulo: "", texto: "" })}>
                        <Plus /> Nova orientação
                      </Button>
                    </EmptyState>
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {lista.map((o) => (
                      <Card key={o.id} className="flex min-w-0 flex-col rounded-[3px]">
                        <CardHeader>
                          <CardTitle className="text-[14px] font-bold break-words">{o.titulo}</CardTitle>
                        </CardHeader>
                        <CardContent className="flex-1">
                          <p className="line-clamp-[10] text-[13px] break-words whitespace-pre-wrap text-foreground">{o.texto}</p>
                          {videoValido(o.videoUrl) && (
                            <a
                              href={o.videoUrl!.trim()}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2 inline-flex max-w-full items-center gap-1 text-[12px] text-link hover:underline"
                            >
                              <Video className="size-3.5 shrink-0" /> <span className="truncate">Assistir vídeo</span>
                            </a>
                          )}
                        </CardContent>
                        <CardFooter className="flex flex-wrap gap-1">
                          <Button size="sm" variant="outline" onClick={() => setEnviar(o)}>
                            <MessageCircle /> Enviar por WhatsApp
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => imprimir(o)}>
                            <Printer /> Imprimir
                          </Button>
                          <span className="ml-auto flex gap-1">
                            <Button size="icon-sm" variant="ghost" title="Editar" aria-label="Editar" onClick={() => setEdit({ ...o })}>
                              <Pencil />
                            </Button>
                            <ConfirmDelete
                              what={`a orientação "${o.titulo}"`}
                              onConfirm={() => {
                                remove("orientacoes", o.id)
                                toast.success("Orientação excluída.")
                              }}
                            />
                          </span>
                        </CardFooter>
                      </Card>
                    ))}
                  </div>
                )}
              </TabsContent>
            )
          })}
        </Tabs>
      </div>

      <OrientacaoDialog
        item={edit}
        abas={abas}
        onClose={(salva) => {
          if (salva) setTab(salva.especialidade)
          setEdit(null)
        }}
      />
      <EnviarDialog item={enviar} onClose={() => setEnviar(null)} />
    </div>
  )
}

function OrientacaoDialog({ item, abas, onClose }: { item: Orientacao | null; abas: string[]; onClose: (salva?: Orientacao) => void }) {
  const db = useDB()
  const [f, setF] = React.useState<Orientacao | null>(item)
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (item) {
      setF(item)
      setErro("")
    }
  }, [item])

  const isNovo = !!item && !db.orientacoes.some((o) => o.id === item.id)
  const set = <K extends keyof Orientacao>(k: K, v: Orientacao[K]) => setF((s) => (s ? { ...s, [k]: v } : s))

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!f) return
    const titulo = f.titulo.trim()
    const texto = f.texto.trim()
    const video = f.videoUrl?.trim()
    if (!f.especialidade) return setErro("Selecione a especialidade.")
    if (!titulo) return setErro("Informe o título.")
    if (!texto) return setErro("Escreva o texto da orientação.")
    if (video && !videoValido(video)) return setErro("O link do vídeo deve começar com http:// ou https://.")
    const salva: Orientacao = { ...f, titulo, texto, videoUrl: video || undefined }
    upsert("orientacoes", salva)
    toast.success(isNovo ? "Orientação incluída." : "Orientação atualizada.")
    onClose(salva)
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {f && (
          <form onSubmit={salvar} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{isNovo ? "Nova orientação" : "Editar orientação"}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3">
              <Field label="Especialidade *" htmlFor="or-esp">
                <SimpleSelect id="or-esp" value={f.especialidade} onChange={(v) => set("especialidade", v)} options={abas.map((a) => ({ value: a, label: a }))} />
              </Field>
              <Field label="Título *" htmlFor="or-tit">
                <Input id="or-tit" value={f.titulo} onChange={(e) => set("titulo", e.target.value)} className="h-8 text-[13px]" />
              </Field>
              <Field label="Texto *" htmlFor="or-txt">
                <Textarea id="or-txt" value={f.texto} onChange={(e) => set("texto", e.target.value)} rows={10} className="text-[13px]" />
              </Field>
              <Field label="Link do vídeo (opcional)" htmlFor="or-vid">
                <Input
                  id="or-vid"
                  type="url"
                  value={f.videoUrl ?? ""}
                  onChange={(e) => set("videoUrl", e.target.value)}
                  placeholder="https://"
                  className="h-8 text-[13px]"
                />
              </Field>
            </div>
            {erro && <p className="text-[12px] text-destructive">{erro}</p>}
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
              <Button type="submit">Salvar</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function EnviarDialog({ item, onClose }: { item: Orientacao | null; onClose: () => void }) {
  const db = useDB()
  const [pacienteId, setPacienteId] = React.useState("")

  React.useEffect(() => {
    if (item) setPacienteId("")
  }, [item])

  const paciente = db.pacientes.find((p) => p.id === pacienteId)
  const numero = waNumero(paciente)
  const texto = item
    ? `Olá, ${paciente ? paciente.nome.split(" ")[0] : ""}! Seguem as orientações da ${db.conta.nomeClinica || "clínica"}:\n\n*${item.titulo}*\n\n${item.texto}${
        videoValido(item.videoUrl) ? `\n\nVídeo: ${item.videoUrl!.trim()}` : ""
      }\n\nQualquer dúvida, estamos à disposição.`
    : ""

  const enviar = () => {
    if (!item) return
    if (!paciente) return toast.error("Selecione o paciente.")
    if (!numero) return toast.error("Este paciente não tem celular cadastrado.")
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, "_blank", "noopener")
    upsert("mensagens", {
      id: uid(),
      quando: new Date().toISOString(),
      canal: "whatsapp",
      destinatario: paciente.nome,
      endereco: numero,
      assunto: `Orientação: ${item.titulo}`,
      texto,
      pacienteId: paciente.id,
    })
    toast.success("WhatsApp aberto em uma nova aba.")
    onClose()
  }

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar por WhatsApp</DialogTitle>
          <DialogDescription>{item?.titulo}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Paciente *" htmlFor="env-pac">
            <PacienteSelect id="env-pac" value={pacienteId} onChange={setPacienteId} />
          </Field>
          {paciente && !numero && <p className="text-[12px] text-destructive">Este paciente não tem celular cadastrado.</p>}
          {paciente && numero && <p className="text-[12px] text-muted-foreground">Será enviado para +{numero}.</p>}
          <div className="max-h-56 overflow-y-auto rounded-[3px] border bg-muted/40 p-2 text-[12px] break-words whitespace-pre-wrap">{texto}</div>
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline">Cancelar</Button>} />
          <Button onClick={enviar} disabled={!paciente || !numero}>
            <MessageCircle /> Abrir WhatsApp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
