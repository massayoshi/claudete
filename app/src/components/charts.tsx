import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * Small dependency-free charts (SVG + a bit of HTML). They measure their own
 * width so text keeps its real size on phones, and use the theme colours.
 */

export const CHART_COLORS = [
  "var(--primary)",
  "var(--destructive)",
  "var(--warning)",
  "var(--success)",
  "var(--chart-5)",
  "#8e44ad",
  "#2980b9",
  "var(--chart-3)",
  "#d35400",
  "#16a085",
]

export const colorAt = (i: number) => CHART_COLORS[i % CHART_COLORS.length]

export type ChartSeries = { name: string; values: number[]; color?: string }
export type ChartDatum = { label: string; value: number; color?: string }

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 })
const plain = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 })
const defaultFormat = (n: number) => plain.format(n)

function useWidth<T extends HTMLElement>(fallback = 600): [React.RefObject<T | null>, number] {
  const ref = React.useRef<T | null>(null)
  const [w, setW] = React.useState(fallback)
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setW(Math.max(160, Math.floor(el.getBoundingClientRect().width)))
    update()
    if (typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

/** Rounds up to a "nice" axis maximum and returns the tick step. */
function niceScale(max: number, ticks = 4): { max: number; step: number } {
  if (max <= 0) return { max: ticks, step: 1 }
  const raw = max / ticks
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const n = raw / mag
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag
  return { max: step * ticks, step }
}

export function Legend({ items, className }: { items: { name: string; color: string }[]; className?: string }) {
  return (
    <div className={cn("mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {items.map((it) => (
        <span key={it.name} className="flex items-center gap-1">
          <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: it.color }} />
          {it.name}
        </span>
      ))}
    </div>
  )
}

function NoData({ height }: { height: number }) {
  return (
    <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height }}>
      Sem dados para o gráfico.
    </div>
  )
}

type AxisProps = {
  labels: string[]
  series: ChartSeries[]
  height?: number
  format?: (n: number) => string
  className?: string
  ariaLabel?: string
}

function axisLayout(labels: string[], maxValue: number, width: number, height: number) {
  const { max, step } = niceScale(maxValue)
  const tickLabels: number[] = []
  for (let v = 0; v <= max + step / 2; v += step) tickLabels.push(v)
  const left = Math.max(28, ...tickLabels.map((t) => compact.format(t).length * 6.2 + 8))
  const top = 8
  const bottom = 20
  const right = 6
  const plotW = Math.max(10, width - left - right)
  const plotH = Math.max(10, height - top - bottom)
  const y = (v: number) => top + plotH - (v / max) * plotH
  const longest = Math.max(1, ...labels.map((l) => l.length))
  const every = Math.max(1, Math.ceil(((longest * 6 + 8) * labels.length) / plotW))
  return { max, tickLabels, left, top, plotW, plotH, y, every }
}

function Grid({ ax, width }: { ax: ReturnType<typeof axisLayout>; width: number }) {
  return (
    <g>
      {ax.tickLabels.map((t) => (
        <g key={t}>
          <line x1={ax.left} x2={width - 6} y1={ax.y(t)} y2={ax.y(t)} style={{ stroke: "var(--border)" }} strokeDasharray={t === 0 ? undefined : "3 3"} />
          <text x={ax.left - 6} y={ax.y(t)} dy="0.32em" textAnchor="end" fontSize={10} style={{ fill: "var(--muted-foreground)" }}>
            {compact.format(t)}
          </text>
        </g>
      ))}
    </g>
  )
}

/** Vertical bars: one group per label, one bar per series (or stacked). */
export function BarChart({ labels, series, stacked = false, height = 200, format = defaultFormat, className, ariaLabel }: AxisProps & { stacked?: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const n = labels.length
  const maxValue = stacked
    ? Math.max(0, ...labels.map((_, i) => series.reduce((s, se) => s + (se.values[i] || 0), 0)))
    : Math.max(0, ...series.flatMap((s) => s.values))
  const ax = axisLayout(labels, maxValue, width, height)
  const colors = series.map((s, i) => s.color ?? colorAt(i))
  const groupW = n ? ax.plotW / n : 0
  const innerW = groupW * (n > 20 ? 0.9 : 0.72)
  const barW = stacked ? innerW : innerW / Math.max(1, series.length)

  return (
    <div ref={ref} className={cn("w-full min-w-0", className)}>
      {n === 0 || maxValue <= 0 ? (
        <NoData height={height} />
      ) : (
        <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel ?? "Gráfico de barras"}>
          <Grid ax={ax} width={width} />
          {labels.map((label, i) => {
            const gx = ax.left + i * groupW + (groupW - innerW) / 2
            let acc = 0
            return (
              <g key={i}>
                {series.map((s, si) => {
                  const v = s.values[i] || 0
                  if (v <= 0) return null
                  const x = stacked ? gx : gx + si * barW
                  const y0 = ax.y(acc + v)
                  const h = ax.y(acc) - y0
                  if (stacked) acc += v
                  return (
                    <rect key={si} x={x} y={y0} width={Math.max(1, barW - (stacked ? 0 : 1))} height={Math.max(0, h)} rx={1.5} style={{ fill: colors[si] }}>
                      <title>{`${label} — ${s.name}: ${format(v)}`}</title>
                    </rect>
                  )
                })}
                {i % ax.every === 0 && (
                  <text x={ax.left + i * groupW + groupW / 2} y={height - 6} textAnchor="middle" fontSize={10} style={{ fill: "var(--muted-foreground)" }}>
                    {label}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      )}
      {series.length > 1 && <Legend items={series.map((s, i) => ({ name: s.name, color: colors[i] }))} />}
    </div>
  )
}

/** Lines with dots, one per series. */
export function LineChart({ labels, series, height = 200, format = defaultFormat, className, ariaLabel }: AxisProps) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const n = labels.length
  const maxValue = Math.max(0, ...series.flatMap((s) => s.values))
  const ax = axisLayout(labels, maxValue, width, height)
  const colors = series.map((s, i) => s.color ?? colorAt(i))
  const step = n > 1 ? ax.plotW / (n - 1) : 0
  const x = (i: number) => (n > 1 ? ax.left + i * step : ax.left + ax.plotW / 2)

  return (
    <div ref={ref} className={cn("w-full min-w-0", className)}>
      {n === 0 || maxValue <= 0 ? (
        <NoData height={height} />
      ) : (
        <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel ?? "Gráfico de linhas"}>
          <Grid ax={ax} width={width} />
          {series.map((s, si) => (
            <g key={si}>
              <polyline
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                style={{ stroke: colors[si] }}
                points={s.values.map((v, i) => `${x(i)},${ax.y(v || 0)}`).join(" ")}
              />
              {s.values.map((v, i) => (
                <circle key={i} cx={x(i)} cy={ax.y(v || 0)} r={3} style={{ fill: colors[si] }}>
                  <title>{`${labels[i]} — ${s.name}: ${format(v || 0)}`}</title>
                </circle>
              ))}
            </g>
          ))}
          {labels.map((label, i) =>
            i % ax.every === 0 ? (
              <text key={i} x={x(i)} y={height - 6} textAnchor={n > 1 && i === n - 1 ? "end" : "middle"} fontSize={10} style={{ fill: "var(--muted-foreground)" }}>
                {label}
              </text>
            ) : null,
          )}
        </svg>
      )}
      {series.length > 1 && <Legend items={series.map((s, i) => ({ name: s.name, color: colors[i] }))} />}
    </div>
  )
}

/** Horizontal bars (HTML), good for rankings with long labels. */
export function HBarChart({
  data,
  format = defaultFormat,
  limit,
  className,
}: {
  data: ChartDatum[]
  format?: (n: number) => string
  limit?: number
  className?: string
}) {
  let list = [...data].filter((d) => d.value > 0).sort((a, b) => b.value - a.value)
  if (limit && list.length > limit) {
    const rest = list.slice(limit - 1).reduce((s, d) => s + d.value, 0)
    list = [...list.slice(0, limit - 1), { label: "Outros", value: rest, color: "var(--chart-3)" }]
  }
  const max = Math.max(0, ...list.map((d) => d.value))
  if (!list.length || max <= 0) return <NoData height={80} />
  return (
    <ul className={cn("flex flex-col gap-2", className)} role="img" aria-label="Gráfico de barras horizontais">
      {list.map((d, i) => (
        <li key={d.label + i} className="min-w-0">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 truncate" title={d.label}>{d.label}</span>
            <span className="shrink-0 font-semibold">{format(d.value)}</span>
          </div>
          <div className="mt-0.5 h-2 w-full overflow-hidden rounded-[2px] bg-muted">
            <div className="h-full rounded-[2px]" style={{ width: `${(d.value / max) * 100}%`, background: d.color ?? colorAt(i) }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Donut with legend; centre shows the total. */
export function DonutChart({
  data,
  format = defaultFormat,
  size = 150,
  centerLabel = "Total",
  className,
}: {
  data: ChartDatum[]
  format?: (n: number) => string
  size?: number
  centerLabel?: string
  className?: string
}) {
  const list = data.filter((d) => d.value > 0)
  const total = list.reduce((s, d) => s + d.value, 0)
  if (!list.length || total <= 0) return <NoData height={size} />
  const r = 42
  const c = 2 * Math.PI * r
  let offset = 0
  return (
    <div className={cn("flex flex-wrap items-center gap-4", className)}>
      <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Gráfico de rosca" className="shrink-0">
        <g transform="rotate(-90 50 50)">
          <circle cx={50} cy={50} r={r} fill="none" strokeWidth={14} style={{ stroke: "var(--muted)" }} />
          {list.map((d, i) => {
            const len = (d.value / total) * c
            const el = (
              <circle
                key={i}
                cx={50}
                cy={50}
                r={r}
                fill="none"
                strokeWidth={14}
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-offset}
                style={{ stroke: d.color ?? colorAt(i) }}
              >
                <title>{`${d.label}: ${format(d.value)} (${((d.value / total) * 100).toFixed(1).replace(".", ",")}%)`}</title>
              </circle>
            )
            offset += len
            return el
          })}
        </g>
        <text x={50} y={46} textAnchor="middle" fontSize={8} style={{ fill: "var(--muted-foreground)" }}>
          {centerLabel}
        </text>
        <text x={50} y={58} textAnchor="middle" fontSize={10} fontWeight="bold" style={{ fill: "var(--foreground)" }}>
          {compact.format(total)}
        </text>
      </svg>
      <ul className="flex min-w-[240px] flex-1 flex-col gap-1 text-sm">
        {list.map((d, i) => (
          <li key={d.label + i} className="flex min-w-0 items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: d.color ?? colorAt(i) }} />
            <span className="min-w-0 flex-1 truncate" title={d.label}>{d.label}</span>
            <span className="shrink-0 font-semibold">{format(d.value)}</span>
            <span className="w-11 shrink-0 text-right text-muted-foreground">{((d.value / total) * 100).toFixed(0)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
