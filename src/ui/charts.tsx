// Small SVG charts that scale to their container. Every chart also carries a
// text summary for screen readers.
import { useState } from 'react'
import { cx, type Tone } from './index'

const fillFor: Record<Tone, string> = {
  done: 'fill-done',
  workout: 'fill-workout',
  remind: 'fill-remind',
  miss: 'fill-miss',
  rest: 'fill-rest',
  text: 'fill-text',
}
const strokeFor: Record<Tone, string> = {
  done: 'stroke-done',
  workout: 'stroke-workout',
  remind: 'stroke-remind',
  miss: 'stroke-miss',
  rest: 'stroke-rest',
  text: 'stroke-text',
}

export interface Point {
  label: string
  value: number
  tone?: Tone
}

// Bars with an optional goal line. Tap or hover a bar to see its value.
export function BarChart({ data, height = 160, tone = 'done', format = (v) => String(Math.round(v)), goal, max, label }: { data: Point[]; height?: number; tone?: Tone; format?: (v: number) => string; goal?: number; max?: number; label: string }) {
  const [active, setActive] = useState<number | null>(null)
  const W = 100
  const top = Math.max(max ?? 0, goal ?? 0, ...data.map((d) => d.value), 1)
  const gap = data.length > 16 ? 0.8 : 2.2
  const bw = (W - gap * (data.length - 1)) / Math.max(1, data.length)
  const shown = active ?? data.length - 1
  return (
    <figure className="w-full">
      <figcaption className="sr-only">
        {label}: {data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}
      </figcaption>
      <div className="mb-2 flex items-baseline justify-between text-xs text-muted">
        <span>{data[shown]?.label}</span>
        <span className="font-medium tabular-nums text-text">{data[shown] ? format(data[shown].value) : ''}</span>
      </div>
      <svg viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" className="w-full" style={{ height }} aria-hidden>
        {goal != null && <line x1={0} x2={W} y1={100 - (goal / top) * 100} y2={100 - (goal / top) * 100} className="stroke-remind" strokeWidth={0.6} strokeDasharray="1.5 1.5" vectorEffect="non-scaling-stroke" />}
        {data.map((d, i) => {
          const h = Math.max(d.value > 0 ? 1.5 : 0.6, (d.value / top) * 100)
          return (
            <rect
              key={i}
              x={i * (bw + gap)}
              y={100 - h}
              width={bw}
              height={h}
              rx={Math.min(1.2, bw / 2)}
              className={cx(fillFor[d.tone ?? tone], 'cursor-pointer transition-opacity', active != null && active !== i ? 'opacity-40' : d.value > 0 ? 'opacity-90' : 'opacity-30')}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onClick={() => setActive(active === i ? null : i)}
            />
          )
        })}
      </svg>
      <div className="mt-1.5 flex justify-between text-[10.5px] text-faint">
        <span>{data[0]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </figure>
  )
}

// A line with a soft area underneath.
export function LineChart({ data, height = 160, tone = 'workout', format = (v) => String(Math.round(v)), min, max, label }: { data: Point[]; height?: number; tone?: Tone; format?: (v: number) => string; min?: number; max?: number; label: string }) {
  const [active, setActive] = useState<number | null>(null)
  if (!data.length) return null
  const lo = min ?? Math.min(...data.map((d) => d.value))
  const hi = max ?? Math.max(...data.map((d) => d.value))
  const span = hi - lo || 1
  const W = 100
  const x = (i: number) => (data.length === 1 ? W / 2 : (i / (data.length - 1)) * W)
  const y = (v: number) => 92 - ((v - lo) / span) * 84
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.value)}`).join(' ')
  const area = `${line} L${x(data.length - 1)},100 L${x(0)},100 Z`
  const shown = active ?? data.length - 1
  return (
    <figure className="w-full">
      <figcaption className="sr-only">
        {label}: {data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}
      </figcaption>
      <div className="mb-2 flex items-baseline justify-between text-xs text-muted">
        <span>{data[shown].label}</span>
        <span className="font-medium tabular-nums text-text">{format(data[shown].value)}</span>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" className="w-full" style={{ height }} aria-hidden>
          <path d={area} className={fillFor[tone]} opacity={0.12} />
          <path d={line} fill="none" className={strokeFor[tone]} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          {data.map((_, i) => (
            <rect key={i} x={x(i) - W / data.length / 2} y={0} width={W / data.length} height={100} fill="transparent" onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} onClick={() => setActive(active === i ? null : i)} />
          ))}
        </svg>
        <span
          className={cx('pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface', tone === 'done' ? 'bg-done' : tone === 'remind' ? 'bg-remind' : 'bg-workout')}
          style={{ left: `${x(shown)}%`, top: `${(y(data[shown].value) / 100) * height}px` }}
        />
      </div>
      <div className="mt-1.5 flex justify-between text-[10.5px] text-faint">
        <span>{data[0].label}</span>
        <span>{data[data.length - 1].label}</span>
      </div>
    </figure>
  )
}

// A strip of squares, one per day, e.g. a habit's last 12 weeks.
export function Heatmap({ cells, columns = 7, label }: { cells: { date: string; state: 'done' | 'missed' | 'off' | 'future' | 'partial' }[]; columns?: number; label: string }) {
  const done = cells.filter((c) => c.state === 'done').length
  return (
    <figure>
      <figcaption className="sr-only">
        {label}: {done} of {cells.filter((c) => c.state !== 'off' && c.state !== 'future').length} scheduled days done
      </figcaption>
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }} aria-hidden>
        {cells.map((c) => (
          <div
            key={c.date}
            title={c.date}
            className={cx(
              'aspect-square rounded-[4px]',
              c.state === 'done' && 'bg-done',
              c.state === 'partial' && 'bg-remind/80',
              c.state === 'missed' && 'bg-miss/35',
              c.state === 'off' && 'bg-line/50',
              c.state === 'future' && 'border border-dashed border-line',
            )}
          />
        ))}
      </div>
    </figure>
  )
}
