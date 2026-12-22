import { describe, expect, it } from 'vitest'
import { layout, rows } from '../src/components/Map'
import { search } from '../src/components/Search'
import { modules } from '../src/course'
import { clean, exportProgress, importProgress, INTERVALS, nextCard } from '../src/progress'
import { parseRoute } from '../src/router'
import { shuffled } from '../src/util'

describe('map', () => {
  it.each([280, 320, 360, 480, 680, 900, 1150])('fits into %i pixels', (width) => {
    const map = layout(modules, width)
    expect(rows(modules, width).flat()).toEqual(modules)
    expect(map.stations).toHaveLength(48)
    expect(map.drills).toHaveLength(10)
    for (const s of [...map.stations, ...map.drills]) {
      expect(s.x).toBeGreaterThan(8)
      expect(s.x).toBeLessThan(width - 8)
      expect(s.y).toBeLessThan(map.height)
    }
    // Neighbours must not touch, or they cannot be tapped.
    for (const [i, s] of map.stations.entries()) {
      const before = map.stations[i - 1]
      if (before?.y === s.y) expect(Math.abs(s.x - before.x)).toBeGreaterThan(32)
    }
  })
})

describe('progress', () => {
  const now = Date.UTC(2026, 11, 20)
  const days = (due: number) => (due - now) / 86400000

  it('moves a question further away after each correct answer', () => {
    let card = nextCard(undefined, true, now)
    const seen = [days(card.due)]
    for (let i = 0; i < 4; i++) {
      card = nextCard(card, true, now)
      seen.push(days(card.due))
    }
    expect(seen).toEqual([3, 7, 16, 35, 35])
  })

  it('brings a question back tomorrow after a wrong answer', () => {
    expect(nextCard({ step: 3, due: now }, false, now)).toEqual({ step: 0, due: now + INTERVALS[0] * 86400000 })
  })

  it('survives copy and paste', () => {
    const p = { lessons: ['net-dns'], drills: ['disk-full'], cards: { 'net-dns/0': { step: 2, due: now } }, last: 'net-tls' }
    expect(importProgress(exportProgress(p))).toEqual(p)
  })

  it.each(['', 'hello', btoa('{}'), btoa('null'), btoa('[1]')])('refuses %j', (text) => {
    expect(importProgress(text)).toBeUndefined()
  })

  it('repairs broken data', () => {
    expect(clean({ lessons: ['a', 'a', 5], drills: 'x', cards: { a: null, b: { step: 99, due: 1 } } })).toEqual({ lessons: ['a'], drills: [], cards: { b: { step: 4, due: 1 } }, last: undefined })
  })
})

describe('router', () => {
  it.each([
    ['', { page: 'home' }],
    ['#', { page: 'home' }],
    ['#net-dns', { page: 'lesson', id: 'net-dns' }],
    ['#drill-disk-full', { page: 'drill', id: 'disk-full' }],
    ['#drills', { page: 'drills' }],
    ['#nothing-here', { page: 'missing' }],
  ])('%s', (hash, route) => expect(parseRoute(hash)).toEqual(route))
})

describe('search', () => {
  const entries = [
    { id: 'a', title: 'DNS', module: 'Networking', text: 'How a name becomes an address.' },
    { id: 'b', title: 'Compose', module: 'Docker', text: 'Containers find each other through DNS and a network.' },
  ]
  it('puts titles before text', () => expect(search(entries, 'dns').map((h) => h.href)).toEqual(['#a', '#b']))
  it('needs all words', () => expect(search(entries, 'dns network').map((h) => h.href)).toEqual(['#b']))
  it('finds drills', () => expect(search([], '502').map((h) => h.href)).toEqual(['#drill-bad-gateway']))
})

describe('quiz options', () => {
  it('are shuffled in the same way each time, and the first is not always the right one', () => {
    expect(shuffled(4, 'net-dns/0/0')).toEqual(shuffled(4, 'net-dns/0/0'))
    const first = Array.from({ length: 400 }, (_, i) => shuffled(4, `lesson/${i}/0`).indexOf(0))
    for (const position of [0, 1, 2, 3]) expect(first.filter((x) => x === position).length).toBeGreaterThan(60)
  })
})
