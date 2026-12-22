import { parseAllDocuments, stringify } from 'yaml'
import { find, read } from './fs'
import { options, unlines } from './options'
import type { Command, Ctx, Deployment, K8sService, K8sState, PodSet, Result, Template, World } from './types'

type Labels = Record<string, string>

const HASH = 'bcdfghjklmnpqrstvwxz2456789'

/** Stable pseudo-random names, so that tests and screenshots do not change. */
function name(seed: string, length: number): string {
  let h = 2166136261
  let out = ''
  for (let i = 0; out.length < length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i % seed.length) ^ i, 16777619) >>> 0
    out += HASH[h % HASH.length]
  }
  return out
}

export function podSet(d: { name: string }, template: Template, count: number, created: Date, revision: number, restarts = 0): PodSet {
  const hash = name(`${d.name}/${revision}/${template.image}`, 9)
  return { hash, pods: Array.from({ length: count }, (_, i) => `${d.name}-${hash}-${name(`${hash}${i}`, 5)}`), created, restarts, template }
}

export function mib(quantity: string | undefined): number {
  if (!quantity) return Number.POSITIVE_INFINITY
  const m = /^([\d.]+)(Ki|Mi|Gi|K|M|G)?$/.exec(quantity)
  if (!m) return Number.NaN
  return Number(m[1]) * ({ Ki: 1 / 1024, Mi: 1, Gi: 1024, K: 1000 / 1024 ** 2, M: 1e6 / 1024 ** 2, G: 1e9 / 1024 ** 2 }[m[2] as 'Mi'] ?? 1 / 1024 ** 2)
}

type Health = 'ok' | 'image' | 'oom'

const health = (k: K8sState, d: Deployment, t: Template): Health => (!k.registry.includes(t.image) ? 'image' : mib(t.limits.memory) < d.needs ? 'oom' : 'ok')

/** Changes the pod template and starts a rollout with maxUnavailable 0 and maxSurge 1. */
function rollout(w: World, d: Deployment, template: Template) {
  const k = w.k8s!
  if (JSON.stringify(template) === JSON.stringify(d.template)) return false
  const revision = Math.max(...d.history.map((h) => h.revision)) + 1
  const same = d.history.findIndex((h) => JSON.stringify(h.template) === JSON.stringify(template))
  if (same >= 0) d.history.splice(same, 1)
  d.history.push({ revision, template })
  d.template = template
  const old = health(k, d, d.current.template) === 'ok' ? d.current : d.stable
  if (old && JSON.stringify(old.template) === JSON.stringify(template)) {
    d.current = old
    d.stable = undefined
    return true
  }
  const ok = health(k, d, template) === 'ok'
  d.current = podSet(d, template, ok || !old ? d.replicas : 1, w.clock, revision)
  d.stable = ok ? undefined : old
  return true
}

function scale(d: Deployment, replicas: number) {
  d.replicas = replicas
  const set = d.stable ?? d.current
  const fresh = podSet(d, set.template, replicas, set.created, d.history.length)
  set.pods = [...set.pods, ...fresh.pods.filter((p) => !set.pods.includes(p))].slice(0, replicas)
}

interface Pod {
  name: string
  status: string
  ready: boolean
  restarts: number
  created: Date
  labels: Labels
  ip: string
  health: Health
  d: Deployment
  set: PodSet
}

export function pods(w: World): Pod[] {
  const k = w.k8s!
  let ip = 9
  return k.deployments.flatMap((d) =>
    [d.current, ...(d.stable ? [d.stable] : [])].flatMap((set) =>
      set.pods.map((n) => {
        const h = health(k, d, set.template)
        return {
          name: n,
          status: { ok: 'Running', image: 'ImagePullBackOff', oom: 'CrashLoopBackOff' }[h],
          ready: h === 'ok',
          restarts: h === 'oom' ? set.restarts + 1 : 0,
          created: set.created,
          labels: { ...d.labels, 'pod-template-hash': set.hash },
          ip: `10.244.0.${ip++}`,
          health: h,
          d,
          set,
        }
      }),
    ),
  )
}

const matches = (labels: Labels, selector: Labels) => Object.entries(selector).every(([k, v]) => labels[k] === v)
export const endpoints = (w: World, s: K8sService) => (Object.keys(s.selector).length ? pods(w).filter((p) => p.ready && matches(p.labels, s.selector)) : [])

const age = (w: World, d: Date) => {
  const s = Math.max(0, Math.round((w.clock.getTime() - d.getTime()) / 1000))
  if (s < 120) return `${s}s`
  if (s < 7200) return `${Math.floor(s / 60)}m`
  return s < 172800 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`
}

const table = (rows: string[][]) => {
  const width = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)))
  return unlines(rows.map((r) => r.map((cell, i) => (i === r.length - 1 ? cell : cell.padEnd(width[i] + 3))).join('')))
}

const pairs = (l: Labels) => Object.entries(l).map(([k, v]) => `${k}=${v}`).join(',')

const KINDS: Record<string, string> = {
  po: 'pod', pod: 'pod', pods: 'pod',
  deploy: 'deployment', deployment: 'deployment', deployments: 'deployment', 'deployment.apps': 'deployment', 'deployments.apps': 'deployment',
  rs: 'replicaset', replicaset: 'replicaset', replicasets: 'replicaset',
  svc: 'service', service: 'service', services: 'service',
  ep: 'endpoints', endpoints: 'endpoints',
  endpointslice: 'endpointslice', endpointslices: 'endpointslice',
  ev: 'event', event: 'event', events: 'event',
  no: 'node', node: 'node', nodes: 'node',
  ns: 'namespace', namespace: 'namespace', namespaces: 'namespace',
  all: 'all',
}

const notFound = (kind: string, n: string): Result => ({ err: `Error from server (NotFound): ${{ pod: 'pods', deployment: 'deployments.apps', service: 'services' }[kind] ?? kind} "${n}" not found\n`, code: 1 })

const podEvents = (w: World, p: Pod): [string, string, string, string, string][] => {
  const a = age(w, p.created)
  const c = p.d.container
  const img = p.set.template.image
  const scheduled: [string, string, string, string, string] = ['Normal', 'Scheduled', a, 'default-scheduler', `Successfully assigned ${w.k8s!.namespace}/${p.name} to node-1`]
  if (p.health === 'image') {
    return [
      scheduled,
      ['Normal', 'Pulling', a, 'kubelet', `Pulling image "${img}"`],
      ['Warning', 'Failed', a, 'kubelet', `Failed to pull image "${img}": failed to resolve reference "${img}": ${img}: not found`],
      ['Warning', 'Failed', a, 'kubelet', 'Error: ErrImagePull'],
      ['Normal', 'BackOff', a, 'kubelet', `Back-off pulling image "${img}"`],
      ['Warning', 'Failed', a, 'kubelet', 'Error: ImagePullBackOff'],
    ]
  }
  const started: [string, string, string, string, string][] = [
    scheduled,
    ['Normal', 'Pulled', a, 'kubelet', `Container image "${img}" already present on machine`],
    ['Normal', 'Started', a, 'kubelet', 'Container started'],
  ]
  if (p.health === 'oom') started.push(['Warning', 'BackOff', a, 'kubelet', `Back-off restarting failed container ${c} in pod ${p.name}_${w.k8s!.namespace}`])
  return started
}

const eventTable = (rows: ReturnType<typeof podEvents>, indent = '  ') =>
  rows.length ? table([['Type', 'Reason', 'Age', 'From', 'Message'], ['----', '------', '----', '----', '-------'], ...rows]).replace(/^/gm, indent).replace(/ +$/, '') : ''

function yamlOf(o: Deployment | K8sService, ns: string): string {
  if ('selector' in o) {
    return stringify({ apiVersion: 'v1', kind: 'Service', metadata: { name: o.name, namespace: ns }, spec: { type: 'ClusterIP', selector: o.selector, ports: [{ port: o.port, targetPort: o.targetPort }] } })
  }
  return stringify({
    apiVersion: 'apps/v1',
    kind: 'Deployment',
    metadata: { name: o.name, namespace: ns },
    spec: {
      replicas: o.replicas,
      selector: { matchLabels: o.labels },
      template: {
        metadata: { labels: o.labels },
        spec: { containers: [{ name: o.container, image: o.template.image, ports: [{ containerPort: o.port }], resources: { requests: o.template.requests, limits: o.template.limits } }] },
      },
    },
  })
}

function applyYaml(w: World, text: string, verb = 'configured'): Result {
  const k = w.k8s!
  let out = ''
  for (const doc of parseAllDocuments(text)) {
    if ('errors' in doc && doc.errors.length) return { out, err: `error: error parsing YAML: ${doc.errors[0].message.split('\n')[0]}\n`, code: 1 }
    // biome-ignore lint: the shape comes from the learner's file, so every field is checked before use
    const o = ('toJS' in doc ? doc.toJS() : null) as any
    if (!o) continue
    const n = o.metadata?.name
    if (o.kind === 'Service') {
      const s = k.services.find((x) => x.name === n)
      if (!s) return { out, err: `The simulator can only change the existing services: ${k.services.map((x) => x.name).join(', ')}\n`, code: 1 }
      const before = JSON.stringify(s)
      s.selector = o.spec?.selector ?? {}
      s.port = o.spec?.ports?.[0]?.port ?? s.port
      s.targetPort = o.spec?.ports?.[0]?.targetPort ?? s.targetPort
      out += `service/${n} ${before === JSON.stringify(s) ? 'unchanged' : verb}\n`
    } else if (o.kind === 'Deployment') {
      const d = k.deployments.find((x) => x.name === n)
      if (!d) return { out, err: `The simulator can only change the existing deployments: ${k.deployments.map((x) => x.name).join(', ')}\n`, code: 1 }
      const spec = o.spec?.template?.spec?.containers?.[0]
      if (!spec?.image) return { out, err: `The Deployment "${n}" is invalid: spec.template.spec.containers: Required value\n`, code: 1 }
      const limit = spec.resources?.limits?.memory
      if (limit !== undefined && Number.isNaN(mib(String(limit)))) return { out, err: `The Deployment "${n}" is invalid: quantities must match the regular expression, for example 512Mi\n`, code: 1 }
      const scaled = o.spec.replicas !== undefined && o.spec.replicas !== d.replicas
      if (scaled) scale(d, Number(o.spec.replicas))
      const changed = rollout(w, d, { image: String(spec.image), requests: spec.resources?.requests ?? {}, limits: spec.resources?.limits ?? {} })
      out += `deployment.apps/${n} ${changed || scaled ? verb : 'unchanged'}\n`
    } else out += `(The simulator skips the ${o.kind ?? 'unknown'} "${n ?? '?'}".)\n`
  }
  return { out }
}

function get(c: Ctx, k: K8sState, rest: string[], flags: Set<string>, values: Record<string, string>): Result {
  const w = c.w
  const targets = rest.flatMap((r) => (r.includes('/') ? [r.split('/') as [string, string]] : []))
  const kinds = targets.length ? targets.map((t) => t[0]) : (rest[0] ?? '').split(',')
  const wanted = targets.length ? targets.map((t) => t[1]) : rest.slice(1)
  const output = values.o ?? values.output
  const label = values.l ?? values.selector
  const selector: Labels = Object.fromEntries((label ?? '').split(',').filter(Boolean).map((x) => x.split(/==?/) as [string, string]))
  if (!kinds[0]) return { err: 'You must specify the type of resource to get, for example: kubectl get pods\n', code: 1 }
  if (values.n && values.n !== k.namespace) return { err: `No resources found in ${values.n} namespace.\n` }
  const chunks: string[] = []
  const list = kinds.flatMap((x) => (KINDS[x] === 'all' ? ['pod', 'service', 'deployment', 'replicaset'] : [KINDS[x] ?? x]))
  for (const kind of list) {
    const only = <T extends { name: string }>(all: T[]) => (wanted.length ? all.filter((x) => wanted.includes(x.name)) : all)
    let rows: string[][] = []
    if (kind === 'pod') {
      const found = only(pods(w)).filter((p) => matches(p.labels, selector))
      if (wanted.length && !found.length) return notFound('pod', wanted[0])
      if (found.length) {
        rows = [['NAME', 'READY', 'STATUS', 'RESTARTS', 'AGE'], ...found.map((p) => [p.name, p.ready ? '1/1' : '0/1', p.status, p.restarts ? `${p.restarts} (41s ago)` : '0', age(w, p.created)])]
        if (output === 'wide') rows.forEach((r, i) => r.push(...(i ? [found[i - 1].ip, 'node-1'] : ['IP', 'NODE'])))
        if (flags.has('show-labels')) rows.forEach((r, i) => r.push(i ? pairs(found[i - 1].labels) : 'LABELS'))
      }
    } else if (kind === 'deployment') {
      const found = only(k.deployments).filter((d) => matches(d.labels, selector))
      if (wanted.length && !found.length) return notFound('deployment', wanted[0])
      if (output === 'yaml') chunks.push(found.map((d) => yamlOf(d, k.namespace)).join('---\n'))
      else if (found.length) {
        rows = [['NAME', 'READY', 'UP-TO-DATE', 'AVAILABLE', 'AGE'], ...found.map((d) => {
          const ready = pods(w).filter((p) => p.d === d && p.ready).length
          return [d.name, `${ready}/${d.replicas}`, String(d.current.pods.length), String(ready), age(w, d.created)]
        })]
        if (output === 'wide') rows.forEach((r, i) => r.push(...(i ? [found[i - 1].container, found[i - 1].template.image, pairs(found[i - 1].labels)] : ['CONTAINERS', 'IMAGES', 'SELECTOR'])))
      }
    } else if (kind === 'replicaset') {
      rows = [['NAME', 'DESIRED', 'CURRENT', 'READY', 'AGE'], ...k.deployments.flatMap((d) => [d.current, ...(d.stable ? [d.stable] : [])].map((s) => {
        const n = String(s.pods.length)
        return [`${d.name}-${s.hash}`, n, n, health(k, d, s.template) === 'ok' ? n : '0', age(w, s.created)]
      }))]
    } else if (kind === 'service') {
      const found = only(k.services)
      if (wanted.length && !found.length) return notFound('service', wanted[0])
      if (output === 'yaml') chunks.push(found.map((s) => yamlOf(s, k.namespace)).join('---\n'))
      else {
        rows = [['NAME', 'TYPE', 'CLUSTER-IP', 'EXTERNAL-IP', 'PORT(S)', 'AGE'], ...found.map((s) => [s.name, 'ClusterIP', s.clusterIP, '<none>', `${s.port}/TCP`, age(w, s.created)])]
        if (output === 'wide') rows.forEach((r, i) => r.push(i ? pairs(found[i - 1].selector) : 'SELECTOR'))
      }
    } else if (kind === 'endpoints' || kind === 'endpointslice') {
      const slice = kind === 'endpointslice'
      const byLabel = selector['kubernetes.io/service-name']
      const found = only(k.services).filter((s) => !byLabel || s.name === byLabel)
      rows = [slice ? ['NAME', 'ADDRESSTYPE', 'PORTS', 'ENDPOINTS', 'AGE'] : ['NAME', 'ENDPOINTS', 'AGE'], ...found.map((s) => {
        const e = endpoints(w, s)
        return slice
          ? [`${s.name}-${name(s.name, 5)}`, 'IPv4', e.length ? String(s.targetPort) : '<unset>', e.map((p) => p.ip).join(',') || '<unset>', age(w, s.created)]
          : [s.name, e.map((p) => `${p.ip}:${s.targetPort}`).join(',') || '<none>', age(w, s.created)]
      })]
    } else if (kind === 'event') {
      const all = pods(w).flatMap((p) => podEvents(w, p).map((e) => [e[2], e[0], e[1], `pod/${p.name}`, e[4]]))
      rows = [['LAST SEEN', 'TYPE', 'REASON', 'OBJECT', 'MESSAGE'], ...all]
    } else if (kind === 'node') rows = [['NAME', 'STATUS', 'ROLES', 'AGE', 'VERSION'], ['node-1', 'Ready', '<none>', '38d', 'v1.36.1'], ['node-2', 'Ready', '<none>', '38d', 'v1.36.1']]
    else if (kind === 'namespace') rows = [['NAME', 'STATUS', 'AGE'], ['default', 'Active', '38d'], ['kube-system', 'Active', '38d'], [k.namespace, 'Active', '31d']]
    else return { err: `error: the server doesn't have a resource type "${kind}" (at least not in the simulator)\n`, code: 1 }
    if (rows.length) chunks.push(table(list.length > 1 ? rows.map((r, i) => (i ? [`${kind === 'deployment' || kind === 'replicaset' ? `${kind}.apps` : kind}/${r[0]}`, ...r.slice(1)] : r)) : rows))
  }
  const text = chunks.join('\n')
  if (!text) return { err: `No resources found in ${k.namespace} namespace.\n` }
  return { out: text, err: flags.has('w') || flags.has('watch') ? '(Nothing changes by itself in the simulator, so --watch stops here.)\n' : '' }
}

function describe(c: Ctx, k: K8sState, rest: string[], label?: string): Result {
  const w = c.w
  let [kindName = '', target] = rest
  if (kindName.includes('/')) [kindName, target] = kindName.split('/')
  const kind = KINDS[kindName]
  if (kind === 'pod') {
    const all = pods(w).filter((p) => (label ? pairs(p.labels).includes(label) : true))
    const found = target ? all.filter((p) => p.name.startsWith(target)) : all
    if (!found.length) return notFound('pod', target ?? '')
    return {
      out: found
        .map((p) => {
          const t = p.set.template
          const last = ['      Reason:       OOMKilled', '      Exit Code:    137']
          const state = {
            ok: ['    State:          Running'],
            image: ['    State:          Waiting', '      Reason:       ImagePullBackOff'],
            oom: ['    State:          Waiting', '      Reason:       CrashLoopBackOff', '    Last State:     Terminated', ...last],
          }[p.health]
          const res = (title: string, r: Template['limits']) => (Object.keys(r).length ? [`    ${title}:`, ...Object.entries(r).map(([a, b]) => `      ${a}:  ${b}`)] : [])
          return `${unlines([
            `Name:             ${p.name}`,
            `Namespace:        ${k.namespace}`,
            'Node:             node-1/172.18.0.2',
            `Labels:           ${Object.entries(p.labels).map(([a, b]) => `${a}=${b}`).join('\n                  ')}`,
            `Status:           ${p.health === 'image' ? 'Pending' : 'Running'}`,
            `IP:               ${p.ip}`,
            `Controlled By:    ReplicaSet/${p.d.name}-${p.set.hash}`,
            'Containers:',
            `  ${p.d.container}:`,
            `    Image:          ${t.image}`,
            `    Port:           ${p.d.port}/TCP`,
            ...state,
            `    Ready:          ${p.ready ? 'True' : 'False'}`,
            `    Restart Count:  ${p.restarts}`,
            ...res('Limits', t.limits),
            ...res('Requests', t.requests),
            'Events:',
          ])}${eventTable(podEvents(w, p))}`
        })
        .join('\n\n'),
    }
  }
  if (kind === 'service') {
    const s = k.services.find((x) => x.name === target)
    if (!s) return notFound('service', target ?? '')
    return {
      out: unlines([
        `Name:              ${s.name}`,
        `Namespace:         ${k.namespace}`,
        `Selector:          ${pairs(s.selector) || '<none>'}`,
        'Type:              ClusterIP',
        `IP:                ${s.clusterIP}`,
        `Port:              http  ${s.port}/TCP`,
        `TargetPort:        ${s.targetPort}/TCP`,
        `Endpoints:         ${endpoints(w, s).map((p) => `${p.ip}:${s.targetPort}`).join(',')}`,
      ]),
    }
  }
  if (kind === 'deployment') {
    const d = k.deployments.find((x) => x.name === target)
    if (!d) return notFound('deployment', target ?? '')
    const ready = pods(w).filter((p) => p.d === d && p.ready).length
    return {
      out: unlines([
        `Name:                   ${d.name}`,
        `Namespace:              ${k.namespace}`,
        `Selector:               ${pairs(d.labels)}`,
        `Replicas:               ${d.replicas} desired | ${d.current.pods.length} updated | ${ready} available | ${d.replicas - ready} unavailable`,
        'StrategyType:           RollingUpdate',
        'RollingUpdateStrategy:  0 max unavailable, 1 max surge',
        'Pod Template:',
        `  Labels:  ${pairs(d.labels)}`,
        '  Containers:',
        `   ${d.container}:`,
        `    Image:   ${d.template.image}`,
        `    Limits:  ${pairs(d.template.limits as Labels) || '<none>'}`,
      ]),
    }
  }
  return { err: 'In the simulator: kubectl describe pod|service|deployment NAME\n', code: 1 }
}

export const kubectl: Command = (c) => {
  const w = c.w
  const k = w.k8s!
  const { flags, values, rest } = options(c.args, 'n o l f c tail output selector namespace limits requests replicas to-revision revision sort-by context timeout filename type patch container')
  if (values.namespace) values.n = values.namespace
  if (values.n && values.n !== k.namespace && rest[0] !== 'get') return { err: `Error from server (NotFound): nothing here in the namespace "${values.n}"\n`, code: 1 }
  const [verb, ...args] = rest
  const deployment = (from: string[]): Deployment | undefined => {
    const words = from.flatMap((x) => x.split('/'))
    return k.deployments.find((d) => words.includes(d.name))
  }
  const missing = (from: string[]) => notFound('deployment', from.flatMap((x) => x.split('/')).filter((x) => !KINDS[x])[0] ?? '')
  switch (verb) {
    case 'get':
      return get(c, k, args, flags, values)
    case 'describe':
      return describe(c, k, args, values.l ?? values.selector)
    case 'logs': {
      // "kubectl logs -f POD": here -f means follow and has no value.
      const target = args[0] ?? values.f
      if (!target && !values.l) return { err: 'error: expected a pod, for example: kubectl logs POD\n', code: 1 }
      const all = pods(w)
      const d = target ? deployment([target]) : undefined
      const p = d && target.includes('/') ? all.find((x) => x.d === d) : values.l ? all.find((x) => pairs(x.labels).includes(values.l)) : all.find((x) => x.name === target)
      if (!p) return notFound('pod', target ?? '')
      if (p.health === 'image') return { err: `Error from server (BadRequest): container "${p.d.container}" in pod "${p.name}" is waiting to start: trying and failing to pull image\n`, code: 1 }
      const previous = flags.has('previous') || (flags.has('p') && !flags.has('patch')) || c.args.includes('-p')
      if (previous && p.health === 'ok') return { err: `Error from server (BadRequest): previous terminated container "${p.d.container}" in pod "${p.name}" not found\n`, code: 1 }
      let log = k.logs(p.d, p.health === 'ok')
      if (p.health === 'oom' && !previous) log = log.slice(0, 3)
      const n = Number(values.tail ?? 0)
      return { out: unlines(n > 0 ? log.slice(-n) : log) }
    }
    case 'rollout': {
      const [action, ...names] = args
      const d = deployment(names)
      if (!d) return missing(names)
      if (action === 'status') {
        if (health(k, d, d.template) === 'ok') return { out: `deployment "${d.name}" successfully rolled out\n` }
        const text = d.stable ? `${d.current.pods.length} out of ${d.replicas} new replicas have been updated` : `0 of ${d.replicas} updated replicas are available`
        return { out: `Waiting for deployment "${d.name}" rollout to finish: ${text}...\n`, err: 'error: timed out waiting for the condition\n', code: 1 }
      }
      if (action === 'history') {
        const rev = Number(values.revision ?? 0)
        const one = d.history.find((h) => h.revision === rev)
        if (one) return { out: `deployment.apps/${d.name} with revision #${rev}\nPod Template:\n  Containers:\n   ${d.container}:\n    Image:\t${one.template.image}\n` }
        return { out: `deployment.apps/${d.name} \n${table([['REVISION', 'IMAGE'], ...d.history.map((h) => [String(h.revision), h.template.image])])}(The real command shows CHANGE-CAUSE here. Use --revision=N to see the image.)\n` }
      }
      if (action === 'undo') {
        const to = Number(values['to-revision'] ?? 0)
        const target = to ? d.history.find((h) => h.revision === to) : d.history[d.history.length - 2]
        if (!target) return { err: `error: no rollout history found for deployment "${d.name}"\n`, code: 1 }
        rollout(w, d, target.template)
        return { out: `deployment.apps/${d.name} rolled back\n` }
      }
      if (action === 'restart') {
        const set = podSet(d, d.template, d.current.pods.length, w.clock, d.history.length + w.history.length)
        d.current = set
        return { out: `deployment.apps/${d.name} restarted\n` }
      }
      return { err: 'In the simulator: kubectl rollout status|history|undo|restart deployment/NAME\n', code: 1 }
    }
    case 'set': {
      const [what, ...names] = args
      if (what === 'selector') {
        const words = names.flatMap((x) => (x.includes('=') ? [x] : x.split('/')))
        const s = k.services.find((x) => words.includes(x.name))
        const labels = words.filter((x) => x.includes('=')).flatMap((x) => x.split(','))
        if (!s) return notFound('service', words.filter((x) => !KINDS[x] && !x.includes('='))[0] ?? '')
        if (!labels.length) return { err: 'error: a selector is required, for example: kubectl set selector service NAME app=orders\n', code: 1 }
        s.selector = Object.fromEntries(labels.map((x) => x.split('=') as [string, string]))
        return { out: `service/${s.name} selector updated\n` }
      }
      const d = deployment(names)
      if (!d) return missing(names)
      if (what === 'image') {
        const change = names.find((x) => x.includes('='))
        if (!change) return { err: 'error: one or more CONTAINER=IMAGE pairs are required\n', code: 1 }
        const [container, image] = change.split('=')
        if (container !== d.container && container !== '*') return { err: `error: unable to find container named "${container}"\n`, code: 1 }
        rollout(w, d, { ...d.template, image })
        return { out: `deployment.apps/${d.name} image updated\n` }
      }
      if (what === 'resources') {
        const read = (s?: string) => Object.fromEntries((s ?? '').split(',').filter(Boolean).map((x) => x.split('=') as [string, string]))
        const limits = { ...d.template.limits, ...read(values.limits) }
        const requests = { ...d.template.requests, ...read(values.requests) }
        if (!values.limits && !values.requests) return { err: 'error: you must specify an update to requests or limits, for example --limits=memory=512Mi\n', code: 1 }
        if (Number.isNaN(mib(limits.memory)) || Number.isNaN(mib(requests.memory))) return { err: 'error: quantities must match the regular expression, for example 512Mi\n', code: 1 }
        if (mib(requests.memory) > mib(limits.memory) && requests.memory) return { err: `The Deployment "${d.name}" is invalid: spec.template.spec.containers[0].resources.requests: Invalid value: "${requests.memory}": must be less than or equal to memory limit of ${limits.memory}\n`, code: 1 }
        rollout(w, d, { ...d.template, limits, requests })
        return { out: `deployment.apps/${d.name} resource requirements updated\n` }
      }
      return { err: 'In the simulator: kubectl set image|resources|selector ...\n', code: 1 }
    }
    case 'scale': {
      const d = deployment(args)
      if (!d) return missing(args)
      if (values.replicas === undefined) return { err: 'error: --replicas is required\n', code: 1 }
      scale(d, Number(values.replicas))
      return { out: `deployment.apps/${d.name} scaled\n` }
    }
    case 'delete': {
      const words = args.flatMap((x) => x.split('/'))
      const p = pods(w).find((x) => words.includes(x.name))
      if (!p) return KINDS[words[0]] === 'pod' ? notFound('pod', words[1] ?? '') : { err: 'The simulator deletes only pods. Look at what happens after that.\n', code: 1 }
      p.set.pods = p.set.pods.map((x) => (x === p.name ? `${p.d.name}-${p.set.hash}-${name(p.name + w.history.length, 5)}` : x))
      return { out: `pod "${p.name}" deleted from ${k.namespace} namespace\n` }
    }
    case 'apply': {
      const target = values.f ?? values.filename ?? (flags.has('k') ? (args[0] ?? '.') : undefined)
      if (!target) return { err: 'error: must specify one of -f and -k\n', code: 1 }
      const hit = find(w, target, c.user)
      if ('error' in hit) return { err: `error: the path "${target}" does not exist\n`, code: 1 }
      const files = hit.node.type === 'dir' ? Object.keys(hit.node.children).filter((n) => /\.ya?ml$/.test(n) && n !== 'kustomization.yaml').map((n) => `${hit.abs}/${n}`) : [hit.abs]
      let out = ''
      for (const f of files) {
        const got = read(w, f, c.user)
        if ('error' in got) return { out, err: `error: ${f}: ${got.error}\n`, code: 1 }
        const r = applyYaml(w, got.text)
        out += r.out ?? ''
        if (r.err) return { out, err: r.err, code: 1 }
      }
      return { out }
    }
    case 'edit': {
      const words = args.flatMap((x) => x.split('/'))
      const o = KINDS[words[0]] === 'service' ? k.services.find((s) => words.includes(s.name)) : deployment(args)
      if (!o) return notFound(KINDS[words[0]] ?? 'deployment', words[1] ?? '')
      return { edit: { title: `kubectl edit ${o.name}`, text: yamlOf(o, k.namespace), save: (text) => applyYaml(w, text, 'edited') } }
    }
    case 'patch': {
      return { err: 'The simulator has no patch. Use: kubectl edit, kubectl set, or nano and kubectl apply -f\n', code: 1 }
    }
    case 'top': {
      const all = pods(w).filter((p) => p.ready)
      return { out: table([['NAME', 'CPU(cores)', 'MEMORY(bytes)'], ...all.map((p) => [p.name, '12m', `${p.d.needs - 30}Mi`])]) }
    }
    case 'config':
      if (args[0] === 'current-context') return { out: `${k.context}\n` }
      if (args[0] === 'get-contexts') return { out: table([['CURRENT', 'NAME', 'NAMESPACE'], ['*', k.context, k.namespace]]) }
      return { out: 'Context modified.\n' }
    case 'explain':
      return { out: `The simulator has no API documentation. On a real machine: kubectl explain ${args[0] ?? 'pod'}\n` }
    case 'exec':
    case 'port-forward':
    case 'run':
    case 'debug':
      return { err: `The simulator cannot run "kubectl ${verb}". To call the service, use curl with its public address.\n`, code: 1 }
    default:
      return { err: 'In the simulator: kubectl get | describe | logs | rollout | set | scale | delete pod | edit | apply -f\n', code: 1 }
  }
}
