import type { DirNode, FileNode, Node, World } from './types'

export type FsError = 'No such file or directory' | 'Permission denied' | 'Not a directory' | 'Is a directory' | 'File exists' | 'No space left on device'

export const READ = 4
export const WRITE = 2
export const EXEC = 1

export function dir(children: Record<string, Node> = {}, owner = 'root', group = owner, mode = 0o755, mtime = 'Dec 18 09:02'): DirNode {
  return { type: 'dir', children, owner, group, mode, mtime }
}

export function file(content: string, owner = 'root', group = owner, mode = 0o644, mtime = 'Dec 18 09:02', size?: number): FileNode {
  return { type: 'file', content, owner, group, mode, mtime, size }
}

export function normalize(w: World, path: string): string {
  let p = path
  if (p === '~' || p.startsWith('~/')) p = w.home + p.slice(1)
  if (!p.startsWith('/')) p = `${w.cwd}/${p}`
  const parts: string[] = []
  for (const part of p.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return `/${parts.join('/')}`
}

export function allowed(w: World, node: Node, user: string, bit: number): boolean {
  if (user === 'root') return bit !== EXEC || node.type === 'dir' || (node.mode & 0o111) !== 0
  if (node.owner === user) return ((node.mode >> 6) & bit) !== 0
  if (w.groups[user]?.includes(node.group)) return ((node.mode >> 3) & bit) !== 0
  return (node.mode & bit) !== 0
}

/** Walks to a path as a user. Every directory on the way needs the x permission. */
export function find(w: World, path: string, user: string): { node: Node; abs: string } | { error: FsError; abs: string } {
  const abs = normalize(w, path)
  let node: Node = w.root
  for (const part of abs.split('/').filter(Boolean)) {
    if (node.type !== 'dir') return { error: 'Not a directory', abs }
    if (!allowed(w, node, user, EXEC)) return { error: 'Permission denied', abs }
    const next: Node | undefined = node.children[part]
    if (!next) return { error: 'No such file or directory', abs }
    node = next
  }
  return { node, abs }
}

export function read(w: World, path: string, user: string): { text: string } | { error: FsError } {
  const hit = find(w, path, user)
  if ('error' in hit) return { error: hit.error }
  if (hit.node.type === 'dir') return { error: 'Is a directory' }
  if (!allowed(w, hit.node, user, READ)) return { error: 'Permission denied' }
  w.reads.add(hit.abs)
  return { text: hit.node.content }
}

export function parentOf(abs: string): { parent: string; name: string } {
  const i = abs.lastIndexOf('/')
  return { parent: abs.slice(0, i) || '/', name: abs.slice(i + 1) }
}

export function write(w: World, path: string, user: string, text: string, append = false): FsError | null {
  const hit = find(w, path, user)
  if (!('error' in hit)) {
    if (hit.node.type === 'dir') return 'Is a directory'
    if (!allowed(w, hit.node, user, WRITE)) return 'Permission denied'
    if (text && diskFull(w)) return 'No space left on device'
    hit.node.content = append ? hit.node.content + text : text
    if (!append || !text) hit.node.size = undefined
    hit.node.mtime = stamp(w.clock)
    return null
  }
  if (hit.error !== 'No such file or directory') return hit.error
  const { parent, name } = parentOf(hit.abs)
  const p = find(w, parent, user)
  if ('error' in p) return p.error
  if (p.node.type !== 'dir') return 'Not a directory'
  if (!allowed(w, p.node, user, WRITE)) return 'Permission denied'
  if (diskFull(w)) return 'No space left on device'
  p.node.children[name] = file(text, user, w.groups[user]?.[0] ?? user, 0o644, stamp(w.clock))
  return null
}

export function sizeOf(node: Node): number {
  if (node.type === 'file') return node.size ?? node.content.length
  return Object.values(node.children).reduce((sum, child) => sum + sizeOf(child), 4096)
}

function contains(node: Node, target: FileNode): boolean {
  if (node === target) return true
  return node.type === 'dir' && Object.values(node.children).some((child) => contains(child, target))
}

/** Files that were deleted while a process still has them open. */
export function deletedButOpen(w: World) {
  return w.procs.flatMap((proc) => (proc.open ?? []).filter((f) => !contains(w.root, f)).map((f) => ({ proc, file: f })))
}

export function diskUsed(w: World): number {
  const seen = new Set(deletedButOpen(w).map((d) => d.file))
  let ghosts = 0
  for (const f of seen) ghosts += sizeOf(f)
  return (w.disk?.base ?? 0) + sizeOf(w.root) + ghosts
}

export function diskFull(w: World): boolean {
  return w.disk !== undefined && diskUsed(w) >= w.disk.total
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const two = (n: number) => String(n).padStart(2, '0')

/** "Dec 20 10:14", as ls -l prints it. */
export function stamp(d: Date): string {
  return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`
}

export function modeString(node: Node): string {
  const bits = 'rwxrwxrwx'
  let out = node.type === 'dir' ? 'd' : '-'
  for (let i = 0; i < 9; i++) out += node.mode & (1 << (8 - i)) ? bits[i] : '-'
  return out
}

/** 1536 -> "1.5K", rounded up like ls -h, df -h and du -h do. */
export function human(bytes: number): string {
  const units = ['', 'K', 'M', 'G', 'T']
  let n = bytes
  let u = 0
  while (n >= 1024 && u < units.length - 1) {
    n /= 1024
    u++
  }
  if (u === 0) return String(Math.round(n))
  return (n < 10 ? (Math.ceil(n * 10) / 10).toFixed(1) : String(Math.ceil(n))) + units[u]
}
