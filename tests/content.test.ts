import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Highlighter } from 'shiki'
import { createLessonHighlighter, lessonFiles, loadCourse, render, splitFrontmatter, type Question } from '../plugins/content'
import { commands, glossary } from '../src/data/reference'
import { drills } from '../src/sim/drills'

const root = resolve(import.meta.dirname, '..')
const course = loadCourse(root)
const lessons = course.flatMap((m) => m.lessons)
const ids = new Set(lessons.map((l) => l.id))
const drillIds = new Set(drills.map((d) => d.id))
const pages = new Set(['drills', 'review', 'reference'])
const source = (l: { module: string; id: string }) => readFileSync(join(root, 'content', l.module, `${l.id}.md`), 'utf8')

let highlighter: Highlighter
beforeAll(async () => {
  highlighter = await createLessonHighlighter()
})

describe('course', () => {
  it('lists every lesson file exactly once', () => {
    const listed = lessons.map((l) => `${l.module}/${l.id}.md`)
    expect(new Set(listed).size).toBe(listed.length)
    expect(lessonFiles(root).sort()).toEqual([...listed].sort())
  })

  it('lists every drill exactly once', () => {
    expect(course.flatMap((m) => m.drills).sort()).toEqual([...drillIds].sort())
  })

  it('puts each drill into the module that it names', () => {
    for (const m of course) for (const d of m.drills) expect(drills.find((x) => x.id === d)!.module).toBe(m.id)
  })

  it('has no lesson with the address of another page', () => {
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9-]+$/)
      expect(pages.has(id) || id.startsWith('drill-')).toBe(false)
    }
  })
})

describe.each(lessons.map((l) => [l.id, l] as const))('%s', (id, lesson) => {
  const { data, body } = splitFrontmatter(source(lesson))

  it('has a title, a summary, a duration and a valid quiz', () => {
    expect(lesson.title.length).toBeGreaterThan(2)
    expect(lesson.summary.length).toBeGreaterThan(20)
    expect(lesson.minutes).toBeGreaterThan(4)
    const quiz = data.quiz as Question[]
    expect(quiz.length).toBeGreaterThanOrEqual(3)
    for (const q of quiz) {
      expect(typeof q.q).toBe('string')
      expect(typeof q.why).toBe('string')
      expect(q.options.length).toBeGreaterThanOrEqual(3)
      expect(q.options.every((o) => typeof o === 'string')).toBe(true)
      expect(new Set(q.options).size).toBe(q.options.length)
    }
  })

  it('has something to do', () => {
    expect(body).toMatch(/\n## (Try|Prove) it\n/)
  })

  it('has only links that lead somewhere', () => {
    for (const [, target] of body.matchAll(/\]\(#([^)]*)\)/g)) {
      expect(ids.has(target) || pages.has(target) || (target.startsWith('drill-') && drillIds.has(target.slice(6))), `${id} links to #${target}`).toBe(true)
    }
    for (const [, path] of body.matchAll(/`(labs\/[\w./-]+)`/g)) expect(existsSync(join(root, path)), `${id} names ${path}`).toBe(true)
  })

  it('renders', () => {
    const { html, toc } = render(id, source(lesson), root, highlighter)
    expect(html).not.toContain('undefined')
    expect(new Set(toc.map((t) => t.id)).size).toBe(toc.length)
  })
})

describe('reference', () => {
  it('links to existing lessons', () => {
    for (const g of commands) expect(ids.has(g.lesson), g.lesson).toBe(true)
    for (const [term, , lesson] of glossary) expect(ids.has(lesson), `${term}: ${lesson}`).toBe(true)
  })

  it('is sorted', () => {
    const terms = glossary.map(([t]) => t.toLowerCase())
    expect(terms).toEqual([...terms].sort())
  })
})
