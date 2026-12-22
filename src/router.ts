import { useSyncExternalStore } from 'react'
import { drillById, lessonById } from './course'

export type Route =
  | { page: 'home' }
  | { page: 'lesson'; id: string }
  | { page: 'drills' }
  | { page: 'drill'; id: string }
  | { page: 'review' }
  | { page: 'reference' }
  | { page: 'missing' }

export function parseRoute(hash: string): Route {
  const id = hash.replace(/^#/, '')
  if (!id) return { page: 'home' }
  if (id === 'drills' || id === 'review' || id === 'reference') return { page: id }
  if (id.startsWith('drill-') && drillById.has(id.slice(6))) return { page: 'drill', id: id.slice(6) }
  if (lessonById.has(id)) return { page: 'lesson', id }
  return { page: 'missing' }
}

const subscribe = (l: () => void) => {
  window.addEventListener('hashchange', l)
  return () => window.removeEventListener('hashchange', l)
}

export const useHash = () => useSyncExternalStore(subscribe, () => window.location.hash)
