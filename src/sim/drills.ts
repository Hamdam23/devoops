import { diskFull, diskUsed, dir, file, find, read } from './fs'
import { endpoints, podSet, pods } from './kubectl'
import { nginxTest, startService } from './system'
import type { Deployment, FileNode, HttpResponse, Node, Proc, Service, Template, World } from './types'

export interface Drill {
  id: string
  title: string
  module: string
  level: 'Easy' | 'Medium' | 'Hard'
  minutes: number
  /** What you know at the start. */
  story: string[]
  goals: { text: string; done: (w: World) => boolean }[]
  hints: string[]
  /** Commands that solve the drill. The tests run them too. */
  solution: { cmd: string; why: string }[]
  debrief: string[]
  setup: () => World
}

const GB = 1024 ** 3
const json = (status: number, body: unknown): HttpResponse => ({ status, body: JSON.stringify(body) })
const at = (iso: string) => new Date(`2026-12-20T${iso}Z`)

function world(extra: { host: string; tree?: Record<string, Node>; services?: Service[]; procs?: Proc[] } & Partial<Pick<World, 'disk' | 'http' | 'docker' | 'k8s' | 'questions'>>): World {
  const home = '/home/deploy'
  const base: Record<string, Node> = {
    etc: dir({ hostname: file(`${extra.host}\n`), hosts: file('127.0.0.1 localhost\n'), 'os-release': file('PRETTY_NAME="Ubuntu 24.04.3 LTS"\nNAME="Ubuntu"\n') }),
    home: dir({ deploy: dir({}, 'deploy', 'deploy', 0o750) }),
    opt: dir({}),
    root: dir({}, 'root', 'root', 0o700),
    srv: dir({}),
    tmp: dir({}, 'root', 'root', 0o777),
    var: dir({ log: dir({}), lib: dir({}) }),
  }
  const root = dir(merge(base, extra.tree ?? {}))
  const w: World = {
    host: extra.host,
    user: 'deploy',
    home,
    cwd: home,
    env: { HOME: home, USER: 'deploy', PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8' },
    groups: {
      root: ['root'],
      deploy: ['deploy', 'adm'],
      orders: ['orders'],
      postgres: ['postgres'],
      'www-data': ['www-data', 'adm'],
    },
    root,
    procs: [
      { pid: 1, user: 'root', cmd: '/sbin/init', start: '07:02' },
      { pid: 702, user: 'root', cmd: 'sshd: /usr/sbin/sshd -D', start: '07:02', ports: [{ addr: '0.0.0.0', port: 22 }] },
      ...(extra.procs ?? []),
    ],
    nextPid: 4210,
    services: Object.fromEntries((extra.services ?? []).map((s) => [s.name, s])),
    disk: extra.disk,
    http: extra.http,
    docker: extra.docker,
    k8s: extra.k8s,
    questions: extra.questions ?? [],
    reads: new Set(),
    history: [],
    clock: at('10:14:00'),
  }
  return w
}

function merge(a: Record<string, Node>, b: Record<string, Node>): Record<string, Node> {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) {
    const old = out[k]
    out[k] = old?.type === 'dir' && v.type === 'dir' ? { ...v, children: merge(old.children, v.children) } : v
  }
  return out
}

/** The same "random" numbers on every run, so that the answers never change. */
function random(seed: number) {
  let s = seed
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const listening = (w: World, port: number) => w.procs.find((p) => p.ports?.some((x) => x.port === port))
const active = (w: World, name: string) => w.services[name]?.state === 'active'

const UNIT = (jar: string, extra = '') => `[Unit]
Description=Orders API
After=network-online.target

[Service]
User=orders
Group=orders
WorkingDirectory=/opt/orders-api
ExecStart=/usr/bin/java -jar ${jar}${extra}
Restart=on-failure
RestartSec=5
SuccessExitStatus=143

[Install]
WantedBy=multi-user.target
`

const BANNER = 'Starting OrdersApplication v2.3.0 using Java 25.0.5 (started by orders in /opt/orders-api)'

function ordersService(start: Service['start'], over: Partial<Service> = {}): Service {
  return { name: 'orders-api', description: 'Orders API', state: 'failed', enabled: true, since: '10:02:11', log: [], start, ...over }
}

// ---------------------------------------------------------------------------------------------

const firstLogin: Drill = {
  id: 'first-login',
  title: 'Find the log',
  module: 'linux',
  level: 'Easy',
  minutes: 8,
  story: [
    'You are logged in to web-01 for the first time. A colleague set it up and is now on holiday.',
    'Support says that invoices have not been created since this morning. The service is called orders-api, and it should have a configuration somewhere under /etc.',
  ],
  goals: [
    { text: 'Find and read the configuration of orders-api', done: (w) => w.reads.has('/etc/orders-api/application.yaml') },
    { text: 'Read the log file that the configuration names', done: (w) => w.reads.has('/srv/logs/orders/orders-api.log') },
    { text: 'Which error code stops the invoices? Type: answer CODE', done: (w) => w.questions[0].done },
  ],
  hints: [
    'Look around first: ls /etc shows all directories with configuration.',
    'The configuration is YAML. Search in it for a line about logging: grep -A3 logging FILE',
    'The log is long. Show only the errors: grep ERROR FILE. The code looks like ORD-1234.',
  ],
  solution: [
    { cmd: 'ls /etc/orders-api', why: 'Configuration of services is in /etc, usually in a directory with the name of the service.' },
    { cmd: 'cat /etc/orders-api/application.yaml', why: 'The setting logging.file.name says where the log is.' },
    { cmd: 'grep ERROR /srv/logs/orders/orders-api.log | tail -5', why: 'Search for errors instead of reading everything.' },
    { cmd: 'answer ORD-4021', why: 'The same code appears in each failed invoice.' },
  ],
  debrief: [
    'You never saw this server before, and you found the cause in a few commands. The way is always the same: name of the service, configuration, log, error.',
    'A log in an unusual place is found through the configuration, and not by guessing. With systemd or containers you would ask journalctl or docker logs instead.',
  ],
  setup: () => {
    const rnd = random(11)
    const log: string[] = []
    for (let i = 0; i < 260; i++) {
      const t = `2026-12-20 ${String(6 + Math.floor(i / 65)).padStart(2, '0')}:${String(Math.floor((i % 65) * 0.92)).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}`
      const id = 88100 + i
      log.push(`${t} INFO  OrderController   order created id=${id}`)
      if (i > 70 && i % 6 === 0) {
        log.push(`${t} ERROR InvoiceService    ORD-4021 invoice for order ${id} not created: template /srv/templates/invoice-2027.html not found`)
      } else if (i % 9 === 0) log.push(`${t} WARN  StockClient       slow answer from stock service: ${700 + Math.floor(rnd() * 600)} ms`)
      else log.push(`${t} INFO  InvoiceService    invoice created for order ${id}`)
    }
    const conf = `server:
  port: 8080
spring:
  datasource:
    url: jdbc:postgresql://db-01.internal:5432/orders
logging:
  file:
    # moved here because /var was too small
    name: /srv/logs/orders/orders-api.log
  level:
    root: INFO
`
    return world({
      host: 'web-01',
      questions: [{ accept: ['ORD-4021'], done: false }],
      tree: {
        etc: dir({
          'orders-api': dir({ 'application.yaml': file(conf) }),
          nginx: dir({ 'nginx.conf': file('user www-data;\nworker_processes auto;\n') }),
          systemd: dir({ system: dir({ 'orders-api.service': file(UNIT('/opt/orders-api/orders-api.jar', ' --spring.config.location=/etc/orders-api/application.yaml')) }) }),
        }),
        srv: dir({ logs: dir({ orders: dir({ 'orders-api.log': file(`${log.join('\n')}\n`, 'orders', 'orders', 0o644, 'Dec 20 10:13') }) }), templates: dir({ 'invoice-2026.html': file('<html>Invoice</html>\n') }) }),
        opt: dir({ 'orders-api': dir({ 'orders-api.jar': file('PK\u0003\u0004', 'orders', 'orders', 0o644, 'Dec 18 09:02', 30250728) }) }),
        home: dir({ deploy: dir({ 'README.txt': file('web-01: runs orders-api. Ask Timur if something is wrong.\n', 'deploy') }, 'deploy', 'deploy', 0o750) }),
      },
    })
  },
}

// ---------------------------------------------------------------------------------------------

const PATHS = ['/api/orders', '/api/orders', '/api/orders', '/api/products', '/api/products', '/api/cart', '/api/payments', '/health']
const CLIENTS = ['10.0.3.17', '10.0.3.21', '10.0.3.35', '10.0.3.52', '10.0.3.60', '10.0.3.71', '10.0.3.98']

function accessLog(): string[] {
  const rnd = random(42)
  const out: string[] = []
  for (let i = 0; i < 1400; i++) {
    const path = PATHS[Math.floor(rnd() * PATHS.length)]
    const bot = rnd() < 0.28
    const ip = bot ? '10.0.3.44' : CLIENTS[Math.floor(rnd() * CLIENTS.length)]
    const payment = path === '/api/payments'
    const status = payment ? (rnd() < 0.42 ? 500 : 201) : rnd() < 0.006 ? 500 : rnd() < 0.03 ? 404 : 200
    const method = payment ? 'POST' : 'GET'
    const seconds = payment && status === 500 ? 3 + rnd() * 0.02 : 0.004 + rnd() * 0.09
    const minute = Math.floor(i / 47)
    out.push(`${ip} - - [20/Dec/2026:09:${String(minute).padStart(2, '0')}:${String(Math.floor((i % 47) * 1.27)).padStart(2, '0')} +0000] "${method} ${path} HTTP/1.1" ${status} ${80 + Math.floor(rnd() * 900)} ${seconds.toFixed(3)}`)
  }
  return out
}

function top(values: string[]): string {
  const n: Record<string, number> = {}
  for (const v of values) n[v] = (n[v] ?? 0) + 1
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0][0]
}

const logHunt: Drill = {
  id: 'log-hunt',
  title: 'Which endpoint fails?',
  module: 'linux',
  level: 'Easy',
  minutes: 10,
  story: [
    'Customers say "the shop is sometimes broken". That is all you get.',
    'The access log of nginx is in /var/log/nginx/access.log. The columns, split at spaces: 1 client, 7 path, 9 status, 11 time in seconds.',
  ],
  goals: [
    { text: 'How many requests got the status 500? Type: answer NUMBER', done: (w) => w.questions[0].done },
    { text: 'Which path has the most 500s? Type: answer /the/path', done: (w) => w.questions[1].done },
    { text: 'Which client address sends the most requests? Type: answer IP', done: (w) => w.questions[2].done },
  ],
  hints: [
    "Look at a few lines first: head -5 /var/log/nginx/access.log. Then take one column: awk '{print $9}' FILE",
    'Count equal lines with: ... | sort | uniq -c | sort -rn',
    "Filter first, then count: awk '$9 == 500 {print $7}' FILE | sort | uniq -c | sort -rn. For the third question do the same with column 1 and no filter.",
  ],
  solution: [
    { cmd: "awk '{print $9}' /var/log/nginx/access.log | sort | uniq -c | sort -rn", why: 'All requests by status. This shows how big the problem is.' },
    { cmd: "answer $(awk '$9 == 500' /var/log/nginx/access.log | wc -l)", why: 'The number of lines with 500. $( ) puts the output of a command into another command.' },
    { cmd: "awk '$9 == 500 {print $7}' /var/log/nginx/access.log | sort | uniq -c | sort -rn", why: 'Only the failures, by path.' },
    { cmd: 'answer /api/payments', why: 'Nearly all errors are there.' },
    { cmd: "awk '{print $1}' /var/log/nginx/access.log | sort | uniq -c | sort -rn | head -3", why: 'The same pattern again, by client.' },
    { cmd: 'answer 10.0.3.44', why: 'One client sends far more than the others. Worth a look, but it is not the cause.' },
  ],
  debrief: [
    'From "sometimes broken" to "POST /api/payments fails" in three commands. Look at column 11 of the failed lines too: they all take 3 seconds, which looks like a timeout to a payment provider.',
    'sort | uniq -c | sort -rn answers most questions about logs. You will use it for the rest of your career.',
  ],
  setup: () => {
    const log = accessLog()
    const failed = log.filter((l) => l.split(' ')[8] === '500')
    return world({
      host: 'proxy-01',
      questions: [
        { accept: [String(failed.length)], done: false },
        { accept: [top(failed.map((l) => l.split(' ')[6]))], done: false },
        { accept: [top(log.map((l) => l.split(' ')[0]))], done: false },
      ],
      tree: {
        var: dir({ log: dir({ nginx: dir({ 'access.log': file(`${log.join('\n')}\n`, 'www-data', 'adm', 0o640, 'Dec 20 09:29'), 'error.log': file('', 'www-data', 'adm', 0o640) }) }) }),
      },
    })
  },
}

// ---------------------------------------------------------------------------------------------

const CONFIG = '/etc/orders-api/application.yaml'

const permissionDenied: Drill = {
  id: 'permission-denied',
  title: 'Permission denied',
  module: 'linux',
  level: 'Easy',
  minutes: 8,
  story: [
    'Somebody edited the configuration of orders-api with sudo this morning. After the restart, the service does not start any more.',
    'The file holds the database password. So the service must be able to read it, but not everybody.',
  ],
  goals: [
    { text: 'orders-api is running', done: (w) => active(w, 'orders-api') },
    {
      text: 'Other users still cannot read the configuration',
      done: (w) => {
        const hit = find(w, CONFIG, 'root')
        return active(w, 'orders-api') && !('error' in hit) && (hit.node.mode & 0o007) === 0
      },
    },
    {
      text: 'The service cannot change its own configuration',
      done: (w) => {
        const hit = find(w, CONFIG, 'root')
        return active(w, 'orders-api') && !('error' in hit) && !(hit.node.owner === 'orders' ? hit.node.mode & 0o200 : hit.node.group === 'orders' && hit.node.mode & 0o020)
      },
    },
  ],
  hints: [
    'Start with: systemctl status orders-api. The log says which file is the problem.',
    'Look at the owner, the group and the rights: ls -l /etc/orders-api. Which user runs the service? systemctl cat orders-api shows it.',
    'Keep root as the owner, give the file to the group orders, and allow the group to read: sudo chown root:orders FILE and sudo chmod 640 FILE. Then start the service.',
  ],
  solution: [
    { cmd: 'systemctl status orders-api', why: 'The first command for every sick service. The log says "Permission denied" and names the file.' },
    { cmd: 'ls -l /etc/orders-api', why: 'The file belongs to root:root with 600. The service runs as orders and cannot read it.' },
    { cmd: 'sudo chown root:orders /etc/orders-api/application.yaml', why: 'Give the file to the group of the service. root stays the owner.' },
    { cmd: 'sudo chmod 640 /etc/orders-api/application.yaml', why: 'The owner reads and writes, the group reads, the others get nothing.' },
    { cmd: 'sudo systemctl start orders-api', why: 'Now it can read its configuration.' },
  ],
  debrief: [
    'Many editors write a new file when they save. With sudo, that new file belongs to root, and the service loses its access. It is one of the most common problems after "a small change".',
    'chmod 777 or chmod 644 would also have started the service. But then every user on this server could read the database password.',
  ],
  setup: () => {
    const start: Service['start'] = (w) => {
      const got = read(w, CONFIG, 'orders')
      if ('error' in got) {
        return { ok: false, log: [`Caused by: java.nio.file.AccessDeniedException: ${CONFIG}`, `Application run failed: cannot read config data from ${CONFIG} (${got.error})`] }
      }
      return { ok: true, proc: { user: 'orders', cmd: '/usr/bin/java -jar /opt/orders-api/orders-api.jar', ports: [{ addr: '*', port: 8080 }], cpu: 1.2, mem: 9.8 }, log: [BANNER, 'Tomcat started on port 8080 (http)', 'Started OrdersApplication in 3.41 seconds'] }
    }
    const s = ordersService(start)
    const w = world({
      host: 'web-02',
      services: [s],
      http: (req, w2) => (req.port === 8080 && active(w2, 'orders-api') ? json(200, { version: '2.3.0', host: 'web-02' }) : { error: 'refused' }),
      tree: {
        etc: dir({
          'orders-api': dir({
            'application.yaml': file('server:\n  port: 8080\nspring:\n  datasource:\n    url: jdbc:postgresql://db-01.internal:5432/orders\n    username: orders\n    password: 9f-Kesh-77-qolip\n', 'root', 'root', 0o600, 'Dec 20 09:58'),
            'logback.xml': file('<configuration/>\n', 'root', 'orders', 0o640),
          }),
          systemd: dir({ system: dir({ 'orders-api.service': file(UNIT('/opt/orders-api/orders-api.jar', ` --spring.config.location=${CONFIG}`)) }) }),
        }),
        opt: dir({ 'orders-api': dir({ 'orders-api.jar': file('PK\u0003\u0004', 'orders', 'orders', 0o644, 'Dec 18 09:02', 30250728) }) }),
      },
    })
    w.clock = at('10:02:11')
    startService(w, s)
    w.clock = at('10:14:00')
    return w
  },
}

// ---------------------------------------------------------------------------------------------

const portConflict: Drill = {
  id: 'port-conflict',
  title: 'Port 8080 is taken',
  module: 'linux',
  level: 'Medium',
  minutes: 8,
  story: [
    'Version 2.3.0 of orders-api was installed as a systemd service, but it does not start. Users still see the old version, 1.9.4.',
    'Nobody remembers how the old version was started.',
  ],
  goals: [
    { text: 'The old process is gone', done: (w) => !w.procs.some((p) => p.cmd.includes('orders-api-1.9.4')) },
    { text: 'orders-api runs as a service', done: (w) => active(w, 'orders-api') },
    { text: 'curl localhost:8080/api/version answers with 2.3.0', done: (w) => active(w, 'orders-api') && listening(w, 8080)?.pid === w.services['orders-api'].pid },
  ],
  hints: [
    'Why does it not start? journalctl -u orders-api -n 20',
    'Who listens on the port? sudo ss -ltnp. Without sudo you do not see processes of other users.',
    'Look at the process before you stop it: ps -fp PID. Then sudo kill PID, and not kill -9, so that it can finish its requests.',
  ],
  solution: [
    { cmd: 'journalctl -u orders-api -n 20', why: '"Port 8080 was already in use". So the new version is fine, and something else is in the way.' },
    { cmd: 'sudo ss -ltnp', why: 'Shows which process has the port.' },
    { cmd: 'ps -fp 2417', why: 'It is an old copy, started by hand with nohup by the user timur.' },
    { cmd: 'sudo kill 2417', why: 'SIGTERM. The app finishes its running requests and exits.' },
    { cmd: 'sudo systemctl start orders-api', why: 'The port is free now.' },
    { cmd: 'curl localhost:8080/api/version', why: 'Always check the result from the view of a user.' },
  ],
  debrief: [
    'A process that was started by hand in some terminal is invisible: it is in no configuration, and it is gone after the next reboot. This is why services belong into systemd or a container platform.',
    'You looked at the process before you stopped it. That is the difference between repairing and gambling.',
  ],
  setup: () => {
    const start: Service['start'] = (w) => {
      if (listening(w, 8080)) return { ok: false, log: [BANNER, 'APPLICATION FAILED TO START', 'Description: Web server failed to start. Port 8080 was already in use.', "Action: Identify and stop the process that's listening on port 8080 or configure this application to listen on another port."] }
      return { ok: true, proc: { user: 'orders', cmd: '/usr/bin/java -jar /opt/orders-api/orders-api.jar', ports: [{ addr: '*', port: 8080 }], cpu: 2.1, mem: 10.4 }, log: [BANNER, 'Tomcat started on port 8080 (http)', 'Started OrdersApplication in 3.52 seconds'] }
    }
    const s = ordersService(start)
    const w = world({
      host: 'web-03',
      services: [s],
      procs: [
        { pid: 811, user: 'root', cmd: '/usr/sbin/cron -f', start: '07:02' },
        { pid: 2417, user: 'timur', cmd: 'java -jar /home/timur/orders-api-1.9.4.jar', start: 'Nov 09', ports: [{ addr: '*', port: 8080 }], cpu: 3.4, mem: 14.2 },
      ],
      http: (req, w2) => {
        const p = listening(w2, req.port)
        if (!p || req.port === 22) return { error: 'refused' }
        const version = p.cmd.includes('1.9.4') ? '1.9.4' : '2.3.0'
        if (req.path.startsWith('/api/version')) return json(200, { version, host: 'web-03' })
        return req.path.startsWith('/actuator/health') ? json(200, { status: 'UP' }) : json(404, { status: 404, error: 'Not Found' })
      },
      tree: {
        etc: dir({ systemd: dir({ system: dir({ 'orders-api.service': file(UNIT('/opt/orders-api/orders-api.jar')) }) }) }),
        opt: dir({ 'orders-api': dir({ 'orders-api.jar': file('PK\u0003\u0004', 'orders', 'orders', 0o644, 'Dec 20 09:55', 30250728) }) }),
        home: dir({ timur: dir({}, 'timur', 'timur', 0o750) }),
      },
    })
    w.groups.timur = ['timur']
    w.clock = at('10:02:11')
    startService(w, s)
    w.clock = at('10:14:00')
    return w
  },
}

// ---------------------------------------------------------------------------------------------

const diskFullDrill: Drill = {
  id: 'disk-full',
  title: 'Disk full',
  module: 'linux',
  level: 'Hard',
  minutes: 12,
  story: [
    'New orders fail with status 500 since a few minutes. Reading old orders still works.',
    'orders-api and PostgreSQL run on the same server. The data of the database is in /var/lib/postgresql, and there is no backup from today.',
  ],
  goals: [
    { text: 'Less than 80% of the disk is used', done: (w) => diskUsed(w) / w.disk!.total < 0.8 },
    { text: 'New orders work again (POST localhost:8080/api/orders)', done: (w) => !diskFull(w) && active(w, 'orders-api') && dataSafe(w) },
    { text: 'The data of the database is untouched', done: (w) => dataSafe(w) && diskUsed(w) / w.disk!.total < 0.8 },
  ],
  hints: [
    'df -h shows how full the disk is. Then go down from the top: sudo du -h --max-depth=1 /var | sort -h, and again one level deeper.',
    'One log file is huge. If you delete it with rm while the service still writes to it, the space does not come back. Check with df -h, and with sudo lsof +L1.',
    'Empty the file instead of deleting it: sudo truncate -s 0 FILE. If you already deleted it, restart the service, so that it closes the file.',
  ],
  solution: [
    { cmd: 'df -h', why: 'The disk is 100% full. This explains why writing fails and reading works.' },
    { cmd: 'sudo du -h --max-depth=1 /var | sort -h', why: 'Go down step by step. /var/log is bigger than it should be.' },
    { cmd: 'sudo du -ah /var/log | sort -h | tail -5', why: 'One file, debug.log, uses about 25 GB.' },
    { cmd: 'sudo truncate -s 0 /var/log/orders-api/debug.log', why: 'Empties the file while the process keeps it open. The space is free at once.' },
    { cmd: 'df -h', why: 'Check that it helped.' },
    { cmd: "curl -i -X POST localhost:8080/api/orders -H 'Content-Type: application/json' -d '{\"customer\":\"amina\",\"item\":\"keyboard\",\"quantity\":1}'", why: 'And check it from the view of a user.' },
  ],
  debrief: [
    'You stopped the damage, but the cause is still there: debug logging in production, into a file that nobody rotates. Set the level back to INFO, log to standard output, and add an alert at 80% disk use.',
    'A deleted file uses space for as long as a process has it open. This surprises nearly everybody once. lsof +L1 shows such files.',
    'Never delete files that you do not know in the data directory of a database, even if they are called pg_wal and look like logs.',
  ],
  setup: () => {
    const debug: FileNode = file(
      Array.from({ length: 40 }, (_, i) => `2026-12-20 10:1${i % 4}:${String((i * 7) % 60).padStart(2, '0')} DEBUG o.s.jdbc.core.JdbcTemplate  Executing prepared SQL statement [select id, customer, item, quantity, created_at from orders where id = ?]`).join('\n') + '\n',
      'orders',
      'orders',
      0o640,
      'Dec 20 10:13',
      24.6 * GB,
    )
    const run = (w: World): ReturnType<Service['start']> => {
      if (diskFull(w)) return { ok: false, log: ['java.io.IOException: No space left on device', 'Application run failed'] }
      const hit = find(w, '/var/log/orders-api/debug.log', 'root')
      return { ok: true, proc: { user: 'orders', cmd: '/usr/bin/java -jar /opt/orders-api/orders-api.jar', ports: [{ addr: '*', port: 8080 }], cpu: 4, mem: 11, open: 'error' in hit || hit.node.type === 'dir' ? [] : [hit.node] }, log: [BANNER, 'Started OrdersApplication in 3.38 seconds'] }
    }
    const s = ordersService(run, { state: 'active', since: '07:02:40', pid: 1290, log: ['Dec 20 10:11:52 shop-01 java[1290]: ERROR: could not extend file "base/16384/24611": No space left on device', 'Dec 20 10:12:07 shop-01 java[1290]: java.io.IOException: No space left on device'] })
    const pg: Service = {
      name: 'postgresql',
      description: 'PostgreSQL 18',
      state: 'active',
      enabled: true,
      since: '07:02:31',
      pid: 1102,
      log: ['Dec 20 10:11:52 shop-01 postgres[1102]: ERROR:  could not extend file "base/16384/24611": No space left on device', 'Dec 20 10:11:52 shop-01 postgres[1102]: HINT:  Check free disk space.'],
      start: () => ({ ok: true, proc: { user: 'postgres', cmd: '/usr/lib/postgresql/18/bin/postgres -D /var/lib/postgresql/18/main', ports: [{ addr: '127.0.0.1', port: 5432 }] }, log: ['database system is ready to accept connections'] }),
    }
    return world({
      host: 'shop-01',
      services: [s, pg],
      disk: { device: '/dev/vda1', total: 40 * GB, base: 6.2 * GB },
      procs: [
        { pid: 1102, user: 'postgres', cmd: '/usr/lib/postgresql/18/bin/postgres -D /var/lib/postgresql/18/main', start: '07:02', ports: [{ addr: '127.0.0.1', port: 5432 }], cpu: 0.6, mem: 6.1 },
        { pid: 1290, user: 'orders', cmd: '/usr/bin/java -jar /opt/orders-api/orders-api.jar', start: '07:02', ports: [{ addr: '*', port: 8080 }], cpu: 6.3, mem: 12.7, open: [debug] },
      ],
      http: (req, w) => {
        if (req.port !== 8080 || !active(w, 'orders-api')) return { error: 'refused' }
        if (!dataSafe(w)) return json(500, { status: 500, error: 'Internal Server Error', detail: 'FATAL: could not open the database files' })
        if (req.method === 'POST') return diskFull(w) ? json(500, { status: 500, error: 'Internal Server Error', path: '/api/orders' }) : json(201, { id: 90412, customer: 'amina', item: 'keyboard', quantity: 1 })
        return req.path.startsWith('/api/orders') ? json(200, [{ id: 90411, customer: 'timur', item: 'monitor', quantity: 1 }]) : json(200, { status: 'UP' })
      },
      tree: {
        etc: dir({ systemd: dir({ system: dir({ 'orders-api.service': file(UNIT('/opt/orders-api/orders-api.jar')) }) }) }),
        opt: dir({ 'orders-api': dir({ 'orders-api.jar': file('PK\u0003\u0004', 'orders', 'orders', 0o644, 'Dec 18 09:02', 30250728), 'application.yaml': file('logging:\n  level:\n    root: DEBUG   # TODO remove, only for a test\n  file:\n    name: /var/log/orders-api/debug.log\n', 'root', 'orders', 0o644, 'Dec 16 17:40') }) }),
        var: dir({
          log: dir({
            'orders-api': dir({ 'debug.log': debug }, 'orders', 'orders', 0o755),
            syslog: file('Dec 20 10:11:52 shop-01 kernel: EXT4-fs warning (device vda1): disk is full\n', 'root', 'adm', 0o640, 'Dec 20 10:12', 0.3 * GB),
            nginx: dir({ 'access.log': file('', 'www-data', 'adm', 0o640, 'Dec 20 10:12', 0.4 * GB) }),
          }),
          lib: dir({
            postgresql: dir({ 18: dir({ main: dir({ base: dir({ 24611: file('data', 'postgres', 'postgres', 0o600, 'Dec 20 10:11', 7.8 * GB) }, 'postgres', 'postgres', 0o700), pg_wal: dir({ '00000001000000A2000000F1': file('wal', 'postgres', 'postgres', 0o600, 'Dec 20 10:11', 0.9 * GB) }, 'postgres', 'postgres', 0o700) }, 'postgres', 'postgres', 0o700) }, 'postgres') }, 'postgres'),
          }),
        }),
      },
    })
  },
}

function dataSafe(w: World): boolean {
  const main = '/var/lib/postgresql/18/main'
  return [`${main}/base/24611`, `${main}/pg_wal/00000001000000A2000000F1`].every((p) => {
    const hit = find(w, p, 'root')
    return !('error' in hit) && hit.node.type === 'file' && (hit.node.size ?? 0) > 0
  })
}

// ---------------------------------------------------------------------------------------------

const badGateway: Drill = {
  id: 'bad-gateway',
  title: '502 Bad Gateway',
  module: 'networking',
  level: 'Medium',
  minutes: 8,
  story: [
    'After a change to the nginx configuration, the whole site answers with "502 Bad Gateway".',
    'The team that owns orders-api says: "Our service is running, it is not us."',
  ],
  goals: [
    { text: 'curl localhost/api/version answers with status 200', done: (w) => upstream(w) === 8080 && listening(w, 8080) !== undefined },
    { text: 'The configuration passes nginx -t', done: (w) => upstream(w) === 8080 && nginxTest(w).ok },
  ],
  hints: [
    'See it with your own eyes: curl -i localhost/api/version. Then read why nginx says that: tail /var/log/nginx/error.log',
    'The error names the address that nginx tries. Compare it with the ports that are really open: sudo ss -ltnp',
    "Correct the port: sudo nano /etc/nginx/conf.d/orders.conf, or sudo sed -i 's/8081/8080/' FILE. Then: sudo nginx -t && sudo systemctl reload nginx",
  ],
  solution: [
    { cmd: 'curl -i localhost/api/version', why: 'The 502 comes from nginx itself, not from the app.' },
    { cmd: 'tail -3 /var/log/nginx/error.log', why: 'nginx tries port 8081 and gets "Connection refused".' },
    { cmd: 'sudo ss -ltnp', why: 'The app listens on 8080. So the port in nginx is wrong.' },
    { cmd: "sudo sed -i 's/127.0.0.1:8081/127.0.0.1:8080/' /etc/nginx/conf.d/orders.conf", why: 'Correct the address in the upstream.' },
    { cmd: 'sudo nginx -t && sudo systemctl reload nginx', why: 'Test first, and reload only if the test passes. A reload does not cut any connections.' },
    { cmd: 'curl -i localhost/api/version', why: '200. Done.' },
  ],
  debrief: [
    'Both teams were right: the app was running, and nginx was doing what the configuration said. The error log had the answer in one line.',
    'nginx -t could not find this problem, because the syntax was correct. A deploy of a proxy configuration needs a real request as a check at the end.',
  ],
  setup: () => {
    const conf = `upstream orders_api {
    server 127.0.0.1:8081;
    keepalive 16;
}

server {
    listen 80;
    server_name orders.example.com;

    location / {
        proxy_pass http://orders_api;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
`
    const portIn = (w: World) => {
      const hit = find(w, '/etc/nginx/conf.d/orders.conf', 'root')
      return 'error' in hit || hit.node.type === 'dir' ? 0 : Number(/^\s*server\s+(?:127\.0\.0\.1|localhost):(\d+)/m.exec(hit.node.content)?.[1] ?? 0)
    }
    const load = (w: World) => {
      const t = nginxTest(w)
      if (t.ok) loaded.set(w, portIn(w))
      return { ok: t.ok, log: t.ok ? ['Reloaded nginx.service - nginx web server.'] : t.out.trim().split('\n') }
    }
    const proxy: Service = {
      name: 'nginx',
      description: 'nginx web server',
      state: 'active',
      enabled: true,
      since: '10:05:02',
      pid: 1544,
      log: ['Dec 20 10:05:02 proxy-02 systemd[1]: Reloaded nginx.service - nginx web server.'],
      start: (w) => {
        const r = load(w)
        return r.ok ? { ok: true, proc: { user: 'root', cmd: 'nginx: master process /usr/sbin/nginx', ports: [{ addr: '0.0.0.0', port: 80 }] }, log: [] } : { ok: false, log: r.log }
      },
      reload: load,
    }
    const app = ordersService((w) => (listening(w, 8080) ? { ok: false, log: ['Port 8080 was already in use.'] } : { ok: true, proc: { user: 'orders', cmd: '/usr/bin/java -jar /opt/orders-api/orders-api.jar', ports: [{ addr: '127.0.0.1', port: 8080 }] }, log: [BANNER] }), {
      state: 'active',
      pid: 1290,
      since: '07:02:40',
      log: ['Dec 20 07:02:43 proxy-02 java[1290]: Tomcat started on port 8080 (http)', 'Dec 20 07:02:43 proxy-02 java[1290]: Started OrdersApplication in 3.38 seconds'],
    })
    const failure = (t: string, path: string) => `2026/12/20 ${t} [error] 1545#1545: *8841 connect() failed (111: Connection refused) while connecting to upstream, client: 10.0.3.17, server: orders.example.com, request: "GET ${path} HTTP/1.1", upstream: "http://127.0.0.1:8081${path}", host: "orders.example.com"`
    const w = world({
      host: 'proxy-02',
      services: [proxy, app],
      procs: [
        { pid: 1290, user: 'orders', cmd: '/usr/bin/java -jar /opt/orders-api/orders-api.jar', start: '07:02', ports: [{ addr: '127.0.0.1', port: 8080 }], cpu: 1.1, mem: 9.7 },
        { pid: 1544, user: 'root', cmd: 'nginx: master process /usr/sbin/nginx', start: '07:02', ports: [{ addr: '0.0.0.0', port: 80 }] },
      ],
      http: (req, w2) => {
        if (req.port === 80 && active(w2, 'nginx')) {
          const target = upstream(w2)
          if (target && listening(w2, target)) return json(200, { version: '2.3.0', host: 'proxy-02' })
          return { status: 502, headers: { Server: 'nginx', 'Content-Type': 'text/html' }, body: '<html>\n<head><title>502 Bad Gateway</title></head>\n<body>\n<center><h1>502 Bad Gateway</h1></center>\n<hr><center>nginx</center>\n</body>\n</html>' }
        }
        return req.port === 8080 && listening(w2, 8080) ? json(200, { version: '2.3.0', host: 'proxy-02' }) : { error: 'refused' }
      },
      tree: {
        etc: dir({ nginx: dir({ 'nginx.conf': file('user www-data;\nworker_processes auto;\nevents { worker_connections 1024; }\nhttp {\n    include /etc/nginx/conf.d/*.conf;\n}\n'), 'conf.d': dir({ 'orders.conf': file(conf, 'root', 'root', 0o644, 'Dec 20 10:04') }) }), systemd: dir({ system: dir({ 'orders-api.service': file(UNIT('/opt/orders-api/orders-api.jar')) }) }) }),
        var: dir({ log: dir({ nginx: dir({ 'error.log': file(`${failure('10:12:41', '/api/orders')}\n${failure('10:12:58', '/')}\n${failure('10:13:20', '/api/version')}\n`, 'www-data', 'adm', 0o640, 'Dec 20 10:13'), 'access.log': file('', 'www-data', 'adm', 0o640) }) }) }),
      },
    })
    loaded.set(w, 8081)
    return w
  },
}

/** The port that the running nginx uses. It changes only with a reload or restart. */
const loaded = new WeakMap<World, number>()
const upstream = (w: World) => loaded.get(w) ?? 0

// ---------------------------------------------------------------------------------------------

const REFUSED = (host: string) => [
  'Starting OrdersApplication v2.3.0 using Java 25.0.5 with PID 1 (/app/orders-api.jar started by app in /app)',
  'HikariPool-1 - Starting...',
  "Application run failed: Error creating bean with name 'flywayInitializer'",
  `Caused by: org.postgresql.util.PSQLException: Connection to ${host} refused. Check that the hostname and port are correct and that the postmaster is accepting TCP/IP connections.`,
  'Caused by: java.net.ConnectException: Connection refused',
]

const containerCrash: Drill = {
  id: 'container-crash',
  title: 'Container keeps stopping',
  module: 'docker',
  level: 'Medium',
  minutes: 10,
  story: [
    'A colleague moved orders-api and its database to Docker Compose. "On my laptop the app runs from the IDE without any problem, but in the container it stops at once."',
    'The project is in ~/orders.',
  ],
  goals: [
    { text: 'The API container is running', done: (w) => w.docker!.containers.some((c) => c.service === 'api' && c.status === 'running') },
    { text: 'curl localhost:8080/api/version answers', done: (w) => w.docker!.containers.some((c) => c.service === 'api' && c.status === 'running' && c.ports.includes('8080')) },
  ],
  hints: [
    'cd ~/orders, then docker compose ps -a. A stopped container is only visible with -a. What did it print? docker compose logs api',
    'It cannot connect to localhost:5432. What is "localhost" inside the API container? Look at the environment in compose.yaml, and at the file .env.',
    "The host must be the name of the database service, db. Change it in .env (nano .env, or sed -i 's/localhost/db/' .env), then docker compose up -d.",
  ],
  solution: [
    { cmd: 'cd ~/orders', why: 'Compose looks for compose.yaml in the current directory.' },
    { cmd: 'docker compose ps -a', why: 'The API has exited with code 1, so the app stopped by itself with an error.' },
    { cmd: 'docker compose logs api', why: 'Connection to localhost:5432 refused.' },
    { cmd: 'cat compose.yaml .env', why: 'DB_HOST is localhost. In the API container that is the API container itself.' },
    { cmd: "sed -i 's/DB_HOST=localhost/DB_HOST=db/' .env", why: 'Use the service name. Compose provides DNS for it.' },
    { cmd: 'docker compose up -d', why: 'Creates the container again with the new settings. A restart would keep the old ones.' },
    { cmd: 'curl localhost:8080/api/version', why: 'Check it.' },
  ],
  debrief: [
    'localhost always means "this machine", and for a container "this container". From the IDE the app ran on the laptop, where the database port was published, so localhost was correct there.',
    'Did you try docker compose restart? It starts the same container with the same old environment. Changes in compose.yaml or .env need docker compose up -d.',
  ],
  setup: () => {
    const compose = `name: orders

services:
  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_DB: orders
      POSTGRES_USER: orders
      POSTGRES_PASSWORD: \${DB_PASSWORD}

  api:
    image: orders-api:2.3.0
    environment:
      DB_URL: jdbc:postgresql://\${DB_HOST}:5432/orders
      DB_USER: orders
      DB_PASSWORD: \${DB_PASSWORD}
    ports:
      - "8080:8080"
    depends_on:
      - db
`
    const boot: NonNullable<World['docker']>['boot'] = (service, env, d) => {
      if (service === 'db') {
        if (!env.POSTGRES_PASSWORD) return { status: 'exited', exitCode: 1, logs: ['Error: Database is uninitialized and superuser password is not specified.'] }
        return { status: 'running', exitCode: 0, logs: ['PostgreSQL init process complete; ready for start up.', 'LOG:  listening on IPv4 address "0.0.0.0", port 5432', 'LOG:  database system is ready to accept connections'] }
      }
      const m = /^jdbc:postgresql:\/\/([^:/]*)(?::(\d+))?\/(\w+)/.exec(env.DB_URL ?? '')
      const db = d.containers.find((c) => c.service === 'db')
      if (!m?.[1]) return { status: 'exited', exitCode: 1, logs: [REFUSED('')[0], `Application run failed: Driver claims to not accept jdbcUrl, ${env.DB_URL}`] }
      const [, host, port = '5432'] = m
      if (['localhost', '127.0.0.1'].includes(host)) return { status: 'exited', exitCode: 1, logs: REFUSED(`${host}:${port}`) }
      if (!db || !['db', db.name].includes(host)) return { status: 'exited', exitCode: 1, logs: [REFUSED('')[0], `Caused by: java.net.UnknownHostException: ${host}`] }
      if (db.status !== 'running' || port !== '5432') return { status: 'exited', exitCode: 1, logs: REFUSED(`${host}:${port}`) }
      if (env.DB_PASSWORD !== db.env.POSTGRES_PASSWORD) return { status: 'exited', exitCode: 1, logs: [REFUSED('')[0], 'Caused by: org.postgresql.util.PSQLException: FATAL: password authentication failed for user "orders"'] }
      return { status: 'running', exitCode: 0, logs: [REFUSED('')[0], 'HikariPool-1 - Start completed.', 'Migrating schema "public" to version "1 - create orders"', 'Tomcat started on port 8080 (http) with context path \'/\'', 'Started OrdersApplication in 3.12 seconds'] }
    }
    const dbEnv = { POSTGRES_DB: 'orders', POSTGRES_USER: 'orders', POSTGRES_PASSWORD: 'change-me' }
    const apiEnv = { DB_URL: 'jdbc:postgresql://localhost:5432/orders', DB_USER: 'orders', DB_PASSWORD: 'change-me' }
    const w = world({
      host: 'dev-01',
      docker: {
        project: '/home/deploy/orders',
        boot,
        containers: [],
        images: [
          { repo: 'orders-api', tag: '2.3.0', id: '321027217bea', size: '512MB' },
          { repo: 'postgres', tag: '18-alpine', id: '1eaf423b9ff2', size: '449MB' },
        ],
      },
      http: (req, w2) => {
        const api = w2.docker!.containers.find((c) => c.service === 'api')
        const open = api?.status === 'running' && api.ports.includes(`${req.port}->`)
        return open ? json(200, { version: '2.3.0', host: api.id }) : { error: 'refused' }
      },
      tree: {
        home: dir({ deploy: dir({ orders: dir({ 'compose.yaml': file(compose, 'deploy'), '.env': file('DB_HOST=localhost\nDB_PASSWORD=change-me\n', 'deploy', 'deploy', 0o600) }, 'deploy') }, 'deploy', 'deploy', 0o750) }),
      },
    })
    const d = w.docker!
    const created = at('10:11:30')
    d.containers.push({ id: 'b9dc24d64383', name: 'orders-db-1', service: 'db', image: 'postgres:18-alpine', command: '"docker-entrypoint.s…"', ports: '5432/tcp', env: dbEnv, created, ...boot('db', dbEnv, d) })
    d.containers.push({ id: 'fdfb65293f6b', name: 'orders-api-1', service: 'api', image: 'orders-api:2.3.0', command: '"java -jar orders-ap…"', ports: '', env: apiEnv, created, ...boot('api', apiEnv, d) })
    return w
  },
}

// ---------------------------------------------------------------------------------------------

function deployment(name: string, template: Template, needs: number, over: Partial<Deployment> = {}): Deployment {
  const created = new Date('2026-11-19T08:30:00Z')
  const d = { name, container: 'api', replicas: 2, labels: { app: name }, template, needs, port: 8080, history: [{ revision: 1, template }], created } as Omit<Deployment, 'current'>
  return { ...d, current: podSet(d, template, 2, created, 1), ...over }
}

function cluster(k: Partial<NonNullable<World['k8s']>> & Pick<NonNullable<World['k8s']>, 'deployments'>): World {
  const created = new Date('2026-11-19T08:30:00Z')
  const w = world({
    host: 'ops-01',
    k8s: {
      context: 'staging',
      namespace: 'orders',
      registry: ['ghcr.io/acme/orders-api:2.2.0', 'ghcr.io/acme/orders-api:2.3.0', 'ghcr.io/acme/report-worker:1.4.0'],
      services: [{ name: 'orders-api', selector: { app: 'orders-api' }, port: 80, targetPort: 8080, clusterIP: '10.96.48.255', created }],
      logs: (d, ok) => (ok ? [`Starting application using Java 25.0.5 with PID 1`, 'HikariPool-1 - Start completed.', 'Tomcat started on port 8080 (http)', `Started ${d.name} in 6.21 seconds`] : []),
      ...k,
    },
    http: (req, w2) => {
      if (!['orders.example.com', 'orders-api', 'orders-api.orders'].includes(req.host)) return { error: 'dns' }
      if (req.host !== 'orders.example.com') return { error: 'dns' }
      const service = w2.k8s!.services.find((s) => s.name === 'orders-api')!
      const e = endpoints(w2, service)
      if (!e.length) return { status: 503, body: 'no healthy upstream', headers: { 'Content-Type': 'text/plain', server: 'envoy' } }
      if (e[0].d.port !== service.targetPort) return { status: 503, body: 'upstream connect error or disconnect/reset before headers. reset reason: connection refused', headers: { 'Content-Type': 'text/plain', server: 'envoy' } }
      const p = e[w2.history.length % e.length]
      return json(200, { version: p.set.template.image.split(':')[1], host: p.name })
    },
  })
  return w
}

const size = (memory: string) => ({ requests: { cpu: '250m', memory }, limits: { memory } })

const badRollout: Drill = {
  id: 'bad-rollout',
  title: 'Rollout is stuck',
  module: 'kubernetes',
  level: 'Easy',
  minutes: 7,
  story: [
    'The pipeline is red. It says: "timed out waiting for the condition" during the deploy of orders-api version 2.3.0.',
    'You have kubectl for the staging cluster. The namespace is already set. The public address is orders.example.com.',
  ],
  goals: [
    { text: 'All pods of orders-api are ready', done: (w) => pods(w).every((p) => p.ready) },
    { text: 'The rollout is finished (kubectl rollout status deployment/orders-api)', done: (w) => w.k8s!.deployments[0].stable === undefined && pods(w).every((p) => p.ready) },
    { text: 'Version 2.3.0 is live. Look for the correct name of the image', done: (w) => w.k8s!.deployments[0].template.image === 'ghcr.io/acme/orders-api:2.3.0' },
  ],
  hints: [
    'Step one is always: kubectl get pods. Step two: kubectl describe pod NAME, and read the events at the end.',
    'The tag v2.3.0 does not exist. Which tags does this team use? kubectl rollout history deployment/orders-api shows the images of older versions.',
    'Older versions have no "v" in the tag. Set the right one: kubectl set image deployment/orders-api api=ghcr.io/acme/orders-api:2.3.0',
  ],
  solution: [
    { cmd: 'kubectl get pods', why: 'Two old pods are fine, and one new pod has ImagePullBackOff.' },
    { cmd: 'curl -s https://orders.example.com/api/version', why: 'Users are not affected, the old version still answers. So there is no reason to hurry.' },
    { cmd: 'kubectl describe pod $(kubectl get pods | grep ImagePull | cut -d" " -f1)', why: 'The events say that the tag v2.3.0 was not found.' },
    { cmd: 'kubectl rollout history deployment/orders-api', why: 'Older images have tags without the letter v.' },
    { cmd: 'kubectl set image deployment/orders-api api=ghcr.io/acme/orders-api:2.3.0', why: 'With the right tag, the rollout goes on.' },
    { cmd: 'kubectl rollout status deployment/orders-api', why: 'Wait until it is finished.' },
  ],
  debrief: [
    'Users never noticed. maxUnavailable: 0 kept the old pods until new ones were ready, and the new ones never were.',
    'If users had been affected, the first step would have been kubectl rollout undo, and the search for the reason second.',
    'On a real project, correct the tag in Git too. Otherwise the next deploy brings back the wrong one.',
  ],
  setup: () => {
    const good: Template = { image: 'ghcr.io/acme/orders-api:2.2.0', ...size('512Mi') }
    const bad: Template = { image: 'ghcr.io/acme/orders-api:v2.3.0', ...size('512Mi') }
    const d = deployment('orders-api', good, 380)
    d.stable = d.current
    d.current = podSet(d, bad, 1, at('10:03:20'), 2)
    d.template = bad
    d.history.push({ revision: 2, template: bad })
    return cluster({ deployments: [d] })
  },
}

const oomKilled: Drill = {
  id: 'oom-killed',
  title: 'Killed again and again',
  module: 'kubernetes',
  level: 'Medium',
  minutes: 9,
  story: [
    'The service report-worker creates the monthly reports. Since the last change ("save memory, limits are too high") no reports arrive.',
    'Its log shows no error at all. orders-api in the same namespace works.',
  ],
  goals: [
    { text: 'Why does the container die? Type: answer REASON, as Kubernetes calls it', done: (w) => w.questions[0].done },
    { text: 'report-worker runs with all pods ready', done: (w) => pods(w).filter((p) => p.d.name === 'report-worker').every((p) => p.ready) },
    { text: 'The new memory limit is not higher than 1Gi', done: (w) => pods(w).filter((p) => p.d.name === 'report-worker').every((p) => p.ready) && limitOk(w) },
  ],
  hints: [
    'kubectl get pods shows CrashLoopBackOff. That is only the symptom. Look at "Last State" in kubectl describe pod NAME.',
    'Exit code 137 is 128 + 9: killed from outside. That is why the log ends in the middle. Look at the limit, and at how much the worker used before: kubectl logs NAME --previous prints its heap.',
    'Give it more memory: kubectl set resources deployment/report-worker --limits=memory=768Mi --requests=memory=768Mi',
  ],
  solution: [
    { cmd: 'kubectl get pods', why: 'report-worker is in CrashLoopBackOff, with several restarts.' },
    { cmd: 'kubectl describe pod report-worker', why: 'Last State: Terminated, Reason: OOMKilled, Exit Code: 137. The limit is 256Mi. (The simulator accepts the beginning of the name, as the real describe does.)' },
    { cmd: 'answer OOMKilled', why: 'The kernel killed it, not the app itself.' },
    { cmd: 'kubectl logs deployment/report-worker --previous', why: 'The app starts with a heap of 512 MB. That cannot fit into 256Mi.' },
    { cmd: 'kubectl set resources deployment/report-worker --limits=memory=768Mi --requests=memory=768Mi', why: 'Heap plus about a third for threads, metaspace and buffers.' },
    { cmd: 'kubectl get pods', why: 'New pods, all ready.' },
  ],
  debrief: [
    'The process had no chance to write a last line, because the kernel ended it. No message in the log plus exit code 137 means memory in nearly every case.',
    'The fixed heap (-Xms512m) and the limit were set in two different places by two different people. With -XX:MaxRAMPercentage the heap follows the limit, and this error cannot happen in this way.',
  ],
  setup: () => {
    const before: Template = { image: 'ghcr.io/acme/report-worker:1.4.0', ...size('1Gi') }
    const after: Template = { image: 'ghcr.io/acme/report-worker:1.4.0', ...size('256Mi') }
    const worker = deployment('report-worker', before, 640, { container: 'worker', replicas: 1 })
    worker.current = podSet(worker, after, 1, at('09:41:05'), 2, 11)
    worker.template = after
    worker.history.push({ revision: 2, template: after })
    const w = cluster({
      deployments: [deployment('orders-api', { image: 'ghcr.io/acme/orders-api:2.2.0', ...size('512Mi') }, 380), worker],
      logs: (d, ok) => {
        if (d.name === 'orders-api') return ['Tomcat started on port 8080 (http)', 'Started orders-api in 6.21 seconds']
        const start = ['Picked up JAVA_TOOL_OPTIONS: -Xms512m -Xmx512m -XX:+AlwaysPreTouch', 'Starting ReportWorker v1.4.0 using Java 25.0.5 with PID 1', 'Loading orders of November ...']
        return ok ? [...start, 'Report 2026-11 finished: 48211 orders'] : [...start, 'Loaded 12000 of 48211 orders']
      },
    })
    w.questions = [{ accept: ['OOMKilled', 'OOM', 'OOM killed', '137', 'out of memory', 'memory'], done: false }]
    return w
  },
}

const limitOk = (w: World) => {
  const limit = w.k8s!.deployments.find((d) => d.name === 'report-worker')!.template.limits.memory
  return limit !== undefined && /^(\d+(\.\d+)?)(Mi|M)$|^1(\.0)?(Gi|G)$/.test(limit) && Number.parseFloat(limit) <= 1024
}

const noEndpoints: Drill = {
  id: 'no-endpoints',
  title: 'Service without endpoints',
  module: 'kubernetes',
  level: 'Medium',
  minutes: 8,
  story: [
    'Somebody "cleaned up the labels" this morning. Since then, https://orders.example.com answers with 503.',
    'All pods are green. The YAML files are in ~/k8s, and they should match the cluster at the end.',
  ],
  goals: [
    { text: 'The Service orders-api has endpoints', done: (w) => endpoints(w, w.k8s!.services[0]).length > 0 },
    { text: 'curl https://orders.example.com/api/version answers with 200', done: (w) => endpoints(w, w.k8s!.services[0]).length > 0 && w.k8s!.services[0].targetPort === 8080 },
    {
      text: 'The file ~/k8s/service.yaml is corrected too',
      done: (w) => {
        const hit = find(w, '/home/deploy/k8s/service.yaml', 'root')
        return !('error' in hit) && hit.node.type === 'file' && /selector:\s*\n(\s+#.*\n)*\s+app:\s*["']?orders-api["']?\s*(#.*)?\n/.test(`${hit.node.content}\n`)
      },
    },
  ],
  hints: [
    'Go from the inside to the outside. Are the pods ready? kubectl get pods. Does the Service know them? kubectl get endpointslices',
    'Compare the selector with the labels: kubectl describe service orders-api, and kubectl get pods --show-labels',
    'The Service looks for app=orders, the pods have app=orders-api. Correct it in ~/k8s/service.yaml with nano or sed, then kubectl apply -f ~/k8s/service.yaml',
  ],
  solution: [
    { cmd: 'curl -i https://orders.example.com/api/version', why: '503 "no healthy upstream": the gateway works, but it has nobody to send the request to.' },
    { cmd: 'kubectl get pods --show-labels', why: 'The pods are ready. Their label is app=orders-api.' },
    { cmd: 'kubectl get endpointslices', why: 'The Service has no addresses.' },
    { cmd: 'kubectl describe service orders-api', why: 'The selector is app=orders, and no pod has this label.' },
    { cmd: "sed -i 's/app: orders$/app: orders-api/' ~/k8s/service.yaml", why: 'Change the file and not only the cluster. Otherwise the next deploy brings the error back.' },
    { cmd: 'kubectl apply -f ~/k8s/service.yaml', why: 'Send it to the cluster.' },
    { cmd: 'curl -i https://orders.example.com/api/version', why: '200.' },
  ],
  debrief: [
    'Kubernetes gives no error if a selector matches nothing. It is a valid wish: "send traffic to all pods with this label", and there are none.',
    'Green pods do not mean that the service works. Check it from the view of a user, and let a monitor do that every minute.',
  ],
  setup: () => {
    const w = cluster({ deployments: [deployment('orders-api', { image: 'ghcr.io/acme/orders-api:2.3.0', ...size('512Mi') }, 380)] })
    w.k8s!.services[0].selector = { app: 'orders' }
    const service = `apiVersion: v1
kind: Service
metadata:
  name: orders-api
  namespace: orders
spec:
  selector:
    app: orders
  ports:
    - name: http
      port: 80
      targetPort: 8080
`
    const deploy = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders-api
  namespace: orders
spec:
  replicas: 2
  selector:
    matchLabels:
      app: orders-api
  template:
    metadata:
      labels:
        app: orders-api
    spec:
      containers:
        - name: api
          image: ghcr.io/acme/orders-api:2.3.0
          ports:
            - containerPort: 8080
          resources:
            requests:
              cpu: 250m
              memory: 512Mi
            limits:
              memory: 512Mi
`
    const home = find(w, '/home/deploy', 'root')
    if (!('error' in home) && home.node.type === 'dir') home.node.children.k8s = dir({ 'service.yaml': file(service, 'deploy'), 'deployment.yaml': file(deploy, 'deploy') }, 'deploy')
    return w
  },
}

export const drills: Drill[] = [firstLogin, logHunt, permissionDenied, portConflict, diskFullDrill, badGateway, containerCrash, badRollout, oomKilled, noEndpoints]
