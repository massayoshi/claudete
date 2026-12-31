import * as React from "react"
import { toast } from "sonner"
import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field } from "@/components/common"
import { Logo, APP_NAME } from "@/components/Logo"
import { getRemembered, login, register, resetPassword } from "@/lib/auth"
import { DEMO_LOGIN, DEMO_SENHA, getDB } from "@/lib/db"
import { STATUS_AGENDA } from "@/lib/agenda"
import { navigate } from "@/lib/router"

export default function Login() {
  const remembered = React.useMemo(() => getRemembered(), [])
  const firstVisit = !remembered && getDB().usuarios.length === 1
  const [loginStr, setLogin] = React.useState(remembered?.login ?? (firstVisit ? DEMO_LOGIN : ""))
  const [senha, setSenha] = React.useState(firstVisit ? DEMO_SENHA : "")
  const [lembrar, setLembrar] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [erro, setErro] = React.useState("")
  const [cadastroOpen, setCadastroOpen] = React.useState(false)
  const [esqueciOpen, setEsqueciOpen] = React.useState(false)
  const [ajudaOpen, setAjudaOpen] = React.useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErro("")
    const r = await login(loginStr, senha, lembrar)
    setBusy(false)
    if (!r.ok) {
      setErro(r.msg)
      toast.error(r.msg)
      return
    }
    navigate("/app/dashboard")
  }

  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(440px,1fr)_minmax(0,1.25fr)]">
      <div className="flex flex-col px-6 pt-8 pb-6 sm:px-12">
        <Logo className="self-start text-2xl" />

        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h1 className="text-3xl font-semibold tracking-tight">Entrar na clínica</h1>
          <p className="mt-2 text-muted-foreground">
            {firstVisit ? "O acesso de demonstração já está preenchido." : "Use o e-mail cadastrado pela sua clínica."}
          </p>

          <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-5" noValidate>
            <Field label="E-mail" htmlFor="login">
              <Input
                id="login"
                type="email"
                autoComplete="username"
                value={loginStr}
                onChange={(e) => setLogin(e.target.value)}
                className="h-11"
                aria-invalid={!!erro || undefined}
              />
            </Field>
            <Field label="Senha" htmlFor="senha">
              <Input
                id="senha"
                type="password"
                autoComplete="current-password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className="h-11"
                aria-invalid={!!erro || undefined}
                aria-describedby={erro ? "login-erro" : undefined}
              />
            </Field>
            {erro && (
              <p id="login-erro" role="alert" className="-mt-2 text-sm text-destructive">
                {erro}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={lembrar} onCheckedChange={(v) => setLembrar(!!v)} />
                Continuar conectado
              </label>
              <button type="button" onClick={() => setEsqueciOpen(true)} className="rounded-sm text-sm font-medium text-link hover:underline">
                Esqueci minha senha
              </button>
            </div>
            <Button type="submit" size="lg" disabled={busy} className="w-full">
              {busy ? "Entrando…" : "Entrar"}
            </Button>
          </form>

          <Button type="button" variant="outline" size="lg" onClick={() => setCadastroOpen(true)} className="mt-3 w-full">
            Cadastrar clínica
          </Button>
        </main>

        <button type="button" onClick={() => setAjudaOpen(true)} className="self-start rounded-sm text-sm text-muted-foreground hover:text-foreground">
          Precisa de ajuda?
        </button>
      </div>

      <aside className="flex flex-col justify-center gap-10 overflow-hidden bg-accent py-12 pl-14 max-lg:hidden xl:pl-20">
        <p className="max-w-lg pr-10 text-4xl leading-tight font-semibold tracking-tight text-balance text-accent-foreground">
          Agenda, ficha e financeiro num só lugar.
        </p>
        <AgendaPreview />
      </aside>

      <CadastroDialog open={cadastroOpen} onOpenChange={setCadastroOpen} onDone={(l) => setLogin(l)} />
      <EsqueciDialog open={esqueciOpen} onOpenChange={setEsqueciOpen} initial={loginStr} />
      <AjudaDialog open={ajudaOpen} onOpenChange={setAjudaOpen} />
    </div>
  )
}

/* ---------------------------------------------------------------- Preview */

const HORAS = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00"]
const COLUNAS = [
  {
    nome: "Dra. Ana",
    area: "Clínica geral",
    cor: "#21aaad",
    itens: [
      { ini: 0.5, dur: 1, nome: "Carla Mendes", oque: "Restauração em resina", status: "confirmado" },
      { ini: 2, dur: 0.5, nome: "Diego Ferreira", oque: "", status: "agendado" },
      { ini: 3, dur: 1.5, nome: "Gabriela Nunes", oque: "Tratamento de canal", status: "confirmado" },
    ],
  },
  {
    nome: "Dr. Bruno",
    area: "Ortodontia",
    cor: "#d97706",
    itens: [
      { ini: 0, dur: 1, nome: "Elisa Rocha", oque: "Manutenção de aparelho", status: "atendido" },
      { ini: 1.5, dur: 1, nome: "Fábio Teixeira", oque: "Avaliação", status: "confirmado" },
      { ini: 4, dur: 1, nome: "Henrique Alves", oque: "Contenção", status: "agendado" },
    ],
  },
] as const

/** Still picture of the app's own day view, with made-up patients. */
function AgendaPreview() {
  const h = 76
  return (
    <div aria-hidden className="w-[760px] rounded-l-2xl border border-r-0 bg-card shadow-xl select-none">
      <div className="flex border-b">
        <div className="w-16 border-r" />
        {COLUNAS.map((c) => (
          <div key={c.nome} className="flex-1 border-r px-4 py-3">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className="size-2.5 rounded-full" style={{ background: c.cor }} />
              {c.nome}
            </p>
            <p className="text-xs text-muted-foreground">{c.area}</p>
          </div>
        ))}
      </div>
      <div className="flex">
        <div className="w-16 border-r">
          {HORAS.map((x) => (
            <div key={x} className="border-b pt-1.5 pr-2 text-right text-xs text-muted-foreground tabular-nums last:border-b-0" style={{ height: h }}>
              {x}
            </div>
          ))}
        </div>
        {COLUNAS.map((c) => (
          <div key={c.nome} className="relative flex-1 border-r">
            {HORAS.map((x) => (
              <div key={x} className="border-b last:border-b-0" style={{ height: h }} />
            ))}
            {c.itens.map((i) => (
              <div
                key={i.nome}
                className="absolute inset-x-1.5 flex flex-col justify-center overflow-hidden rounded-md border border-l-[3px] px-3 text-sm"
                style={{
                  top: i.ini * h + 2,
                  height: i.dur * h - 4,
                  borderColor: `${c.cor}55`,
                  borderLeftColor: c.cor,
                  background: `color-mix(in srgb, ${c.cor} 12%, white)`,
                }}
              >
                <span className="flex items-center gap-2 font-medium">
                  <span className="size-2 rounded-full" style={{ background: STATUS_AGENDA[i.status].color }} />
                  {i.nome}
                </span>
                {i.oque && <span className="text-xs text-muted-foreground">{i.oque}</span>}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/* --------------------------------------------------------------- Dialogs */

function CadastroDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  onDone: (login: string) => void
}) {
  const empty = { nome: "", clinica: "", documento: "", cro: "", telefone: "", login: "", senha: "", conf: "" }
  const [f, setF] = React.useState(empty)
  const [erro, setErro] = React.useState("")
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!f.nome.trim() || !f.login.trim() || !f.senha) return setErro("Preencha nome, e-mail e senha.")
    if (!/^\S+@\S+\.\S+$/.test(f.login)) return setErro("Informe um e-mail válido.")
    if (f.senha.length < 6) return setErro("A senha deve ter pelo menos 6 caracteres.")
    if (f.senha !== f.conf) return setErro("A confirmação da senha não confere.")
    const r = await register({ nome: f.nome, login: f.login, senha: f.senha, clinica: f.clinica, documento: f.documento, telefone: f.telefone })
    if (!r.ok) return setErro(r.msg)
    toast.success("Cadastro realizado! Faça login com seu e-mail e senha.")
    onDone(f.login.trim().toLowerCase())
    setF(empty)
    setErro("")
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Criar conta</DialogTitle>
          <DialogDescription>Cadastre sua clínica para começar a usar o {APP_NAME}.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2" noValidate>
          <Field label="Seu nome *" htmlFor="c-nome" className="sm:col-span-2">
            <Input id="c-nome" value={f.nome} onChange={set("nome")} />
          </Field>
          <Field label="Nome da clínica" htmlFor="c-clinica" className="sm:col-span-2">
            <Input id="c-clinica" value={f.clinica} onChange={set("clinica")} />
          </Field>
          <Field label="CPF / CNPJ" htmlFor="c-doc">
            <Input id="c-doc" value={f.documento} onChange={set("documento")} />
          </Field>
          <Field label="CRO" htmlFor="c-cro">
            <Input id="c-cro" value={f.cro} onChange={set("cro")} />
          </Field>
          <Field label="Celular" htmlFor="c-tel" className="sm:col-span-2">
            <Input id="c-tel" type="tel" value={f.telefone} onChange={set("telefone")} placeholder="(00) 00000-0000" />
          </Field>
          <Field label="E-mail (login) *" htmlFor="c-login" className="sm:col-span-2">
            <Input id="c-login" type="email" value={f.login} onChange={set("login")} />
          </Field>
          <Field label="Senha *" htmlFor="c-senha">
            <Input id="c-senha" type="password" value={f.senha} onChange={set("senha")} />
          </Field>
          <Field label="Confirme a senha *" htmlFor="c-conf">
            <Input id="c-conf" type="password" value={f.conf} onChange={set("conf")} />
          </Field>
          {erro && <p role="alert" className="text-sm text-destructive sm:col-span-2">{erro}</p>}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit">Cadastrar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function EsqueciDialog({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (o: boolean) => void; initial: string }) {
  const [email, setEmail] = React.useState(initial)
  const [temp, setTemp] = React.useState<string | null>(null)
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (open) {
      setEmail(initial)
      setTemp(null)
      setErro("")
    }
  }, [open, initial])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const r = await resetPassword(email)
    if (!r.ok) return setErro(r.msg)
    setTemp(r.temp)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Esqueci minha senha</DialogTitle>
          <DialogDescription>
            {temp ? "Use a senha temporária abaixo para entrar. Você deverá trocá-la no primeiro acesso." : "Informe seu login (e-mail) para gerar uma senha temporária."}
          </DialogDescription>
        </DialogHeader>
        {temp ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border bg-muted p-4">
            <Check className="size-6 text-success" />
            <span className="text-sm text-muted-foreground">Senha temporária</span>
            <code className="text-xl font-semibold tracking-widest">{temp}</code>
            <span className="text-center text-xs text-muted-foreground">
              Sem servidor de e-mail configurado, a senha é mostrada aqui em vez de enviada.
            </span>
          </div>
        ) : (
          <form id="esqueci" onSubmit={submit} className="flex flex-col gap-3" noValidate>
            <Field label="Login" htmlFor="e-login">
              <Input id="e-login" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
          </form>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          {!temp && (
            <Button type="submit" form="esqueci">
              Gerar senha
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AjudaDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Precisa de ajuda?</DialogTitle>
          <DialogDescription>
            Para entrar na demonstração use <b>{DEMO_LOGIN}</b> com a senha <b>{DEMO_SENHA}</b>. Os dados ficam salvos
            apenas neste navegador.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Entendi</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
