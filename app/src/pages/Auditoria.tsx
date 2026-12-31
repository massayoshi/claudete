import * as React from "react"
import { Download, History, Search } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  EmptyState,
  Field,
  ItemMovel,
  ListaMovel,
  PageHeader,
  SimpleSelect,
} from "@/components/common"
import { registrarAuditoria, toISODate, todayISO, useDB } from "@/lib/db"
import { matches } from "@/lib/format"
import { downloadCSV } from "@/lib/csv"

const PAGINA = 200

const dataHora = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" })
}
const diaLocal = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : toISODate(d)
}

export default function Auditoria() {
  const db = useDB()
  const [usuario, setUsuario] = React.useState("todos")
  const [modulo, setModulo] = React.useState("todos")
  const [busca, setBusca] = React.useState("")
  const [de, setDe] = React.useState("")
  const [ate, setAte] = React.useState("")

  const usuarios = React.useMemo(
    () => Array.from(new Set(db.auditoria.map((a) => a.usuario || "—"))).sort((a, b) => a.localeCompare(b)),
    [db.auditoria],
  )
  const modulos = React.useMemo(
    () => Array.from(new Set(db.auditoria.map((a) => a.modulo))).sort((a, b) => a.localeCompare(b)),
    [db.auditoria],
  )

  const lista = React.useMemo(() => {
    let [ini, fim] = [de, ate]
    if (ini && fim && ini > fim) [ini, fim] = [fim, ini]
    return db.auditoria
      .filter((a) => usuario === "todos" || (a.usuario || "—") === usuario)
      .filter((a) => modulo === "todos" || a.modulo === modulo)
      .filter((a) => {
        if (!ini && !fim) return true
        const d = diaLocal(a.quando)
        return (!ini || d >= ini) && (!fim || d <= fim)
      })
      .filter((a) => !busca || matches(a.ocorrencia, busca) || matches(a.modulo, busca) || matches(a.usuario, busca))
      .sort((a, b) => b.quando.localeCompare(a.quando))
  }, [db.auditoria, usuario, modulo, de, ate, busca])

  // "Carregar mais" counter, reset whenever the filters change.
  const chave = [usuario, modulo, de, ate, busca].join("|")
  const [pag, setPag] = React.useState({ chave, n: PAGINA })
  const limite = pag.chave === chave ? pag.n : PAGINA

  function exportar() {
    if (!lista.length) {
      toast.error("Não há registros para exportar.")
      return
    }
    downloadCSV(
      `trilha-auditoria-${todayISO()}.csv`,
      ["Data/horário", "Usuário", "Módulo", "Ocorrência"],
      lista.map((a) => [dataHora(a.quando), a.usuario, a.modulo, a.ocorrencia]),
    )
    registrarAuditoria("Trilha de auditoria", `Exportou ${lista.length} registro(s) da trilha`)
  }

  const visiveis = lista.slice(0, limite)

  return (
    <div>
      <PageHeader title="Trilha de auditoria" subtitle="Registro das alterações feitas no sistema, da mais recente para a mais antiga" icon={<History />}>
        <Button variant="outline" onClick={exportar}>
          <Download /> Exportar CSV
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 page-body">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Usuário" htmlFor="aud-usuario" className="w-full sm:w-[200px]">
            <SimpleSelect
              id="aud-usuario"
              value={usuario}
              onChange={(v) => setUsuario(v || "todos")}
              options={[{ value: "todos", label: "Todos os usuários" }, ...usuarios.map((u) => ({ value: u, label: u }))]}
            />
          </Field>
          <Field label="Módulo" htmlFor="aud-modulo" className="w-full sm:w-[200px]">
            <SimpleSelect
              id="aud-modulo"
              value={modulo}
              onChange={(v) => setModulo(v || "todos")}
              options={[{ value: "todos", label: "Todos os módulos" }, ...modulos.map((m) => ({ value: m, label: m }))]}
            />
          </Field>
          <Field label="De" htmlFor="aud-de" className="w-[150px]">
            <Input id="aud-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} />
          </Field>
          <Field label="Até" htmlFor="aud-ate" className="w-[150px]">
            <Input id="aud-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
          </Field>
          <Field label="Buscar" htmlFor="aud-busca" className="w-full sm:w-[260px]">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="aud-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ocorrência, módulo ou usuário" className="pl-8" />
            </div>
          </Field>
        </div>

        <p className="text-sm text-muted-foreground">
          <b className="text-foreground">{lista.length}</b> registro(s) encontrado(s)
          {lista.length > visiveis.length ? ` · exibindo ${visiveis.length}` : ""}
        </p>

        <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
          {lista.length === 0 ? (
            <EmptyState text={db.auditoria.length ? "Nenhum registro corresponde aos filtros." : "Nenhuma alteração registrada ainda."} />
          ) : (
            <>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Data/horário</TableHead>
                      <TableHead>Usuário</TableHead>
                      <TableHead>Módulo</TableHead>
                      <TableHead>Ocorrência</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visiveis.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="whitespace-nowrap">{dataHora(a.quando)}</TableCell>
                        <TableCell className="whitespace-normal wrap-anywhere">{a.usuario || "—"}</TableCell>
                        <TableCell className="whitespace-nowrap">{a.modulo}</TableCell>
                        <TableCell className="whitespace-normal wrap-anywhere">{a.ocorrencia}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ListaMovel>
                {visiveis.map((a) => (
                  <ItemMovel key={a.id} titulo={a.ocorrencia} detalhe={`${dataHora(a.quando)} · ${a.modulo}${a.usuario ? ` · ${a.usuario}` : ""}`} />
                ))}
              </ListaMovel>
            </>
          )}
          {lista.length > visiveis.length && (
            <div className="flex justify-center border-t p-2">
              <Button size="sm" variant="outline" onClick={() => setPag({ chave, n: limite + PAGINA })}>
                Carregar mais ({lista.length - visiveis.length} restante(s))
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
