/** The world that the simulated terminal works on. Every drill builds one of these. */

export interface FileNode {
  type: 'file'
  content: string
  owner: string
  group: string
  mode: number
  mtime: string
  /** For files that should look big without storing gigabytes of text. */
  size?: number
}

export interface DirNode {
  type: 'dir'
  children: Record<string, Node>
  owner: string
  group: string
  mode: number
  mtime: string
}

export type Node = FileNode | DirNode

export interface Proc {
  pid: number
  user: string
  cmd: string
  start: string
  cpu?: number
  mem?: number
  ports?: { addr: string; port: number }[]
  /** Files that the process holds open. A deleted file uses disk space until these are closed. */
  open?: FileNode[]
}

export interface Service {
  name: string
  description: string
  state: 'active' | 'failed' | 'inactive'
  enabled: boolean
  since: string
  pid?: number
  log: string[]
  /** Tries to start the service in the current world. */
  start: (w: World) => { ok: true; proc: Omit<Proc, 'pid' | 'start'>; log: string[] } | { ok: false; log: string[] }
  /** Called for systemctl reload. */
  reload?: (w: World) => { ok: boolean; log: string[] }
}

export interface HttpRequest {
  method: string
  url: string
  host: string
  port: number
  path: string
  headers: Record<string, string>
  body?: string
}

export type HttpResponse =
  | { status: number; body: string; headers?: Record<string, string> }
  | { error: 'refused' | 'timeout' | 'dns' }

export interface World {
  host: string
  user: string
  home: string
  cwd: string
  env: Record<string, string>
  /** user -> groups */
  groups: Record<string, string[]>
  root: DirNode
  procs: Proc[]
  nextPid: number
  services: Record<string, Service>
  disk?: { device: string; total: number; base: number }
  http?: (req: HttpRequest, w: World) => HttpResponse
  docker?: DockerState
  k8s?: K8sState
  /** Open questions of the drill. The command "answer" checks against them. */
  questions: { accept: string[]; done: boolean }[]
  /** Absolute paths of every file that was read. */
  reads: Set<string>
  history: string[]
  clock: Date
}

export interface Container {
  id: string
  name: string
  service: string
  image: string
  command: string
  status: 'running' | 'exited'
  exitCode: number
  ports: string
  env: Record<string, string>
  logs: string[]
  created: Date
  healthy?: boolean
}

export interface DockerState {
  containers: Container[]
  images: { repo: string; tag: string; id: string; size: string }[]
  /** Path of the directory with compose.yaml. */
  project: string
  /** Runs a container and says what happens to it. */
  boot: (service: string, env: Record<string, string>, d: DockerState) => Pick<Container, 'status' | 'exitCode' | 'logs' | 'healthy'>
}

/** The part of a Deployment that creates new pods when it changes. */
export interface Template {
  image: string
  requests: { cpu?: string; memory?: string }
  limits: { cpu?: string; memory?: string }
}

export interface PodSet {
  hash: string
  pods: string[]
  created: Date
  restarts: number
  template: Template
}

export interface Deployment {
  name: string
  container: string
  replicas: number
  labels: Record<string, string>
  template: Template
  /** Memory in MiB that the app really needs. */
  needs: number
  port: number
  history: { revision: number; template: Template }[]
  created: Date
  current: PodSet
  /** The last version that became ready. It keeps serving while a rollout is stuck. */
  stable?: PodSet
}

export interface K8sService {
  name: string
  selector: Record<string, string>
  port: number
  targetPort: number
  clusterIP: string
  created: Date
}

export interface K8sState {
  context: string
  namespace: string
  deployments: Deployment[]
  services: K8sService[]
  /** Images that the registry has. */
  registry: string[]
  /** What the containers of this deployment print. */
  logs: (d: Deployment, healthy: boolean) => string[]
}

export interface EditRequest {
  title: string
  text: string
  save: (text: string) => Result
}

export interface Result {
  out?: string
  err?: string
  code?: number
  edit?: EditRequest
  clear?: boolean
}

export interface Ctx {
  args: string[]
  stdin: string
  /** False when the output goes into a pipe or a file. */
  tty: boolean
  w: World
  user: string
  run: (args: string[], stdin: string, user?: string) => Result
}

export type Command = (c: Ctx) => Result
