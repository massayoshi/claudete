import { ShieldCheck } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/common"
import { remove, uid, upsert, useDB, type Perfil } from "@/lib/db"
import { MODULOS_SEMPRE_LIBERADOS } from "@/lib/perfis"
// modules.tsx imports this page: GRUPOS is only read inside components, never at module load.
import { GRUPOS } from "@/modules"
import { CrudTabela, type ColunaCrud } from "./CrudTabela"

const SEMPRE = MODULOS_SEMPRE_LIBERADOS as readonly string[]

export default function Perfis() {
  const db = useDB()
  const rows = [...db.perfis].sort((a, b) => a.nome.localeCompare(b.nome))
  const usuariosDo = (id: string) => db.usuarios.filter((u) => !u.admin && u.perfilId === id).length
  const titulos = new Map(GRUPOS.flatMap((g) => g.modulos).map((m) => [m.id, m.title]))

  const columns: ColunaCrud<Perfil>[] = [
    { key: "nome", label: "Nome", required: true, full: true, className: "font-bold" },
    { key: "descricao", label: "Descrição", type: "textarea", hideOnMobile: true, className: "text-muted-foreground" },
    {
      key: "modulos",
      label: "Módulos",
      hideInForm: true,
      render: (p) => {
        const nomes = p.modulos.filter((m) => !SEMPRE.includes(m) && titulos.has(m)).map((m) => titulos.get(m)!)
        return (
          <span className="text-[12px]" title={nomes.join(", ")}>
            {nomes.length} {nomes.length === 1 ? "módulo" : "módulos"}
          </span>
        )
      },
    },
    { key: "id", label: "Usuários", hideInForm: true, render: (p) => usuariosDo(p.id), className: "text-center" },
  ]

  return (
    <div>
      <PageHeader title="Perfis de acesso" subtitle="Defina quais módulos cada perfil de usuário pode abrir" icon={<ShieldCheck />} />
      <div className="flex flex-col gap-3 p-4">
        <p className="text-[12px] text-muted-foreground">
          Atribua o perfil a cada usuário em Opções da conta → Usuários. Administradores e usuários sem perfil acessam tudo.
        </p>
        <CrudTabela<Perfil>
          columns={columns}
          rows={rows}
          item="perfil"
          novo={() => ({ id: uid(), nome: "", modulos: ["dashboard"] })}
          searchPlaceholder="Buscar perfis…"
          emptyText="Nenhum perfil cadastrado."
          dialogClassName="sm:max-w-2xl"
          deleteWhat={(r) => `o perfil "${r.nome}"`}
          validate={(r) =>
            db.perfis.some((x) => x.id !== r.id && x.nome.trim().toLowerCase() === r.nome.trim().toLowerCase())
              ? "Já existe um perfil com este nome."
              : undefined
          }
          onSave={(r) => upsert("perfis", r)}
          onDelete={(r) => {
            const n = usuariosDo(r.id)
            if (n > 0) return `O perfil "${r.nome}" está atribuído a ${n} usuário(s). Troque o perfil deles antes de excluir.`
            remove("perfis", r.id)
          }}
          extraForm={(p, set) => <ModulosForm modulos={p.modulos} onChange={(modulos) => set((r) => ({ ...r, modulos }))} />}
        />
      </div>
    </div>
  )
}

function ModulosForm({ modulos, onChange }: { modulos: string[]; onChange: (m: string[]) => void }) {
  const marcado = new Set(modulos)
  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(marcado)
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)))
    onChange(Array.from(next))
  }
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 text-[12px] font-bold text-label">Módulos liberados</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {GRUPOS.map((g) => {
          const ids = g.modulos.filter((m) => !SEMPRE.includes(m.id)).map((m) => m.id)
          const todos = ids.length > 0 && ids.every((id) => marcado.has(id))
          const alguns = ids.some((id) => marcado.has(id))
          return (
            <div key={g.id} className="min-w-0 rounded-[3px] border p-2">
              <Label className="flex items-center gap-2 text-[13px] font-bold">
                <Checkbox
                  checked={todos || (ids.length === 0)}
                  indeterminate={!todos && alguns}
                  disabled={ids.length === 0}
                  onCheckedChange={(c) => toggle(ids, !!c)}
                />
                <span className="text-primary [&_svg]:size-4">{g.icon}</span>
                {g.title}
              </Label>
              <div className="mt-1.5 flex flex-col gap-1.5 pl-6">
                {g.modulos.map((m) => {
                  const sempre = SEMPRE.includes(m.id)
                  return (
                    <Label key={m.id} className="flex items-center gap-2 text-[12px] font-normal">
                      <Checkbox checked={sempre || marcado.has(m.id)} disabled={sempre} onCheckedChange={(c) => toggle([m.id], !!c)} />
                      <span className="min-w-0">
                        {m.title}
                        {sempre && <span className="text-muted-foreground"> (sempre liberado)</span>}
                      </span>
                    </Label>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </fieldset>
  )
}
