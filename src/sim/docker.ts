import { parse } from 'yaml'
import { find, read } from './fs'
import { lines, options, unlines } from './options'
import type { Command, Container, Ctx, DockerState, World } from './types'

interface ComposeService {
  image?: string
  environment?: Record<string, string | number> | string[]
  ports?: string[]
}

const ago = (w: World, d: Date) => {
  const s = Math.max(1, Math.round((w.clock.getTime() - d.getTime()) / 1000))
  return s < 60 ? `${s} seconds` : s < 7200 ? `${Math.round(s / 60)} minutes` : `${Math.round(s / 3600)} hours`
}

const status = (w: World, c: Container) =>
  c.status === 'running' ? `Up ${ago(w, c.created)}${c.healthy === undefined ? '' : c.healthy ? ' (healthy)' : ' (unhealthy)'}` : `Exited (${c.exitCode}) ${ago(w, c.created)} ago`

const table = (rows: string[][]) => {
  const width = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)))
  return unlines(rows.map((r) => r.map((cell, i) => (i === r.length - 1 ? cell : cell.padEnd(width[i] + 3))).join('')))
}

/** Reads compose.yaml and .env, and fills in ${VARIABLES}. */
function project(c: Ctx, d: DockerState): { services: Record<string, ComposeService>; warnings: string } | { error: string } {
  const here = find(c.w, 'compose.yaml', c.user)
  if ('error' in here) return { error: 'no configuration file provided: not found\n' }
  if (!here.abs.startsWith(d.project)) return { error: 'no configuration file provided: not found\n' }
  const got = read(c.w, 'compose.yaml', c.user)
  if ('error' in got) return { error: `open compose.yaml: ${got.error.toLowerCase()}\n` }
  const env: Record<string, string> = {}
  const dotenv = read(c.w, '.env', c.user)
  if (!('error' in dotenv)) {
    for (const l of lines(dotenv.text)) {
      const m = /^\s*(\w+)=(.*)$/.exec(l)
      if (m) env[m[1]] = m[2].trim().replace(/^(["'])(.*)\1$/, '$2')
    }
  }
  Object.assign(env, c.w.env)
  let warnings = ''
  const filled = got.text.replace(/\$\{(\w+)(?::?-([^}]*))?\}/g, (_, name: string, fallback?: string) => {
    if (env[name] === undefined && fallback === undefined) warnings += `WARN[0000] The "${name}" variable is not set. Defaulting to a blank string.\n`
    return env[name] ?? fallback ?? ''
  })
  try {
    const doc = parse(filled) as { services?: Record<string, ComposeService> }
    if (!doc?.services) return { error: 'services must be a mapping\n' }
    return { services: doc.services, warnings }
  } catch (e) {
    return { error: `yaml: ${(e as Error).message.split('\n')[0]}\n` }
  }
}

function environment(s: ComposeService): Record<string, string> {
  if (Array.isArray(s.environment)) return Object.fromEntries(s.environment.map((x) => [x.split('=')[0], x.split('=').slice(1).join('=')]))
  return Object.fromEntries(Object.entries(s.environment ?? {}).map(([k, v]) => [k, String(v ?? '')]))
}

const compose = (c: Ctx, d: DockerState) => {
  const args = c.args.slice(1)
  const verb = args.shift()
  const { flags, values, rest } = options(args, 'n tail')
  const p = project(c, d)
  if ('error' in p) return { err: p.error, code: 1 }
  const chosen = rest.length ? rest : Object.keys(p.services)
  const missing = chosen.find((s) => !p.services[s] && verb !== 'exec')
  if (missing) return { err: `no such service: ${missing}\n`, code: 1 }
  const mine = d.containers.filter((x) => chosen.includes(x.service))
  switch (verb) {
    case 'up': {
      let err = p.warnings
      // The database starts first, as depends_on in the file says.
      const order = Object.keys(p.services).sort((a, b) => (a === 'db' ? -1 : b === 'db' ? 1 : 0))
      for (const name of order) {
        if (!chosen.includes(name) && name !== 'db') continue
        const s = p.services[name]
        const env = environment(s)
        const old = d.containers.find((x) => x.service === name)
        const same = old && old.status === 'running' && old.image === s.image && JSON.stringify(old.env) === JSON.stringify(env)
        if (same && !flags.has('force-recreate')) {
          err += ` Container orders-${name}-1  Running\n`
          continue
        }
        d.containers = d.containers.filter((x) => x !== old)
        const booted = d.boot(name, env, d)
        d.containers.push({
          id: (old ? Number.parseInt(old.id.slice(0, 8), 16) + 4097 : 0x5f1b3b77).toString(16).padStart(8, '0') + '8765',
          name: `orders-${name}-1`,
          service: name,
          image: String(s.image),
          command: name === 'db' ? '"docker-entrypoint.s…"' : '"java -jar orders-ap…"',
          ports: name === 'db' ? '5432/tcp' : booted.status === 'running' ? (s.ports ?? []).map((x) => `${String(x).replace(/:(\d+)$/, '->$1/tcp')}`).join(', ') : '',
          env,
          created: c.w.clock,
          ...booted,
        })
        err += ` Container orders-${name}-1  ${old ? 'Recreated' : 'Created'}\n Container orders-${name}-1  Started\n`
      }
      if (!flags.has('d')) err += '(The simulator always runs this in the background, as with -d.)\n'
      return { err }
    }
    case 'ps': {
      const list = mine.filter((x) => flags.has('a') || x.status === 'running')
      return { out: table([['NAME', 'IMAGE', 'SERVICE', 'STATUS', 'PORTS'], ...list.map((x) => [x.name, x.image, x.service, status(c.w, x), x.ports])]) }
    }
    case 'logs': {
      const n = Number(values.n ?? values.tail ?? 0)
      return { out: unlines(mine.flatMap((x) => x.logs.slice(n ? -n : 0).map((l) => `${x.name.replace('orders-', '').padEnd(6)}| ${l}`))) }
    }
    case 'config':
      return { out: unlines(['name: orders', 'services:', ...Object.entries(p.services).flatMap(([n, s]) => [`  ${n}:`, `    image: ${s.image}`, '    environment:', ...Object.entries(environment(s)).map(([k, v]) => `      ${k}: ${v}`)])]), err: p.warnings }
    case 'down':
      d.containers = d.containers.filter((x) => !mine.includes(x))
      return { err: unlines(mine.map((x) => ` Container ${x.name}  Removed`)) }
    case 'stop':
      for (const x of mine) Object.assign(x, { status: 'exited', exitCode: x.service === 'db' ? 0 : 143, ports: '', created: c.w.clock })
      return { err: unlines(mine.map((x) => ` Container ${x.name}  Stopped`)) }
    case 'start':
    case 'restart':
      // Like the real command: same container, same old settings.
      for (const x of mine) Object.assign(x, d.boot(x.service, x.env, d), { created: c.w.clock })
      return { err: unlines(mine.map((x) => ` Container ${x.name}  Started`)) }
    case 'exec':
      return { err: 'The simulator cannot open a shell in a container.\n', code: 1 }
    default:
      return { err: 'In the simulator: docker compose up -d | ps -a | logs | config | restart | down\n', code: 1 }
  }
}

export const docker: Command = (c) => {
  const d = c.w.docker!
  const verb = c.args[0]
  const { flags, values, rest } = options(c.args.slice(1), 'format n tail f filter')
  const pick = () => d.containers.find((x) => x.name === rest[0] || (rest[0] && x.id.startsWith(rest[0])))
  switch (verb) {
    case 'compose':
      return compose(c, d)
    case 'ps': {
      const list = d.containers.filter((x) => flags.has('a') || x.status === 'running')
      return { out: table([['CONTAINER ID', 'IMAGE', 'COMMAND', 'CREATED', 'STATUS', 'PORTS', 'NAMES'], ...list.map((x) => [x.id, x.image, x.command, `${ago(c.w, x.created)} ago`, status(c.w, x), x.ports, x.name])]) }
    }
    case 'images':
      return { out: table([['REPOSITORY', 'TAG', 'IMAGE ID', 'SIZE'], ...d.images.map((i) => [i.repo, i.tag, i.id, i.size])]) }
    case 'logs': {
      // -f means "follow" here, so it takes no value.
      const name = c.args.slice(1).filter((a, i, all) => !a.startsWith('-') && !['-n', '--tail'].includes(all[i - 1]))[0]
      const x = d.containers.find((y) => y.name === name || (name && y.id.startsWith(name)))
      if (!x) return { err: `Error response from daemon: No such container: ${name ?? ''}\n`, code: 1 }
      const n = Number(values.n ?? values.tail ?? 0)
      return { out: unlines(x.logs.slice(n ? -n : 0)) }
    }
    case 'inspect': {
      const x = pick()
      if (!x) return { err: `Error: No such object: ${rest[0] ?? ''}\n`, code: 1 }
      if (values.format || values.f) {
        const f = values.format ?? values.f
        return { out: `${f.replace(/{{\s*\.State\.ExitCode\s*}}/, String(x.exitCode)).replace(/{{\s*\.State\.Status\s*}}/, x.status).replace(/{{\s*\.State\.OOMKilled\s*}}/, 'false').replace(/{{\s*(json )?\.Config\.Env\s*}}/, JSON.stringify(Object.entries(x.env).map(([k, v]) => `${k}=${v}`)))}\n` }
      }
      return { out: `${JSON.stringify([{ Id: x.id, Name: `/${x.name}`, State: { Status: x.status, ExitCode: x.exitCode, OOMKilled: false }, Config: { Image: x.image, Env: Object.entries(x.env).map(([k, v]) => `${k}=${v}`) }, NetworkSettings: { Networks: { orders_default: { Aliases: [x.service, x.name] } } } }], null, 4)}\n` }
    }
    case 'restart':
    case 'start': {
      const x = pick()
      if (!x) return { err: `Error response from daemon: No such container: ${rest[0] ?? ''}\n`, code: 1 }
      Object.assign(x, d.boot(x.service, x.env, d), { created: c.w.clock })
      return { out: `${rest[0]}\n` }
    }
    case 'network':
      return { out: table([['NETWORK ID', 'NAME', 'DRIVER'], ['a1f0c27e55d1', 'bridge', 'bridge'], ['8c4e19b0772f', 'orders_default', 'bridge']]) }
    case 'exec':
    case 'run':
    case 'build':
      return { err: `The simulator does not support "docker ${verb}". This drill works with docker compose.\n`, code: 1 }
    default:
      return { err: 'In the simulator: docker ps -a | logs NAME | inspect NAME | images | compose ...\n', code: 1 }
  }
}
