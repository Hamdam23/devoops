import course from 'virtual:course'
import type { Lesson, LessonMeta, ModuleMeta } from '../plugins/content'
import { dueCards, type Progress } from './progress'
import { drills } from './sim/drills'

export type { Lesson, LessonMeta, ModuleMeta, Question } from '../plugins/content'

export const modules: ModuleMeta[] = course
export const lessons: LessonMeta[] = modules.flatMap((m) => m.lessons)
export const lessonById = new Map(lessons.map((l) => [l.id, l]))
export const moduleById = new Map(modules.map((m) => [m.id, m]))
export const drillById = new Map(drills.map((d) => [d.id, d]))
export { drills }

/** Questions of lessons that no longer exist must not block the review. */
export function isQuestion(card: string): boolean {
  const [lesson, n] = card.split('/')
  return Number(n) < (lessonById.get(lesson)?.questions ?? 0)
}

export const dueQuestions = (p: Progress) => dueCards(p).filter(isQuestion)

const files = import.meta.glob<{ default: Lesson }>('../content/*/*.md')
const cache = new Map<string, Promise<Lesson>>()

export function loadLesson(id: string): Promise<Lesson> {
  const meta = lessonById.get(id)
  const load = meta && files[`../content/${meta.module}/${id}.md`]
  if (!load) return Promise.reject(new Error(`There is no lesson "${id}"`))
  let lesson = cache.get(id)
  if (!lesson) {
    lesson = load().then((m) => m.default)
    // A failed download must not stay in the cache, so that the learner can try again.
    lesson.catch(() => cache.delete(id))
    cache.set(id, lesson)
  }
  return lesson
}
