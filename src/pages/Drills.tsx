import { drillById, modules } from '../course'
import { useProgress } from '../progress'
import { Text } from '../components/Code'

export function Drills() {
  const { drills: solved } = useProgress()
  return (
    <div className="wrap page">
      <h1>Drills</h1>
      <p className="lead">
        Each drill is a broken server in a simulated terminal. Find the cause, repair it, and see how somebody with experience would do it. Nothing can happen to a real machine.
      </p>
      {modules
        .filter((m) => m.drills.length)
        .map((m) => (
          <section key={m.id} className="drill-group">
            <h2>{m.title}</h2>
            <ul>
              {m.drills.map((id) => {
                const d = drillById.get(id)!
                return (
                  <li key={id} className={solved.includes(id) ? 'done' : undefined}>
                    <a href={`#drill-${id}`}>
                      <span className="drill-title">{d.title}</span>
                      <span className="drill-story">
                        <Text>{d.story[0]}</Text>
                      </span>
                      <span className="where">
                        {solved.includes(id) ? 'Solved' : `${d.level}, ${d.minutes} min`}
                      </span>
                    </a>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
    </div>
  )
}
