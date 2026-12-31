import * as React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field } from "@/components/common"
import { changePassword } from "@/lib/auth"
import type { Usuario } from "@/lib/db"

/** Change password. When `forced` (temporary password), the current password isn't asked and it can't be dismissed. */
export function AlterarSenhaDialog({
  open,
  onOpenChange,
  user,
  forced = false,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  user: Usuario
  forced?: boolean
}) {
  const [atual, setAtual] = React.useState("")
  const [nova, setNova] = React.useState("")
  const [conf, setConf] = React.useState("")
  const [erro, setErro] = React.useState("")

  React.useEffect(() => {
    if (open) {
      setAtual("")
      setNova("")
      setConf("")
      setErro("")
    }
  }, [open])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (nova !== conf) return setErro("A confirmação da nova senha não confere.")
    const r = await changePassword(user.id, forced ? null : atual, nova)
    if (!r.ok) return setErro(r.msg)
    toast.success("Senha alterada com sucesso.")
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={(o) => {
        if (!forced) onOpenChange(o)
      }}>
      <DialogContent className="sm:max-w-sm" showCloseButton={!forced}>
        <DialogHeader>
          <DialogTitle>Alterar senha</DialogTitle>
          <DialogDescription>
            {forced ? "Você entrou com uma senha temporária. Defina uma nova senha para continuar." : "Informe a senha atual e a nova senha."}
          </DialogDescription>
        </DialogHeader>
        <form id="alterar-senha" onSubmit={submit} className="flex flex-col gap-3" noValidate>
          {!forced && (
            <Field label="Senha atual" htmlFor="s-atual">
              <Input id="s-atual" type="password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} />
            </Field>
          )}
          <Field label="Nova senha" htmlFor="s-nova">
            <Input id="s-nova" type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} />
          </Field>
          <Field label="Confirme a nova senha" htmlFor="s-conf">
            <Input id="s-conf" type="password" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} />
          </Field>
          {erro && <p role="alert" className="text-[12px] font-bold text-destructive">{erro}</p>}
        </form>
        <DialogFooter>
          {!forced && (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
          )}
          <Button type="submit" form="alterar-senha">
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
