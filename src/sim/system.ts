import { deletedButOpen, diskUsed, human, read, sizeOf } from './fs'
import { lines, options, unlines } from './options'
import type { Command, Ctx, HttpRequest, Proc, Service, World } from './types'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const two = (n: number) => String(n).padStart(2, '0')
export const clockTime = (d: Date) => `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`
export const journalStamp = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${two(d.getUTCDate())} ${clockTime(d)}`

const ps: Command = (c) => {
  const joined = c.args.join(' ')
  const pid = /-?p\s*(\d+)/.exec(joined)?.[1]
  let procs = [...c.w.procs].sort((a, b) => a.pid - b.pid)
  if (pid) procs = procs.filter((p) => p.pid === Number(pid))
  if (/-o\s*\S+/.test(joined)) {
    const cols = /-o\s*(\S+)/.exec(joined)![1].split(',').map((x) => x.replace('=', ''))
    const get = (p: Proc, k: string) => ({ user: p.user, pid: String(p.pid), cmd: p.cmd, args: p.cmd, comm: p.cmd.split(' ')[0].split('/').pop()!, lstart: `Dec 20 ${p.start}` })[k] ?? '?'
    return { out: unlines(procs.map((p) => cols.map((k) => get(p, k)).join(' '))), code: procs.length ? 0 : 1 }
  }
  if (/aux/.test(joined)) {
    return {
      out: unlines([
        'USER         PID %CPU %MEM COMMAND',
        ...procs.map((p) => `${p.user.padEnd(9)} ${String(p.pid).padStart(6)} ${(p.cpu ?? 0).toFixed(1).padStart(4)} ${(p.mem ?? 0.1).toFixed(1).padStart(4)} ${p.cmd}`),
      ]),
    }
  }
  if (/-\w*e|-\w*f|-p/.test(joined)) {
    return {
      out: unlines(['UID          PID    PPID  STIME CMD', ...procs.map((p) => `${p.user.padEnd(9)} ${String(p.pid).padStart(6)} ${'1'.padStart(7)}  ${p.start.padEnd(5)} ${p.cmd}`)]),
      code: procs.length ? 0 : 1,
    }
  }
  return { out: '    PID TTY          TIME CMD\n   3011 pts/0    00:00:00 bash\n' + `${c.args.length ? '' : '(ps alone shows only this terminal. Use: ps aux)\n'}` }
}

const commandName = (p: Proc) => p.cmd.split(' ')[0].split('/').pop()!.replace(/:$/, '')

const ss: Command = (c) => {
  const { flags } = options(c.args)
  const show = flags.has('p')
  const rows = c.w.procs
    .flatMap((p) => (p.ports ?? []).map((x) => ({ p, ...x })))
    .sort((a, b) => a.port - b.port)
    .map(({ p, addr, port }) => {
      const visible = c.user === 'root' || p.user === c.user
      return `LISTEN 0      ${port === 22 ? '128' : '100'} ${`${addr}:${port}`.padStart(21)} ${(addr === '*' ? '*:*' : '0.0.0.0:*').padStart(18)}  ${show && visible ? `users:(("${commandName(p)}",pid=${p.pid},fd=19))` : ''}`.trimEnd()
    })
  const note = show && c.user !== 'root' ? '(Without sudo you see only your own processes in the last column.)\n' : ''
  return { out: `State  Recv-Q Send-Q    Local Address:Port      Peer Address:Port  ${show ? 'Process' : ''}\n${unlines(rows)}`, err: note }
}

const lsof: Command = (c) => {
  const all = c.args.join(' ')
  const visible = (p: Proc) => c.user === 'root' || p.user === c.user
  if (all.includes('+L1') || /deleted/.test(all)) {
    const rows = deletedButOpen(c.w).filter(({ proc }) => visible(proc))
    if (!rows.length) return { code: 1 }
    return { out: unlines(['COMMAND   PID   USER   SIZE/OFF NLINK NAME', ...rows.map(({ proc, file }) => `${commandName(proc).padEnd(8)} ${proc.pid} ${proc.user.padEnd(7)} ${sizeOf(file)} 0 (deleted)`)]) }
  }
  const port = /:(\d+)/.exec(all)?.[1]
  const rows = c.w.procs.filter(visible).flatMap((p) => (p.ports ?? []).filter((x) => !port || x.port === Number(port)).map((x) => `${commandName(p).padEnd(8)} ${p.pid} ${p.user.padEnd(8)} 19u IPv4 TCP ${x.addr}:${x.port} (LISTEN)`))
  if (!rows.length) return { code: 1, err: c.user === 'root' ? '' : '(Without sudo you see only your own processes.)\n' }
  return { out: unlines(['COMMAND   PID USER     FD  TYPE NODE NAME', ...rows]) }
}

function stopProcess(w: World, proc: Proc, signal: number) {
  w.procs = w.procs.filter((p) => p !== proc)
  const service = Object.values(w.services).find((s) => s.pid === proc.pid && s.state === 'active')
  if (!service) return
  service.pid = undefined
  if (signal === 9) {
    log(w, service, `${service.name}.service: Main process exited, code=killed, status=9/KILL`)
    log(w, service, `${service.name}.service: Scheduled restart job, restart counter is at 1.`)
    startService(w, service)
  } else {
    service.state = 'inactive'
    service.since = clockTime(w.clock)
    log(w, service, `${service.name}.service: Deactivated successfully.`)
  }
}

const SIGNALS: Record<string, number> = { TERM: 15, KILL: 9, INT: 2, HUP: 1, QUIT: 3 }

const kill: Command = (c) => {
  let signal = 15
  const pids: string[] = []
  const args = [...c.args]
  while (args.length) {
    const a = args.shift()!
    if (a === '-s') signal = SIGNALS[(args.shift() ?? '').replace(/^SIG/, '')] ?? 15
    else if (/^-\d+$/.test(a)) signal = Number(a.slice(1))
    else if (/^-[A-Z]+$/.test(a)) signal = SIGNALS[a.slice(1).replace(/^SIG/, '')] ?? 15
    else pids.push(a)
  }
  if (!pids.length) return { err: 'kill: usage: kill [-s sigspec | -signum] pid\n', code: 2 }
  let err = ''
  for (const pid of pids) {
    const proc = c.w.procs.find((p) => p.pid === Number(pid))
    if (!/^\d+$/.test(pid)) err += `bash: kill: ${pid}: arguments must be process or job IDs\n`
    else if (!proc) err += `bash: kill: (${pid}) - No such process\n`
    else if (c.user !== 'root' && proc.user !== c.user) err += `bash: kill: (${pid}) - Operation not permitted\n`
    else if (proc.pid === 1 || /sshd/.test(proc.cmd)) err += `The simulator protects process ${pid}. On a real server you would now be locked out.\n`
    else if (signal !== 3 && signal !== 1) stopProcess(c.w, proc, signal)
  }
  return { err, code: err ? 1 : 0 }
}

const pgrep: Command = (c) => {
  const { flags, rest } = options(c.args)
  const hits = c.w.procs.filter((p) => (flags.has('f') || flags.has('a') ? p.cmd : commandName(p)).includes(rest[0] ?? ''))
  return { out: unlines(hits.map((p) => `${p.pid}${flags.has('a') ? ` ${p.cmd}` : ''}`)), code: hits.length ? 0 : 1 }
}

const pkill: Command = (c) => {
  const signal = c.args.find((a) => /^-(9|KILL|SIGKILL)$/.test(a)) ? '-9' : '-15'
  const pattern = c.args.filter((a) => !a.startsWith('-'))[0]
  if (!pattern) return { err: 'pkill: no matching criteria specified\n', code: 2 }
  const full = c.args.includes('-f')
  const hits = c.w.procs.filter((p) => (full ? p.cmd : commandName(p)).includes(pattern))
  return hits.length ? kill({ ...c, args: [signal, ...hits.map((p) => String(p.pid))] }) : { code: 1 }
}

function log(w: World, s: Service, text: string, from = 'systemd[1]') {
  s.log.push(`${journalStamp(w.clock)} ${w.host} ${from}: ${text}`)
}

export function startService(w: World, s: Service): boolean {
  log(w, s, `Starting ${s.name}.service - ${s.description}...`)
  const result = s.start(w)
  const pid = w.nextPid
  w.nextPid += 7
  const app = `${s.name === 'nginx' ? 'nginx' : 'java'}[${pid}]`
  for (const l of result.log) log(w, s, l, app)
  s.since = clockTime(w.clock)
  if (!result.ok) {
    s.state = 'failed'
    s.pid = undefined
    log(w, s, `${s.name}.service: Main process exited, code=exited, status=1/FAILURE`)
    log(w, s, `${s.name}.service: Failed with result 'exit-code'.`)
    return false
  }
  s.state = 'active'
  s.pid = pid
  w.procs.push({ ...result.proc, pid, start: clockTime(w.clock).slice(0, 5) })
  log(w, s, `Started ${s.name}.service - ${s.description}.`)
  return true
}

function stopService(w: World, s: Service) {
  w.procs = w.procs.filter((p) => p.pid !== s.pid)
  if (s.state === 'active') log(w, s, `Stopped ${s.name}.service - ${s.description}.`)
  s.pid = undefined
  s.state = 'inactive'
  s.since = clockTime(w.clock)
}

const systemctl: Command = (c) => {
  const { flags, rest } = options(c.args)
  const w = c.w
  const [verb = 'list-units', ...names] = rest
  const services = Object.values(w.services)
  if (flags.has('failed') || verb === 'list-units') {
    const list = services.filter((s) => (flags.has('failed') ? s.state === 'failed' : true))
    return {
      out: unlines([
        '  UNIT                      ACTIVE   DESCRIPTION',
        ...list.map((s) => `${s.state === 'failed' ? '●' : ' '} ${`${s.name}.service`.padEnd(25)} ${s.state.padEnd(8)} ${s.description}`),
        '',
        `${list.length} units listed.`,
      ]),
    }
  }
  if (verb === 'daemon-reload') return c.user === 'root' ? {} : denied()
  if (!names.length) return { err: `usage: systemctl ${verb} NAME\n`, code: 1 }
  let out = ''
  let err = ''
  let code = 0
  for (const raw of names) {
    const name = raw.replace(/\.service$/, '')
    const s = w.services[name]
    if (!s) {
      const text = verb === 'status' ? `Unit ${name}.service could not be found.\n` : `Failed to ${verb} ${name}.service: Unit ${name}.service not found.\n`
      return { err: text, code: verb === 'status' ? 4 : 5 }
    }
    switch (verb) {
      case 'status': {
        const state = { active: 'active (running)', failed: 'failed (Result: exit-code)', inactive: 'inactive (dead)' }[s.state]
        const proc = w.procs.find((p) => p.pid === s.pid)
        out += unlines([
          `${s.state === 'inactive' ? '○' : s.state === 'failed' ? '×' : '●'} ${name}.service - ${s.description}`,
          `     Loaded: loaded (/etc/systemd/system/${name}.service; ${s.enabled ? 'enabled' : 'disabled'})`,
          `     Active: ${state} since Sun 2026-12-20 ${s.since} UTC`,
          ...(proc ? [`   Main PID: ${proc.pid} (${commandName(proc)})`] : []),
          '',
          ...s.log.slice(-10),
        ])
        code = s.state === 'active' ? 0 : 3
        break
      }
      case 'is-active':
        if (!flags.has('quiet') && !flags.has('q')) out += `${s.state}\n`
        code = s.state === 'active' ? 0 : 3
        break
      case 'is-enabled':
        out += s.enabled ? 'enabled\n' : 'disabled\n'
        code = s.enabled ? 0 : 1
        break
      case 'cat':
        return { ...readUnit(c, name) }
      case 'start':
      case 'restart':
      case 'stop':
      case 'reload':
      case 'enable':
      case 'disable': {
        if (c.user !== 'root') return denied(`Failed to ${verb} ${name}.service: `)
        if (verb === 'enable' || verb === 'disable') {
          s.enabled = verb === 'enable'
          if (verb === 'enable') out += `Created symlink /etc/systemd/system/multi-user.target.wants/${name}.service.\n`
          if (!flags.has('now')) break
        }
        if (verb === 'reload') {
          const r = s.reload?.(w)
          if (!r) err += `Failed to reload ${name}.service: Job type reload is not applicable for unit ${name}.service.\n`
          else {
            for (const l of r.log) log(w, s, l)
            if (!r.ok) err += `Job for ${name}.service failed.\nSee "systemctl status ${name}.service" and "journalctl -xeu ${name}.service" for details.\n`
          }
          if (err) code = 1
          break
        }
        if (verb === 'stop' || verb === 'disable') {
          stopService(w, s)
          break
        }
        if (s.state === 'active' && verb !== 'restart') break
        if (s.state === 'active') stopService(w, s)
        if (!startService(w, s)) {
          err += `Job for ${name}.service failed because the control process exited with error code.\nSee "systemctl status ${name}.service" and "journalctl -xeu ${name}.service" for details.\n`
          code = 1
        }
        break
      }
      default:
        return { err: `Unknown command verb '${verb}'.\n`, code: 1 }
    }
  }
  return { out, err, code }
}

function readUnit(c: Ctx, name: string) {
  const path = `/etc/systemd/system/${name}.service`
  const got = read(c.w, path, 'root')
  return 'error' in got ? { err: `No files found for ${name}.service.\n`, code: 1 } : { out: `# ${path}\n${got.text}` }
}

const denied = (prefix = '') => ({ err: `${prefix}Interactive authentication required.\n(You need sudo for this.)\n`, code: 1 })

const journalctl: Command = (c) => {
  if (c.args.some((a) => a.startsWith('--vacuum'))) {
    return c.user === 'root' ? { out: 'Vacuuming done, freed 0B of archived journals from /var/log/journal.\n' } : denied()
  }
  const args = c.args.map((a) => (/^-xe?u?$/.test(a) ? a.replace(/[xe]/g, '') : a)).filter((a) => a !== '-' && a !== '-e')
  const { flags, values } = options(args, 'u n p unit since until lines b')
  const unit = (values.u ?? values.unit)?.replace(/\.service$/, '')
  if (unit && !c.w.services[unit]) return { out: '-- No entries --\n' }
  const services = unit ? [c.w.services[unit]] : Object.values(c.w.services)
  let all = services.flatMap((s) => s.log)
  if (!unit) all.sort()
  if (values.p) all = all.filter((l) => /ERROR|FAILURE|Failed|emerg|FATAL/.test(l))
  const n = Number(values.n ?? values.lines ?? 0)
  if (n) all = all.slice(-n)
  return { out: all.length ? unlines(all) : '-- No entries --\n', err: flags.has('f') ? '(No new lines arrive in the simulator, so -f stops here.)\n' : '' }
}

const df: Command = (c) => {
  const h = c.args.some((a) => /^-\w*h/.test(a))
  const disk = c.w.disk ?? { device: '/dev/vda1', total: 40 * 1024 ** 3, base: 9 * 1024 ** 3 }
  const used = Math.min(disk.total, c.w.disk ? diskUsed(c.w) : disk.base)
  const f = (n: number) => (h ? human(n) : String(Math.round(n / 1024)))
  const row = (dev: string, total: number, u: number, mount: string) =>
    `${dev.padEnd(14)} ${f(total).padStart(9)} ${f(u).padStart(9)} ${(total - u ? f(total - u) : '0').padStart(9)} ${`${Math.ceil((u / total) * 100)}%`.padStart(4)} ${mount}`
  return {
    out: unlines([
      `${'Filesystem'.padEnd(14)} ${(h ? 'Size' : '1K-blocks').padStart(9)} ${'Used'.padStart(9)} ${'Avail'.padStart(9)} Use% Mounted on`,
      row(disk.device, disk.total, used, '/'),
      row('tmpfs', 2 * 1024 ** 3, 1024 ** 2, '/run'),
    ]),
  }
}

export function nginxTest(w: World): { ok: boolean; out: string } {
  const hit = w.root.children.etc
  const conf = hit?.type === 'dir' ? hit.children.nginx : undefined
  const confd = conf?.type === 'dir' ? conf.children['conf.d'] : undefined
  if (confd?.type !== 'dir') return { ok: false, out: 'nginx: [emerg] no configuration found\n' }
  for (const [name, node] of Object.entries(confd.children)) {
    if (node.type !== 'file' || !name.endsWith('.conf')) continue
    let depth = 0
    const all = lines(node.content)
    for (const [i, raw] of all.entries()) {
      const l = raw.replace(/#.*/, '').trim()
      depth += (l.match(/{/g) ?? []).length - (l.match(/}/g) ?? []).length
      if (l && !/[;{}]$/.test(l)) {
        return { ok: false, out: `nginx: [emerg] directive "${l.split(/\s/)[0]}" is not terminated by ";" in /etc/nginx/conf.d/${name}:${i + 1}\nnginx: configuration file /etc/nginx/nginx.conf test failed\n` }
      }
    }
    if (depth !== 0) return { ok: false, out: `nginx: [emerg] unexpected end of file, expecting "}" in /etc/nginx/conf.d/${name}:${all.length}\nnginx: configuration file /etc/nginx/nginx.conf test failed\n` }
  }
  return { ok: true, out: 'nginx: the configuration file /etc/nginx/nginx.conf syntax is ok\nnginx: configuration file /etc/nginx/nginx.conf test is successful\n' }
}

const nginx: Command = (c) => {
  if (!c.w.services.nginx) return { err: 'nginx: command not found\n', code: 127 }
  if (c.args.includes('-t')) {
    if (c.user !== 'root') return { err: 'nginx: [alert] could not open error log file: open() "/var/log/nginx/error.log" failed (13: Permission denied)\n(You need sudo for this.)\n', code: 1 }
    const t = nginxTest(c.w)
    return { err: t.out, code: t.ok ? 0 : 1 }
  }
  if (c.args.includes('reload')) return systemctl({ ...c, args: ['reload', 'nginx'] })
  return { err: 'In the simulator use: nginx -t, or systemctl reload nginx\n', code: 1 }
}

const curl: Command = (c) => {
  const { flags, values, rest } = options(c.args, 'X d H m o w u A connect-timeout max-time request data header output write-out')
  const url = rest[0]
  if (!url) return { err: "curl: try 'curl --help' for more information\n", code: 2 }
  const m = /^(?:(https?):\/\/)?([^/:?]+)(?::(\d+))?(\/[^?]*)?(\?.*)?$/.exec(url)
  if (!m) return { err: `curl: (3) URL rejected: ${url}\n`, code: 3 }
  const port = Number(m[3] ?? (m[1] === 'https' ? 443 : 80))
  const method = values.X ?? values.request ?? (flags.has('I') ? 'HEAD' : (values.d ?? values.data) ? 'POST' : 'GET')
  const headers: Record<string, string> = {}
  for (let i = 0; i < c.args.length; i++) {
    if (c.args[i] !== '-H') continue
    const [k, ...v] = (c.args[i + 1] ?? '').split(':')
    headers[k.toLowerCase()] = v.join(':').trim()
  }
  const req: HttpRequest = { method, url, host: m[2], port, path: (m[4] ?? '/') + (m[5] ?? ''), headers, body: values.d ?? values.data }
  const local = ['localhost', '127.0.0.1', c.w.host].includes(req.host)
  const res = c.w.http?.(req, c.w) ?? { error: local ? 'refused' : 'dns' }
  if ('error' in res) {
    const [code, text] = {
      refused: [7, `Failed to connect to ${req.host} port ${port} after 0 ms: Could not connect to server`],
      timeout: [28, `Failed to connect to ${req.host} port ${port} after 10001 ms: Timeout was reached`],
      dns: [6, `Could not resolve host: ${req.host}`],
    }[res.error] as [number, string]
    const quiet = flags.has('s') && !flags.has('S')
    return { err: quiet ? '' : `curl: (${code}) ${text}\n`, code }
  }
  if (flags.has('f') && res.status >= 400) return { err: flags.has('s') && !flags.has('S') ? '' : `curl: (22) The requested URL returned error: ${res.status}\n`, code: 22 }
  const reason = { 200: 'OK', 201: 'Created', 400: 'Bad Request', 404: 'Not Found', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout' }[res.status] ?? ''
  const head = unlines([`HTTP/1.1 ${res.status} ${reason}`, ...Object.entries({ 'Content-Type': 'application/json', ...res.headers }).map(([k, v]) => `${k}: ${v}`), ''])
  let out = ''
  if (flags.has('i') || flags.has('I')) out += head
  if (!flags.has('I') && !(values.o ?? values.output)) out += res.body
  const format = values.w ?? values['write-out']
  if (format) out += format.replace('%{http_code}', String(res.status)).replace(/\\n/g, '\n')
  const verbose = flags.has('v') ? `* Connected to ${req.host} port ${port}\n> ${method} ${req.path} HTTP/1.1\n> Host: ${req.host}\n< HTTP/1.1 ${res.status} ${reason}\n` : ''
  return { out: out && !out.endsWith('\n') ? `${out}\n` : out, err: verbose }
}

export const system: Record<string, Command> = {
  ps,
  ss,
  netstat: ss,
  lsof,
  kill,
  pgrep,
  pkill,
  systemctl,
  journalctl,
  df,
  nginx,
  curl,
  wget: (c) => curl({ ...c, args: ['-s', ...c.args.filter((a) => !a.startsWith('-'))] }),
  free: () => ({ out: '               total        used        free      shared  buff/cache   available\nMem:           3.8Gi       1.6Gi       242Mi        11Mi       2.0Gi       1.9Gi\nSwap:             0B          0B          0B\n' }),
  uptime: ({ w }) => ({ out: ` ${clockTime(w.clock)} up 41 days,  3:12,  1 user,  load average: 0.42, 0.38, 0.35\n` }),
  nproc: () => ({ out: '2\n' }),
  top: (c) => ps({ ...c, args: ['aux'] }),
  nc: (c) => {
    const [host, port] = c.args.filter((a) => !a.startsWith('-'))
    const open = c.w.procs.some((p) => p.ports?.some((x) => x.port === Number(port)))
    if (!['localhost', '127.0.0.1', c.w.host].includes(host)) return { err: `nc: getaddrinfo for host "${host}" port ${port}: Name or service not known\n`, code: 1 }
    return open ? { err: `Connection to ${host} ${port} port [tcp/*] succeeded!\n` } : { err: `nc: connect to ${host} port ${port} (tcp) failed: Connection refused\n`, code: 1 }
  },
  java: () => ({ err: 'The simulator does not run Java by hand. Use systemctl to start the service.\n', code: 1 }),
}
