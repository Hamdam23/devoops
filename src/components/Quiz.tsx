import { useMemo, useState } from 'react'
import type { Question } from '../course'
import { shuffled } from '../util'
import { Text } from './Code'
import { CheckIcon, CrossIcon } from './Icons'

interface Props {
  id: string
  question: Question
  /** Changes the order of the options, so that the learner cannot remember positions. */
  round?: number
  onAnswer: (correct: boolean) => void
}

export function QuizQuestion({ id, question, round = 0, onAnswer }: Props) {
  const [picked, setPicked] = useState<number>()
  const order = useMemo(() => shuffled(question.options.length, `${id}/${round}`), [id, round, question])
  const answered = picked !== undefined
  return (
    <fieldset className="question">
      <legend>
        <Text>{question.q}</Text>
      </legend>
      <div className="options">
        {order.map((i) => {
          const state = !answered ? '' : i === 0 ? ' right' : i === picked ? ' wrong' : ' other'
          return (
            <button
              key={i}
              type="button"
              className={`option${state}`}
              aria-pressed={picked === i}
              aria-disabled={answered}
              onClick={() => {
                if (answered) return
                setPicked(i)
                onAnswer(i === 0)
              }}
            >
              <span className="option-mark">{answered && i === 0 ? <CheckIcon size={16} /> : answered && i === picked ? <CrossIcon size={16} /> : null}</span>
              <span>
                <Text>{question.options[i]}</Text>
              </span>
            </button>
          )
        })}
      </div>
      <div role="status">
        {answered && (
          <p className="why">
            <strong>{picked === 0 ? 'Correct.' : 'Not this one.'}</strong> <Text>{question.why}</Text>
          </p>
        )}
      </div>
    </fieldset>
  )
}
