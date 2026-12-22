import { Fragment } from 'react'

/** Plain text in which `backticks` become code. */
export function Text({ children }: { children: string }) {
  return (
    <>
      {children.split(/`([^`]+)`/).map((part, i) => (i % 2 ? <code key={i}>{part}</code> : <Fragment key={i}>{part}</Fragment>))}
    </>
  )
}
