import { useEffect, useRef, useState } from 'react'
import { Header } from './components/Header'
import { SearchDialog } from './components/Search'
import { drillById, lessonById } from './course'
import { DrillPage } from './pages/DrillPage'
import { Drills } from './pages/Drills'
import { Home } from './pages/Home'
import { LessonPage } from './pages/LessonPage'
import { Reference } from './pages/Reference'
import { Review } from './pages/Review'
import { parseRoute, useHash, type Route } from './router'

const titleOf = (r: Route) => {
  switch (r.page) {
    case 'lesson':
      return lessonById.get(r.id)!.title
    case 'drill':
      return drillById.get(r.id)!.title
    case 'drills':
      return 'Drills'
    case 'review':
      return 'Review'
    case 'reference':
      return 'Reference'
    case 'missing':
      return 'Page not found'
    default:
      return ''
  }
}

export function App() {
  const hash = useHash()
  const route = parseRoute(hash)
  const [searching, setSearching] = useState(false)
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)

  useEffect(() => {
    const title = titleOf(parseRoute(hash))
    document.title = title ? `${title} | devoops` : 'devoops: learn DevOps'
    if (first.current) {
      first.current = false
      return
    }
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [hash])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, dialog')
      if ((e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) || (e.key === 'k' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault()
        setSearching(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <button type="button" className="skip" onClick={() => main.current?.focus()}>
        Skip to the content
      </button>
      <Header route={route} onSearch={() => setSearching(true)} />
      <main ref={main} tabIndex={-1}>
        {route.page === 'home' && <Home />}
        {route.page === 'lesson' && <LessonPage key={route.id} id={route.id} />}
        {route.page === 'drills' && <Drills />}
        {route.page === 'drill' && <DrillPage id={route.id} />}
        {route.page === 'review' && <Review />}
        {route.page === 'reference' && <Reference />}
        {route.page === 'missing' && (
          <div className="wrap page narrow">
            <h1>Page not found</h1>
            <p className="lead">There is no page at this address. Maybe the lesson got a new name.</p>
            <a className="button" href="#">
              To the course
            </a>
          </div>
        )}
      </main>
      {searching && <SearchDialog onClose={() => setSearching(false)} />}
    </>
  )
}
