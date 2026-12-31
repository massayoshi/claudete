import * as React from "react"
import { Combobox } from "@base-ui/react/combobox"
import { CheckIcon, ChevronDownIcon, Search } from "lucide-react"
import { useDB, type Paciente } from "@/lib/db"
import { cn } from "@/lib/utils"
import { pacienteCombina } from "@/pages/paciente/util"

/** Rows drawn at once; typing narrows the rest. */
const LIMITE = 50

/** Patient picker with search by name, phone, CPF or e-mail (active patients, by name). */
export function PacienteSelect({
  value,
  onChange,
  id,
  className,
}: {
  value: string
  onChange: (v: string) => void
  id?: string
  className?: string
}) {
  const { pacientes } = useDB()
  const [busca, setBusca] = React.useState("")
  const itens = React.useMemo(
    () => pacientes.filter((p) => p.ativo || p.id === value).sort((a, b) => a.nome.localeCompare(b.nome)),
    [pacientes, value],
  )
  const achados = itens.filter((p) => pacienteCombina(p, busca))
  const atual = itens.find((p) => p.id === value) ?? null

  return (
    <Combobox.Root
      items={itens}
      filteredItems={achados.slice(0, LIMITE)}
      value={atual}
      onValueChange={(p: Paciente | null) => p && onChange(p.id)}
      inputValue={busca}
      onInputValueChange={setBusca}
      onOpenChange={(aberto) => aberto && setBusca("")}
      itemToStringLabel={(p: Paciente) => p.nome}
      isItemEqualToValue={(a: Paciente, b: Paciente) => a.id === b.id}
      autoHighlight
    >
      <Combobox.Trigger
        id={id}
        className={cn(
          // contain: a long name is cut to the field instead of widening the form.
          "flex h-9 w-full contain-inline-size items-center justify-between gap-1.5 rounded-lg border border-input bg-card pr-2.5 pl-3 text-left text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25",
          className,
        )}
      >
        <span className={cn("truncate", !atual && "text-muted-foreground")} title={atual?.nome}>{atual?.nome ?? "Selecione o paciente"}</span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} align="start" className="isolate z-50">
          <Combobox.Popup
            aria-label="Selecionar paciente"
            className="flex max-h-[min(22rem,var(--available-height))] w-(--anchor-width) min-w-64 origin-(--transform-origin) flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
          >
            <div className="flex shrink-0 items-center gap-2 border-b px-3">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <Combobox.Input
                aria-label="Buscar paciente"
                placeholder="Nome, telefone ou CPF"
                className="h-10 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
            <Combobox.Empty className="px-3 py-6 text-center text-sm text-muted-foreground empty:hidden">
              Nenhum paciente encontrado.
            </Combobox.Empty>
            <Combobox.List className="min-h-0 overflow-y-auto overscroll-contain p-1 empty:hidden">
              {(p: Paciente) => (
                <Combobox.Item
                  key={p.id}
                  value={p}
                  className="flex min-h-10 cursor-default items-center gap-2 rounded-md px-2.5 py-1.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                >
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {p.nome}
                    {p.nomePreferido && <span className="block text-xs text-muted-foreground">Prefere {p.nomePreferido}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{p.celular || p.telefone}</span>
                  <Combobox.ItemIndicator className="shrink-0">
                    <CheckIcon className="size-4" />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
            {achados.length > LIMITE && (
              <p className="shrink-0 border-t px-3 py-2 text-xs text-muted-foreground">
                Mostrando {LIMITE} de {achados.length}. Digite para encontrar os demais.
              </p>
            )}
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}
