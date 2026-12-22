import { useEffect, useMemo, useRef, useState } from 'react'
import { drillById, lessonById, modules, type ModuleMeta } from '../course'

const STEP = 46
const GAP = 1.45
const LABEL = 30
const SIDING = 40
const SIDE = 26

export interface Stop {
  id: string
  x: number
  y: number
}

export interface Layout {
  height: number
  stations: Stop[]
  drills: Stop[]
  labels: { id: string; text: string; x: number; y: number }[]
  /** The main line, one piece per station, so that the finished part can have its own colour. */
  track: string[]
  sidings: { module: string; d: string }[]
}

/** Width of a row in steps between stations. Modules have a slightly bigger gap between them. */
const units = (row: ModuleMeta[]) => row.reduce((n, m) => n + m.lessons.length - 1, 0) + (row.length - 1) * GAP

/** Splits the modules into three or more rows, so that the widest row is as short as possible. */
export function rows(all: ModuleMeta[], width: number): ModuleMeta[][] {
  const max = Math.max((width - 2 * SIDE) / STEP, ...all.map((m) => m.lessons.length - 1))
  for (let count = Math.min(3, all.length); count < all.length; count++) {
    let best: { widest: number; rows: ModuleMeta[][] } | undefined
    const split = (from: number, left: number, done: ModuleMeta[][], widest: number) => {
      if (left === 1) {
        const w = Math.max(widest, units(all.slice(from)))
        if (w <= max && (!best || w < best.widest)) best = { widest: w, rows: [...done, all.slice(from)] }
        return
      }
      for (let to = from + 1; to <= all.length - left + 1; to++) {
        const w = Math.max(widest, units(all.slice(from, to)))
        if (w > max || (best && w >= best.widest)) break
        split(to, left - 1, [...done, all.slice(from, to)], w)
      }
    }
    split(0, count, [], 0)
    if (best) return best.rows
  }
  return all.map((m) => [m])
}

export function layout(all: ModuleMeta[], width: number): Layout {
  const out: Layout = { height: 0, stations: [], drills: [], labels: [], track: [], sidings: [] }
  const split = rows(all, width)
  let y = LABEL + 14
  split.forEach((row, r) => {
    const forward = r % 2 === 0
    const inner = width - 2 * SIDE
    const step = Math.min(inner / Math.max(1, units(row)), STEP * 1.6)
    const at = (u: number) => (forward ? SIDE + u * step : width - SIDE - u * step)
    const siding = row.some((m) => m.drills.length)
    let u = 0
    row.forEach((m, i) => {
      if (i) u += GAP
      const xs = m.lessons.map((_, k) => at(u + k))
      m.lessons.forEach((l, k) => {
        const p = { id: l.id, x: xs[k], y }
        const before = out.stations.at(-1)
        if (!before) out.track.push('')
        else if (before.y === y) out.track.push(`M${before.x} ${y}H${p.x}`)
        else {
          // The turn at the end of a row: out to the side, down, and back in.
          const edge = forward ? 6 : width - 6
          const c = Math.min(16, (y - before.y) / 2)
          const sign = forward ? -1 : 1
          out.track.push(`M${before.x} ${before.y}H${edge - sign * c}q${sign * c} 0 ${sign * c} ${c}V${y - c}q0 ${c} ${-sign * c} ${c}H${p.x}`)
        }
        out.stations.push(p)
      })
      out.labels.push({ id: m.id, text: m.title, x: Math.min(...xs) - 9, y: y - 22 })
      if (m.drills.length) {
        const stops = xs.slice(-m.drills.length)
        const dir = forward ? 1 : -1
        m.drills.forEach((d, k) => out.drills.push({ id: d, x: stops[k], y: y + SIDING }))
        const from = stops[0] - dir * step * 0.72
        out.sidings.push({ module: m.id, d: `M${from} ${y}c${dir * step * 0.4} 0 ${dir * step * 0.2} ${SIDING} ${dir * step * 0.72} ${SIDING}H${stops.at(-1)}` })
      }
      u += m.lessons.length - 1
    })
    out.height = y + (siding ? SIDING : r === 0 || r === split.length - 1 ? 26 : 0) + 18
    y = out.height + LABEL + 10
  })
  return out
}

interface Props {
  done: ReadonlySet<string>
  solved: ReadonlySet<string>
  here: string
}

/** The course as a transit map. The module list below it has the same links for keyboards and screen readers. */
export function CourseMap({ done, solved, here }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [pointed, setPointed] = useState<{ kind: 'lesson' | 'drill'; id: string }>()
  useEffect(() => {
    const el = box.current!
    const observer = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const map = useMemo(() => (width ? layout(modules, width) : undefined), [width])
  const point = (kind: 'lesson' | 'drill', id: string) => ({ onPointerEnter: () => setPointed({ kind, id }), onPointerLeave: () => setPointed(undefined) })
  const drill = pointed?.kind === 'drill' ? drillById.get(pointed.id) : undefined
  const lesson = lessonById.get(pointed?.kind === 'lesson' ? pointed.id : here)!
  const last = map?.stations.at(-1) ?? { x: 0, y: 0 }
  const lastDone = map ? map.stations.findLastIndex((s) => done.has(s.id)) : -1

  return (
    <figure className="map">
      <div ref={box} className="map-box" style={map ? undefined : { minHeight: 420 }}>
        {map && (
          <svg width={width} height={map.height} viewBox={`0 0 ${width} ${map.height}`} aria-hidden="true">
            {map.sidings.map((s) => (
              <path key={s.module} className="siding" d={s.d} />
            ))}
            <path className="track" d={map.track.join('')} />
            <path className="track ridden" d={map.track.slice(0, lastDone + 1).join('')} />
            {map.labels.map((l) => (
              <text key={l.id} className="map-label" x={l.x} y={l.y}>
                {l.text}
              </text>
            ))}
            <text className="map-end" x={map.stations[0].x - 9} y={map.stations[0].y + 30}>
              your laptop
            </text>
            <text className="map-end" x={last.x + (last.x > width / 2 ? 9 : -9)} y={last.y + 30} textAnchor={last.x > width / 2 ? 'end' : 'start'}>
              live service
            </text>
            {map.drills.map((d) => (
              <a key={d.id} href={`#drill-${d.id}`} tabIndex={-1} className={`stop drill${solved.has(d.id) ? ' done' : ''}`} {...point('drill', d.id)}>
                <rect className="hit" x={d.x - 22} y={d.y - 20} width="44" height="40" />
                <rect className="mark" x={d.x - 6.5} y={d.y - 6.5} width="13" height="13" rx="2" transform={`rotate(45 ${d.x} ${d.y})`} />
              </a>
            ))}
            {map.stations.map((s) => (
              <a key={s.id} href={`#${s.id}`} tabIndex={-1} className={`stop${done.has(s.id) ? ' done' : ''}${s.id === here ? ' here' : ''}`} {...point('lesson', s.id)}>
                <rect className="hit" x={s.x - 22} y={s.y - 22} width="44" height="42" />
                {s.id === here && <circle className="halo" cx={s.x} cy={s.y} r="15" />}
                <circle className="mark" cx={s.x} cy={s.y} r="8" />
              </a>
            ))}
          </svg>
        )}
      </div>
      <figcaption>
        {drill ? (
          <>
            <strong className="is-drill">Drill: {drill.title}</strong> {drill.story[0]}
          </>
        ) : (
          <>
            <strong>{pointed ? lesson.title : `${here === modules[0].lessons[0].id ? 'First stop' : 'Next stop'}: ${lesson.title}`}</strong> {lesson.summary}
          </>
        )}
      </figcaption>
    </figure>
  )
}
