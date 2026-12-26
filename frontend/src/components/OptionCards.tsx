import type { ReactNode } from 'react'

export type OptionCard<T extends string> = {
  value: T
  title: string
  /** The second line: what this choice means. */
  text?: ReactNode
  disabled?: boolean
  /** A button that belongs to this choice, such as "Sign in". */
  side?: ReactNode
}

/** One choice of a few, where each one needs a sentence. */
export default function OptionCards<T extends string>({
  legend,
  legendHidden = false,
  name,
  options,
  value: chosen,
  disabled,
  onChange,
}: {
  legend: string
  /** When the title of the section already says it. */
  legendHidden?: boolean
  name: string
  options: OptionCard<T>[]
  value: T | null
  disabled?: boolean
  onChange: (value: T) => void
}) {
  return (
    <fieldset disabled={disabled} className="space-y-2">
      <legend className={legendHidden ? 'sr-only' : 'field-label mb-2'}>{legend}</legend>
      {options.map(({ value, title, text, disabled: off, side }) => (
        <div
          key={value}
          className="flex flex-wrap items-center gap-x-3 rounded-card border border-border has-checked:border-primary has-checked:bg-surface-subtle has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-focus"
        >
          <label
            className={`flex min-h-control min-w-0 flex-1 basis-48 gap-3 p-3 ${off ? '' : 'cursor-pointer'}`}
          >
            <input
              type="radio"
              name={name}
              value={value}
              checked={chosen === value}
              disabled={off}
              onChange={() => onChange(value)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
            />
            <span className="min-w-0 text-body">
              <span className="block font-semibold">{title}</span>
              {text ? <span className="block text-text-muted">{text}</span> : null}
            </span>
          </label>
          {side ? <div className="pb-3 pl-11 pr-3 sm:pb-0 sm:pl-0">{side}</div> : null}
        </div>
      ))}
    </fieldset>
  )
}
