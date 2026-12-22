import { useEffect, useState } from 'react'

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.append(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

/** Shuffles in the same way for the same seed, so that options do not jump around between renders. */
export function shuffled(length: number, seed: string): number[] {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  const out = Array.from({ length }, (_, i) => i)
  for (let i = length - 1; i > 0; i--) {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0
    const j = Math.floor((h / 2 ** 32) * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function useAsync<T>(load: () => Promise<T>, key: string): { value?: T; failed: boolean; retry: () => void } {
  const [state, setState] = useState<{ key: string; value?: T; failed: boolean }>({ key, failed: false })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    load().then(
      (value) => live && setState({ key, value, failed: false }),
      () => live && setState({ key, failed: true }),
    )
    return () => {
      live = false
    }
    // The key names what is loaded. The function itself is new on every render.
  }, [key, attempt])
  const current = state.key === key ? state : { value: undefined, failed: false }
  return { value: current.value, failed: current.failed, retry: () => setAttempt((n) => n + 1) }
}
