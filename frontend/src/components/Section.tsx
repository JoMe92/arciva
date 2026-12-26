import { createContext, useContext, useId, type ReactNode } from 'react'

/** The level of the title around it. A section in a section is one below. */
const Around = createContext<2 | 3 | null>(null)

const LOOKS = {
  page: { box: 'space-y-3', title: 'text-title2' },
  part: {
    box: 'space-y-3 border-border not-first:mt-6 not-first:border-t not-first:pt-6',
    title: 'text-subhead',
  },
  sub: { box: 'space-y-3 not-first:pt-2', title: 'text-body font-semibold' },
}

/**
 * A part of a page, dialog or card with its own title: the title, one sentence that
 * says what it is for, then the controls. A section in a section is a subtitle.
 */
export default function Section({
  title,
  hint,
  side,
  page = false,
  children,
}: {
  title: string
  /** One sentence, always directly below the title. */
  hint?: ReactNode
  /** At the right end of the title: the one action of the section, or a value. */
  side?: ReactNode
  /** On a page, where the title is larger and the page sets the space between sections. */
  page?: boolean
  children?: ReactNode
}) {
  const id = useId()
  const around = useContext(Around)
  const look = LOOKS[around ? 'sub' : page ? 'page' : 'part']
  const level = around ? around + 1 : page ? 2 : 3
  const Title = `h${level}` as 'h2' | 'h3' | 'h4'
  const text = (
    <div className={`space-y-1 ${side ? `min-w-0 ${hint ? 'flex-1 basis-60' : 'flex-auto'}` : ''}`}>
      <Title id={id} className={look.title}>
        {title}
      </Title>
      {hint ? <p className="text-footnote text-text-muted">{hint}</p> : null}
    </div>
  )
  return (
    // On a page, the few sections are places that screen readers can jump to.
    <section aria-labelledby={page ? id : undefined} className={look.box}>
      {side ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {text}
          {side}
        </div>
      ) : (
        text
      )}
      <Around.Provider value={around ?? (page ? 2 : 3)}>{children}</Around.Provider>
    </section>
  )
}
