import * as React from "react"
import { toast } from "sonner"
import { Check, MessageSquareText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from "@/components/ui/carousel"
import { Field } from "@/components/common"
import { Logo, APP_NAME } from "@/components/Logo"
import { getRemembered, login, register, resetPassword } from "@/lib/auth"
import { DEMO_LOGIN, DEMO_SENHA, getDB } from "@/lib/db"
import { navigate } from "@/lib/router"
import { cn } from "@/lib/utils"

/** Field label exactly like the original: 12px bold grey in a 29px row. */
function LoginLabel({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <Label htmlFor={htmlFor} className="flex h-[29px] items-start pt-[5px] text-[12px] leading-[14px] font-bold text-label">
      {children}
    </Label>
  )
}

const loginInput =
  "h-[40px] rounded-none border-[#e3e3e3] bg-white px-[15px] text-[11px] text-[#404040] shadow-none md:text-[11px] focus-visible:ring-2"

const brandButton =
  "h-[42px] w-full rounded-none bg-brand text-[13px] font-bold text-white hover:bg-[#1c9699]"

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
  const [ajudaVisivel, setAjudaVisivel] = React.useState(true)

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
    <div className="min-h-screen w-full overflow-x-hidden bg-white">
      <div
        className={cn(
          "mt-[10vw] flex h-[492px] w-[811px] border border-[#e3e3e3] min-[811px]:mx-auto",
          "max-[480px]:mx-auto max-[480px]:mt-[98px] max-[480px]:h-auto max-[480px]:w-[345px] max-[480px]:min-h-[492px]",
        )}
      >
        {/* Left: sign-in form */}
        <div className="w-[345px] shrink-0 bg-panel pt-[42px] pl-[46px] max-[480px]:w-full">
          <form onSubmit={onSubmit} className="w-[253px]" noValidate>
            <div className="mb-[9px] flex h-[71px] items-center justify-center">
              <Logo className="text-[30px]" />
            </div>

            <LoginLabel htmlFor="login">Login:</LoginLabel>
            <Input
              id="login"
              type="email"
              autoComplete="username"
              value={loginStr}
              onChange={(e) => setLogin(e.target.value)}
              className={loginInput}
              aria-invalid={!!erro || undefined}
            />

            <div className="mt-[7px]">
              <LoginLabel htmlFor="senha">Senha:</LoginLabel>
              <Input
                id="senha"
                type="password"
                autoComplete="current-password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className={loginInput}
                aria-invalid={!!erro || undefined}
              />
            </div>

            <label className="mt-[10px] flex h-[22px] cursor-pointer items-center gap-[4px] text-[11px] text-black">
              <Checkbox
                checked={lembrar}
                onCheckedChange={(v) => setLembrar(!!v)}
                className="size-[13px] rounded-[2px] border-[#7d8ea8] bg-white data-checked:border-[#4a6da7] data-checked:bg-white data-checked:text-[#2a4d8f]"
              />
              Lembrar login e senha
            </label>

            <Button type="submit" disabled={busy} className={cn(brandButton, "mt-[11px]")}>
              {busy ? "Entrando…" : `Efetuar login no ${APP_NAME}`}
            </Button>
            <Button type="button" onClick={() => setCadastroOpen(true)} className={cn(brandButton, "mt-[15px]")}>
              Desejo me cadastrar
            </Button>
            <button
              type="button"
              onClick={() => setEsqueciOpen(true)}
              className="mt-[8px] block h-[16px] text-[11px] text-link hover:underline"
            >
              Esqueci minha senha
            </button>
            {erro && (
              <p role="alert" className="mt-2 text-[11px] font-bold text-destructive">
                {erro}
              </p>
            )}
            {firstVisit && !erro && (
              <p className="mt-2 text-[11px] text-label max-[480px]:mb-6">Acesso de demonstração já preenchido.</p>
            )}
          </form>
        </div>

        {/* Right: rotating banner */}
        <div className="h-[490px] w-[464px] shrink-0 max-[480px]:hidden">
          <Banner />
        </div>
      </div>

      {ajudaVisivel && (
        <div className="fixed right-[20px] bottom-[20px] size-[60px]">
          <button
            type="button"
            onClick={() => setAjudaOpen(true)}
            aria-label="Ajuda"
            className="flex size-full items-center justify-center rounded-[3px] bg-brand text-white shadow-md hover:bg-[#1c9699]"
          >
            <MessageSquareText className="size-8" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => setAjudaVisivel(false)}
            aria-label="Ocultar ajuda"
            className="absolute -right-[7px] -bottom-[7px] flex size-[14px] items-center justify-center rounded-full bg-destructive text-[13.3333px] leading-none text-white"
          >
            ×
          </button>
        </div>
      )}

      <CadastroDialog open={cadastroOpen} onOpenChange={setCadastroOpen} onDone={(l) => setLogin(l)} />
      <EsqueciDialog open={esqueciOpen} onOpenChange={setEsqueciOpen} initial={loginStr} />
      <AjudaDialog open={ajudaOpen} onOpenChange={setAjudaOpen} />
    </div>
  )
}

/* ---------------------------------------------------------------- Banner */

const SLIDES = [
  { pre: "Rápido, completo e na", hl: "nuvem.", art: "monitor" },
  { pre: "Consultório, clínica ou", hl: "rede de clínicas.", art: "team" },
  { pre: "Agenda, ficha e financeiro", hl: "num só lugar.", art: "phone" },
] as const

function Banner() {
  const [api, setApi] = React.useState<CarouselApi>()
  const [current, setCurrent] = React.useState(0)

  React.useEffect(() => {
    if (!api) return
    const onSelect = () => setCurrent(api.selectedScrollSnap())
    onSelect()
    api.on("select", onSelect)
    const t = window.setInterval(() => api.scrollNext(), 4000)
    return () => {
      window.clearInterval(t)
      api.off("select", onSelect)
    }
  }, [api])

  return (
    <Carousel setApi={setApi} opts={{ loop: true }} className="relative h-full w-full overflow-hidden">
      <CarouselContent className="ml-0 h-[490px]">
        {SLIDES.map((s, i) => (
          <CarouselItem key={i} className="relative h-[490px] pl-0">
            <SlideArt kind={s.art} />
            <p className="absolute right-[24px] bottom-[42px] left-[34px] text-[30px] leading-[39px] font-light text-black">
              {s.pre} <span className="font-normal text-[#21aaad]">{s.hl}</span>
            </p>
          </CarouselItem>
        ))}
      </CarouselContent>
      <div className="absolute bottom-[12px] left-0 flex w-full justify-center gap-[4px]">
        {SLIDES.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Banner ${i + 1}`}
            onClick={() => api?.scrollTo(i)}
            className={cn(
              "size-[14px] rounded-full border-2 border-[#a5a5a5]",
              current === i ? "bg-[#a5a5a5]" : "bg-white",
            )}
          />
        ))}
      </div>
    </Carousel>
  )
}

/** Drawn placeholder pictures (no photos): soft gradient scenes in the theme colours. */
function SlideArt({ kind }: { kind: "monitor" | "team" | "phone" }) {
  return (
    <svg viewBox="0 0 464 490" className="absolute inset-0 size-full" aria-hidden="true">
      <defs>
        <linearGradient id={`bg-${kind}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4f7f7" />
          <stop offset="1" stopColor="#dfeeee" />
        </linearGradient>
      </defs>
      <rect width="464" height="490" fill={`url(#bg-${kind})`} />
      {kind === "monitor" && (
        <g>
          <rect x="178" y="14" width="300" height="250" rx="12" fill="#2b2f33" />
          <rect x="192" y="28" width="272" height="222" fill="#fff" />
          <rect x="192" y="28" width="272" height="20" fill="#e6f6f6" />
          {Array.from({ length: 12 }).map((_, i) => (
            <rect key={i} x="232" y={60 + i * 15} width={180 - (i % 4) * 25} height="6" rx="2" fill={i === 3 ? "#21aaad" : "#cfd8d8"} />
          ))}
          <rect x="200" y="56" width="24" height="186" fill="#f1f4f4" />
          <path d="M300 264h56l10 60h-76z" fill="#d6dcdc" />
          <rect x="262" y="322" width="132" height="10" rx="5" fill="#c4cccc" />
          <circle cx="92" cy="200" r="54" fill="#cfe3e3" />
          <path d="M8 420c10-120 60-170 110-170s90 60 100 170z" fill="#e9eded" />
        </g>
      )}
      {kind === "team" && (
        <g>
          {[
            [120, "#bfe3e4"],
            [250, "#d9e6e6"],
            [370, "#c9dede"],
          ].map(([x, c], i) => (
            <g key={i}>
              <circle cx={x as number} cy={150 + (i % 2) * 30} r="44" fill={c as string} />
              <path d={`M${(x as number) - 80} 440c0-110 40-180 80-180s80 70 80 180z`} fill="#fff" stroke="#d5e0e0" strokeWidth="2" />
            </g>
          ))}
        </g>
      )}
      {kind === "phone" && (
        <g>
          <rect x="250" y="40" width="150" height="290" rx="22" fill="#2b2f33" />
          <rect x="261" y="62" width="128" height="246" rx="6" fill="#fff" />
          {Array.from({ length: 6 }).map((_, i) => (
            <rect key={i} x="271" y={78 + i * 36} width="108" height="26" rx="4" fill={i === 1 ? "#21aaad" : "#e6f0f0"} />
          ))}
          <rect x="40" y="90" width="170" height="160" rx="10" fill="#fff" stroke="#d5e0e0" strokeWidth="2" />
          <rect x="40" y="90" width="170" height="32" rx="10" fill="#21aaad" />
          {Array.from({ length: 15 }).map((_, i) => (
            <rect key={i} x={54 + (i % 5) * 30} y={136 + Math.floor(i / 5) * 34} width="22" height="22" rx="3" fill={i === 7 ? "#21aaad" : "#eef3f3"} />
          ))}
        </g>
      )}
    </svg>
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
          {erro && <p role="alert" className="text-[12px] font-bold text-destructive sm:col-span-2">{erro}</p>}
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
          <div className="flex flex-col items-center gap-2 rounded-[3px] border bg-muted p-4">
            <Check className="size-6 text-success" />
            <span className="text-[12px] text-muted-foreground">Senha temporária</span>
            <code className="text-[20px] font-bold tracking-widest">{temp}</code>
            <span className="text-center text-[11px] text-muted-foreground">
              Sem servidor de e-mail configurado, a senha é mostrada aqui em vez de enviada.
            </span>
          </div>
        ) : (
          <form id="esqueci" onSubmit={submit} className="flex flex-col gap-3" noValidate>
            <Field label="Login" htmlFor="e-login">
              <Input id="e-login" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {erro && <p role="alert" className="text-[12px] font-bold text-destructive">{erro}</p>}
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
