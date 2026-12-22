import { useCallback, useEffect, useRef, useState } from 'react'
import { Text } from '../components/Code'
import { ArrowIcon, CheckIcon } from '../components/Icons'
import { Terminal, type TerminalHandle } from '../components/Terminal'
import { drillById, drills, modules } from '../course'
import { actions } from '../progress'
import { Shell } from '../sim/shell'
import { plural } from '../util'

const order = modules.flatMap((m) => m.drills)

export function DrillPage({ id }: { id: string }) {
  const [attempt, setAttempt] = useState(0)
  return <Attempt key={`${id}/${attempt}`} id={id} onRestart={() => setAttempt((n) => n + 1)} />
}

function Attempt({ id, onRestart }: { id: string; onRestart: () => void }) {
  const drill = drillById.get(id)!
  const [shell] = useState(() => new Shell(drill.setup()))
  const [met, setMet] = useState<boolean[]>(() => drill.goals.map(() => false))
  const [hints, setHints] = useState(0)
  const [solution, setSolution] = useState(false)
  const terminal = useRef<TerminalHandle>(null)
  const solved = met.every(Boolean)
  const [commands, setCommands] = useState(0)

  // A goal stays reached, also if a later command changes the server again.
  const check = useCallback(() => setMet((old) => drill.goals.map((g, i) => old[i] || g.done(shell.w))), [drill, shell])

  useEffect(() => {
    if (!solved) return
    actions.solveDrill(id)
    setCommands(shell.w.history.length)
  }, [solved, id, shell])

  const next = order[order.indexOf(id) + 1]
  const nextDrill = drills.find((d) => d.id === next)
  return (
    <div className="wrap drill">
      <div className="drill-text">
        <p className="crumb">
          <a href="#drills">Drills</a>
        </p>
        <h1>{drill.title}</h1>
        {drill.story.map((s) => (
          <p key={s}>
            <Text>{s}</Text>
          </p>
        ))}
        <h2>Goals</h2>
        <ul className="goals">
          {drill.goals.map((g, i) => (
            <li key={g.text} className={met[i] ? 'done' : undefined}>
              <span className="dot">{met[i] && <CheckIcon size={12} />}</span>
              <span>
                {g.text}
                {met[i] && <span className="sr"> (reached)</span>}
              </span>
            </li>
          ))}
        </ul>
        <span className="sr" role="status">
          {met.some(Boolean) ? `${met.filter(Boolean).length} of ${met.length} goals reached` : ''}
        </span>
      </div>
      <div className="drill-terminal">
        <Terminal shell={shell} onChange={check} ref={terminal} />
        <p className="terminal-help">
          <span className="fine">Tab completes, the arrow keys show older commands, Esc leaves the terminal.</span>
          <button type="button" className="link" onClick={onRestart}>
            Start again
          </button>
        </p>
      </div>
      <div className="drill-help">
        {solved && (
          <section className="debrief" role="status">
            <h2>Solved with {plural(commands, 'command')}</h2>
            {drill.debrief.map((s) => (
              <p key={s}>
                <Text>{s}</Text>
              </p>
            ))}
            <a className="button" href={nextDrill ? `#drill-${next}` : '#drills'}>
              {nextDrill ? `Next drill: ${nextDrill.title}` : 'All drills'} <ArrowIcon />
            </a>
          </section>
        )}
        <section>
          <h2>Hints</h2>
          <ol className="hints" aria-live="polite">
            {drill.hints.slice(0, hints).map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ol>
          {hints < drill.hints.length ? (
            <button type="button" className="button quiet" onClick={() => setHints((n) => n + 1)}>
              {hints ? 'Show another hint' : 'Show a hint'}
            </button>
          ) : (
            !solution && (
              <button type="button" className="button quiet" onClick={() => setSolution(true)}>
                Show the solution
              </button>
            )
          )}
          {solved && !solution && hints < drill.hints.length && (
            <button type="button" className="button quiet" onClick={() => setSolution(true)}>
              Compare with the solution
            </button>
          )}
        </section>
        {solution && (
          <section>
            <h2>Solution</h2>
            <p>Select a command to put it into the terminal. Then press Enter.</p>
            <ol className="solution">
              {drill.solution.map((s, i) => (
                <li key={i}>
                  <button type="button" onClick={() => terminal.current?.type(s.cmd)}>
                    <code>{s.cmd}</code>
                  </button>
                  <span>{s.why}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  )
}
