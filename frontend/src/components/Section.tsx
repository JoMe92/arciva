import { createContext, useContext, type ReactNode } from 'react'

const Inside = createContext(false)

/**
 * A part of a dialog or card with its own title: the title, one sentence that
 * says what it is for, then the controls. A section in a section is a subtitle.
 */
export default function Section({
  title,
  hint,
  children,
}: {
  title: string
  /** One sentence, always directly below the title. */
  hint?: ReactNode
  children?: ReactNode
}) {
  const sub = useContext(Inside)
  const Title = sub ? 'h4' : 'h3'
  return (
    <section
      className={
        sub
          ? 'space-y-3 not-first:pt-2'
          : 'space-y-3 border-border not-first:mt-6 not-first:border-t not-first:pt-6'
      }
    >
      <div className="space-y-1">
        <Title className={sub ? 'text-body font-semibold' : 'text-subhead'}>{title}</Title>
        {hint ? <p className="text-footnote text-text-muted">{hint}</p> : null}
      </div>
      <Inside.Provider value={true}>{children}</Inside.Provider>
    </section>
  )
}
