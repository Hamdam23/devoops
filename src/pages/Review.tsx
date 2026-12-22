import { useState } from 'react'
import { ArrowIcon } from '../components/Icons'
import { QuizQuestion } from '../components/Quiz'
import { lessonById, loadLesson } from '../course'
import { actions, dueCards, useProgress, type Progress } from '../progress'
import { plural, useAsync } from '../util'

/** Questions of lessons that no longer exist must not block the review. */
const valid = (card: string) => {
  const [lesson, n] = card.split('/')
  return Number(n) < (lessonById.get(lesson)?.questions ?? 0)
}

export function Review() {
  const progress = useProgress()
  // The list is fixed at the start, so that it does not change while the learner answers.
  const [queue] = useState(() => dueCards(progress).filter(valid).slice(0, 20))
  const [at, setAt] = useState(0)
  const [answered, setAnswered] = useState(false)
  const [right, setRight] = useState(0)
  const card = queue[at]
  return (
    <div className="wrap page narrow">
      <h1>Review</h1>
      {!queue.length ? (
        <Nothing progress={progress} />
      ) : card ? (
        <>
          <p className="lead">
            Question {at + 1} of {queue.length}
          </p>
          <Card
            key={card}
            card={card}
            round={progress.cards[card]?.step ?? 0}
            onAnswer={(ok) => {
              actions.answer(card, ok)
              setAnswered(true)
              if (ok) setRight((n) => n + 1)
            }}
          />
          {answered && (
            <button
              type="button"
              className="button"
              onClick={() => {
                setAt(at + 1)
                setAnswered(false)
              }}
            >
              {at + 1 < queue.length ? 'Next question' : 'Finish'} <ArrowIcon />
            </button>
          )}
        </>
      ) : (
        <>
          <p className="lead">
            Done. {right} of {queue.length} correct.
          </p>
          <p>Correct answers come back later each time: after 3, 7, 16 and 35 days. Wrong ones come back tomorrow.</p>
          <a className="button" href="#">
            Back to the course <ArrowIcon />
          </a>
        </>
      )}
    </div>
  )
}

function Card({ card, round, onAnswer }: { card: string; round: number; onAnswer: (ok: boolean) => void }) {
  const [id, n] = card.split('/')
  // The step changes with the answer, but the order of the options must not change then.
  const [fixed] = useState(round + 1)
  const { value: lesson, failed, retry } = useAsync(() => loadLesson(id), id)
  if (failed) {
    return (
      <p role="alert">
        The question could not be loaded. <button type="button" className="link" onClick={retry}>Try again</button>
      </p>
    )
  }
  if (!lesson) return <div style={{ minHeight: 320 }} />
  return (
    <>
      <QuizQuestion id={card} question={lesson.quiz[Number(n)]} round={fixed} onAnswer={onAnswer} />
      <p className="from">
        From the lesson <a href={`#${id}`}>{lessonById.get(id)!.title}</a>
      </p>
    </>
  )
}

function Nothing({ progress }: { progress: Progress }) {
  const cards = Object.entries(progress.cards).filter(([id]) => valid(id))
  if (!cards.length) {
    return (
      <>
        <p className="lead">Answer the questions at the end of a lesson, and they come back here just before you would forget them.</p>
        <a className="button" href={`#${progress.last && lessonById.has(progress.last) ? progress.last : 'what-devops-is'}`}>
          Go to {progress.last && lessonById.has(progress.last) ? 'your lesson' : 'the first lesson'} <ArrowIcon />
        </a>
      </>
    )
  }
  const next = new Date(Math.min(...cards.map(([, c]) => c.due)))
  return (
    <>
      <p className="lead">Nothing to review today.</p>
      <p>
        You have {plural(cards.length, 'question')} in your review. The next one comes back on {next.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}.
      </p>
      <a className="button" href="#">
        Back to the course <ArrowIcon />
      </a>
    </>
  )
}
