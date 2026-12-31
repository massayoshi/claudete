import * as React from "react"
import {
  BarChart3,
  Boxes,
  CalendarClock,
  CalendarDays,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  FileText,
  HandCoins,
  Handshake,
  LogOut,
  Mail,
  Menu,
  ReceiptText,
  Search,
  Settings,
  KeyRound,
  Building2,
  Stethoscope,
  TrendingUp,
  UserPlus,
  Users,
  X,
  QrCode,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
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
import { Logo } from "@/components/Logo"
import { GRUPOS, type GrupoMenu } from "@/modules"
import { logout } from "@/lib/auth"
import { useDB, type Usuario } from "@/lib/db"
import { podeAbrir } from "@/lib/perfis"
import { navigate, href } from "@/lib/router"
import { cn } from "@/lib/utils"
import { ProximoAgendadoDialog } from "@/pages/ProximoAgendado"
import { PacienteFormDialog } from "@/pages/PacienteForm"
import { AlterarSenhaDialog } from "@/pages/AlterarSenha"

type QuickAction = { id: string; label: string; icon: React.ReactNode; run: () => void } | "sep"

export function AppShell({ user, active, children }: { user: Usuario; active: string; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = React.useState(() => localStorage.getItem("odn-menu-collapsed") === "1")
  const [openGroup, setOpenGroup] = React.useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const [proxOpen, setProxOpen] = React.useState(false)
  const [novoPacOpen, setNovoPacOpen] = React.useState(false)
  const [senhaOpen, setSenhaOpen] = React.useState(false)
  const [busca, setBusca] = React.useState("")

  React.useEffect(() => {
    localStorage.setItem("odn-menu-collapsed", collapsed ? "1" : "0")
  }, [collapsed])

  const db = useDB()
  // Menu groups with only the modules this user's profile may open.
  const grupos = React.useMemo(
    () =>
      GRUPOS.map((g) => ({ ...g, modulos: g.modulos.filter((m) => podeAbrir(db, user, m.id) && (!m.adminOnly || user.admin)) })).filter(
        (g) => g.modulos.length > 0,
      ),
    [db, user],
  )

  const go = (p: string) => {
    setOpenGroup(null)
    setMobileOpen(false)
    navigate(p)
  }

  // Same quick actions as the original's top toolbar, in the same order.
  const quick: QuickAction[] = [
    { id: "dashboard", label: "Dashboards", icon: <BarChart3 />, run: () => go("/app/dashboard") },
    { id: "agenda", label: "Agenda", icon: <CalendarDays />, run: () => go("/app/agenda") },
    { id: "prox", label: "Próximo agendado", icon: <CalendarClock />, run: () => setProxOpen(true) },
    { id: "pacientes", label: "Cadastro de pacientes", icon: <Users />, run: () => go("/app/pacientes") },
    { id: "novo-pac", label: "Novo paciente", icon: <UserPlus />, run: () => setNovoPacOpen(true) },
    { id: "anamnese", label: "Anamnese", icon: <ClipboardList />, run: () => go("/app/anamnese") },
    { id: "ficha", label: "Ficha clínica", icon: <Stethoscope />, run: () => go("/app/ficha") },
    "sep",
    { id: "pagar", label: "Contas a pagar", icon: <ReceiptText />, run: () => go("/app/pagar") },
    { id: "receber", label: "Contas a receber", icon: <HandCoins />, run: () => go("/app/receber") },
    { id: "caixa", label: "Fluxo de caixa", icon: <TrendingUp />, run: () => go("/app/caixa") },
    { id: "pagamentos", label: "Pagamentos", icon: <QrCode />, run: () => go("/app/pagamentos") },
    { id: "estoque", label: "Controle de estoque", icon: <Boxes />, run: () => go("/app/estoque") },
    "sep",
    { id: "editor", label: "Editor de textos", icon: <FileText />, run: () => go("/app/editor") },
    { id: "mala-direta", label: "Mala direta", icon: <Mail />, run: () => go("/app/mala-direta") },
    { id: "crm", label: "CRM de vendas", icon: <Handshake />, run: () => go("/app/crm") },
  ]
  // Hide toolbar shortcuts the profile can't open (and separators left dangling).
  const quickIds: Record<string, string> = { prox: "agenda", "novo-pac": "pacientes" }
  const quickVisiveis = quick
    .filter((q) => q === "sep" || podeAbrir(db, user, quickIds[q.id] ?? q.id))
    .filter((q, i, arr) => q !== "sep" || (i > 0 && arr[i - 1] !== "sep" && i < arr.length - 1))

  function onSearch(e: React.FormEvent) {
    e.preventDefault()
    const q = busca.trim()
    go("/app/pacientes" + (q ? "?q=" + encodeURIComponent(q) : ""))
    setBusca("")
  }

  function sair() {
    logout()
    navigate("/")
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#eef1f1] text-[12px]">
      {/* Top toolbar */}
      <header className="no-print flex h-[56px] shrink-0 items-center gap-1 border-b bg-white px-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Abrir menu" onClick={() => setMobileOpen(true)}>
          <Menu />
        </Button>
        <a href={href("/app/dashboard")} className="flex h-full w-[170px] shrink-0 items-center px-2 max-md:w-auto">
          <Logo className="text-[22px]" />
        </a>
        <Separator orientation="vertical" className="mx-1 h-8! max-lg:hidden" />
        <nav className="flex items-center gap-0.5 max-lg:hidden" aria-label="Atalhos">
          {quickVisiveis.map((q, i) =>
            q === "sep" ? (
              <Separator key={"s" + i} orientation="vertical" className="mx-1 h-8!" />
            ) : (
              <Tooltip key={q.id}>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={q.label}
                      onClick={q.run}
                      className={cn(
                        "size-9 text-[#5b6b6b] hover:bg-accent hover:text-primary [&_svg:not([class*='size-'])]:size-5",
                        active === q.id && "bg-accent text-primary",
                      )}
                    >
                      {q.icon}
                    </Button>
                  }
                />
                <TooltipContent>{q.label}</TooltipContent>
              </Tooltip>
            ),
          )}
        </nav>
        <Separator orientation="vertical" className="mx-1 h-8! max-lg:hidden" />
        <form onSubmit={onSearch} className="relative ml-1 w-[215px] max-sm:hidden" role="search">
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Pesquisar paciente"
            aria-label="Pesquisar paciente"
            className="h-8 pr-8 text-[12px]"
          />
          <button type="submit" aria-label="Pesquisar paciente" className="absolute top-0 right-0 flex h-8 w-8 items-center justify-center text-muted-foreground hover:text-primary">
            <Search className="size-4" />
          </button>
        </form>
        <div className="flex-1" />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" className="h-11 gap-2 px-2 text-left">
                <span className="flex size-8 items-center justify-center rounded-full bg-primary text-[13px] font-bold text-white">
                  {user.nome.trim().charAt(0).toUpperCase()}
                </span>
                <span className="max-w-[180px] max-sm:hidden">
                  <span className="block truncate text-[12px] font-bold text-foreground">{user.nome}</span>
                  <span className="block truncate text-[11px] font-normal text-muted-foreground">{user.login}</span>
                </span>
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-[11px]">{user.login}</DropdownMenuLabel>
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

      <div className="relative flex min-h-0 flex-1">
        {/* Side menu (desktop/tablet): group buttons; hovering opens the group's flyout. */}
        <aside
          className={cn(
            "no-print relative z-20 flex shrink-0 flex-col border-r bg-white py-3 transition-[width] max-md:hidden",
            collapsed ? "w-[58px]" : "w-[150px]",
          )}
          onMouseLeave={() => setOpenGroup(null)}
        >
          {grupos.map((g) => {
            const isActive = g.modulos.some((m) => m.id === active)
            return (
              <button
                key={g.id}
                type="button"
                onMouseEnter={() => setOpenGroup(g.id)}
                onFocus={() => setOpenGroup(g.id)}
                onClick={() => (g.modulos.length === 1 ? go("/app/" + g.modulos[0].id) : setOpenGroup(openGroup === g.id ? null : g.id))}
                title={collapsed ? g.title : undefined}
                aria-expanded={openGroup === g.id}
                className={cn(
                  "mx-[7px] flex h-[48px] items-center gap-3 rounded-[3px] px-[10px] text-left text-[12px] font-bold text-[#5b6b6b] transition-colors [&_svg]:size-5 [&_svg]:shrink-0",
                  "hover:bg-accent hover:text-primary",
                  (openGroup === g.id || isActive) && "bg-accent text-primary",
                  isActive && "shadow-[inset_3px_0_0_var(--primary)]",
                )}
              >
                {g.icon}
                {!collapsed && <span className="truncate">{g.title}</span>}
              </button>
            )
          })}
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="mx-auto flex size-6 items-center justify-center rounded-[3px] text-muted-foreground hover:bg-accent hover:text-primary"
            aria-label={collapsed ? "Expandir menu" : "Retrair menu"}
            title={collapsed ? "Expandir menu" : "Retrair menu"}
          >
            {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
          </button>

          {openGroup && (
            <FlyoutPanel
              grupo={grupos.find((g) => g.id === openGroup) ?? grupos[0]}
              active={active}
              onPick={(id) => go("/app/" + id)}
              onClose={() => setOpenGroup(null)}
              left={collapsed ? 58 : 150}
            />
          )}
        </aside>

        <main className="min-w-0 flex-1 overflow-auto">{children}</main>
      </div>

      {/* Phone/tablet menu */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[280px] gap-0 overflow-y-auto p-0">
          <SheetHeader className="border-b">
            <SheetTitle>
              <Logo className="text-[20px]" />
            </SheetTitle>
          </SheetHeader>
          <form onSubmit={onSearch} className="relative p-3 sm:hidden" role="search">
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar paciente" aria-label="Pesquisar paciente" className="h-9 pr-9" />
            <button type="submit" aria-label="Pesquisar" className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center text-muted-foreground">
              <Search className="size-4" />
            </button>
          </form>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false)
              setProxOpen(true)
            }}
            className="mx-3 mt-2 flex items-center gap-3 rounded-[3px] px-3 py-2 text-[13px] text-foreground hover:bg-accent"
          >
            <CalendarClock className="size-4 text-primary" /> Próximo agendado
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false)
              setNovoPacOpen(true)
            }}
            className="mx-3 flex items-center gap-3 rounded-[3px] px-3 py-2 text-[13px] text-foreground hover:bg-accent"
          >
            <UserPlus className="size-4 text-primary" /> Novo paciente
          </button>
          {grupos.map((g) => (
            <div key={g.id} className="px-3 py-2">
              <p className="px-3 pb-1 text-[11px] font-bold tracking-wide text-muted-foreground uppercase">{g.title}</p>
              {g.modulos.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => go("/app/" + m.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-[3px] px-3 py-2 text-left text-[13px] hover:bg-accent [&_svg]:size-4 [&_svg]:text-primary",
                    active === m.id && "bg-accent font-bold text-primary",
                  )}
                >
                  {m.icon}
                  {m.title}
                </button>
              ))}
            </div>
          ))}
        </SheetContent>
      </Sheet>

      <ProximoAgendadoDialog open={proxOpen} onOpenChange={setProxOpen} />
      <PacienteFormDialog
        open={novoPacOpen}
        onOpenChange={setNovoPacOpen}
        onSaved={(id) => navigate("/app/pacientes/" + id)}
      />
      <AlterarSenhaDialog open={senhaOpen} onOpenChange={setSenhaOpen} user={user} />
      <AlterarSenhaDialog open={!!user.senhaTemporaria} onOpenChange={() => {}} user={user} forced />
    </div>
  )
}

function FlyoutPanel({
  grupo,
  active,
  onPick,
  onClose,
  left,
}: {
  grupo: GrupoMenu
  active: string
  onPick: (id: string) => void
  onClose: () => void
  left: number
}) {
  return (
    <div
      className="absolute top-0 z-30 h-full w-[256px] overflow-y-auto border-r bg-white p-3 shadow-[4px_0_12px_rgba(0,0,0,0.08)]"
      style={{ left: left - 1 }}
      role="menu"
      aria-label={grupo.title}
    >
      <div className="mb-2 flex items-center justify-between px-2">
        <span className="text-[13px] font-bold text-foreground">{grupo.title}</span>
        <Button variant="ghost" size="icon-xs" onClick={onClose} aria-label="Fechar">
          <X />
        </Button>
      </div>
      {grupo.modulos.map((m) => (
        <button
          key={m.id}
          type="button"
          role="menuitem"
          onClick={() => onPick(m.id)}
          className={cn(
            "flex w-full items-center gap-3 rounded-[3px] px-2 py-2 text-left text-[12px] text-foreground hover:bg-accent hover:text-primary [&_svg]:size-4 [&_svg]:text-primary",
            active === m.id && "bg-accent font-bold text-primary",
          )}
        >
          {m.icon}
          {m.title}
        </button>
      ))}
    </div>
  )
}
