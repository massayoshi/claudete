import * as React from "react"
import type { ItemFicha, StatusItemFicha } from "@/lib/db"
import { FACE_NOME, STATUS_FICHA, type Face } from "@/pages/paciente/util"

// FDI quadrants listed from the midline outwards.
const range = (q: number, n: number) => Array.from({ length: n }, (_, i) => `${q}${i + 1}`)
export const PERMANENTES = { q1: range(1, 8), q2: range(2, 8), q3: range(3, 8), q4: range(4, 8) }
export const DECIDUOS = { q5: range(5, 5), q6: range(6, 5), q7: range(7, 5), q8: range(8, 5) }
export const TODOS_DENTES = [
  ...PERMANENTES.q1, ...PERMANENTES.q2, ...PERMANENTES.q3, ...PERMANENTES.q4,
  ...DECIDUOS.q5, ...DECIDUOS.q6, ...DECIDUOS.q7, ...DECIDUOS.q8,
]
export function isDeciduo(dente: string) {
  return Number(dente[0]) >= 5
}

const S = 26 // crown box size
const STEP = 32 // horizontal step between teeth
const MID = 16 // gap at the midline
const ROOT = 9 // root height
const GROUP_H = ROOT + S + 14
const PAD = 8
const W = 16 * STEP + MID + PAD * 2
const I = S * 0.3 // inner (occlusal) square inset

const RANK: Record<StatusItemFicha, number> = { realizado: 1, planejado: 2, aprovado: 3 }
const pick = (a: StatusItemFicha | undefined, b: StatusItemFicha) => (!a || RANK[b] > RANK[a] ? b : a)

function isUpper(dente: string) {
  return [1, 2, 5, 6].includes(Number(dente[0]))
}

/** Which face is drawn at each position of the crown box (viewer's perspective, patient facing us). */
export function facesPorPosicao(dente: string): { top: Face; bottom: Face; left: Face; right: Face } {
  const q = Number(dente[0])
  const up = isUpper(dente)
  const ladoDireitoPaciente = [1, 4, 5, 8].includes(q) // drawn on the viewer's left
  return {
    top: up ? "V" : "L",
    bottom: up ? "L" : "V",
    left: ladoDireitoPaciente ? "D" : "M",
    right: ladoDireitoPaciente ? "M" : "D",
  }
}

type Estado = {
  faces: Partial<Record<Face, StatusItemFicha>>
  todo?: StatusItemFicha
  extracao?: StatusItemFicha
  itens: ItemFicha[]
}

function estadoPorDente(itens: ItemFicha[]): Map<string, Estado> {
  const m = new Map<string, Estado>()
  for (const it of itens) {
    if (!it.dente) continue
    const e = m.get(it.dente) ?? { faces: {}, itens: [] }
    e.itens.push(it)
    const faces = (it.faces ?? "").toUpperCase().split("").filter((f): f is Face => "VLMDO".includes(f))
    if (/extra[cç][aã]o|exodontia/i.test(it.descricao)) e.extracao = pick(e.extracao, it.status)
    else if (faces.length === 0) e.todo = pick(e.todo, it.status)
    for (const f of faces) e.faces[f] = pick(e.faces[f], it.status)
    m.set(it.dente, e)
  }
  return m
}

const OPACITY: Record<StatusItemFicha, number> = { planejado: 0.45, aprovado: 0.6, realizado: 0.85 }

export function Odontograma({
  itens,
  selecionado,
  onSelect,
  deciduos,
}: {
  itens: ItemFicha[]
  selecionado: string | null
  onSelect: (dente: string, face?: Face) => void
  deciduos: boolean
}) {
  const estados = React.useMemo(() => estadoPorDente(itens), [itens])

  // Row layout (y offsets).
  const rows: { y: number; esq: string[]; dir: string[] }[] = []
  let y = PAD
  rows.push({ y, esq: PERMANENTES.q1, dir: PERMANENTES.q2 })
  if (deciduos) {
    y += GROUP_H + 4
    rows.push({ y, esq: DECIDUOS.q5, dir: DECIDUOS.q6 })
  }
  y += GROUP_H + 14
  const sepY = y - 7
  if (deciduos) {
    rows.push({ y, esq: DECIDUOS.q8, dir: DECIDUOS.q7 })
    y += GROUP_H + 4
  }
  rows.push({ y, esq: PERMANENTES.q4, dir: PERMANENTES.q3 })
  const H = y + GROUP_H + PAD

  const xOf = (lado: "esq" | "dir", i: number) =>
    lado === "esq" ? W / 2 - MID / 2 - (i + 1) * STEP + (STEP - S) / 2 : W / 2 + MID / 2 + i * STEP + (STEP - S) / 2

  return (
    <div className="borda-rolagem overflow-x-auto">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mx-auto block w-full max-w-[960px] min-w-[460px] select-none"
        role="group"
        aria-label="Odontograma"
      >
        <line x1={W / 2} x2={W / 2} y1={4} y2={H - 4} stroke="#c9c9c9" strokeDasharray="3 3" />
        <line x1={PAD} x2={W - PAD} y1={sepY} y2={sepY} stroke="#c9c9c9" strokeDasharray="3 3" />
        {rows.map((r) =>
          (["esq", "dir"] as const).flatMap((lado) =>
            r[lado].map((d, i) => (
              <Dente
                key={d}
                dente={d}
                x={xOf(lado, i)}
                y={r.y}
                estado={estados.get(d)}
                selecionado={selecionado === d}
                onSelect={onSelect}
              />
            )),
          ),
        )}
      </svg>
    </div>
  )
}

function Dente({
  dente,
  x,
  y,
  estado,
  selecionado,
  onSelect,
}: {
  dente: string
  x: number
  y: number
  estado?: Estado
  selecionado: boolean
  onSelect: (dente: string, face?: Face) => void
}) {
  const up = isUpper(dente)
  const boxY = up ? ROOT : 0
  const rootY0 = up ? ROOT : S // where roots attach
  const rootY1 = up ? 0 : S + ROOT
  const pos = facesPorPosicao(dente)
  const molar = Number(dente[1]) >= 6 || (isDeciduo(dente) && Number(dente[1]) >= 4)

  const fillFor = (f: Face) => {
    const st = estado?.faces[f] ?? estado?.todo
    if (!st) return { fill: "#ffffff", fillOpacity: 1 }
    const op = estado?.faces[f] ? OPACITY[st] : OPACITY[st] * 0.5
    return { fill: STATUS_FICHA[st].color, fillOpacity: op }
  }
  const outline = estado?.todo ? STATUS_FICHA[estado.todo].color : selecionado ? "#21aaad" : "#8a8a8a"
  const outlineW = estado?.todo || selecionado ? 2 : 1

  const polys: { face: Face; points: string }[] = [
    { face: pos.top, points: `0,0 ${S},0 ${S - I},${I} ${I},${I}` },
    { face: pos.bottom, points: `0,${S} ${S},${S} ${S - I},${S - I} ${I},${S - I}` },
    { face: pos.left, points: `0,0 ${I},${I} ${I},${S - I} 0,${S}` },
    { face: pos.right, points: `${S},0 ${S},${S} ${S - I},${S - I} ${S - I},${I}` },
    { face: "O", points: `${I},${I} ${S - I},${I} ${S - I},${S - I} ${I},${S - I}` },
  ]

  const root = (cx: number, w: number) =>
    `M${cx - w / 2},${rootY0} L${cx},${rootY1} L${cx + w / 2},${rootY0} Z`
  const roots = molar ? [root(S * 0.3, 7), root(S * 0.7, 7)] : [root(S / 2, 9)]

  const resumo = estado?.itens.length
    ? estado.itens.map((it) => `• ${it.descricao}${it.faces ? ` (${it.faces})` : ""} — ${STATUS_FICHA[it.status].label}`).join("\n")
    : "Sem procedimentos"

  return (
    <g
      transform={`translate(${x},${y})`}
      className="cursor-pointer outline-none [&:focus-visible>rect.sel]:stroke-ring"
      role="button"
      tabIndex={0}
      aria-label={`Dente ${dente}`}
      aria-pressed={selecionado}
      onClick={() => onSelect(dente)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onSelect(dente)
        }
      }}
    >
      <title>{`Dente ${dente}\n${resumo}`}</title>
      <rect
        className="sel"
        x={-3}
        y={-3}
        width={S + 6}
        height={GROUP_H + 2}
        rx={4}
        fill={selecionado ? "#21aaad" : "transparent"}
        fillOpacity={selecionado ? 0.14 : 0}
        stroke={selecionado ? "#21aaad" : "transparent"}
      />
      {roots.map((d, i) => (
        <path key={i} d={d} fill="#f1efe9" stroke="#a8a8a8" strokeWidth={0.8} />
      ))}
      <g transform={`translate(0,${boxY})`}>
        {polys.map((p) => (
          <polygon
            key={p.face}
            points={p.points}
            {...fillFor(p.face)}
            stroke="#a0a0a0"
            strokeWidth={0.7}
            className="transition-opacity hover:opacity-70"
            onClick={(e) => {
              e.stopPropagation()
              onSelect(dente, p.face)
            }}
          >
            <title>{`Dente ${dente} — ${FACE_NOME[p.face]} (${p.face})`}</title>
          </polygon>
        ))}
        <rect x={0} y={0} width={S} height={S} fill="none" stroke={outline} strokeWidth={outlineW} pointerEvents="none" />
        {estado?.extracao && (
          <g stroke={STATUS_FICHA[estado.extracao].color} strokeWidth={2.2} strokeLinecap="round" pointerEvents="none">
            <line x1={-2} y1={-2} x2={S + 2} y2={S + 2} />
            <line x1={S + 2} y1={-2} x2={-2} y2={S + 2} />
          </g>
        )}
      </g>
      <text
        x={S / 2}
        y={GROUP_H - 3}
        textAnchor="middle"
        fontSize={10}
        fontWeight={selecionado ? 700 : 400}
        fill={selecionado ? "#0d6e70" : "#555"}
      >
        {dente}
      </text>
    </g>
  )
}

export function LegendaOdontograma() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {(Object.keys(STATUS_FICHA) as StatusItemFicha[]).map((s) => (
        <span key={s} className="flex items-center gap-1">
          <span
            className="size-3 rounded-[2px] border"
            style={{ background: STATUS_FICHA[s].color, opacity: OPACITY[s] + 0.1, borderColor: STATUS_FICHA[s].color }}
          />
          {STATUS_FICHA[s].label}
        </span>
      ))}
      <span className="flex items-center gap-1">
        <span className="text-sm leading-none font-semibold text-destructive">×</span> Extração
      </span>
      <span>Contorno colorido = dente inteiro</span>
    </div>
  )
}
