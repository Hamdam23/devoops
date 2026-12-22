import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import type { Chunk, Shell } from '../sim/shell'
import type { EditRequest } from '../sim/types'

type Line = { kind: 'cmd'; prompt: string; text: string } | Chunk

export interface TerminalHandle {
  /** Puts a command at the prompt without running it. */
  type: (command: string) => void
}

interface Props {
  shell: Shell
  /** Called after every command, because each one can change the server. */
  onChange: () => void
  ref?: Ref<TerminalHandle>
}

const MAX_LINES = 400

/** Very long output would make the page slow. A real terminal has a limited scrollback too. */
function shorten(text: string): string {
  const lines = text.split('\n')
  return lines.length <= 600 ? text : `(${lines.length - 600} lines are not shown. Use head, tail or grep.)\n${lines.slice(-600).join('\n')}`
}

export function Terminal({ shell, onChange, ref }: Props) {
  const [lines, setLines] = useState<Line[]>([])
  const [value, setValue] = useState('')
  const [back, setBack] = useState(0)
  const [editing, setEditing] = useState<EditRequest>()
  const input = useRef<HTMLInputElement>(null)
  const screen = useRef<HTMLDivElement>(null)

  useImperativeHandle(ref, () => ({
    type: (command) => {
      setValue(command)
      input.current?.focus()
    },
  }))

  useEffect(() => {
    if (screen.current) screen.current.scrollTop = screen.current.scrollHeight
  }, [lines, editing])

  const show = (more: Line[]) => setLines((old) => [...old, ...more].slice(-MAX_LINES))

  const run = () => {
    const prompt = shell.prompt
    const result = shell.run(value)
    // Many programs write normal messages to stderr. Red is only for commands that failed.
    const output = result.chunks.filter((c) => c.text).map((c) => ({ kind: result.code ? c.kind : ('out' as const), text: shorten(c.text) }))
    if (result.clear) setLines([])
    else show([{ kind: 'cmd', prompt, text: value }, ...output])
    setValue('')
    setBack(0)
    if (result.edit) setEditing(result.edit)
    onChange()
  }

  const complete = () => {
    const { line, options } = shell.complete(value)
    if (options.length && line === value) show([{ kind: 'cmd', prompt: shell.prompt, text: value }, { kind: 'out', text: `${options.join('  ')}\n` }])
    setValue(line)
  }

  const browse = (step: number) => {
    const history = shell.w.history
    const next = Math.max(0, Math.min(history.length, back + step))
    setBack(next)
    setValue(next ? history[history.length - next] : '')
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const ctrl = e.ctrlKey && !e.metaKey && !e.altKey
    const actions: Record<string, () => void> = {
      Enter: run,
      Tab: complete,
      ArrowUp: () => browse(1),
      ArrowDown: () => browse(-1),
      // Tab is taken, so Escape lets keyboard users leave the terminal.
      Escape: () => screen.current?.focus(),
    }
    const withCtrl: Record<string, () => void> = {
      l: () => setLines([]),
      u: () => setValue(''),
      c: () => {
        show([{ kind: 'cmd', prompt: shell.prompt, text: `${value}^C` }])
        setValue('')
        setBack(0)
      },
    }
    // Ctrl+C must still copy text that is selected.
    if (ctrl && e.key === 'c' && window.getSelection()?.toString()) return
    const action = ctrl ? withCtrl[e.key] : e.shiftKey ? undefined : actions[e.key]
    if (!action || e.nativeEvent.isComposing) return
    e.preventDefault()
    action()
  }

  if (editing) {
    return (
      <Editor
        request={editing}
        onClose={(message) => {
          setEditing(undefined)
          show(message)
          onChange()
          requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
        }}
      />
    )
  }

  return (
    <div className="terminal">
      {/* biome-ignore lint: the click only moves the focus, the input itself is reachable by keyboard */}
      <div className="screen" ref={screen} tabIndex={-1} onClick={() => !window.getSelection()?.toString() && input.current?.focus({ preventScroll: true })}>
        <div className="motd">
          Simulated Ubuntu server. Nothing here can break your computer.{'\n'}Type help to see the commands.
        </div>
        <div role="log" aria-label="Output">
          {lines.map((l, i) =>
            l.kind === 'cmd' ? (
              <div key={i} className="line">
                <span className="prompt">{l.prompt}</span> {l.text}
              </div>
            ) : (
              <div key={i} className={l.kind === 'err' ? 'line err' : 'line'}>
                {l.text.replace(/\n$/, '')}
              </div>
            ),
          )}
        </div>
        <div className="entry">
          <span className="prompt">{shell.prompt}</span>
          <input
            ref={input}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={onKeyDown}
            aria-label="Command"
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
          />
        </div>
      </div>
      <div className="keys">
        <button type="button" onClick={() => { complete(); input.current?.focus() }}>Tab</button>
        <button type="button" onClick={() => { browse(1); input.current?.focus() }}>Previous</button>
        <button type="button" onClick={() => { browse(-1); input.current?.focus() }}>Next</button>
        <button type="button" className="run" onClick={() => { run(); input.current?.focus() }}>Run</button>
      </div>
    </div>
  )
}

function Editor({ request, onClose }: { request: EditRequest; onClose: (lines: Line[]) => void }) {
  const [text, setText] = useState(request.text)
  const [error, setError] = useState('')
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    area.current?.focus({ preventScroll: true })
    area.current?.setSelectionRange(0, 0)
  }, [])
  const save = () => {
    const r = request.save(text)
    if (r.err) return setError(r.err)
    onClose(r.out ? [{ kind: 'out', text: r.out }] : [])
  }
  return (
    <div className="terminal editor">
      <div className="editor-title">{request.title}</div>
      <textarea
        ref={area}
        aria-label={request.title}
        value={text}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (!e.ctrlKey) return
          if (e.key === 's' || e.key === 'o') {
            e.preventDefault()
            save()
          } else if (e.key === 'x') {
            // Cut must still work while text is selected.
            if (e.currentTarget.selectionStart !== e.currentTarget.selectionEnd) return
            e.preventDefault()
            onClose([])
          }
        }}
      />
      {error && <p className="line err" role="alert">{error}</p>}
      <div className="keys always">
        <button type="button" className="run" onClick={save}>Save and close</button>
        <button type="button" onClick={() => onClose([])}>Close without saving</button>
      </div>
    </div>
  )
}
