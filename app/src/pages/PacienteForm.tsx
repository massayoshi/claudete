import * as React from "react"
import { AlertTriangle } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Field, SimpleSelect } from "@/components/common"
import { getDB, todayISO, uid, upsert, useDB, type Paciente, type Sexo } from "@/lib/db"
import { cpfValido, digits, formatCPF, formatFone } from "@/pages/paciente/util"

type FormState = Omit<Paciente, "id" | "criadoEm">

function emptyForm(): FormState {
  return {
    nome: "",
    nascimento: "",
    sexo: "",
    cpf: "",
    telefone: "",
    celular: "",
    email: "",
    endereco: "",
    cidade: getDB().conta.cidade ?? "",
    convenio: "",
    observacoes: "",
    ativo: true,
  }
}

export function PacienteFormDialog({
  open,
  onOpenChange,
  pacienteId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  pacienteId?: string
  onSaved?: (id: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        {/* The popup unmounts when closed, so the form state resets on every open. */}
        <PacienteFormBody
          key={pacienteId ?? "novo"}
          pacienteId={pacienteId}
          onDone={(id) => {
            onOpenChange(false)
            onSaved?.(id)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function PacienteFormBody({ pacienteId, onDone }: { pacienteId?: string; onDone: (id: string) => void }) {
  const db = useDB()
  const existente = pacienteId ? db.pacientes.find((p) => p.id === pacienteId) : undefined
  const [f, setF] = React.useState<FormState>(() => {
    if (!existente) return emptyForm()
    const { id: _id, criadoEm: _c, ...rest } = existente
    return { ...emptyForm(), ...rest }
  })
  const [tentou, setTentou] = React.useState(false)
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }))

  const convenios = React.useMemo(
    () => Array.from(new Set(db.pacientes.map((p) => p.convenio?.trim()).filter(Boolean) as string[])).sort(),
    [db.pacientes],
  )

  const camposLivres = React.useMemo(() => [...db.camposLivres].sort((a, b) => a.ordem - b.ordem), [db.camposLivres])

  const cpfDigits = digits(f.cpf)
  const cpfInvalido = cpfDigits.length > 0 && !cpfValido(cpfDigits)
  const cpfDuplicado =
    cpfDigits.length === 11 && db.pacientes.some((p) => p.id !== pacienteId && digits(p.cpf) === cpfDigits)
  const emailInvalido = !!f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)
  const nomeVazio = !f.nome.trim()

  function salvar(e: React.FormEvent) {
    e.preventDefault()
    setTentou(true)
    if (nomeVazio) {
      toast.error("Informe o nome do paciente.")
      return
    }
    const id = existente?.id ?? uid()
    const clean = (s?: string) => (s ?? "").trim() || undefined
    // Keep answers of fields that were removed from the configuration; drop empty ones.
    const livres: Record<string, string> = {}
    for (const [k, v] of Object.entries(f.camposLivres ?? {})) {
      const t = (v ?? "").trim()
      if (t) livres[k] = t
    }
    const p: Paciente = {
      id,
      criadoEm: existente?.criadoEm ?? todayISO(),
      nome: f.nome.trim(),
      nomePreferido: clean(f.nomePreferido),
      nascimento: clean(f.nascimento),
      sexo: (f.sexo || "") as Sexo,
      cpf: clean(f.cpf),
      telefone: clean(f.telefone),
      celular: clean(f.celular),
      email: clean(f.email),
      endereco: clean(f.endereco),
      cidade: clean(f.cidade),
      convenio: clean(f.convenio),
      observacoes: clean(f.observacoes),
      ativo: f.ativo,
      origem: clean(f.origem),
      prestadorId: clean(f.prestadorId),
      camposLivres: Object.keys(livres).length ? livres : undefined,
    }
    upsert("pacientes", p)
    if (cpfInvalido) toast.warning("Paciente salvo, mas o CPF informado parece inválido.")
    else toast.success(existente ? "Paciente atualizado." : "Paciente cadastrado.")
    onDone(id)
  }

  return (
    <form onSubmit={salvar} className="grid gap-4" noValidate>
      <DialogHeader>
        <DialogTitle className="text-base font-semibold">{existente ? "Editar paciente" : "Novo paciente"}</DialogTitle>
        <DialogDescription className="text-sm">Campos marcados com * são obrigatórios.</DialogDescription>
      </DialogHeader>

      <div className="grid gap-3 sm:grid-cols-6">
        <Field label="Nome completo *" htmlFor="pf-nome" className="sm:col-span-6">
          <Input
            id="pf-nome"
            autoFocus
            value={f.nome}
            onChange={(e) => set("nome", e.target.value)}
            aria-invalid={tentou && nomeVazio}
            className="text-sm"
          />
          {tentou && nomeVazio && <span className="text-xs text-destructive">O nome é obrigatório.</span>}
        </Field>
        <Field label="Como prefere ser chamado" htmlFor="pf-pref" className="sm:col-span-6">
          <Input
            id="pf-pref"
            value={f.nomePreferido ?? ""}
            onChange={(e) => set("nomePreferido", e.target.value)}
            maxLength={40}
            placeholder="Ex.: Cida Neto"
            aria-describedby="pf-pref-ajuda"
            className="text-sm"
          />
          <span id="pf-pref-ajuda" className="text-xs text-muted-foreground">
            Opcional. Aparece na agenda, nas listas e nas mensagens. Documentos usam o nome completo.
          </span>
        </Field>

        <Field label="Nascimento" htmlFor="pf-nasc" className="sm:col-span-2">
          <Input
            id="pf-nasc"
            type="date"
            max={todayISO()}
            value={f.nascimento ?? ""}
            onChange={(e) => set("nascimento", e.target.value)}
            className="text-sm"
          />
        </Field>
        <Field label="Sexo" htmlFor="pf-sexo" className="sm:col-span-2">
          <SimpleSelect
            id="pf-sexo"
            value={f.sexo ?? ""}
            onChange={(v) => set("sexo", v as Sexo)}
            options={[
              { value: "F", label: "Feminino" },
              { value: "M", label: "Masculino" },
            ]}
          />
        </Field>
        <Field label="CPF" htmlFor="pf-cpf" className="sm:col-span-2">
          <Input
            id="pf-cpf"
            inputMode="numeric"
            placeholder="000.000.000-00"
            value={f.cpf ?? ""}
            onChange={(e) => set("cpf", formatCPF(e.target.value))}
            aria-invalid={cpfInvalido && cpfDigits.length === 11}
            className="text-sm"
          />
          {cpfInvalido && cpfDigits.length === 11 && (
            <span className="flex items-center gap-1 text-xs text-destructive">
              <AlertTriangle className="size-3" /> CPF inválido (dígitos verificadores).
            </span>
          )}
          {cpfInvalido && cpfDigits.length < 11 && <span className="text-xs text-muted-foreground">CPF incompleto.</span>}
          {cpfDuplicado && (
            <span className="flex items-center gap-1 text-xs text-warning">
              <AlertTriangle className="size-3" /> Já existe paciente com este CPF.
            </span>
          )}
        </Field>

        <Field label="Celular" htmlFor="pf-cel" className="sm:col-span-2">
          <Input
            id="pf-cel"
            type="tel"
            placeholder="(00) 00000-0000"
            value={f.celular ?? ""}
            onChange={(e) => set("celular", formatFone(e.target.value))}
            className="text-sm"
          />
        </Field>
        <Field label="Telefone" htmlFor="pf-tel" className="sm:col-span-2">
          <Input
            id="pf-tel"
            type="tel"
            placeholder="(00) 0000-0000"
            value={f.telefone ?? ""}
            onChange={(e) => set("telefone", formatFone(e.target.value))}
            className="text-sm"
          />
        </Field>
        <Field label="E-mail" htmlFor="pf-email" className="sm:col-span-2">
          <Input
            id="pf-email"
            type="email"
            value={f.email ?? ""}
            onChange={(e) => set("email", e.target.value)}
            aria-invalid={emailInvalido}
            className="text-sm"
          />
          {emailInvalido && <span className="text-xs text-destructive">E-mail inválido.</span>}
        </Field>

        <Field label="Endereço" htmlFor="pf-end" className="sm:col-span-4">
          <Input
            id="pf-end"
            value={f.endereco ?? ""}
            onChange={(e) => set("endereco", e.target.value)}
            className="text-sm"
          />
        </Field>
        <Field label="Cidade" htmlFor="pf-cid" className="sm:col-span-2">
          <Input id="pf-cid" value={f.cidade ?? ""} onChange={(e) => set("cidade", e.target.value)} className="text-sm" />
        </Field>

        <Field label="Convênio" htmlFor="pf-conv" className="sm:col-span-3">
          <Input
            id="pf-conv"
            list="pf-conv-list"
            placeholder="Particular"
            value={f.convenio ?? ""}
            onChange={(e) => set("convenio", e.target.value)}
            className="text-sm"
          />
          <datalist id="pf-conv-list">
            {convenios.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <div className="flex items-end pb-1.5 sm:col-span-3">
          <Label htmlFor="pf-ativo" className="flex cursor-pointer items-center gap-2 text-sm font-normal">
            <Checkbox id="pf-ativo" checked={f.ativo} onCheckedChange={(c) => set("ativo", !!c)} />
            Paciente ativo
          </Label>
        </div>

        {camposLivres.length > 0 && (
          <fieldset className="grid min-w-0 gap-3 sm:col-span-6 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-foreground">Informações adicionais</legend>
            {camposLivres.map((c) => (
              <Field key={c.id} label={c.nome} htmlFor={`pf-cl-${c.id}`}>
                <Input
                  id={`pf-cl-${c.id}`}
                  value={f.camposLivres?.[c.id] ?? ""}
                  placeholder={c.dica}
                  onChange={(e) => set("camposLivres", { ...(f.camposLivres ?? {}), [c.id]: e.target.value })}
                  className="text-sm"
                />
              </Field>
            ))}
          </fieldset>
        )}

        <Field label="Observações" htmlFor="pf-obs" className="sm:col-span-6">
          <Textarea
            id="pf-obs"
            rows={3}
            value={f.observacoes ?? ""}
            onChange={(e) => set("observacoes", e.target.value)}
            className="text-sm"
          />
        </Field>
      </div>

      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline">Cancelar</Button>} />
        <Button type="submit">{existente ? "Salvar alterações" : "Cadastrar paciente"}</Button>
      </DialogFooter>
    </form>
  )
}
