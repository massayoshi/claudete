import * as React from "react"
import {
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeft,
  Plus,
  Search,
  Settings,
  UserPlus,
  Users,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { CommandPalette, type Acao } from "@/components/CommandPalette"
import { Logo } from "@/components/Logo"
import { EXTRAS, GRUPOS, type GrupoMenu, type Modulo } from "@/modules"
import { logout } from "@/lib/auth"
import { useDB, type Usuario } from "@/lib/db"
import { useMediaQuery } from "@/lib/media"
import { podeAbrir } from "@/lib/perfis"
import { navigate, href, usePath } from "@/lib/router"
import { cn } from "@/lib/utils"
import { ProximoAgendadoDialog } from "@/pages/ProximoAgendado"
import { PacienteFormDialog } from "@/pages/PacienteForm"
import { AlterarSenhaDialog } from "@/pages/AlterarSenha"

const COLLAPSED_KEY = "odn-menu-collapsed"
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent)

export function AppShell({ user, active, children }: { user: Usuario; active: string; children: React.ReactNode }) {
  const [preferCollapsed, setPreferCollapsed] = React.useState(() => localStorage.getItem(COLLAPSED_KEY) === "1")
  // Tablets and small laptops need the width for the tables.
  const collapsed = !useMediaQuery("(min-width: 1280px)") || preferCollapsed
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const [buscaOpen, setBuscaOpen] = React.useState(false)
  const [proxOpen, setProxOpen] = React.useState(false)
  const [novoPacOpen, setNovoPacOpen] = React.useState(false)
  const [senhaOpen, setSenhaOpen] = React.useState(false)
  const main = React.useRef<HTMLElement>(null)

  React.useEffect(() => {
    localStorage.setItem(COLLAPSED_KEY, preferCollapsed ? "1" : "0")
  }, [preferCollapsed])

  // Each screen, and each patient record, starts at its top.
  const tela = usePath().split("?")[0]
  React.useEffect(() => {
    main.current?.scrollTo(0, 0)
  }, [tela])

  const senhaObrigatoria = !!user.senhaTemporaria
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return
      e.preventDefault()
      // Not on top of an open form (picking a result would drop what was typed) or an open menu or list.
      if (senhaObrigatoria || document.querySelector(':is([role="dialog"], [role="menu"], [role="listbox"]):not([data-closed], [data-closed] *)')) return
      setBuscaOpen(true)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [senhaObrigatoria])

  const db = useDB()
  // Menu groups with only the modules this user's profile may open.
  const grupos = React.useMemo(
    () =>
      GRUPOS.map((g) => ({ ...g, modulos: g.modulos.filter((m) => podeAbrir(db, user, m.id) && (!m.adminOnly || user.admin)) })).filter(
        (g) => g.modulos.length > 0,
      ),
    [db, user],
  )
  const verAgenda = podeAbrir(db, user, "agenda")
  const verPacientes = podeAbrir(db, user, "pacientes")

  const go = React.useCallback((p: string) => {
    setMobileOpen(false)
    navigate(p)
  }, [])

  const acoes = React.useMemo<Acao[]>(
    () => [
      ...(verAgenda
        ? [
            { id: "novo-ag", label: "Novo agendamento", icon: <CalendarPlus />, run: () => go(novoAgendamentoPath()) },
            { id: "prox", label: "Próximo agendado", icon: <CalendarClock />, run: () => setProxOpen(true) },
          ]
        : []),
      ...(verPacientes ? [{ id: "novo-pac", label: "Novo paciente", icon: <UserPlus />, run: () => setNovoPacOpen(true) }] : []),
      { id: "senha", label: "Alterar senha", icon: <KeyRound />, run: () => setSenhaOpen(true) },
    ],
    [verAgenda, verPacientes, go],
  )
  // The search also finds the screens that live in the account menu.
  const gruposBusca = React.useMemo<GrupoMenu[]>(
    () => [...grupos, { id: "minha-conta", title: "Conta", icon: <Settings />, modulos: EXTRAS.filter((m) => !m.adminOnly || user.admin) }],
    [grupos, user.admin],
  )
  const novos = acoes.filter((a) => a.id.startsWith("novo-"))

  function sair() {
    logout()
    navigate("/")
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
      <a
        href="#conteudo"
        onClick={(e) => {
          // The hash is the router's, so move the focus by hand.
          e.preventDefault()
          main.current?.focus()
        }}
        className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Ir para o conteúdo
      </a>

      <aside
        className={cn(
          "no-print flex shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200 max-md:hidden",
          collapsed ? "w-[68px]" : "w-[256px]",
        )}
      >
        <div className={cn("flex h-16 shrink-0 items-center", collapsed ? "justify-center" : "px-5")}>
          <a href={href("/app/dashboard")} aria-label="Início" className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/25">
            <Logo className="text-xl" compact={collapsed} />
          </a>
        </div>
        <nav aria-label="Menu" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          {collapsed ? <MenuRecolhido grupos={grupos} active={active} go={go} /> : <MenuGrupos grupos={grupos} active={active} />}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col md:pb-[env(safe-area-inset-bottom)]">
        <header className="no-print flex h-16 shrink-0 items-center gap-2 border-b bg-background px-4 md:pr-8 md:pl-4">
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground aria-expanded:bg-transparent aria-expanded:hover:bg-muted max-xl:hidden"
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            aria-expanded={!collapsed}
            title={collapsed ? "Expandir menu" : "Recolher menu"}
            onClick={() => setPreferCollapsed((c) => !c)}
          >
            <PanelLeft />
          </Button>
          <a href={href("/app/dashboard")} aria-label="Início" className="md:hidden">
            <Logo className="text-xl" />
          </a>
          <button
            type="button"
            onClick={() => setBuscaOpen(true)}
            className="flex h-9 w-full max-w-md items-center gap-2.5 rounded-lg border border-input bg-card px-3 text-sm text-muted-foreground transition-colors outline-none hover:border-primary/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 max-md:hidden"
          >
            <Search className="size-4" />
            <span className="flex-1 truncate text-left">{verPacientes ? "Buscar paciente ou tela" : "Buscar tela"}</span>
            <kbd className="rounded-md border bg-muted px-1.5 font-sans text-xs">{isMac ? "⌘K" : "Ctrl K"}</kbd>
          </button>
          <div className="flex-1" />
          {verAgenda && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label="Próximo agendado" onClick={() => setProxOpen(true)}>
                    <CalendarClock />
                  </Button>
                }
              />
              <TooltipContent>Próximo agendado</TooltipContent>
            </Tooltip>
          )}
          {novos.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="outline" aria-label="Novo" className="max-sm:size-9 max-sm:px-0">
                    <Plus /> <span className="max-sm:hidden">Novo</span>
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-56">
                {novos.map((a) => (
                  <DropdownMenuItem key={a.id} onClick={a.run}>
                    {a.icon} {a.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" size="icon" className="ml-1 rounded-full" aria-label={`Conta de ${user.nome}`}>
                  <span className="flex size-9 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">
                    {user.nome.trim().charAt(0).toUpperCase()}
                  </span>
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="px-2.5 py-2">
                  <span className="block truncate text-sm font-medium text-foreground">{user.nome}</span>
                  <span className="block truncate text-xs font-normal">{user.login}</span>
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => go("/app/preferencias")}>
                <Settings /> Preferências
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSenhaOpen(true)}>
                <KeyRound /> Alterar senha
              </DropdownMenuItem>
              {user.admin && (
                <DropdownMenuItem onClick={() => go("/app/conta")}>
                  <Building2 /> Opções da conta
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={sair}>
                <LogOut /> Sair
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <main ref={main} id="conteudo" tabIndex={-1} className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain bg-canvas outline-none">
          {/* Nothing is usable behind the forced password change. */}
          {!senhaObrigatoria && children}
        </main>

        {/* Phones: the everyday screens one tap away; everything else under Menu. */}
        <nav
          aria-label="Navegação principal"
          className="no-print flex shrink-0 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          <Aba href={href("/app/dashboard")} icon={<LayoutDashboard />} label="Início" ativo={active === "dashboard"} />
          {verAgenda && <Aba href={href("/app/agenda")} icon={<CalendarDays />} label="Agenda" ativo={active === "agenda"} />}
          {verPacientes && <Aba href={href("/app/pacientes")} icon={<Users />} label="Pacientes" ativo={active === "pacientes"} />}
          <Aba onClick={() => setBuscaOpen(true)} icon={<Search />} label="Buscar" />
          <Aba onClick={() => setMobileOpen(true)} icon={<Menu />} label="Menu" ativo={!["dashboard", "agenda", "pacientes"].includes(active)} />
        </nav>
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[300px] gap-0 overflow-y-auto overscroll-contain p-0 pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)]">
          <SheetHeader className="h-16 justify-center border-b px-5 py-0">
            <SheetTitle>
              <Logo className="text-xl" />
            </SheetTitle>
          </SheetHeader>
          <nav aria-label="Menu completo" className="p-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <MenuGrupos grupos={grupos} active={active} onPick={() => setMobileOpen(false)} />
          </nav>
        </SheetContent>
      </Sheet>

      <CommandPalette open={buscaOpen} onOpenChange={setBuscaOpen} grupos={gruposBusca} acoes={acoes} verPacientes={verPacientes} go={go} />
      <ProximoAgendadoDialog open={proxOpen} onOpenChange={setProxOpen} />
      <PacienteFormDialog open={novoPacOpen} onOpenChange={setNovoPacOpen} onSaved={(id) => navigate("/app/pacientes/" + id)} />
      <AlterarSenhaDialog open={senhaOpen} onOpenChange={setSenhaOpen} user={user} />
      <AlterarSenhaDialog open={senhaObrigatoria} onOpenChange={() => {}} user={user} forced />
    </div>
  )
}

/** Opens the appointment form; on the agenda it keeps the day (and patient) being viewed. */
function novoAgendamentoPath() {
  const [path, query] = window.location.hash.replace(/^#/, "").split("?")
  const q = new URLSearchParams(path === "/app/agenda" ? query : "")
  q.set("novo", "1")
  return "/app/agenda?" + q
}

const itemClass =
  "flex w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-sidebar-foreground transition-colors outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 [&_svg]:size-[18px] [&_svg]:shrink-0"
const itemAtivo = "bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"

/** Full menu: groups open in place; the group of the current screen starts open. */
function MenuGrupos({ grupos, active, onPick }: { grupos: GrupoMenu[]; active: string; onPick?: () => void }) {
  const doAtivo = grupos.find((g) => g.modulos.some((m) => m.id === active))?.id
  const [abertos, setAbertos] = React.useState<string[]>(() => (doAtivo ? [doAtivo] : []))
  const [ultimo, setUltimo] = React.useState(doAtivo)
  if (doAtivo !== ultimo) {
    // Moved to a screen of another group: open that one and close the rest, so the menu stays short.
    setUltimo(doAtivo)
    if (doAtivo) setAbertos([doAtivo])
  }

  return (
    <ul className="flex flex-col gap-0.5">
      {grupos.map((g) => {
        if (g.modulos.length === 1) {
          const m = g.modulos[0]
          return (
            <li key={g.id}>
              <LinkModulo m={m} label={g.title} icon={g.icon} ativo={m.id === active} onPick={onPick} />
            </li>
          )
        }
        const aberto = abertos.includes(g.id)
        return (
          <li key={g.id}>
            <button
              type="button"
              aria-expanded={aberto}
              onClick={() => setAbertos(aberto ? abertos.filter((x) => x !== g.id) : [...abertos, g.id])}
              className={cn(itemClass, "h-10", g.id === doAtivo && "text-foreground")}
            >
              {g.icon}
              <span className="flex-1 truncate">{g.title}</span>
              <ChevronDown className={cn("size-4! text-muted-foreground transition-transform", !aberto && "-rotate-90")} />
            </button>
            {aberto && (
              <ul className="mt-0.5 mb-2 ml-[21px] flex flex-col gap-0.5 border-l pl-2.5">
                {g.modulos.map((m) => (
                  <li key={m.id}>
                    <LinkModulo m={m} label={m.title} ativo={m.id === active} onPick={onPick} sub />
                  </li>
                ))}
              </ul>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function LinkModulo({
  m,
  label,
  icon,
  ativo,
  sub,
  onPick,
}: {
  m: Modulo
  label: string
  icon?: React.ReactNode
  ativo: boolean
  sub?: boolean
  onPick?: () => void
}) {
  return (
    <a
      href={href("/app/" + m.id)}
      aria-current={ativo ? "page" : undefined}
      onClick={onPick}
      className={cn(itemClass, sub ? "h-9 font-normal max-md:h-11" : "h-10", ativo && itemAtivo, ativo && "font-medium")}
    >
      {icon}
      <span className="truncate">{label}</span>
    </a>
  )
}

/** Icon rail: each group opens a menu on click. */
function MenuRecolhido({ grupos, active, go }: { grupos: GrupoMenu[]; active: string; go: (p: string) => void }) {
  return (
    <ul className="flex flex-col gap-1">
      {grupos.map((g) => {
        const ativo = g.modulos.some((m) => m.id === active)
        const cls = cn(itemClass, "size-11 justify-center px-0", ativo && itemAtivo)
        return (
          <li key={g.id}>
            {g.modulos.length === 1 ? (
              <a href={href("/app/" + g.modulos[0].id)} aria-label={g.title} title={g.title} aria-current={ativo ? "page" : undefined} className={cls}>
                {g.icon}
              </a>
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger render={<button type="button" aria-label={g.title} title={g.title} className={cls} />}>{g.icon}</DropdownMenuTrigger>
                <DropdownMenuContent side="right" align="start" sideOffset={8} className="w-60">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="px-2.5 py-1.5">{g.title}</DropdownMenuLabel>
                    {g.modulos.map((m) => (
                      <DropdownMenuItem key={m.id} onClick={() => go("/app/" + m.id)} className={cn(m.id === active && "bg-accent text-accent-foreground")}>
                        {m.icon} {m.title}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Aba({ icon, label, ativo, href, onClick }: { icon: React.ReactNode; label: string; ativo?: boolean; href?: string; onClick?: () => void }) {
  const cls = cn(
    "flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground outline-none select-none focus-visible:bg-muted active:bg-muted [&_svg]:size-5",
    ativo && "text-primary",
  )
  return href ? (
    <a href={href} aria-current={ativo ? "page" : undefined} className={cls}>
      {icon}
      {label}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {icon}
      {label}
    </button>
  )
}
