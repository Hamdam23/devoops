import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Marked } from 'marked'
import { createHighlighter, type Highlighter, type ThemeRegistration } from 'shiki'
import type { Plugin } from 'vite'
import { parse } from 'yaml'

/** Where links to files in this repository lead. */
export const REPOSITORY = 'https://github.com/Hamdam23/devoops'

export interface Question {
  q: string
  /** The first option is the correct one. The app shuffles them. */
  options: string[]
  why: string
}

export interface LessonMeta {
  id: string
  module: string
  title: string
  minutes: number
  summary: string
  questions: number
}

export interface ModuleMeta {
  id: string
  title: string
  outcome: string
  lessons: LessonMeta[]
  drills: string[]
}

export interface Lesson {
  id: string
  html: string
  toc: { id: string; text: string }[]
  quiz: Question[]
}

export interface SearchEntry {
  id: string
  title: string
  module: string
  text: string
}

/** Colours for code. They match the dark green code blocks in styles.css. */
const theme: ThemeRegistration = {
  name: 'devoops',
  type: 'dark',
  colors: { 'editor.background': '#04302a', 'editor.foreground': '#dcebe5' },
  settings: [
    { settings: { foreground: '#dcebe5' } },
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#8db3a7' } },
    { scope: ['string', 'markup.inline.raw'], settings: { foreground: '#d9f0a8' } },
    { scope: ['keyword', 'storage', 'keyword.control'], settings: { foreground: '#ffb0a1' } },
    { scope: ['constant', 'variable.language', 'support.constant'], settings: { foreground: '#ffd08a' } },
    { scope: ['entity.name.function', 'support.function', 'entity.name.command'], settings: { foreground: '#9adcf7' } },
    { scope: ['entity.name.tag', 'support.type.property-name', 'variable.other.property', 'entity.name.type'], settings: { foreground: '#9adcf7' } },
  ],
}

const LANGUAGES = ['bash', 'yaml', 'java', 'dockerfile', 'nginx', 'hcl', 'json', 'ini', 'sql', 'xml']

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/<[^>]+>|&\w+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

export function splitFrontmatter(source: string): { data: Record<string, unknown>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source)
  if (!m) throw new Error('missing frontmatter')
  return { data: parse(m[1]), body: m[2] }
}

export function loadCourse(root: string): ModuleMeta[] {
  const course = parse(readFileSync(join(root, 'content/course.yaml'), 'utf8')) as {
    modules: { id: string; title: string; outcome: string; lessons: string[]; drills?: string[] }[]
  }
  return course.modules.map((m) => ({
    id: m.id,
    title: m.title,
    outcome: m.outcome,
    drills: m.drills ?? [],
    lessons: m.lessons.map((id) => {
      const { data } = splitFrontmatter(readFileSync(join(root, 'content', m.id, `${id}.md`), 'utf8'))
      return { id, module: m.id, title: String(data.title), minutes: Number(data.minutes), summary: String(data.summary), questions: (data.quiz as Question[]).length }
    }),
  }))
}

export function render(id: string, source: string, root: string, highlighter: Highlighter): Lesson {
  const { data, body } = splitFrontmatter(source)
  const toc: Lesson['toc'] = []
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens)
        const anchor = slug(text)
        if (depth === 2) toc.push({ id: anchor, text: text.replace(/<[^>]+>/g, '') })
        return `<h${depth} id="s-${anchor}">${text}</h${depth}>\n`
      },
      code({ text, lang }) {
        const language = LANGUAGES.includes(lang ?? '') ? lang! : 'text'
        const html = highlighter.codeToHtml(text, { lang: language, theme: 'devoops' })
        return `<div class="code">${html}${language === 'text' ? '' : '<button type="button" class="copy">Copy</button>'}</div>\n`
      },
      table(token) {
        const cell = (c: (typeof token.header)[number], tag: string) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`
        const head = token.header.map((c) => cell(c, 'th')).join('')
        const rows = token.rows.map((r) => `<tr>${r.map((c) => cell(c, 'td')).join('')}</tr>`).join('')
        return `<div class="table"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>\n`
      },
      codespan({ text }) {
        const code = `<code>${escapeHtml(text)}</code>`
        if (!/^labs\/[\w./-]+$/.test(text)) return code
        if (!existsSync(join(root, text))) throw new Error(`${id}: ${text} does not exist`)
        return `<a href="${REPOSITORY}/blob/main/${text}">${code}</a>`
      },
      blockquote({ tokens }) {
        return `<aside>${this.parser.parse(tokens)}</aside>\n`
      },
    },
  })
  return { id, html: marked.parse(body, { async: false }), toc, quiz: data.quiz as Question[] }
}

export const createLessonHighlighter = () => createHighlighter({ themes: [theme], langs: LANGUAGES })

const plain = (source: string) =>
  splitFrontmatter(source)
    .body.replace(/```\w*\n([\s\S]*?)```/g, '$1')
    .replace(/^\s*(-|\d+\.) /gm, '')
    .replace(/[#>*_`|]|\[|\]\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * Turns the Markdown files in content/ into modules at build time:
 *   virtual:course   all modules and lessons, without their text
 *   virtual:search   the text of all lessons, loaded when somebody searches
 *   content/x/y.md   one lesson as ready HTML
 */
export function content(): Plugin {
  const root = resolve(import.meta.dirname, '..')
  let highlighter: Promise<Highlighter> | undefined
  return {
    name: 'devoops-content',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'virtual:course' || id === 'virtual:search') return `\0${id}`
    },
    load(id) {
      if (id === '\0virtual:course') {
        const course = loadCourse(root)
        this.addWatchFile(join(root, 'content/course.yaml'))
        return `export default ${JSON.stringify(course)}`
      }
      if (id === '\0virtual:search') {
        const entries: SearchEntry[] = loadCourse(root).flatMap((m) =>
          m.lessons.map((l) => ({ id: l.id, title: l.title, module: m.title, text: `${l.summary} ${plain(readFileSync(join(root, 'content', m.id, `${l.id}.md`), 'utf8'))}` })),
        )
        return `export default ${JSON.stringify(entries)}`
      }
    },
    async transform(code, id) {
      if (!id.endsWith('.md') || !id.includes('/content/')) return
      highlighter ??= createLessonHighlighter()
      const name = id.split('/').pop()!.replace('.md', '')
      return { code: `export default ${JSON.stringify(render(name, code, root, await highlighter))}`, map: null }
    },
    handleHotUpdate({ file, server }) {
      if (!file.includes('/content/')) return
      const module = server.moduleGraph.getModuleById('\0virtual:course')
      if (module) server.moduleGraph.invalidateModule(module)
      server.ws.send({ type: 'full-reload' })
    },
  }
}

export const lessonFiles = (root: string) =>
  readdirSync(join(root, 'content'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.md'))
