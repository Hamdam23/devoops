import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowIcon, CheckIcon } from '../components/Icons'
import { QuizQuestion } from '../components/Quiz'
import { drillById, lessonById, lessons, loadLesson, moduleById, type Lesson } from '../course'
import { actions, useProgress } from '../progress'
import { copyText, useAsync } from '../util'

export function LessonPage({ id }: { id: string }) {
  const meta = lessonById.get(id)!
  const module = moduleById.get(meta.module)!
  const index = lessons.indexOf(meta)
  const previous = lessons[index - 1]
  const next = lessons[index + 1]
  const progress = useProgress()
  const done = useMemo(() => new Set(progress.lessons), [progress.lessons])
  const { value: lesson, failed, retry } = useAsync(() => loadLesson(id), id)
  useEffect(() => {
    if (!lesson) return
    actions.open(id)
    if (next) loadLesson(next.id).catch(() => {})
  }, [id, lesson, next])

  const isDone = done.has(id)
  return (
    <div className="lesson wrap">
      <aside className="line-nav" aria-label="Lessons in this module">
        <details open={window.matchMedia('(min-width: 960px)').matches || undefined}>
          <summary>
            <span className="module-name">{module.title}</span>
            <span className="where">
              Lesson {module.lessons.indexOf(meta) + 1} of {module.lessons.length}
            </span>
          </summary>
          <ol>
            {module.lessons.map((l) => (
              <li key={l.id} className={done.has(l.id) ? 'done' : undefined}>
                <a href={`#${l.id}`} aria-current={l.id === id ? 'page' : undefined}>
                  <span className="dot">{done.has(l.id) && <CheckIcon size={11} />}</span>
                  {l.title}
                </a>
              </li>
            ))}
            {module.drills.map((d) => (
              <li key={d} className={`is-drill${progress.drills.includes(d) ? ' done' : ''}`}>
                <a href={`#drill-${d}`}>
                  <span className="dot" />
                  Drill: {drillById.get(d)!.title}
                </a>
              </li>
            ))}
          </ol>
        </details>
      </aside>
      <div className="lesson-main">
        <h1>{meta.title}</h1>
        <p className="lead">{meta.summary}</p>
        <p className="time">{meta.minutes} minutes</p>
        {failed && (
          <p role="alert">
            The lesson could not be loaded. Check your connection. <button type="button" className="link" onClick={retry}>Try again</button>
          </p>
        )}
        {lesson && (
          <>
            {lesson.toc.length > 3 && <Contents lesson={lesson} />}
            <Article html={lesson.html} />
            <section className="quiz">
              <h2>Check yourself</h2>
              <p>These questions come back in your <a href="#review">review</a> after some days, so that you remember them.</p>
              {lesson.quiz.map((q, i) => (
                <QuizQuestion key={`${id}/${i}`} id={`${id}/${i}`} question={q} onAnswer={(ok) => actions.answer(`${id}/${i}`, ok)} />
              ))}
            </section>
            <div className="finish">
              {next ? (
                <a className="button" href={`#${next.id}`} onClick={() => actions.finishLesson(id)}>
                  {isDone ? 'Next lesson' : 'Done, next lesson'}: {next.title} <ArrowIcon />
                </a>
              ) : (
                <a className="button" href="#" onClick={() => actions.finishLesson(id)}>
                  Finish the course <ArrowIcon />
                </a>
              )}
              <p>
                {previous && <a href={`#${previous.id}`}>Back to {previous.title}</a>}
                {isDone && (
                  <button type="button" className="link" onClick={() => actions.reopenLesson(id)}>
                    Mark as not done
                  </button>
                )}
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function Contents({ lesson }: { lesson: Lesson }) {
  return (
    <details className="contents">
      <summary>In this lesson</summary>
      <ul>
        {lesson.toc.map((t) => (
          <li key={t.id}>
            {/* The address of the page is used for the route, so these are buttons and not links. */}
            <button
              type="button"
              className="link"
              onClick={() => {
                const h = document.getElementById(`s-${t.id}`)
                h?.setAttribute('tabindex', '-1')
                h?.focus({ preventScroll: true })
                h?.scrollIntoView({ block: 'start' })
              }}
              dangerouslySetInnerHTML={{ __html: t.text }}
            />
          </li>
        ))}
      </ul>
    </details>
  )
}

function Article({ html }: { html: string }) {
  const [status, setStatus] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const inner = useMemo(() => ({ __html: html }), [html])
  const onClick = async (e: React.MouseEvent) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button.copy')
    if (!button) return
    const ok = await copyText(button.parentElement!.querySelector('pre')!.textContent ?? '')
    button.textContent = ok ? 'Copied' : 'Not copied'
    setStatus(ok ? 'Copied' : 'Not copied')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      button.textContent = 'Copy'
      setStatus('')
    }, 1600)
  }
  return (
    <>
      {/* biome-ignore lint: the click comes from real buttons inside the text */}
      <article className="prose" onClick={onClick} dangerouslySetInnerHTML={inner} />
      <span className="sr" role="status">{status}</span>
    </>
  )
}
