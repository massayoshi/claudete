import * as React from "react"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { AppShell } from "@/components/AppShell"
import { PageHeader } from "@/components/common"
import Login from "@/pages/Login"
import PacienteDetalhe from "@/pages/PacienteDetalhe"
import PagamentoPublico from "@/pages/PagamentoPublico"
import { TODOS } from "@/modules"
import { useSession } from "@/lib/auth"
import { useDB } from "@/lib/db"
import { podeAbrir } from "@/lib/perfis"
import { appSegments, navigate, usePath } from "@/lib/router"

export default function App() {
  return (
    <TooltipProvider>
      <Routes />
      <Toaster position="top-right" richColors />
    </TooltipProvider>
  )
}

function Routes() {
  const path = usePath()
  const session = useSession()
  const db = useDB()
  const user = session ? db.usuarios.find((u) => u.id === session.userId) : undefined
  const inApp = path.startsWith("/app")
  const publico = path.startsWith("/pagar/")

  React.useEffect(() => {
    if (publico) return
    if (inApp && !user) navigate("/")
    if (!inApp && user) navigate("/app/dashboard")
  }, [inApp, user, publico])

  if (publico) return <PagamentoPublico id={path.split("?")[0].slice("/pagar/".length)} />
  if (!inApp || !user) return <Login />

  const [moduleId = "dashboard", sub] = appSegments(path)
  const modulo = TODOS.find((m) => m.id === moduleId)

  let content: React.ReactNode
  const permitido = podeAbrir(db, user, moduleId)
  if (!permitido) content = <PageHeader title="Acesso não permitido" subtitle="Seu perfil de acesso não inclui esta tela. Fale com o administrador." />
  else if (moduleId === "pacientes" && sub) content = <PacienteDetalhe />
  else if (modulo && (!modulo.adminOnly || user.admin)) content = <modulo.component />
  else content = <PageHeader title="Página não encontrada" subtitle="Escolha uma opção no menu." />

  return (
    <AppShell user={user} active={moduleId}>
      {content}
    </AppShell>
  )
}
