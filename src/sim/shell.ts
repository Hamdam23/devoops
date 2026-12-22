import { coreutils } from './coreutils'
import { docker } from './docker'
import { allowed, EXEC, find, normalize, read, write } from './fs'
import { kubectl } from './kubectl'
import { system } from './system'
import type { Command, EditRequest, Result, World } from './types'

export interface Chunk {
  text: string
  kind: 'out' | 'err'
}

export interface RunResult {
  chunks: Chunk[]
  code: number
  clear: boolean
  edit?: EditRequest
}

/** One word of a command line. Quoted parts are kept apart, because globs only work without quotes. */
type Part = { text: string; quote: '' | "'" | '"' }
type Token = { op: string } | { word: Part[] }

interface Simple {
  words: Part[][]
  redirects: { op: string; target?: Part[] }[]
}

const COMMANDS: Record<string, Command> = { ...coreutils, ...system, docker, kubectl }
const OPERATORS = ['2>&1', '&>', '2>>', '2>', '>>', '||', '&&', '|', ';', '>', '<', '&', '\n']

class ShellError extends Error {}

export class Shell {
  private code = 0

  constructor(public w: World) {}

  get commandNames(): string[] {
    return [...Object.keys(COMMANDS), 'cd', 'export', 'history', 'sudo', 'exit'].sort()
  }

  run(line: string): RunResult {
    const chunks: Chunk[] = []
    const result: RunResult = { chunks, code: 0, clear: false }
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) return { ...result, code: this.code }
    this.w.history.push(trimmed)
    this.w.clock = new Date(this.w.clock.getTime() + 4000)
    try {
      this.execute(tokenize(trimmed), result)
    } catch (e) {
      if (!(e instanceof ShellError)) throw e
      chunks.push({ text: `bash: ${e.message}\n`, kind: 'err' })
      this.code = 2
    }
    result.code = this.code
    return result
  }

  private execute(tokens: Token[], result: RunResult) {
    let pipeline: Simple[] = [{ words: [], redirects: [] }]
    let connector = ';'
    const flush = (next: string) => {
      const empty = pipeline.length === 1 && !pipeline[0].words.length && !pipeline[0].redirects.length
      if (!empty) {
        const skip = (connector === '&&' && this.code !== 0) || (connector === '||' && this.code === 0)
        if (!skip) this.pipeline(pipeline, result)
      } else if (next !== '\n' && next !== '' && next !== ';') {
        throw new ShellError(`syntax error near unexpected token \`${next}'`)
      }
      connector = next
      pipeline = [{ words: [], redirects: [] }]
    }
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]
      const current = pipeline[pipeline.length - 1]
      if ('word' in t) current.words.push(t.word)
      else if (t.op === '|') {
        if (!current.words.length) throw new ShellError("syntax error near unexpected token `|'")
        pipeline.push({ words: [], redirects: [] })
      } else if (['&&', '||', ';', '\n', '&'].includes(t.op)) flush(t.op)
      else if (t.op === '2>&1') current.redirects.push({ op: t.op })
      else {
        const target = tokens[++i]
        if (!target || !('word' in target)) throw new ShellError("syntax error near unexpected token `newline'")
        current.redirects.push({ op: t.op, target: target.word })
      }
    }
    flush('')
  }

  private pipeline(commands: Simple[], result: RunResult) {
    let stdin = ''
    commands.forEach((cmd, i) => {
      const last = i === commands.length - 1
      const words = cmd.words.flatMap((word) => this.expand(word))
      const toFile = cmd.redirects.some((r) => ['>', '>>', '&>'].includes(r.op))
      for (const r of cmd.redirects) {
        if (r.op !== '<') continue
        const source = this.expand(r.target!)[0]
        const got = read(this.w, source, this.w.user)
        if ('error' in got) throw new ShellError(`${source}: ${got.error}`)
        stdin = got.text
      }
      const r = this.simple(words, stdin, last && !toFile)
      let out = r.out ?? ''
      let err = r.err ?? ''
      // Redirects take effect from left to right, as in a real shell.
      let errTo: 'terminal' | 'out' | 'file' = 'terminal'
      let outToFile = false
      for (const red of cmd.redirects) {
        if (red.op === '<') continue
        if (red.op === '2>&1') {
          if (outToFile) {
            const path = this.expand(cmd.redirects.find((x) => x.op === '>' || x.op === '>>')!.target!)[0]
            if (path !== '/dev/null') this.save(path, err, true)
            err = ''
          } else errTo = 'out'
          continue
        }
        const path = this.expand(red.target!)[0]
        const append = red.op.endsWith('>>')
        if (red.op.startsWith('2')) {
          this.save(path, err, append)
          err = ''
          errTo = 'file'
        } else {
          this.save(path, red.op === '&>' ? out + err : out, append)
          if (red.op === '&>') err = ''
          out = ''
          outToFile = true
        }
      }
      if (errTo === 'out') {
        out += err
        err = ''
      }
      if (err) result.chunks.push({ text: err, kind: 'err' })
      if (last && out) result.chunks.push({ text: out, kind: 'out' })
      stdin = out
      this.code = r.code ?? 0
      if (r.clear) {
        result.clear = true
        result.chunks.length = 0
      }
      if (r.edit) result.edit = r.edit
    })
  }

  private save(path: string, text: string, append: boolean) {
    if (path === '/dev/null') return
    const error = write(this.w, path, this.w.user, text, append)
    if (error) throw new ShellError(`${path}: ${error}`)
  }

  private simple(words: string[], stdin: string, tty: boolean, user = this.w.user): Result {
    const assign: Record<string, string> = {}
    while (words.length && /^[A-Za-z_]\w*=/.test(words[0])) {
      const [name, ...rest] = words.shift()!.split('=')
      assign[name] = rest.join('=')
    }
    if (!words.length) {
      Object.assign(this.w.env, assign)
      return {}
    }
    const before = this.w.env
    if (Object.keys(assign).length) this.w.env = { ...before, ...assign }
    try {
      return this.dispatch(words[0], words.slice(1), stdin, tty, user)
    } finally {
      this.w.env = before
    }
  }

  private dispatch(name: string, args: string[], stdin: string, tty: boolean, user: string): Result {
    const w = this.w
    switch (name) {
      case 'sudo': {
        const rest = [...args]
        let as = 'root'
        while (rest[0]?.startsWith('-')) {
          const flag = rest.shift()!
          if (flag === '-u') as = rest.shift() ?? 'root'
          else if (flag === '-i' || flag === '-s') return { err: 'The simulator has no root shell. Put sudo in front of each command.\n', code: 1 }
        }
        if (!rest.length) return { err: 'usage: sudo [-u user] command\n', code: 1 }
        if (!w.groups[as]) return { err: `sudo: unknown user ${as}\n`, code: 1 }
        if (rest[0] === 'cd') return { err: 'sudo: cd: command not found\n(cd is part of the shell, so sudo cannot run it. Use sudo ls PATH.)\n', code: 1 }
        return this.simple(rest, stdin, tty, as)
      }
      case 'cd': {
        const target = args[0] ?? '~'
        const path = target === '-' ? (w.env.OLDPWD ?? w.cwd) : target
        const hit = find(w, path, user)
        if ('error' in hit) return { err: `bash: cd: ${target}: ${hit.error}\n`, code: 1 }
        if (hit.node.type !== 'dir') return { err: `bash: cd: ${target}: Not a directory\n`, code: 1 }
        if (!allowed(w, hit.node, user, EXEC)) return { err: `bash: cd: ${target}: Permission denied\n`, code: 1 }
        w.env.OLDPWD = w.cwd
        w.cwd = hit.abs
        return {}
      }
      case 'export':
        for (const a of args) {
          const i = a.indexOf('=')
          if (i > 0) w.env[a.slice(0, i)] = a.slice(i + 1)
        }
        return {}
      case 'history':
        return { out: w.history.map((h, i) => `${String(i + 1).padStart(5)}  ${h}\n`).join('') }
      case 'exit':
      case 'logout':
        return { out: 'You stay here until the server works again. (Use the links above to leave the drill.)\n' }
      case 'for':
      case 'while':
      case 'until':
      case 'if':
        throw new ShellError(`the simulator does not run "${name}" blocks. Type the commands one by one.`)
    }
    if (name.includes('/')) {
      const hit = find(w, name, user)
      if ('error' in hit) return { err: `bash: ${name}: ${hit.error}\n`, code: 127 }
      if (hit.node.type === 'dir') return { err: `bash: ${name}: Is a directory\n`, code: 126 }
      if (!allowed(w, hit.node, user, EXEC)) return { err: `bash: ${name}: Permission denied\n`, code: 126 }
      const base = hit.abs.split('/').pop()!
      if (COMMANDS[base]) return this.dispatch(base, args, stdin, tty, user)
      return { err: `The simulator does not run scripts. Read it with: cat ${name}\n`, code: 1 }
    }
    const command = COMMANDS[name]
    if (!command || (name === 'docker' && !w.docker) || (name === 'kubectl' && !w.k8s)) {
      return { err: `bash: ${name}: command not found\n`, code: 127 }
    }
    return command({
      args,
      stdin,
      tty,
      w,
      user,
      run: (words, input, as) => this.simple([...words], input, false, as ?? user),
    })
  }

  /** Variables, command substitution, then file name patterns. */
  private expand(parts: Part[]): string[] {
    let glob = false
    // Fields of the word. An unquoted variable with spaces splits into several.
    const fields: { text: string; pattern: string }[] = [{ text: '', pattern: '' }]
    const add = (text: string, literal: boolean) => {
      const f = fields[fields.length - 1]
      f.text += text
      f.pattern += literal ? text.replace(/[*?[\]\\]/g, '\\$&') : text
    }
    parts.forEach((part, i) => {
      if (part.quote === "'") return add(part.text, true)
      let text = part.text
      if (i === 0 && !part.quote && (text === '~' || text.startsWith('~/'))) text = this.w.home + text.slice(1)
      const value = this.substitute(text)
      if (part.quote) return add(value, true)
      if (/[*?[]/.test(text)) glob = true
      if (value === text) return add(value, false)
      value.split(/\s+/).forEach((piece, n) => {
        if (n > 0) fields.push({ text: '', pattern: '' })
        add(piece, false)
      })
    })
    const quoted = parts.some((p) => p.quote)
    return fields.filter((f) => f.text !== '' || quoted).flatMap((f) => (glob ? this.glob(f.pattern, f.text) : [f.text]))
  }

  private substitute(text: string): string {
    let out = ''
    for (let i = 0; i < text.length; i++) {
      // Inside double quotes a backslash only escapes these four characters.
      if (text[i] === '\\' && '$`"\\'.includes(text[i + 1] ?? ' ')) {
        out += text[++i]
        continue
      }
      if (text[i] !== '$') {
        out += text[i]
        continue
      }
      if (text[i + 1] === '(') {
        const end = closing(text, i + 1)
        const inner: RunResult = { chunks: [], code: 0, clear: false }
        this.execute(tokenize(text.slice(i + 2, end)), inner)
        out += inner.chunks
          .filter((c) => c.kind === 'out')
          .map((c) => c.text)
          .join('')
          .replace(/\n+$/, '')
        i = end
        continue
      }
      const m = /^\$(?:\{(\w+)(?::-([^}]*))?\}|(\w+)|(\?))/.exec(text.slice(i))
      if (!m) {
        out += '$'
        continue
      }
      if (m[4]) out += this.code
      else out += this.w.env[m[1] ?? m[3]] ?? m[2] ?? ''
      i += m[0].length - 1
    }
    return out
  }

  private glob(pattern: string, original: string): string[] {
    const absolute = pattern.startsWith('/')
    const segments = pattern.split('/').filter(Boolean)
    let paths = [absolute ? '' : '.']
    for (const seg of segments) {
      const re = new RegExp(
        `^${seg.replace(/\\(.)|[.+^${}()|]|\*|\?/g, (m, esc) => (esc ? `\\${esc}` : m === '*' ? '.*' : m === '?' ? '.' : `\\${m}`))}$`,
      )
      const next: string[] = []
      for (const p of paths) {
        const hit = find(this.w, p === '' ? '/' : p, this.w.user)
        if ('error' in hit || hit.node.type !== 'dir' || !allowed(this.w, hit.node, this.w.user, 4)) continue
        for (const name of Object.keys(hit.node.children).sort()) {
          if (re.test(name) && (!name.startsWith('.') || seg.startsWith('.'))) next.push(`${p}/${name}`)
        }
      }
      paths = next
    }
    const cleaned = paths.map((p) => p.replace(/^\.\//, ''))
    return cleaned.length ? cleaned : [original]
  }

  /** Completions for the last word of the line. */
  complete(line: string): { line: string; options: string[] } {
    const m = /(\S*)$/.exec(line)!
    const word = m[1]
    const head = line.slice(0, line.length - word.length)
    const first = /^(\s*|.*[|;&]\s*|(.*\s)?sudo\s+)$/.test(head)
    let options: string[]
    let prefix = ''
    if (first && !word.includes('/')) {
      options = this.commandNames.filter((c) => c.startsWith(word))
    } else {
      const slash = word.lastIndexOf('/')
      prefix = word.slice(0, slash + 1)
      const start = word.slice(slash + 1)
      const hit = find(this.w, prefix || '.', this.w.user)
      if ('error' in hit || hit.node.type !== 'dir' || !allowed(this.w, hit.node, this.w.user, 4)) return { line, options: [] }
      const children = hit.node.children
      options = Object.keys(children)
        .filter((n) => n.startsWith(start) && (start.startsWith('.') || !n.startsWith('.')))
        .map((n) => (children[n].type === 'dir' ? `${n}/` : n))
    }
    if (!options.length) return { line, options: [] }
    let common = options[0]
    for (const o of options) while (!o.startsWith(common)) common = common.slice(0, -1)
    const done = options.length === 1 && !common.endsWith('/') ? `${common} ` : common
    return { line: head + prefix + done, options: options.length > 1 ? options : [] }
  }

  get prompt(): string {
    const { w } = this
    const cwd = w.cwd === w.home ? '~' : w.cwd.startsWith(`${w.home}/`) ? `~${w.cwd.slice(w.home.length)}` : w.cwd
    return `${w.user}@${w.host}:${cwd}$`
  }

  path(p: string) {
    return normalize(this.w, p)
  }
}

function closing(text: string, open: number): number {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')' && --depth === 0) return i
  }
  throw new ShellError('unexpected EOF while looking for matching `)\'')
}

export function tokenize(line: string): Token[] {
  const tokens: Token[] = []
  let word: Part[] | null = null
  const push = (text: string, quote: Part['quote']) => {
    word ??= []
    const last = word[word.length - 1]
    if (last && last.quote === quote && quote === '') last.text += text
    else word.push({ text, quote })
  }
  const end = () => {
    if (word) tokens.push({ word })
    word = null
  }
  for (let i = 0; i < line.length; ) {
    const c = line[i]
    if (c === '\\' && line[i + 1] === '\n') {
      i += 2
    } else if (c === '\\') {
      push(line[i + 1] ?? '', "'")
      i += 2
    } else if (c === "'") {
      const close = line.indexOf("'", i + 1)
      if (close < 0) throw new ShellError("unexpected EOF while looking for matching `''")
      push(line.slice(i + 1, close), "'")
      i = close + 1
    } else if (c === '"') {
      let j = i + 1
      while (j < line.length && line[j] !== '"') j += line[j] === '\\' ? 2 : line.startsWith('$(', j) ? closing(line, j + 1) - j + 1 : 1
      if (j >= line.length) throw new ShellError('unexpected EOF while looking for matching `"\'')
      push(line.slice(i + 1, j), '"')
      i = j + 1
    } else if (c === '$' && line[i + 1] === '(') {
      const close = closing(line, i + 1)
      push(line.slice(i, close + 1), '')
      i = close + 1
    } else if (c === ' ' || c === '\t') {
      end()
      i++
    } else if (c === '#' && !word) {
      break
    } else {
      const op = OPERATORS.find((o) => line.startsWith(o, i) && !(o.startsWith('2') && word))
      if (op) {
        end()
        tokens.push({ op })
        i += op.length
      } else {
        push(c, '')
        i++
      }
    }
  }
  end()
  return tokens
}
