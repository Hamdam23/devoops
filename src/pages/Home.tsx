import { useMemo, useState } from 'react'
import { CourseMap } from '../components/Map'
import { CheckIcon } from '../components/Icons'
import { drillById, drills, lessonById, lessons, modules } from '../course'
import { actions, exportProgress, importProgress, useProgress } from '../progress'
import { copyText, plural } from '../util'

const hours = Math.round(lessons.reduce((n, l) => n + l.minutes, 0) / 60)

export function Home() {
  const progress = useProgress()
  const done = useMemo(() => new Set(progress.lessons), [progress.lessons])
  const solved = useMemo(() => new Set(progress.drills), [progress.drills])
  const opened = progress.last && !done.has(progress.last) ? lessonById.get(progress.last) : undefined
  const next = opened ?? lessons.find((l) => !done.has(l.id)) ?? lessons[0]
  const finished = lessons.every((l) => done.has(l.id))
  const started = done.size > 0 || opened !== undefined
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <h1>DevOps for backend engineers, from scratch</h1>
          <p className="lead">
            You can write a service. Here you learn to run one. Take a Spring Boot app from your laptop to production in {lessons.length} lessons, and repair {drills.length} broken servers on the way.
          </p>
          <p className="start">
            <a className="button signal" href={`#${next.id}`}>
              {finished ? 'Read it again' : started ? 'Continue' : 'Start the first lesson'}
            </a>
            <span>
              {finished ? 'You finished the whole course.' : started ? `${done.size} of ${lessons.length} lessons done` : `About ${hours} hours of reading, plus the labs. No account needed.`}
            </span>
          </p>
          <CourseMap done={done} solved={solved} here={next.id} />
        </div>
      </section>
      <div className="wrap modules">
        <h2 className="sr">Modules</h2>
        {modules.map((m) => {
          const count = m.lessons.filter((l) => done.has(l.id)).length
          return (
            <section key={m.id} className="module" id={`m-${m.id}`}>
              <div className="module-head">
                <h3>{m.title}</h3>
                <p>{m.outcome}</p>
                {count > 0 && <p className="count">{count === m.lessons.length ? 'All lessons done' : `${count} of ${m.lessons.length} lessons done`}</p>}
              </div>
              <ul className="stops">
                {m.lessons.map((l) => (
                  <li key={l.id} className={done.has(l.id) ? 'done' : undefined}>
                    <a href={`#${l.id}`}>
                      <span className="dot">{done.has(l.id) && <CheckIcon size={12} />}</span>
                      <span className="stop-title">
                        {l.title}
                        {done.has(l.id) && <span className="sr"> (done)</span>}
                      </span>
                      <span className="min">{l.minutes} min</span>
                    </a>
                  </li>
                ))}
                {m.drills.map((id) => (
                  <li key={id} className={`is-drill${solved.has(id) ? ' done' : ''}`}>
                    <a href={`#drill-${id}`}>
                      <span className="dot" />
                      <span className="stop-title">
                        Drill: {drillById.get(id)!.title}
                        {solved.has(id) && <span className="sr"> (solved)</span>}
                      </span>
                      <span className="min">{solved.has(id) ? 'Solved' : `${drillById.get(id)!.minutes} min`}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
        <Backup />
      </div>
    </>
  )
}

function Backup() {
  const progress = useProgress()
  const [text, setText] = useState('')
  const [message, setMessage] = useState('')
  return (
    <section className="module backup">
      <div className="module-head">
        <h3>Your progress</h3>
        <p>It is stored only in this browser. To use another device, copy it here and paste it there.</p>
      </div>
      <div>
        <button
          type="button"
          className="button quiet"
          onClick={async () => setMessage((await copyText(exportProgress(progress))) ? 'Copied. Paste it on the other device.' : 'The browser did not allow copying.')}
        >
          Copy progress
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const p = importProgress(text)
            if (!p) return setMessage('This is not a copied progress. Copy it again on the other device.')
            actions.replace(p)
            setText('')
            setMessage(`Loaded: ${plural(p.lessons.length, 'lesson')} and ${plural(p.drills.length, 'drill')} done.`)
          }}
        >
          <label htmlFor="progress">Paste progress from another device. It replaces the progress here.</label>
          <div className="row">
            <input id="progress" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" spellCheck={false} />
            <button type="submit" className="button quiet" disabled={!text.trim()}>
              Load
            </button>
          </div>
        </form>
        <p role="status">{message}</p>
      </div>
    </section>
  )
}
