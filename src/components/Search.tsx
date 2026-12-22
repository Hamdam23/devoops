import { useEffect, useMemo, useRef, useState } from 'react'
import type { SearchEntry } from '../../plugins/content'
import { drills } from '../course'
import { useAsync } from '../util'

interface Hit {
  href: string
  title: string
  where: string
  snippet: string
  score: number
}

export function search(entries: SearchEntry[], query: string): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const all = [
    ...entries.map((e) => ({ href: `#${e.id}`, title: e.title, where: e.module, text: e.text })),
    ...drills.map((d) => ({ href: `#drill-${d.id}`, title: d.title, where: 'Drill', text: d.story.join(' ') })),
  ]
  return all
    .flatMap((e) => {
      const title = e.title.toLowerCase()
      const text = e.text.toLowerCase()
      if (!words.every((w) => title.includes(w) || text.includes(w))) return []
      const score = words.reduce((n, w) => n + (title.includes(w) ? 20 : 0) + Math.min(10, text.split(w).length - 1), 0)
      const at = Math.max(0, text.indexOf(words.find((w) => text.includes(w)) ?? ''))
      const from = at < 40 ? 0 : e.text.indexOf(' ', at - 40) + 1
      return [{ href: e.href, title: e.title, where: e.where, snippet: `${from ? '… ' : ''}${e.text.slice(from, from + 130).replace(/\s\S*$/, '')} …`, score }]
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
}

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const { value: entries, failed, retry } = useAsync(() => import('virtual:search').then((m) => m.default), 'search')
  const hits = useMemo(() => (entries ? search(entries, query) : []), [entries, query])
  useEffect(() => {
    const d = dialog.current!
    if (!d.open) d.showModal()
  }, [])
  const links = () => [...dialog.current!.querySelectorAll<HTMLAnchorElement>('.hits a')]
  const move = (step: number) => {
    const all = links()
    const i = all.indexOf(document.activeElement as HTMLAnchorElement)
    if (i + step < 0) dialog.current!.querySelector('input')!.focus()
    else all[Math.min(all.length - 1, i + step)]?.focus()
  }
  return (
    <dialog
      ref={dialog}
      className="search"
      aria-label="Search"
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          // Without this, the first Escape only empties the search field.
          e.preventDefault()
          return dialog.current?.close()
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        move(e.key === 'ArrowDown' ? 1 : -1)
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          links()[0]?.click()
        }}
      >
        <input type="search" aria-label="Search lessons and drills" placeholder="Try: timeout, rollback, chmod" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
        <button type="button" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </form>
      <div className="hits" role="status">
        {failed && (
          <p>
            The search could not be loaded. <button type="button" className="link" onClick={retry}>Try again</button>
          </p>
        )}
        {entries && query.trim() && !hits.length && <p>Nothing found for “{query}”. Try one word, or look in the <a href="#reference" onClick={() => dialog.current?.close()}>reference</a>.</p>}
        {hits.length > 0 && (
          <ul>
            {hits.map((h) => (
              <li key={h.href}>
                <a href={h.href} onClick={() => dialog.current?.close()}>
                  <strong>{h.title}</strong> <span className="where">{h.where}</span>
                  <span className="snippet">{h.snippet}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  )
}
