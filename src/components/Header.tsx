import { dueQuestions } from '../course'
import { useProgress } from '../progress'
import type { Route } from '../router'
import { SearchIcon } from './Icons'

export function Header({ route, onSearch }: { route: Route; onSearch: () => void }) {
  const due = dueQuestions(useProgress()).length
  const link = (href: string, text: React.ReactNode, active: boolean) => (
    <a href={href} aria-current={active ? 'page' : undefined}>
      {text}
    </a>
  )
  return (
    <header className="bar">
      <a className="logo" href="#">
        <svg viewBox="4 5 26 22" width="30" height="26" aria-hidden="true">
          <path d="M6 22h9a5 5 0 0 0 5-5v-2a5 5 0 0 1 5-5h1" fill="none" stroke="var(--signal)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="8" cy="22" r="3.4" fill="var(--hero)" stroke="var(--signal)" strokeWidth="2.4" />
          <circle cx="25" cy="10" r="3.8" fill="var(--coral)" />
        </svg>
        devoops
      </a>
      <nav aria-label="Main">
        {link('#', 'Course', route.page === 'home' || route.page === 'lesson')}
        {link('#drills', 'Drills', route.page === 'drills' || route.page === 'drill')}
        {link(
          '#review',
          <>
            Review
            {due > 0 && (
              <span className="due">
                {due}
                <span className="sr"> questions due</span>
              </span>
            )}
          </>,
          route.page === 'review',
        )}
        {link('#reference', 'Reference', route.page === 'reference')}
      </nav>
      <button type="button" className="search-button" onClick={onSearch} aria-label="Search lessons" aria-keyshortcuts="/">
        <SearchIcon />
        <span className="search-word">Search</span>
      </button>
    </header>
  )
}
