import * as React from "react"
import { Building2, Copy, DatabaseBackup, Download, KeyRound, Plus, RotateCcw, Save, ShieldAlert, Upload, Users } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  ConfirmDelete,
  Field,
  ItemMovel,
  ListaMovel,
  PageHeader,
  PrestadorSelect,
  SimpleSelect,
  StatusPill,
} from "@/components/common"
import {
  DEMO_LOGIN,
  DEMO_SENHA,
  exportBackup,
  hashPassword,
  importBackup,
  remove,
  resetDB,
  todayISO,
  uid,
  updateDB,
  upsert,
  useDB,
  type Conta,
  type Perfil,
  type Usuario,
} from "@/lib/db"
import { useSession } from "@/lib/auth"

function senhaTemporaria() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"
  const buf = new Uint32Array(8)
  crypto.getRandomValues(buf)
  return Array.from(buf, (n) => chars[n % chars.length]).join("")
}

const FUSOS = [
  { value: "America/Noronha", label: "Fernando de Noronha (GMT-2)" },
  { value: "America/Sao_Paulo", label: "Brasília (GMT-3)" },
  { value: "America/Manaus", label: "Amazonas, MT, MS, RO, RR (GMT-4)" },
  { value: "America/Rio_Branco", label: "Acre (GMT-5)" },
]

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function OpcoesConta() {
  const db = useDB()
  const session = useSession()
  const meId = session?.userId

  return (
    <div>
      <PageHeader title="Opções da conta" subtitle="Dados da clínica, usuários e backup" icon={<Building2 />} />
      <div className="grid gap-4 page-body lg:grid-cols-2">
        <DadosClinica key={JSON.stringify(db.conta)} conta={db.conta} />
        <Usuarios usuarios={db.usuarios} perfis={db.perfis} meId={meId} />
        <Backup />
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */

function DadosClinica({ conta }: { conta: Conta }) {
  const [f, setF] = React.useState({
    nomeClinica: conta.nomeClinica ?? "",
    documento: conta.documento ?? "",
    telefone: conta.telefone ?? "",
    endereco: conta.endereco ?? "",
    cidade: conta.cidade ?? "",
    fusoHorario: conta.fusoHorario ?? "America/Sao_Paulo",
  })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  function salvar(e: React.FormEvent) {
    e.preventDefault()
    const nomeClinica = f.nomeClinica.trim()
    if (!nomeClinica) return void toast.error("Informe o nome da clínica.")
    const opt = (s: string) => s.trim() || undefined
    updateDB((db) => ({
      ...db,
      conta: {
        ...db.conta,
        nomeClinica,
        documento: opt(f.documento),
        telefone: opt(f.telefone),
        endereco: opt(f.endereco),
        cidade: opt(f.cidade),
        fusoHorario: f.fusoHorario,
      },
    }))
    toast.success("Dados da clínica salvos.")
  }

  return (
    <Card>
      <form onSubmit={salvar} className="contents">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Building2 className="size-4 text-primary" /> Dados da clínica
            </CardTitle>
            <CardDescription className="text-sm">Aparecem no cabeçalho de receitas, atestados e mensagens.</CardDescription>
          </div>
          <Button type="submit" size="sm">
            <Save /> Salvar
          </Button>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome da clínica *" htmlFor="cl-nome" className="sm:col-span-2">
            <Input id="cl-nome" value={f.nomeClinica} onChange={set("nomeClinica")} />
          </Field>
          <Field label="CNPJ / CPF" htmlFor="cl-doc">
            <Input id="cl-doc" value={f.documento} onChange={set("documento")} />
          </Field>
          <Field label="Telefone" htmlFor="cl-tel">
            <Input id="cl-tel" type="tel" value={f.telefone} onChange={set("telefone")} />
          </Field>
          <Field label="Endereço" htmlFor="cl-end" className="sm:col-span-2">
            <Input id="cl-end" value={f.endereco} onChange={set("endereco")} placeholder="Rua, número, bairro" />
          </Field>
          <Field label="Cidade" htmlFor="cl-cid">
            <Input id="cl-cid" value={f.cidade} onChange={set("cidade")} />
          </Field>
          <Field label="Fuso horário" htmlFor="cl-fuso">
            <SimpleSelect id="cl-fuso" value={f.fusoHorario} onChange={(v) => v && setF({ ...f, fusoHorario: v })} options={FUSOS} />
          </Field>
        </CardContent>
      </form>
    </Card>
  )
}

/* ------------------------------------------------------------------ */

const PERFIL_ADMIN = "__admin__"

function Usuarios({ usuarios, perfis, meId }: { usuarios: Usuario[]; perfis: Perfil[]; meId?: string }) {
  const [novoOpen, setNovoOpen] = React.useState(false)
  const [novo, setNovo] = React.useState({ nome: "", login: "", senha: "", admin: false, perfilId: "" })
  const opcoesPerfil = [
    { value: PERFIL_ADMIN, label: "Administrador" },
    ...[...perfis].sort((a, b) => a.nome.localeCompare(b.nome)).map((p) => ({ value: p.id, label: p.nome })),
  ]

  function trocarPerfil(u: Usuario, v: string) {
    if (!v) return
    if (v === PERFIL_ADMIN) {
      upsert("usuarios", { ...u, admin: true, perfilId: undefined })
      toast.success(`${u.nome} agora é administrador.`)
      return
    }
    upsert("usuarios", { ...u, perfilId: v })
    toast.success(`Perfil de ${u.nome} alterado para ${perfis.find((p) => p.id === v)?.nome ?? "—"}.`)
  }

  function vincular(u: Usuario, v: string) {
    upsert("usuarios", { ...u, prestadorId: v && v !== "todos" ? v : undefined })
    toast.success(`Profissional vinculado a ${u.nome} alterado.`)
  }
  const [salvando, setSalvando] = React.useState(false)
  const [reset, setReset] = React.useState<{ user: Usuario; temp?: string } | null>(null)
  const admins = usuarios.filter((u) => u.admin).length

  function abrirNovo() {
    setNovo({ nome: "", login: "", senha: "", admin: false, perfilId: "" })
    setNovoOpen(true)
  }

  async function criar(e: React.FormEvent) {
    e.preventDefault()
    const nome = novo.nome.trim()
    const login = novo.login.trim().toLowerCase()
    if (!nome) return void toast.error("Informe o nome do usuário.")
    if (!EMAIL_RE.test(login)) return void toast.error("Informe um e-mail válido como login.")
    if (usuarios.some((u) => u.login.toLowerCase() === login)) return void toast.error("Já existe um usuário com este login.")
    if (novo.senha.length < 6) return void toast.error("A senha inicial deve ter pelo menos 6 caracteres.")
    setSalvando(true)
    try {
      const senhaHash = await hashPassword(novo.senha)
      upsert("usuarios", {
        id: uid(),
        nome,
        login,
        senhaHash,
        senhaTemporaria: true,
        admin: novo.admin,
        perfilId: !novo.admin && novo.perfilId ? novo.perfilId : undefined,
      })
      setNovoOpen(false)
      toast.success(`Usuário ${nome} criado. A senha deverá ser trocada no primeiro acesso.`)
    } finally {
      setSalvando(false)
    }
  }

  function toggleAdmin(u: Usuario, admin: boolean) {
    if (!admin && u.id === meId) return void toast.error("Você não pode remover seu próprio acesso de administrador.")
    if (!admin && u.admin && admins <= 1) return void toast.error("A conta precisa ter pelo menos um administrador.")
    upsert("usuarios", { ...u, admin })
    toast.success(admin ? `${u.nome} agora é administrador.` : `${u.nome} não é mais administrador.`)
  }

  function excluir(u: Usuario) {
    if (u.id === meId) return void toast.error("Você não pode excluir o seu próprio usuário.")
    if (u.admin && admins <= 1) return void toast.error("A conta precisa ter pelo menos um administrador.")
    remove("usuarios", u.id)
    toast.success(`Usuário ${u.nome} excluído.`)
  }

  async function confirmarReset() {
    if (!reset) return
    const temp = senhaTemporaria()
    const senhaHash = await hashPassword(temp)
    updateDB((db) => ({
      ...db,
      usuarios: db.usuarios.map((x) => (x.id === reset.user.id ? { ...x, senhaHash, senhaTemporaria: true } : x)),
    }))
    setReset({ user: reset.user, temp })
  }

  async function copiar(t: string) {
    try {
      await navigator.clipboard.writeText(t)
      toast.success("Senha copiada.")
    } catch {
      toast.error("Não foi possível copiar.")
    }
  }

  const acoes = (u: Usuario) => {
    const eu = u.id === meId
    return (
      <div className="flex justify-end gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Redefinir senha de ${u.nome}`}
          title="Redefinir senha"
          onClick={() => setReset({ user: u })}
        >
          <KeyRound />
        </Button>
        {eu ? (
          <span className="size-7" />
        ) : (
          <ConfirmDelete what={`o usuário "${u.nome}"`} onConfirm={() => excluir(u)} />
        )}
      </div>
    )
  }
  const perfil = (u: Usuario) =>
    u.admin ? (
      <span className="text-muted-foreground">Administrador</span>
    ) : (
      <SimpleSelect
        value={u.perfilId && perfis.some((p) => p.id === u.perfilId) ? u.perfilId : ""}
        onChange={(v) => trocarPerfil(u, v)}
        options={opcoesPerfil}
        placeholder="Sem perfil (acesso total)"
        className="h-7 w-full text-sm"
      />
    )

  const prestador = (u: Usuario) => (
    <PrestadorSelect value={u.prestadorId ?? "todos"} onChange={(v) => vincular(u, v)} allLabel="Nenhum" className="h-7 w-full text-sm" />
  )

  return (
    <Card className="order-last min-w-0 lg:col-span-2">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <Users className="size-4 text-primary" /> Usuários
          </CardTitle>
          <CardDescription className="text-sm">Quem pode entrar no sistema. Administradores acessam esta tela.</CardDescription>
        </div>
        <Button size="sm" onClick={abrirNovo}>
          <Plus /> Novo usuário
        </Button>
      </CardHeader>
      <CardContent className="px-0">
          <div className="hidden lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Nome</TableHead>
                  <TableHead>Login</TableHead>
                  <TableHead className="text-center">Admin</TableHead>
                  <TableHead>Perfil</TableHead>
                  <TableHead>Profissional vinculado</TableHead>
                  <TableHead className="pr-4 text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {usuarios.map((u) => {
                  const eu = u.id === meId
                  return (
                    <TableRow key={u.id}>
                      <TableCell className="pl-4 whitespace-normal">
                        <span className="font-semibold">{u.nome}</span>
                        <span className="ml-1 inline-flex gap-1 align-middle">
                          {eu && <StatusPill tone="info">você</StatusPill>}
                          {u.senhaTemporaria && <StatusPill tone="warn">senha temporária</StatusPill>}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-normal wrap-anywhere">{u.login}</TableCell>
                      <TableCell className="text-center">
                        <span className="inline-flex justify-center">
                          <Checkbox
                            checked={u.admin}
                            onCheckedChange={(v) => toggleAdmin(u, !!v)}
                            disabled={eu}
                            aria-label={`Administrador: ${u.nome}`}
                          />
                        </span>
                      </TableCell>
                      <TableCell className="min-w-[150px]">{perfil(u)}</TableCell>
                      <TableCell className="min-w-[150px]">{prestador(u)}</TableCell>
                      <TableCell className="pr-4">{acoes(u)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          <ListaMovel>
            {usuarios.map((u) => {
              const eu = u.id === meId
              return (
                <ItemMovel
                  key={u.id}
                  titulo={u.nome}
                  detalhe={
                    <>
                      {u.login}
                      <label className="flex min-h-11 items-center gap-2 text-foreground">
                        <Checkbox checked={u.admin} onCheckedChange={(v) => toggleAdmin(u, !!v)} disabled={eu} />
                        Administrador
                      </label>
                      {!u.admin && perfil(u)}
                      <span className="mt-2 block">Profissional vinculado</span>
                      {prestador(u)}
                    </>
                  }
                  status={
                    <>
                      {eu && <StatusPill tone="info">você</StatusPill>}
                      {u.senhaTemporaria && <StatusPill tone="warn">senha temporária</StatusPill>}
                    </>
                  }
                  acoes={acoes(u)}
                />
              )
            })}
          </ListaMovel>
      </CardContent>

      {/* New user */}
      <Dialog open={novoOpen} onOpenChange={setNovoOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={criar} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Novo usuário</DialogTitle>
              <DialogDescription>O usuário deverá trocar a senha inicial no primeiro acesso.</DialogDescription>
            </DialogHeader>
            <Field label="Nome *" htmlFor="nu-nome">
              <Input id="nu-nome" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} autoFocus />
            </Field>
            <Field label="Login (e-mail) *" htmlFor="nu-login">
              <Input id="nu-login" type="email" autoComplete="off" value={novo.login} onChange={(e) => setNovo({ ...novo, login: e.target.value })} />
            </Field>
            <Field label="Senha inicial *" htmlFor="nu-senha">
              <Input
                id="nu-senha"
                type="text"
                autoComplete="new-password"
                value={novo.senha}
                onChange={(e) => setNovo({ ...novo, senha: e.target.value })}
                placeholder="Mínimo de 6 caracteres"
              />
            </Field>
            <Label className="flex items-center gap-2 text-sm font-normal">
              <Checkbox checked={novo.admin} onCheckedChange={(v) => setNovo({ ...novo, admin: !!v })} />
              Administrador (acessa as opções da conta)
            </Label>
            {!novo.admin && perfis.length > 0 && (
              <Field label="Perfil de acesso" htmlFor="nu-perfil">
                <SimpleSelect
                  id="nu-perfil"
                  value={novo.perfilId}
                  onChange={(v) => setNovo({ ...novo, perfilId: v })}
                  options={opcoesPerfil.filter((o) => o.value !== PERFIL_ADMIN)}
                  placeholder="Sem perfil (acesso total)"
                />
              </Field>
            )}
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
              <Button type="submit" disabled={salvando}>
                Criar usuário
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reset password */}
      <Dialog open={!!reset} onOpenChange={(o) => !o && setReset(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Redefinir senha</DialogTitle>
            <DialogDescription>
              {reset?.temp
                ? `Informe a senha temporária abaixo a ${reset.user.nome}. Ela não será exibida novamente e deverá ser trocada no próximo acesso.`
                : `Gerar uma nova senha temporária para ${reset?.user.nome}? A senha atual deixará de funcionar.`}
            </DialogDescription>
          </DialogHeader>
          {reset?.temp && (
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-lg border bg-muted px-3 py-2 text-center font-mono text-xl font-semibold tracking-widest select-all">
                {reset.temp}
              </code>
              <Button variant="outline" size="icon" aria-label="Copiar senha" onClick={() => copiar(reset.temp!)}>
                <Copy />
              </Button>
            </div>
          )}
          <DialogFooter>
            {reset?.temp ? (
              <DialogClose render={<Button>Concluir</Button>} />
            ) : (
              <>
                <DialogClose render={<Button variant="outline">Cancelar</Button>} />
                <Button onClick={confirmarReset}>
                  <KeyRound /> Gerar senha
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

/* ------------------------------------------------------------------ */

function Backup() {
  const fileRef = React.useRef<HTMLInputElement>(null)
  const [pendente, setPendente] = React.useState<{ nome: string; texto: string } | null>(null)
  const [resetOpen, setResetOpen] = React.useState(false)

  function baixar() {
    const blob = new Blob([exportBackup()], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `claudete-backup-${todayISO()}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    toast.success("Backup baixado.")
  }

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    try {
      setPendente({ nome: file.name, texto: await file.text() })
    } catch {
      toast.error("Não foi possível ler o arquivo.")
    }
  }

  function restaurar() {
    if (!pendente) return
    try {
      importBackup(pendente.texto)
      setPendente(null)
      toast.success("Backup restaurado.")
    } catch (err) {
      toast.error(err instanceof SyntaxError ? "O arquivo não é um JSON válido." : err instanceof Error ? err.message : "Falha ao restaurar o backup.")
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <DatabaseBackup className="size-4 text-primary" /> Backup dos dados
        </CardTitle>
        <CardDescription className="text-sm">
          Os dados ficam guardados <strong>somente neste navegador</strong>. Limpar os dados do navegador ou trocar de computador apaga tudo —
          baixe um backup com frequência.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={baixar}>
            <Download /> Baixar backup
          </Button>
          <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
            <Upload /> Restaurar backup
          </Button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={escolher} aria-hidden tabIndex={-1} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
          <p className="flex min-w-0 items-start gap-2 text-sm text-muted-foreground">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
            <span className="min-w-0">Apaga todos os dados desta clínica e recria os dados de exemplo.</span>
          </p>
          <Button size="sm" variant="destructive" className="h-auto min-h-8 max-w-full shrink py-1 whitespace-normal" onClick={() => setResetOpen(true)}>
            <RotateCcw /> Apagar tudo e recomeçar com dados de exemplo
          </Button>
        </div>
      </CardContent>

      <Dialog open={!!pendente} onOpenChange={(o) => !o && setPendente(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Restaurar backup?</DialogTitle>
            <DialogDescription>
              Todos os dados atuais serão substituídos pelo conteúdo de <strong>{pendente?.nome}</strong>. Se o seu usuário não existir no
              backup, você precisará entrar novamente com um usuário do arquivo.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline">Cancelar</Button>} />
            <Button onClick={restaurar}>
              <Upload /> Restaurar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Apagar tudo?</DialogTitle>
            <DialogDescription>
              Todos os pacientes, agendamentos, finanças e usuários serão apagados e substituídos pelos dados de exemplo. Esta ação não pode ser
              desfeita — baixe um backup antes. Depois, entre com <strong>{DEMO_LOGIN}</strong> / <strong>{DEMO_SENHA}</strong>.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline">Cancelar</Button>} />
            <Button
              variant="destructive"
              onClick={() => {
                resetDB()
                setResetOpen(false)
                toast.success("Dados apagados. Os dados de exemplo foram recriados.")
              }}
            >
              Apagar tudo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
