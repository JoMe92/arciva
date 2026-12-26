/** How much the state asks for: none, attention, or that all is well. */
export type Tone = 'good' | 'quiet' | 'warning'

/** A word with a dot. The dot is only for those who look at many of them. */
export default function StateSign({ word, tone }: { word: string; tone: Tone }) {
  return (
    <span className={`state-sign state-sign--${tone}`}>
      <span className="state-sign__dot" aria-hidden="true" />
      {word}
    </span>
  )
}
