import * as React from "react"
import { ChevronRight, Phone, Plus, Search, Users, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState, PageHeader, StatusPill } from "@/components/common"
import { useDB } from "@/lib/db"
import { age, dateBR, matches } from "@/lib/format"
import { navigate, useQuery } from "@/lib/router"
import { cn } from "@/lib/utils"
import { PacienteFormDialog } from "@/pages/PacienteForm"
import { digits, ultimoProximo } from "@/pages/paciente/util"

type Filtro = "ativos" | "inativos" | "todos"

const FILTROS: { value: Filtro; label: string }[] = [
  { value: "ativos", label: "Ativos" },
  { value: "inativos", label: "Inativos" },
  { value: "todos", label: "Todos" },
]

export default function Pacientes() {
  const db = useDB()
  const q = useQuery().get("q") ?? ""
  const [busca, setBusca] = React.useState(q)
  const [lastQ, setLastQ] = React.useState(q)
  if (q !== lastQ) {
    // The top toolbar search navigated here again with a new term.
    setLastQ(q)
    setBusca(q)
  }
  const [filtro, setFiltro] = React.useState<Filtro>("ativos")
  const [novoOpen, setNovoOpen] = React.useState(false)

  const lista = React.useMemo(() => {
    const termo = busca.trim()
    const termoDig = digits(termo)
    return db.pacientes
      .filter((p) => (filtro === "todos" ? true : filtro === "ativos" ? p.ativo : !p.ativo))
      .filter((p) => {
        if (!termo) return true
        if (matches(p.nome, termo) || matches(p.email, termo) || matches(p.cpf, termo)) return true
        if (matches(p.celular, termo) || matches(p.telefone, termo)) return true
        // Allow searching CPF / phones by digits only ("123456" finds "123.456...").
        if (termoDig.length >= 3 && [p.cpf, p.celular, p.telefone].some((v) => digits(v).includes(termoDig))) return true
        return false
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
      .map((p) => ({ p, ...ultimoProximo(p.id, db.agendamentos) }))
  }, [db.pacientes, db.agendamentos, busca, filtro])

  const abrir = (id: string) => navigate("/app/pacientes/" + id)

  return (
    <div>
      <PageHeader
        title="Cadastro de pacientes"
        subtitle={`${lista.length} paciente${lista.length === 1 ? "" : "s"} encontrado${lista.length === 1 ? "" : "s"}`}
        icon={<Users />}
      >
        <Button onClick={() => setNovoOpen(true)}>
          <Plus /> Novo paciente
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-60">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, CPF, telefone ou e-mail"
              aria-label="Buscar pacientes"
              className="bg-background pr-8 pl-8 text-[13px]"
            />
            {busca && (
              <Button
                variant="ghost"
                size="icon-xs"
                className="absolute top-1/2 right-1.5 -translate-y-1/2"
                aria-label="Limpar busca"
                onClick={() => setBusca("")}
              >
                <X />
              </Button>
            )}
          </div>
          <div className="flex rounded-lg border bg-background p-0.5" role="group" aria-label="Filtrar por situação">
            {FILTROS.map((f) => (
              <Button
                key={f.value}
                size="sm"
                variant={filtro === f.value ? "default" : "ghost"}
                aria-pressed={filtro === f.value}
                onClick={() => setFiltro(f.value)}
              >
                {f.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="rounded-[3px] border bg-background">
          {lista.length === 0 ? (
            <EmptyState text={busca ? "Nenhum paciente encontrado para esta busca." : "Nenhum paciente cadastrado."}>
              <Button variant="outline" size="sm" onClick={() => setNovoOpen(true)}>
                <Plus /> Cadastrar paciente
              </Button>
            </EmptyState>
          ) : (
            <>
              {/* Desktop / tablet: table */}
              <div className="hidden md:block">
                <Table className="text-[13px]">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="text-[12px] font-bold text-label">Nome</TableHead>
                      <TableHead className="text-[12px] font-bold text-label">Idade</TableHead>
                      <TableHead className="text-[12px] font-bold text-label">Celular</TableHead>
                      <TableHead className="text-[12px] font-bold text-label">E-mail</TableHead>
                      <TableHead className="text-[12px] font-bold text-label">Último agendamento</TableHead>
                      <TableHead className="text-[12px] font-bold text-label">Próximo agendamento</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.map(({ p, ultimo, proximo }) => {
                      const idade = age(p.nascimento)
                      return (
                        <TableRow
                          key={p.id}
                          tabIndex={0}
                          className="cursor-pointer focus-visible:bg-muted focus-visible:outline-none"
                          onClick={() => abrir(p.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") abrir(p.id)
                          }}
                        >
                          <TableCell className="max-w-[280px]">
                            <span className="flex items-center gap-2">
                              <span className="truncate font-bold text-foreground">{p.nome}</span>
                              {!p.ativo && <StatusPill tone="muted">Inativo</StatusPill>}
                            </span>
                          </TableCell>
                          <TableCell>{idade != null ? `${idade} anos` : "—"}</TableCell>
                          <TableCell>{p.celular || p.telefone || "—"}</TableCell>
                          <TableCell className="max-w-[220px] truncate">{p.email || "—"}</TableCell>
                          <TableCell className="text-muted-foreground">
                            {ultimo ? `${dateBR(ultimo.data)} ${ultimo.hora}` : "—"}
                          </TableCell>
                          <TableCell>
                            {proximo ? (
                              <span className="font-bold text-primary">
                                {dateBR(proximo.data)} {proximo.hora}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Phones: card list */}
              <ul className="divide-y md:hidden">
                {lista.map(({ p, proximo }) => {
                  const idade = age(p.nascimento)
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => abrir(p.id)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted"
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[13px] font-bold text-[#0d6e70]">
                          {iniciais(p.nome)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className={cn("truncate text-[13px] font-bold", !p.ativo && "text-muted-foreground")}>
                              {p.nome}
                            </span>
                            {!p.ativo && <StatusPill tone="muted">Inativo</StatusPill>}
                          </span>
                          <span className="flex flex-wrap gap-x-3 text-[12px] text-muted-foreground">
                            {idade != null && <span>{idade} anos</span>}
                            {(p.celular || p.telefone) && (
                              <span className="flex items-center gap-1">
                                <Phone className="size-3" />
                                {p.celular || p.telefone}
                              </span>
                            )}
                          </span>
                          {proximo && (
                            <span className="block text-[12px] text-primary">
                              Próximo: {dateBR(proximo.data)} às {proximo.hora}
                            </span>
                          )}
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      </div>

      <PacienteFormDialog open={novoOpen} onOpenChange={setNovoOpen} onSaved={(id) => abrir(id)} />
    </div>
  )
}

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/)
  return ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase()
}
