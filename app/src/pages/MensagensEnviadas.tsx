import * as React from "react"
import { Download, MailCheck, Search } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState, Field, PageHeader, SimpleSelect, StatusPill } from "@/components/common"
import { toISODate, todayISO, useDB, type MensagemEnviada } from "@/lib/db"
import { matches } from "@/lib/format"
import { downloadCSV } from "@/lib/csv"
import { mesRelativo } from "@/pages/relatorios/helpers"

const CANAIS: Record<MensagemEnviada["canal"], { label: string; tone: "ok" | "info" | "warn" }> = {
  email: { label: "E-mail", tone: "info" },
  whatsapp: { label: "WhatsApp", tone: "ok" },
  sms: { label: "SMS", tone: "warn" },
}

const dataHora = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
}
const diaLocal = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : toISODate(d)
}

export default function MensagensEnviadas() {
  const db = useDB()
  const inicial = mesRelativo(0)
  const [de, setDe] = React.useState(inicial.de)
  const [ate, setAte] = React.useState(inicial.ate)
  const [canal, setCanal] = React.useState("todos")
  const [busca, setBusca] = React.useState("")
  const [aberta, setAberta] = React.useState<MensagemEnviada | null>(null)

  const lista = React.useMemo(() => {
    let [ini, fim] = [de, ate]
    if (ini && fim && ini > fim) [ini, fim] = [fim, ini]
    return db.mensagens
      .filter((m) => canal === "todos" || m.canal === canal)
      .filter((m) => {
        const d = diaLocal(m.quando)
        return (!ini || d >= ini) && (!fim || d <= fim)
      })
      .filter((m) => !busca || [m.destinatario, m.endereco, m.assunto, m.texto].some((v) => matches(v, busca)))
      .sort((a, b) => b.quando.localeCompare(a.quando))
  }, [db.mensagens, canal, de, ate, busca])

  const visiveis = lista.slice(0, 500)

  function exportar() {
    if (!lista.length) {
      toast.error("Não há mensagens para exportar.")
      return
    }
    downloadCSV(
      `mensagens-enviadas-${todayISO()}.csv`,
      ["Data/hora", "Canal", "Destinatário", "Endereço", "Assunto", "Texto"],
      lista.map((m) => [dataHora(m.quando), CANAIS[m.canal]?.label ?? m.canal, m.destinatario, m.endereco, m.assunto ?? "", m.texto ?? ""]),
    )
  }

  return (
    <div>
      <PageHeader title="Mensagens enviadas" subtitle="Histórico de e-mails, WhatsApp e SMS enviados aos pacientes" icon={<MailCheck />}>
        <Button size="sm" variant="outline" onClick={exportar}>
          <Download /> Exportar CSV
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="De" htmlFor="msg-de" className="w-[150px]">
            <Input id="msg-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} className="h-8 text-[12px]" />
          </Field>
          <Field label="Até" htmlFor="msg-ate" className="w-[150px]">
            <Input id="msg-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="h-8 text-[12px]" />
          </Field>
          <Field label="Canal" htmlFor="msg-canal" className="w-full sm:w-[160px]">
            <SimpleSelect
              id="msg-canal"
              value={canal}
              onChange={(v) => setCanal(v || "todos")}
              options={[
                { value: "todos", label: "Todos os canais" },
                ...(Object.keys(CANAIS) as MensagemEnviada["canal"][]).map((c) => ({ value: c, label: CANAIS[c].label })),
              ]}
            />
          </Field>
          <Field label="Buscar" htmlFor="msg-busca" className="w-full sm:w-[260px]">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="msg-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Destinatário, endereço ou texto" className="h-8 pl-8 text-[12px]" />
            </div>
          </Field>
          <Button size="sm" variant="ghost" onClick={() => { setDe(""); setAte("") }}>
            Todo o período
          </Button>
        </div>

        <p className="text-[12px] text-muted-foreground">
          <b className="text-foreground">{lista.length}</b> mensagem(ns){lista.length > visiveis.length ? ` · exibindo as ${visiveis.length} mais recentes` : ""}. Clique em uma linha para ver o texto.
        </p>

        <div className="min-w-0 rounded-[3px] border bg-background">
          {lista.length === 0 ? (
            <EmptyState text={db.mensagens.length ? "Nenhuma mensagem corresponde aos filtros." : "Nenhuma mensagem registrada. As mensagens abertas pela Mala direta aparecem aqui."} />
          ) : (
            <Table className="text-[12px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">Data/hora</TableHead>
                  <TableHead>Canal</TableHead>
                  <TableHead>Destinatário</TableHead>
                  <TableHead>Endereço</TableHead>
                  <TableHead>Assunto</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiveis.map((m) => (
                  <TableRow
                    key={m.id}
                    className="cursor-pointer"
                    tabIndex={0}
                    onClick={() => setAberta(m)}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setAberta(m))}
                  >
                    <TableCell className="whitespace-nowrap">{dataHora(m.quando)}</TableCell>
                    <TableCell>
                      <StatusPill tone={CANAIS[m.canal]?.tone ?? "muted"}>{CANAIS[m.canal]?.label ?? m.canal}</StatusPill>
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate font-bold">{m.destinatario}</TableCell>
                    <TableCell className="max-w-[200px] truncate">{m.endereco}</TableCell>
                    <TableCell className="max-w-[280px] truncate text-muted-foreground">{m.assunto || (m.texto ?? "").slice(0, 80)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </div>

      <Dialog open={!!aberta} onOpenChange={(o) => !o && setAberta(null)}>
        <DialogContent className="sm:max-w-lg">
          {aberta && (
            <>
              <DialogHeader>
                <DialogTitle>{aberta.assunto || "Mensagem"}</DialogTitle>
                <DialogDescription>
                  {CANAIS[aberta.canal]?.label ?? aberta.canal} para {aberta.destinatario} ({aberta.endereco}) · {dataHora(aberta.quando)}
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-[50vh] overflow-y-auto rounded-[3px] border bg-muted p-3 text-[13px] break-words whitespace-pre-wrap">
                {aberta.texto || <span className="text-muted-foreground">Sem texto registrado.</span>}
              </div>
              <DialogFooter>
                {aberta.pacienteId && (
                  <Button variant="outline" nativeButton={false} render={<a href={"#/app/pacientes/" + aberta.pacienteId} />} onClick={() => setAberta(null)}>
                    Abrir paciente
                  </Button>
                )}
                <DialogClose render={<Button>Fechar</Button>} />
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
