import * as React from "react"
import { CalendarSync } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { StatusPill } from "@/components/common"
import { api, ApiError } from "@/lib/api"
import { useQuery } from "@/lib/router"

interface Status {
  conectado: boolean
  email?: string
  sincronizadoEm?: string
  erro?: string
}

const msg = (e: unknown) => (e instanceof ApiError ? e.message : "Sem conexão com o servidor.")

// Google's answer can be used only once, even if the effect runs twice.
let respostaUsada = ""

/** Connects the signed-in user's Google account (only with the server configured for it). */
export function GoogleAgendaCard({ temPrestador }: { temPrestador: boolean }) {
  const q = useQuery()
  const code = q.get("gcode")
  const state = q.get("gstate")
  const recusado = q.has("gerro")
  const [status, setStatus] = React.useState<Status | null>(null)
  const [falha, setFalha] = React.useState("")
  const [ocupado, setOcupado] = React.useState(false)
  const [confirmar, setConfirmar] = React.useState(false)

  React.useEffect(() => {
    const limpar = () => window.location.replace("#/app/preferencias")
    if (recusado) {
      toast.error("A conexão com o Google não foi autorizada.")
      limpar()
    } else if (code && state) {
      if (respostaUsada === state) return
      respostaUsada = state
      limpar()
      setOcupado(true)
      api<Status>("POST", "/google/finish", { code, state })
        .then((s) => {
          setStatus(s)
          toast.success("Google Agenda conectado.")
        })
        .catch((e) => toast.error(msg(e)))
        .finally(() => setOcupado(false))
    }
  }, [code, state, recusado])

  React.useEffect(() => {
    if (ocupado) return
    let vivo = true
    const ler = () =>
      api<Status>("GET", "/google")
        .then((s) => {
          if (!vivo) return
          setStatus(s)
          setFalha("")
        })
        .catch((e) => vivo && setFalha(msg(e)))
    void ler()
    const t = window.setInterval(ler, 15_000)
    return () => {
      vivo = false
      window.clearInterval(t)
    }
  }, [ocupado])

  async function conectar() {
    setOcupado(true)
    try {
      window.location.assign((await api<{ url: string }>("POST", "/google/connect")).url)
    } catch (e) {
      toast.error(msg(e))
      setOcupado(false)
    }
  }

  async function desconectar() {
    setConfirmar(false)
    setOcupado(true)
    try {
      setStatus(await api<Status>("DELETE", "/google"))
      toast.success("Google Agenda desconectado.")
    } catch (e) {
      toast.error(msg(e))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <CalendarSync className="size-4 text-primary" /> Google Agenda
        </CardTitle>
        <CardDescription className="text-sm">
          Veja, marque, remarque e desmarque consultas pelo celular, em uma agenda "Claudete" na sua conta Google. Só o primeiro nome (ou
          o nome preferido) do paciente e o horário são enviados. Eventos criados nessa agenda viram consultas com "paciente a definir";
          eventos repetidos ou de dia inteiro são ignorados.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3 text-sm">
        {status?.conectado && (
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={status.erro ? "warn" : "ok"}>{status.erro ? "Atenção" : "Conectado"}</StatusPill>
            <span>{status.email}</span>
            {status.sincronizadoEm && (
              <span className="text-muted-foreground">Última sincronização: {new Date(status.sincronizadoEm).toLocaleString("pt-BR")}</span>
            )}
          </div>
        )}
        {(status?.erro || falha) && <p className="text-destructive">{status?.erro || falha}</p>}
        {!temPrestador && (
          <p className="text-muted-foreground">
            Seu usuário não tem um profissional vinculado, então não há consultas para enviar. Um administrador pode definir o vínculo em
            Opções da conta.
          </p>
        )}
        <div className="flex gap-2">
          {status && (!status.conectado || status.erro) && (
            <Button type="button" onClick={conectar} disabled={ocupado}>
              {status.conectado ? "Conectar novamente" : "Conectar Google Agenda"}
            </Button>
          )}
          {status?.conectado && (
            <Button type="button" variant="outline" onClick={() => setConfirmar(true)} disabled={ocupado}>
              Desconectar
            </Button>
          )}
        </div>
      </CardContent>
      <Dialog open={confirmar} onOpenChange={setConfirmar}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Desconectar o Google Agenda?</DialogTitle>
            <DialogDescription>
              As consultas deixam de ser sincronizadas. A agenda "Claudete" continua na sua conta Google; se quiser, exclua-a por lá.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
            <Button type="button" onClick={desconectar}>
              Desconectar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
