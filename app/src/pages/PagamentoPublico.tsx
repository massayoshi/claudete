import * as React from "react"
import QRCode from "qrcode"
import { toast } from "sonner"
import { CheckCircle2, Copy, CreditCard } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { Logo } from "@/components/Logo"
import { api, ApiError } from "@/lib/api"
import { isRemote } from "@/lib/db"
import { dateBR, money } from "@/lib/format"

interface Publica {
  descricao: string
  valor: number
  vencimento: string
  status: "pendente" | "pago" | "cancelado"
  pixCopiaCola?: string
  linkUrl?: string
  clinica: string
  paciente?: string
}

/** What the patient sees when opening a payment link (no sign-in). */
export default function PagamentoPublico({ id }: { id: string }) {
  const [dados, setDados] = React.useState<Publica | null>(null)
  const [erro, setErro] = React.useState("")
  const [qr, setQr] = React.useState("")

  React.useEffect(() => {
    if (!isRemote()) {
      setErro("Links de pagamento funcionam quando o sistema roda no servidor da clínica.")
      return
    }
    api<Publica>("GET", "/public/cobrancas/" + encodeURIComponent(id))
      .then(setDados)
      .catch((e) => setErro(e instanceof ApiError && e.status === 404 ? "Cobrança não encontrada." : "Não foi possível carregar a cobrança."))
  }, [id])

  React.useEffect(() => {
    if (dados?.pixCopiaCola) QRCode.toDataURL(dados.pixCopiaCola, { margin: 1, width: 260 }).then(setQr, () => setQr(""))
  }, [dados?.pixCopiaCola])

  return (
    <div className="flex min-h-dvh flex-col items-center bg-panel px-4 py-10">
      <Logo className="mb-6 text-[26px]" />
      <Card className="w-full max-w-sm rounded-[3px]">
        {erro ? (
          <CardContent className="py-8 text-center text-[13px] text-muted-foreground">{erro}</CardContent>
        ) : !dados ? (
          <CardContent className="py-8 text-center text-[13px] text-muted-foreground">Carregando…</CardContent>
        ) : (
          <>
            <CardHeader className="text-center">
              <CardTitle className="text-[13px] font-normal text-muted-foreground">{dados.clinica}</CardTitle>
              <p className="text-[26px] font-bold text-foreground">{money(dados.valor)}</p>
              <p className="text-[12px] text-muted-foreground">
                {dados.descricao}
                {dados.paciente ? ` · ${dados.paciente}` : ""}
              </p>
              <p className="text-[12px] text-muted-foreground">Vencimento: {dateBR(dados.vencimento)}</p>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-3">
              {dados.status === "pago" ? (
                <p className="flex items-center gap-2 text-[14px] font-bold text-success">
                  <CheckCircle2 className="size-5" /> Pagamento confirmado. Obrigado!
                </p>
              ) : dados.status === "cancelado" ? (
                <p className="text-[13px] text-muted-foreground">Esta cobrança foi cancelada.</p>
              ) : (
                <>
                  {dados.pixCopiaCola && (
                    <>
                      {qr && <img src={qr} alt="QR code Pix" className="size-[220px] rounded-[3px] border bg-white p-1" />}
                      <p className="text-center text-[12px] text-muted-foreground">Abra o app do seu banco, escolha Pix e leia o QR code ou use o código abaixo.</p>
                      <Textarea readOnly value={dados.pixCopiaCola} className="h-16 resize-none font-mono text-[10px]" aria-label="Pix copia e cola" />
                      <Button
                        className="w-full"
                        onClick={() =>
                          navigator.clipboard.writeText(dados.pixCopiaCola!).then(
                            () => toast.success("Código Pix copiado."),
                            () => toast.error("Não foi possível copiar."),
                          )
                        }
                      >
                        <Copy /> Copiar código Pix
                      </Button>
                    </>
                  )}
                  {dados.linkUrl && (
                    <Button variant={dados.pixCopiaCola ? "outline" : "default"} className="w-full" render={<a href={dados.linkUrl} target="_blank" rel="noreferrer" />}>
                      <CreditCard /> Pagar com boleto ou cartão
                    </Button>
                  )}
                </>
              )}
            </CardContent>
          </>
        )}
      </Card>
    </div>
  )
}
