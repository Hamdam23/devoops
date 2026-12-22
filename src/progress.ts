import { useSyncExternalStore } from 'react'

const KEY = 'devoops-progress'
const DAY = 24 * 60 * 60 * 1000
/** Days until a question comes back. Each correct answer moves it one step to the right. */
export const INTERVALS = [1, 3, 7, 16, 35]

export interface Card {
  step: number
  due: number
}

export interface Progress {
  /** Finished lessons */
  lessons: string[]
  /** Solved drills */
  drills: string[]
  /** Quiz questions that come back in the review, by "<lesson>/<number>" */
  cards: Record<string, Card>
  /** The lesson that was opened last */
  last?: string
}

const EMPTY: Progress = { lessons: [], drills: [], cards: {} }

const strings = (x: unknown): string[] => (Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === 'string'))] : [])

/** Accepts anything and returns valid progress. The data may come from an old version or from a text field. */
export function clean(x: unknown): Progress {
  if (typeof x !== 'object' || x === null) return EMPTY
  const o = x as Record<string, unknown>
  const cards: Progress['cards'] = {}
  for (const [k, v] of Object.entries((o.cards as object | undefined) ?? {})) {
    const c = v as Partial<Card> | null
    if (typeof c?.step === 'number' && typeof c.due === 'number') cards[k] = { step: Math.max(0, Math.min(INTERVALS.length - 1, Math.trunc(c.step))), due: c.due }
  }
  return { lessons: strings(o.lessons), drills: strings(o.drills), cards, last: typeof o.last === 'string' ? o.last : undefined }
}

function load(): Progress {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return EMPTY
  }
}

let state = load()
const listeners = new Set<() => void>()

function set(next: Progress) {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Private windows can forbid storage. The progress then lives until the tab is closed.
  }
  for (const l of listeners) l()
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    state = load()
    for (const l of listeners) l()
  })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useProgress = () => useSyncExternalStore(subscribe, () => state)

/** Where a question goes after an answer. A wrong answer sends it back to the start. */
export function nextCard(card: Card | undefined, correct: boolean, now: number): Card {
  const step = !correct ? 0 : card ? Math.min(card.step + 1, INTERVALS.length - 1) : 1
  return { step, due: now + INTERVALS[step] * DAY }
}

export const dueCards = (p: Progress, now = Date.now()) =>
  Object.entries(p.cards)
    .filter(([, c]) => c.due <= now)
    .sort((a, b) => a[1].due - b[1].due)
    .map(([id]) => id)

export const actions = {
  open: (id: string) => state.last !== id && set({ ...state, last: id }),
  finishLesson: (id: string) => !state.lessons.includes(id) && set({ ...state, lessons: [...state.lessons, id] }),
  reopenLesson: (id: string) => set({ ...state, lessons: state.lessons.filter((l) => l !== id) }),
  solveDrill: (id: string) => !state.drills.includes(id) && set({ ...state, drills: [...state.drills, id] }),
  answer: (card: string, correct: boolean) => set({ ...state, cards: { ...state.cards, [card]: nextCard(state.cards[card], correct, Date.now()) } }),
  replace: (p: Progress) => set(p),
}

export const exportProgress = (p: Progress) => btoa(JSON.stringify(p))

export function importProgress(text: string): Progress | undefined {
  try {
    const x = JSON.parse(atob(text.trim()))
    return typeof x === 'object' && x !== null && Array.isArray(x.lessons) ? clean(x) : undefined
  } catch {
    return undefined
  }
}
