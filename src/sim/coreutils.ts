import { allowed, find, human, modeString, normalize, parentOf, read, sizeOf, stamp, WRITE, write } from './fs'
import { lines, options, unlines } from './options'
import type { Command, Ctx, Node, Result } from './types'

/** Reads the files of a command, or its input when there are none. */
function inputs(c: Ctx, name: string, files: string[]): { items: { name: string; text: string }[]; err: string } {
  if (!files.length) return { items: [{ name: '-', text: c.stdin }], err: '' }
  const items: { name: string; text: string }[] = []
  let err = ''
  for (const f of files) {
    if (f === '-') {
      items.push({ name: f, text: c.stdin })
      continue
    }
    const got = read(c.w, f, c.user)
    if ('error' in got) err += `${name}: ${f}: ${got.error}\n`
    else items.push({ name: f, text: got.text })
  }
  return { items, err }
}

const cat: Command = (c) => {
  const { flags, rest } = options(c.args)
  const { items, err } = inputs(c, 'cat', rest)
  let out = items.map((i) => i.text).join('')
  if (flags.has('n')) out = unlines(lines(out).map((l, i) => `${String(i + 1).padStart(6)}\t${l}`))
  return { out, err, code: err ? 1 : 0 }
}

const less: Command = (c) => {
  if (!c.args.length && !c.stdin) return { err: 'Missing filename\n', code: 1 }
  return cat({ ...c, args: c.args.filter((a) => !a.startsWith('-')) })
}

function cut(fromEnd: boolean): Command {
  return (c) => {
    const name = fromEnd ? 'tail' : 'head'
    const args = c.args.map((a) => a.replace(/^-(\d+)$/, '-n$1'))
    const { flags, values, rest } = options(args, 'n c lines')
    const spec = values.n ?? values.lines ?? '10'
    const n = Math.abs(Number.parseInt(spec, 10))
    if (Number.isNaN(n)) return { err: `${name}: invalid number of lines: '${spec}'\n`, code: 1 }
    const { items, err } = inputs(c, name, rest)
    const out = items.map((item) => {
      const all = lines(item.text)
      let part: string[]
      if (fromEnd) part = spec.startsWith('+') ? all.slice(n - 1) : n ? all.slice(-n) : []
      else part = spec.startsWith('-') ? all.slice(0, -n || undefined) : all.slice(0, n)
      return (items.length > 1 ? `==> ${item.name} <==\n` : '') + unlines(part)
    })
    const follow = flags.has('f') || flags.has('F')
    return { out: out.join(items.length > 1 ? '\n' : ''), err: err + (follow ? '(No new lines arrive in the simulator, so -f stops here.)\n' : ''), code: err ? 1 : 0 }
  }
}

/** Basic regular expressions treat + ? { } ( ) | as normal characters unless there is a backslash. */
export function toRegex(pattern: string, extended: boolean, flags = ''): RegExp {
  let p = pattern
  if (!extended) p = p.replace(/\\([+?{}()|])|([+?{}()|])/g, (_, esc, raw) => (esc ? esc : `\\${raw}`))
  p = p.replace(/\[\[:(\w+):\]\]/g, (_, cls) => ({ digit: '[0-9]', space: '\\s', alpha: '[A-Za-z]', alnum: '[A-Za-z0-9]' })[cls as 'digit'] ?? '.')
  return new RegExp(p, flags)
}

const grep: Command = (c) => {
  const { flags, values, rest } = options(c.args, 'A B C e m')
  const pattern = values.e ?? rest.shift()
  if (pattern === undefined) return { err: 'usage: grep [-ivcnroEFlw] [-A n] [-B n] PATTERN [FILE...]\n', code: 2 }
  const source = flags.has('F') ? pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : pattern
  let re: RegExp
  try {
    re = toRegex(flags.has('w') ? `\\b(${source})\\b` : source, flags.has('E') || flags.has('F') || flags.has('w'), flags.has('i') ? 'gi' : 'g')
  } catch {
    return { err: `grep: invalid regular expression: ${pattern}\n`, code: 2 }
  }
  let err = ''
  let files: { name: string; text: string }[] = []
  if (flags.has('r') || flags.has('R')) {
    const walk = (path: string, node: Node) => {
      if (node.type === 'file') {
        const got = read(c.w, path, c.user)
        if ('error' in got) err += `grep: ${path}: ${got.error}\n`
        else files.push({ name: path, text: got.text })
      } else if (!allowed(c.w, node, c.user, 5)) err += `grep: ${path}: Permission denied\n`
      else for (const [n, child] of Object.entries(node.children)) walk(`${path.replace(/\/$/, '')}/${n}`, child)
    }
    for (const p of rest.length ? rest : ['.']) {
      const hit = find(c.w, p, c.user)
      if ('error' in hit) err += `grep: ${p}: ${hit.error}\n`
      else walk(p, hit.node)
    }
  } else {
    const got = inputs(c, 'grep', rest)
    files = got.items
    err = got.err.replace(/: Is a directory/g, ': Is a directory (use -r to search in it)')
  }
  const show = !flags.has('h') && (flags.has('H') || flags.has('r') || flags.has('R') || files.length > 1)
  const after = Number(values.A ?? values.C ?? 0)
  const before = Number(values.B ?? values.C ?? 0)
  const max = Number(values.m ?? Number.POSITIVE_INFINITY)
  const out: string[] = []
  let any = false
  for (const f of files) {
    const all = lines(f.text)
    const prefix = show ? `${f.name}:` : ''
    let hits = all.flatMap((l, i) => {
      re.lastIndex = 0
      return re.test(l) !== flags.has('v') ? [i] : []
    })
    hits = hits.slice(0, max)
    if (hits.length) any = true
    if (flags.has('q')) continue
    if (flags.has('c')) out.push(prefix + hits.length)
    else if (flags.has('l')) {
      if (hits.length) out.push(f.name)
    } else if (flags.has('o') && !flags.has('v')) {
      for (const i of hits) for (const m of all[i].match(re) ?? []) if (m) out.push(prefix + (flags.has('n') ? `${i + 1}:` : '') + m)
    } else {
      const matched = new Set(hits)
      const shown = new Set<number>()
      for (const i of hits) for (let j = Math.max(0, i - before); j <= Math.min(all.length - 1, i + after); j++) shown.add(j)
      let previous = -1
      for (const i of [...shown].sort((a, b) => a - b)) {
        if ((after || before) && previous >= 0 && i > previous + 1) out.push('--')
        const sep = matched.has(i) ? ':' : '-'
        out.push((show ? f.name + sep : '') + (flags.has('n') ? `${i + 1}${sep}` : '') + all[i])
        previous = i
      }
    }
  }
  return { out: unlines(out), err, code: any ? 0 : err ? 2 : 1 }
}

const wc: Command = (c) => {
  const { flags, rest } = options(c.args)
  const { items, err } = inputs(c, 'wc', rest)
  const all = !flags.has('l') && !flags.has('w') && !flags.has('c')
  const rows = items.map(({ name, text }) => {
    const n = [
      ...(all || flags.has('l') ? [(text.match(/\n/g) ?? []).length] : []),
      ...(all || flags.has('w') ? [text.split(/\s+/).filter(Boolean).length] : []),
      ...(all || flags.has('c') ? [text.length] : []),
    ]
    const cells = n.length > 1 ? n.map((x) => String(x).padStart(7)).join(' ') : String(n[0])
    return rest.length ? `${cells} ${name}` : cells
  })
  return { out: unlines(rows), err, code: err ? 1 : 0 }
}

const sizeValue = (s: string) => Number.parseFloat(s) * { '': 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 }[(/[KMGT]/.exec(s)?.[0] ?? '') as 'K']

const sort: Command = (c) => {
  const { flags, values, rest } = options(c.args, 'k t')
  const { items, err } = inputs(c, 'sort', rest)
  const key = values.k ? Number.parseInt(values.k, 10) : 0
  const numeric = flags.has('n') || /n/.test(values.k ?? '')
  const reverse = flags.has('r') || /r/.test(values.k ?? '')
  const field = (l: string) => {
    if (!key) return l
    const parts = values.t ? l.split(values.t) : l.trim().split(/\s+/)
    return parts.slice(key - 1).join(values.t ?? ' ')
  }
  const num = (l: string) => (flags.has('h') ? sizeValue(field(l).trim()) : Number.parseFloat(field(l))) || 0
  let all = lines(items.map((i) => i.text).join(''))
  all.sort((a, b) => {
    const d = numeric || flags.has('h') ? num(a) - num(b) : 0
    const r = d || (field(a) < field(b) ? -1 : field(a) > field(b) ? 1 : a < b ? -1 : a > b ? 1 : 0)
    return reverse ? -r : r
  })
  if (flags.has('u')) all = all.filter((l, i) => i === 0 || l !== all[i - 1])
  return { out: unlines(all), err, code: err ? 2 : 0 }
}

const uniq: Command = (c) => {
  const { flags, rest } = options(c.args)
  const { items, err } = inputs(c, 'uniq', rest)
  const groups: { line: string; n: number }[] = []
  for (const l of lines(items.map((i) => i.text).join(''))) {
    const last = groups[groups.length - 1]
    if (last?.line === l) last.n++
    else groups.push({ line: l, n: 1 })
  }
  const kept = groups.filter((g) => (flags.has('d') ? g.n > 1 : flags.has('u') ? g.n === 1 : true))
  return { out: unlines(kept.map((g) => (flags.has('c') ? `${String(g.n).padStart(7)} ${g.line}` : g.line))), err, code: err ? 1 : 0 }
}

const cutCommand: Command = (c) => {
  const { values, rest } = options(c.args, 'd f c')
  if (!values.f && !values.c) return { err: 'cut: you must specify a list of bytes, characters, or fields\n', code: 1 }
  const { items, err } = inputs(c, 'cut', rest)
  const ranges = (values.f ?? values.c).split(',').map((r) => {
    const [a, b] = r.split('-')
    return r.includes('-') ? [Number(a || 1), Number(b || 1e9)] : [Number(a), Number(a)]
  })
  const keep = (_: string, i: number) => ranges.some(([a, b]) => i + 1 >= a && i + 1 <= b)
  const d = values.d ?? '\t'
  const out = lines(items.map((i) => i.text).join('')).map((l) => {
    if (values.c) return [...l].filter(keep).join('')
    return l.includes(d) ? l.split(d).filter(keep).join(d) : l
  })
  return { out: unlines(out), err, code: err ? 1 : 0 }
}

const tr: Command = (c) => {
  const { flags, rest } = options(c.args)
  const set = (s: string) =>
    s
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t')
      .replace(/(.)-(.)/g, (_, a: string, b: string) => {
        let r = ''
        for (let i = a.charCodeAt(0); i <= b.charCodeAt(0); i++) r += String.fromCharCode(i)
        return r
      })
  const from = set(rest[0] ?? '')
  if (flags.has('d')) return { out: [...c.stdin].filter((ch) => !from.includes(ch)).join('') }
  if (flags.has('s')) return { out: c.stdin.replace(/(.)\1+/gs, (m, ch) => (from.includes(ch) ? ch : m)) }
  const to = set(rest[1] ?? '')
  return { out: [...c.stdin].map((ch) => (from.includes(ch) ? (to[Math.min(from.indexOf(ch), to.length - 1)] ?? ch) : ch)).join('') }
}

/** A useful part of awk: 'CONDITION {print ...}'. */
const awk: Command = (c) => {
  const { values, rest } = options(c.args, 'F v')
  const program = rest.shift()?.trim()
  if (!program) return { err: "usage: awk [-F sep] 'condition {print $1, $2}' [file]\n", code: 2 }
  const m = /^([^{]*)(?:\{\s*print\s*([^{};]*);?\s*\})?$/.exec(program)
  if (!m || (!m[1].trim() && m[2] === undefined)) {
    return { err: "awk: the simulator knows only programs like '$9 == 500 {print $7, $1}'.\nCount with: ... | sort | uniq -c | sort -rn\n", code: 2 }
  }
  const sep = values.F
  const value = (expr: string, f: string[], line: string, nr: number): string | number => {
    const e = expr.trim()
    if (e === '$0') return line
    if (e === '$NF') return f[f.length - 1] ?? ''
    if (/^\$\d+$/.test(e)) return f[Number(e.slice(1)) - 1] ?? ''
    if (e === 'NR') return nr
    if (e === 'NF') return f.length
    const s = /^"(.*)"$/.exec(e)
    if (s) return s[1]
    if (/^-?[\d.]+$/.test(e)) return Number(e)
    throw new Error(e)
  }
  const test = (cond: string, f: string[], line: string, nr: number): boolean => {
    if (cond.includes('||')) return cond.split('||').some((p) => test(p, f, line, nr))
    if (cond.includes('&&')) return cond.split('&&').every((p) => test(p, f, line, nr))
    const t = cond.trim().replace(/^\((.*)\)$/, '$1')
    if (!t) return true
    const re = /^(!?)\/(.*)\/$/.exec(t)
    if (re) return toRegex(re[2], true).test(line) !== (re[1] === '!')
    const match = /^(\S+)\s*(!?~)\s*\/(.*)\/$/.exec(t)
    if (match) return toRegex(match[3], true).test(String(value(match[1], f, line, nr))) === (match[2] === '~')
    const cmp = /^(\S+?)\s*(==|!=|>=|<=|>|<)\s*(.+)$/.exec(t)
    if (!cmp) throw new Error(t)
    const a = value(cmp[1], f, line, nr)
    const b = value(cmp[3], f, line, nr)
    const nums = typeof b === 'number' || (a !== '' && b !== '' && !Number.isNaN(Number(a)) && !Number.isNaN(Number(b)) && !cmp[3].startsWith('"'))
    const x = nums ? Number(a) : String(a)
    const y = nums ? Number(b) : String(b)
    return { '==': x === y, '!=': x !== y, '>=': x >= y, '<=': x <= y, '>': x > y, '<': x < y }[cmp[2]] as boolean
  }
  const { items, err } = inputs(c, 'awk', rest)
  const out: string[] = []
  try {
    lines(items.map((i) => i.text).join('')).forEach((line, i) => {
      const f = sep ? line.split(sep.length > 1 ? new RegExp(sep) : sep) : line.trim().split(/\s+/)
      if (!test(m[1], f, line, i + 1)) return
      const what = m[2]?.trim()
      if (!what) out.push(line)
      else {
        out.push(
          what
            .split(',')
            .map((part) => (part.match(/"[^"]*"|\S+/g) ?? []).map((e) => value(e, f, line, i + 1)).join(''))
            .join(' '),
        )
      }
    })
  } catch (e) {
    return { err: `awk: the simulator does not understand: ${(e as Error).message}\n`, code: 2 }
  }
  return { out: unlines(out), err, code: err ? 2 : 0 }
}

const sed: Command = (c) => {
  const { flags, values, rest } = options(c.args, 'e')
  const script = values.e ?? rest.shift()
  if (!script) return { err: "usage: sed [-i] [-n] 's/old/new/g' FILE\n", code: 1 }
  const extended = flags.has('E') || flags.has('r')
  const m = /^(?:(\d+|\$)(?:,(\d+|\$))?|\/((?:[^/\\]|\\.)+)\/)?\s*(.*)$/s.exec(script)!
  const [, from, to, addr, cmd] = m
  let edit: ((l: string) => string) | null = null
  if (cmd.startsWith('s')) {
    const d = cmd[1]
    const parts: string[] = ['']
    for (let i = 2; i < cmd.length; i++) {
      if (cmd[i] === '\\' && cmd[i + 1] === d) parts[parts.length - 1] += cmd[++i]
      else if (cmd[i] === '\\') parts[parts.length - 1] += cmd[i] + (cmd[++i] ?? '')
      else if (cmd[i] === d) parts.push('')
      else parts[parts.length - 1] += cmd[i]
    }
    if (parts.length !== 3) return { err: `sed: -e expression #1, char ${script.length}: unterminated \`s' command\n`, code: 1 }
    let re: RegExp
    try {
      re = toRegex(parts[0], extended, parts[2].replace('I', 'i').replace(/[^gi]/g, ''))
    } catch {
      return { err: `sed: invalid regular expression: ${parts[0]}\n`, code: 1 }
    }
    const replacement = parts[1].replace(/\$/g, '$$$$').replace(/\\(\d)|\\(.)|&/g, (x, n, ch) => (n ? `$${n}` : x === '&' ? '$&' : ch))
    edit = (l) => l.replace(re, replacement)
  } else if (cmd !== 'd' && cmd !== 'p') return { err: `sed: the simulator knows s, d and p, not: ${cmd}\n`, code: 1 }

  const work = (text: string) => {
    const all = lines(text)
    const num = (s: string) => (s === '$' ? all.length : Number(s))
    const re = addr ? toRegex(addr.replace(/\\\//g, '/'), extended) : null
    return unlines(
      all.flatMap((l, i) => {
        const hit = re ? re.test(l) : from ? i + 1 >= num(from) && i + 1 <= num(to ?? from) : true
        if (cmd === 'd') return hit ? [] : [l]
        if (cmd === 'p') return flags.has('n') ? (hit ? [l] : []) : hit ? [l, l] : [l]
        return [hit && edit ? edit(l) : l]
      }),
    )
  }
  if (flags.has('i')) {
    let err = ''
    for (const f of rest) {
      const got = read(c.w, f, c.user)
      if ('error' in got) {
        err += `sed: can't read ${f}: ${got.error}\n`
        continue
      }
      // sed -i writes a new file, so it needs write permission on the directory.
      const { parent } = parentOf(normalize(c.w, f))
      const p = find(c.w, parent, c.user)
      if ('error' in p || !allowed(c.w, p.node, c.user, WRITE)) {
        err += `sed: couldn't open temporary file ${parent === '/' ? '' : parent}/sedXk3p9Q: Permission denied\n`
        continue
      }
      const hit = find(c.w, f, c.user)
      if (!('error' in hit) && hit.node.type === 'file') {
        hit.node.content = work(got.text)
        hit.node.mtime = stamp(c.w.clock)
      }
    }
    return { err, code: err ? 4 : 0 }
  }
  const { items, err } = inputs(c, 'sed', rest)
  return { out: work(items.map((i) => i.text).join('')), err, code: err ? 2 : 0 }
}

const ls: Command = (c) => {
  const { flags, rest } = options(c.args)
  const long = flags.has('l')
  const row = (name: string, node: Node) => {
    const size = node.type === 'dir' ? 4096 : sizeOf(node)
    return { mode: modeString(node), owner: node.owner, group: node.group, size: flags.has('h') ? human(size) : String(size), mtime: node.mtime, name, raw: size }
  }
  const print = (rows: ReturnType<typeof row>[]) => {
    if (flags.has('S')) rows.sort((a, b) => b.raw - a.raw)
    if (flags.has('r')) rows.reverse()
    if (!long) return c.tty ? (rows.length ? `${rows.map((r) => r.name).join('  ')}\n` : '') : unlines(rows.map((r) => r.name))
    const w = (k: 'owner' | 'group' | 'size') => Math.max(0, ...rows.map((r) => r[k].length))
    return unlines(rows.map((r) => `${r.mode} 1 ${r.owner.padEnd(w('owner'))} ${r.group.padEnd(w('group'))} ${r.size.padStart(w('size'))} ${r.mtime} ${r.name}`))
  }
  let out = ''
  let err = ''
  const targets = rest.length ? rest : ['.']
  for (const t of targets) {
    const hit = find(c.w, t, c.user)
    if ('error' in hit) {
      err += `ls: cannot access '${t}': ${hit.error}\n`
      continue
    }
    if (hit.node.type === 'file' || flags.has('d')) {
      out += print([row(t, hit.node)])
      continue
    }
    if (!allowed(c.w, hit.node, c.user, 4)) {
      err += `ls: cannot open directory '${t}': Permission denied\n`
      continue
    }
    const hidden = flags.has('a') || flags.has('A')
    const rows = Object.entries(hit.node.children)
      .filter(([n]) => hidden || !n.startsWith('.'))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([n, node]) => row(n, node))
    if (flags.has('a')) rows.unshift(row('.', hit.node), row('..', hit.node))
    if (targets.length > 1) out += `${out ? '\n' : ''}${t}:\n`
    if (long) out += `total ${Math.ceil(rows.length * 4)}\n`
    out += print(rows)
  }
  return { out, err, code: err ? 2 : 0 }
}

const findCommand: Command = (c) => {
  const paths: string[] = []
  const args = [...c.args]
  while (args.length && !args[0].startsWith('-')) paths.push(args.shift()!)
  const tests: ((name: string, node: Node) => boolean)[] = []
  let depth = Number.POSITIVE_INFINITY
  while (args.length) {
    const a = args.shift()!
    if (a === '-name' || a === '-iname') {
      const pattern = (args.shift() ?? '').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')
      const re = new RegExp(`^${pattern}$`, a === '-iname' ? 'i' : '')
      tests.push((n) => re.test(n))
    } else if (a === '-type') {
      const t = args.shift()
      tests.push((_, node) => (t === 'd' ? node.type === 'dir' : node.type === 'file'))
    } else if (a === '-user') {
      const u = args.shift()
      tests.push((_, node) => node.owner === u)
    } else if (a === '-size') {
      const spec = args.shift() ?? ''
      const bytes = sizeValue(spec.replace(/^[+-]/, '').toUpperCase())
      tests.push((_, node) => node.type === 'file' && (spec.startsWith('-') ? sizeOf(node) < bytes : sizeOf(node) > bytes))
    } else if (a === '-maxdepth') depth = Number(args.shift())
    else if (a === '-print' || a === '-xdev') continue
    else return { err: `find: the simulator knows -name, -iname, -type, -size, -user and -maxdepth, not: ${a}\n`, code: 1 }
  }
  const out: string[] = []
  let err = ''
  const walk = (path: string, name: string, node: Node, level: number) => {
    if (tests.every((t) => t(name, node))) out.push(path)
    if (node.type !== 'dir' || level >= depth) return
    if (!allowed(c.w, node, c.user, 5)) {
      err += `find: '${path}': Permission denied\n`
      return
    }
    for (const [n, child] of Object.entries(node.children).sort(([a], [b]) => a.localeCompare(b))) walk(`${path.replace(/\/$/, '')}/${n}`, n, child, level + 1)
  }
  for (const p of paths.length ? paths : ['.']) {
    const hit = find(c.w, p, c.user)
    if ('error' in hit) err += `find: '${p}': ${hit.error}\n`
    else walk(p, p.split('/').pop() || '/', hit.node, 0)
  }
  return { out: unlines(out), err, code: err ? 1 : 0 }
}

function each(c: Ctx, name: string, files: string[], action: (node: Node, abs: string, f: string) => string | undefined): Result {
  let err = ''
  if (!files.length) return { err: `${name}: missing operand\n`, code: 1 }
  for (const f of files) {
    const hit = find(c.w, f, c.user)
    if ('error' in hit) err += `${name}: cannot access '${f}': ${hit.error}\n`
    else {
      const e = action(hit.node, hit.abs, f)
      if (e) err += `${e}\n`
    }
  }
  return { err, code: err ? 1 : 0 }
}

const recurse = (node: Node, action: (n: Node) => void) => {
  action(node)
  if (node.type === 'dir') for (const child of Object.values(node.children)) recurse(child, action)
}

const chmod: Command = (c) => {
  const recursive = c.args.includes('-R')
  const [spec, ...files] = c.args.filter((a) => a !== '-R')
  if (!spec || !files.length) return { err: 'usage: chmod [-R] 640 FILE   or   chmod g+r FILE\n', code: 1 }
  const change = (mode: number): number | null => {
    if (/^0?[0-7]{3}$/.test(spec)) return Number.parseInt(spec, 8)
    let result = mode
    for (const part of spec.split(',')) {
      const m = /^([ugoa]*)([+\-=])([rwxX]*)$/.exec(part)
      if (!m) return null
      const bits = (m[3].includes('r') ? 4 : 0) | (m[3].includes('w') ? 2 : 0) | (/x/i.test(m[3]) ? 1 : 0)
      const who = !m[1] || m[1].includes('a') ? 'ugo' : m[1]
      for (const [ch, shift] of [['u', 6], ['g', 3], ['o', 0]] as const) {
        if (!who.includes(ch)) continue
        if (m[2] === '+') result |= bits << shift
        else if (m[2] === '-') result &= ~(bits << shift)
        else result = (result & ~(7 << shift)) | (bits << shift)
      }
    }
    return result
  }
  if (change(0) === null) return { err: `chmod: invalid mode: '${spec}'\n`, code: 1 }
  return each(c, 'chmod', files, (node, _, f) => {
    if (c.user !== 'root' && node.owner !== c.user) return `chmod: changing permissions of '${f}': Operation not permitted`
    const set = (n: Node) => {
      n.mode = change(n.mode)!
    }
    if (recursive) recurse(node, set)
    else set(node)
  })
}

function owner(name: 'chown' | 'chgrp'): Command {
  return (c) => {
    const recursive = c.args.includes('-R')
    const [spec, ...files] = c.args.filter((a) => a !== '-R')
    if (!spec || !files.length) return { err: `usage: ${name} [-R] ${name === 'chown' ? 'USER:GROUP' : 'GROUP'} FILE\n`, code: 1 }
    const [u, g] = name === 'chown' ? spec.split(':') : ['', spec]
    if (u && !c.w.groups[u]) return { err: `chown: invalid user: '${spec}'\n`, code: 1 }
    if (g && !Object.values(c.w.groups).flat().includes(g)) return { err: `${name}: invalid group: '${g}'\n`, code: 1 }
    return each(c, name, files, (node, _, f) => {
      if (c.user !== 'root') return `${name}: changing ownership of '${f}': Operation not permitted`
      const set = (n: Node) => {
        if (u) n.owner = u
        if (g) n.group = g
      }
      if (recursive) recurse(node, set)
      else set(node)
    })
  }
}

const rm: Command = (c) => {
  const { flags, rest } = options(c.args)
  const recursive = flags.has('r') || flags.has('R')
  if (!rest.length) return flags.has('f') ? {} : { err: 'rm: missing operand\n', code: 1 }
  let err = ''
  for (const f of rest) {
    const hit = find(c.w, f, c.user)
    if ('error' in hit) {
      if (!flags.has('f') || hit.error !== 'No such file or directory') err += `rm: cannot remove '${f}': ${hit.error}\n`
      continue
    }
    if (hit.abs === '/' || hit.abs.split('/').length === 2) {
      err += `rm: the simulator refuses to delete '${hit.abs}'. A real server would not.\n`
      continue
    }
    if (hit.node.type === 'dir' && !recursive) {
      err += `rm: cannot remove '${f}': Is a directory\n`
      continue
    }
    const { parent, name } = parentOf(hit.abs)
    const p = find(c.w, parent, c.user)
    if ('error' in p || p.node.type !== 'dir' || !allowed(c.w, p.node, c.user, WRITE)) err += `rm: cannot remove '${f}': Permission denied\n`
    else delete p.node.children[name]
  }
  return { err, code: err ? 1 : 0 }
}

function moveOrCopy(name: 'mv' | 'cp'): Command {
  return (c) => {
    const { rest } = options(c.args)
    if (rest.length < 2) return { err: `${name}: missing destination file operand\n`, code: 1 }
    const target = rest.pop()!
    for (const source of rest) {
      const hit = find(c.w, source, c.user)
      if ('error' in hit) return { err: `${name}: cannot stat '${source}': ${hit.error}\n`, code: 1 }
      if (hit.node.type === 'dir' && name === 'cp' && !/r|a/i.test(c.args.join(''))) return { err: `cp: -r not specified; omitting directory '${source}'\n`, code: 1 }
      if (!allowed(c.w, hit.node, c.user, 4)) return { err: `${name}: cannot open '${source}': Permission denied\n`, code: 1 }
      const to = find(c.w, target, c.user)
      const abs = !('error' in to) && to.node.type === 'dir' ? `${to.abs === '/' ? '' : to.abs}/${hit.abs.split('/').pop()}` : normalize(c.w, target)
      const place = parentOf(abs)
      const p = find(c.w, place.parent, c.user)
      if ('error' in p) return { err: `${name}: cannot create '${target}': ${p.error}\n`, code: 1 }
      if (p.node.type !== 'dir' || !allowed(c.w, p.node, c.user, WRITE)) return { err: `${name}: cannot create '${target}': Permission denied\n`, code: 1 }
      if (name === 'mv') {
        const from = parentOf(hit.abs)
        const src = find(c.w, from.parent, c.user)
        if ('error' in src || src.node.type !== 'dir' || !allowed(c.w, src.node, c.user, WRITE)) return { err: `mv: cannot move '${source}': Permission denied\n`, code: 1 }
        delete src.node.children[from.name]
        p.node.children[place.name] = hit.node
      } else {
        const copy = structuredClone(hit.node)
        recurse(copy, (n) => {
          n.owner = c.user
          n.group = c.w.groups[c.user]?.[0] ?? c.user
        })
        p.node.children[place.name] = copy
      }
    }
    return {}
  }
}

const mkdir: Command = (c) => {
  const { flags, rest } = options(c.args)
  let err = ''
  for (const d of rest) {
    const parts = normalize(c.w, d).split('/').filter(Boolean)
    let node: Node = c.w.root
    for (const [i, part] of parts.entries()) {
      if (node.type !== 'dir') break
      const existing: Node | undefined = node.children[part]
      const last = i === parts.length - 1
      if (existing) {
        if (last && !flags.has('p')) err += `mkdir: cannot create directory '${d}': File exists\n`
      } else if (!last && !flags.has('p')) {
        err += `mkdir: cannot create directory '${d}': No such file or directory\n`
        break
      } else if (!allowed(c.w, node, c.user, WRITE)) {
        err += `mkdir: cannot create directory '${d}': Permission denied\n`
        break
      } else {
        node.children[part] = { type: 'dir', children: {}, owner: c.user, group: c.w.groups[c.user]?.[0] ?? c.user, mode: 0o755, mtime: stamp(c.w.clock) }
      }
      node = node.children[part]
    }
  }
  return { err, code: err ? 1 : 0 }
}

const touch: Command = (c) => {
  let err = ''
  for (const f of c.args) {
    const hit = find(c.w, f, c.user)
    if (!('error' in hit)) hit.node.mtime = stamp(c.w.clock)
    else {
      const e = write(c.w, f, c.user, '')
      if (e) err += `touch: cannot touch '${f}': ${e}\n`
    }
  }
  return { err, code: err ? 1 : 0 }
}

const truncate: Command = (c) => {
  const { values, rest } = options(c.args, 's size')
  const size = values.s ?? values.size
  if (size !== '0' || !rest.length) return { err: 'usage in the simulator: truncate -s 0 FILE\n', code: 1 }
  return each(c, 'truncate', rest, (node, _, f) => {
    if (node.type === 'dir') return `truncate: cannot open '${f}' for writing: Is a directory`
    if (!allowed(c.w, node, c.user, WRITE)) return `truncate: cannot open '${f}' for writing: Permission denied`
    node.content = ''
    node.size = undefined
  })
}

const tee: Command = (c) => {
  const append = c.args.includes('-a')
  let err = ''
  for (const f of c.args.filter((a) => a !== '-a')) {
    if (f === '/dev/null') continue
    const e = write(c.w, f, c.user, c.stdin, append)
    if (e) err += `tee: ${f}: ${e}\n`
  }
  return { out: c.stdin, err, code: err ? 1 : 0 }
}

const du: Command = (c) => {
  const { flags, values, rest } = options(c.args, 'd max-depth')
  const max = flags.has('s') ? 0 : Number(values.d ?? values['max-depth'] ?? Number.POSITIVE_INFINITY)
  const out: string[] = []
  let err = ''
  const fmt = (n: number) => (flags.has('h') ? human(n) : String(Math.ceil(n / 1024)))
  const walk = (path: string, node: Node, level: number) => {
    if (node.type === 'dir') {
      if (!allowed(c.w, node, c.user, 5)) {
        err += `du: cannot read directory '${path}': Permission denied\n`
      } else {
        for (const [n, child] of Object.entries(node.children)) {
          if (child.type === 'dir' || flags.has('a')) walk(`${path.replace(/\/$/, '')}/${n}`, child, level + 1)
        }
      }
    }
    if (level <= max) out.push(`${fmt(sizeOf(node))}\t${path}`)
  }
  for (const p of rest.length ? rest : ['.']) {
    const hit = find(c.w, p, c.user)
    if ('error' in hit) err += `du: cannot access '${p}': ${hit.error}\n`
    else walk(p, hit.node, 0)
  }
  return { out: unlines(out), err, code: err ? 1 : 0 }
}

const namei: Command = (c) => {
  const path = c.args.find((a) => !a.startsWith('-'))
  if (!path) return { err: 'usage: namei -l PATH\n', code: 1 }
  const abs = normalize(c.w, path)
  const out = [`f: ${abs}`, `${modeString(c.w.root)} ${c.w.root.owner} ${c.w.root.group} /`]
  let node: Node = c.w.root
  for (const part of abs.split('/').filter(Boolean)) {
    if (node.type !== 'dir' || !node.children[part]) {
      out.push(`${' '.repeat(22)}${part} - No such file or directory`)
      break
    }
    node = node.children[part]
    out.push(`${modeString(node)} ${node.owner} ${node.group} ${part}`)
  }
  return { out: unlines(out) }
}

const editor =
  (name: string): Command =>
  (c) => {
    const f = c.args.find((a) => !a.startsWith('-'))
    if (!f) return { err: `usage: ${name} FILE\n`, code: 1 }
    const got = read(c.w, f, c.user)
    if ('error' in got && got.error !== 'No such file or directory') return { err: `${name}: ${f}: ${got.error}\n`, code: 1 }
    return {
      edit: {
        title: normalize(c.w, f),
        text: 'error' in got ? '' : got.text,
        save: (text) => {
          const e = write(c.w, f, c.user, text)
          return e ? { err: `${name}: could not save ${f}: ${e}\n`, code: 1 } : { out: `Saved ${f}\n` }
        },
      },
    }
  }

const xargs: Command = (c) => {
  const args = [...c.args]
  while (args[0]?.startsWith('-')) {
    if (args.shift() === '-n') args.shift()
  }
  const words = c.stdin.split(/\s+/).filter(Boolean)
  return words.length ? c.run([...(args.length ? args : ['echo']), ...words], '') : {}
}

const answer: Command = (c) => {
  const given = c.args.join(' ').trim()
  if (!given) return { err: 'usage: answer YOUR-ANSWER\n', code: 1 }
  if (!c.w.questions.length) return { out: 'This drill has no questions. Repair the system instead.\n' }
  const clean = (s: string) => s.toLowerCase().replace(/^["']|["']$/g, '')
  const q = c.w.questions.find((x) => x.accept.some((a) => clean(a) === clean(given)))
  if (!q) return { out: `"${given}" is not one of the answers. Look again.\n`, code: 1 }
  q.done = true
  return { out: `Correct: ${given}\n` }
}

const help: Command = () => ({
  out: `This is a simulated server, so you cannot break anything real.

Look around   ls  cd  cat  less  head  tail  find  grep  awk  sed  sort  uniq  wc  cut
Change        nano FILE  sed -i  chmod  chown  rm  mv  cp  mkdir  truncate
System        ps  ss  lsof  kill  systemctl  journalctl  df  du  free  curl  nginx
Containers    docker  docker compose  kubectl      (in the drills that use them)
Drill         answer VALUE   for goals that ask a question

Pipes, > and >>, &&, quotes, $VARIABLES and * work. Tab completes, the up arrow repeats.
`,
})

export const coreutils: Record<string, Command> = {
  cat,
  less,
  more: less,
  head: cut(false),
  tail: cut(true),
  grep,
  egrep: (c) => grep({ ...c, args: ['-E', ...c.args] }),
  zgrep: grep,
  wc,
  sort,
  uniq,
  cut: cutCommand,
  tr,
  awk,
  sed,
  ls,
  ll: (c) => ls({ ...c, args: ['-l', ...c.args] }),
  find: findCommand,
  chmod,
  chown: owner('chown'),
  chgrp: owner('chgrp'),
  rm,
  mv: moveOrCopy('mv'),
  cp: moveOrCopy('cp'),
  mkdir,
  touch,
  truncate,
  tee,
  du,
  namei,
  nano: editor('nano'),
  vim: editor('vim'),
  vi: editor('vi'),
  xargs,
  answer,
  help,
  echo: ({ args }) => {
    const n = args[0] === '-n'
    const e = args[0] === '-e'
    const text = (n || e ? args.slice(1) : args).join(' ')
    return { out: (e ? text.replace(/\\n/g, '\n').replace(/\\t/g, '\t') : text) + (n ? '' : '\n') }
  },
  printf: ({ args }) => {
    let i = 1
    return { out: (args[0] ?? '').replace(/\\n/g, '\n').replace(/%[sd]/g, () => args[i++] ?? '') }
  },
  pwd: ({ w }) => ({ out: `${w.cwd}\n` }),
  clear: () => ({ clear: true }),
  whoami: ({ user }) => ({ out: `${user}\n` }),
  hostname: ({ w }) => ({ out: `${w.host}\n` }),
  date: ({ w }) => ({ out: `${w.clock.toUTCString()}\n` }),
  true: () => ({}),
  false: () => ({ code: 1 }),
  sleep: () => ({}),
  env: ({ w }) => ({ out: unlines(Object.entries(w.env).filter(([k]) => k !== 'OLDPWD').map(([k, v]) => `${k}=${v}`)) }),
  id: ({ w, args, user }) => {
    const u = args[0] ?? user
    if (!w.groups[u]) return { err: `id: '${u}': no such user\n`, code: 1 }
    const all = Object.keys(w.groups)
    const uid = (x: string) => (x === 'root' ? 0 : 1000 + Math.max(0, all.indexOf(x)))
    const gs = w.groups[u]
    return { out: `uid=${uid(u)}(${u}) gid=${uid(gs[0])}(${gs[0]}) groups=${gs.map((g) => `${g === 'root' ? 0 : all.includes(g) ? uid(g) : 990 + g.length}(${g})`).join(',')}\n` }
  },
  groups: ({ w, args, user }) => ({ out: `${(w.groups[args[0] ?? user] ?? []).join(' ')}\n` }),
  which: (c) => ({ out: unlines(c.args.filter((a) => coreutils[a] || ['curl', 'java', 'docker', 'kubectl', 'nginx', 'systemctl'].includes(a)).map((a) => `/usr/bin/${a}`)) }),
  man: ({ args }) => ({ out: `The simulator has no manual pages. On a real machine: man ${args[0] ?? 'ls'}\nType "help" to see what works here.\n` }),
  stat: (c) => {
    const f = c.args.find((a) => !a.startsWith('-'))
    if (!f) return { err: 'stat: missing operand\n', code: 1 }
    const hit = find(c.w, f, c.user)
    if ('error' in hit) return { err: `stat: cannot statx '${f}': ${hit.error}\n`, code: 1 }
    const n = hit.node
    return { out: `  File: ${hit.abs}\n  Size: ${sizeOf(n)}\nAccess: (0${n.mode.toString(8)}/${modeString(n)})  Uid: (${n.owner})   Gid: (${n.group})\nModify: ${n.mtime}\n` }
  },
}
