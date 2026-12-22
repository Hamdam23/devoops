import { useState } from 'react'
import { commands, glossary } from '../data/reference'
import { lessonById } from '../course'
import { copyText } from '../util'

export function Reference() {
  const [query, setQuery] = useState('')
  const [copied, setCopied] = useState('')
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const fits = (...texts: string[]) => {
    const all = texts.join(' ').toLowerCase()
    return words.every((w) => all.includes(w))
  }
  const groups = commands.map((g) => ({ ...g, commands: g.commands.filter(([c, m]) => fits(c, m, g.title)) })).filter((g) => g.commands.length)
  const terms = glossary.filter(([t, m]) => fits(t, m))
  return (
    <div className="wrap page">
      <h1>Reference</h1>
      <p className="lead">The commands and words of this course, for the day when you need them.</p>
      <input className="filter" type="search" aria-label="Filter commands and words" placeholder="Filter: port, rollback, disk" value={query} onChange={(e) => setQuery(e.target.value)} />
      {!groups.length && !terms.length && <p role="status">Nothing fits “{query}”.</p>}
      {groups.length > 0 && <h2>Commands</h2>}
      <div className="cheats">
        {groups.map((g) => (
          <section key={g.title}>
            <h3>
              <a href={`#${g.lesson}`}>{g.title}</a>
            </h3>
            <dl>
              {g.commands.map(([command, meaning]) => (
                <div key={command}>
                  <dt>
                    <button
                      type="button"
                      onClick={async () => {
                        if (await copyText(command)) setCopied(command)
                      }}
                    >
                      <code>{command}</code>
                      <span className="sr"> Copy</span>
                    </button>
                  </dt>
                  <dd>{copied === command ? <span role="status">Copied</span> : meaning}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      {terms.length > 0 && <h2>Words</h2>}
      <dl className="glossary">
        {terms.map(([term, meaning, lesson]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>
              {meaning} <a href={`#${lesson}`}>{lessonById.get(lesson)?.title}</a>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
