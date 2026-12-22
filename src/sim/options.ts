/** Reads options such as -rn, -n 5, -n5, --lines=5. `valued` lists the options that take a value. */
export function options(args: string[], valued = ''): { flags: Set<string>; values: Record<string, string>; rest: string[] } {
  const takes = new Set(valued.split(' ').filter(Boolean))
  const flags = new Set<string>()
  const values: Record<string, string> = {}
  const rest: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--') {
      rest.push(...args.slice(i + 1))
      break
    }
    if (a.startsWith('--')) {
      const [name, ...value] = a.slice(2).split('=')
      if (value.length) values[name] = value.join('=')
      else if (takes.has(name)) values[name] = args[++i] ?? ''
      else flags.add(name)
    } else if (a.startsWith('-') && a.length > 1) {
      for (let j = 1; j < a.length; j++) {
        const f = a[j]
        if (takes.has(f)) {
          values[f] = a.slice(j + 1) || (args[++i] ?? '')
          break
        }
        flags.add(f)
      }
    } else rest.push(a)
  }
  return { flags, values, rest }
}

export const lines = (text: string): string[] => {
  if (!text) return []
  const all = text.split('\n')
  if (all[all.length - 1] === '') all.pop()
  return all
}

export const unlines = (all: string[]): string => (all.length ? `${all.join('\n')}\n` : '')
