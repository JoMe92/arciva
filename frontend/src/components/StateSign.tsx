/** How much a state asks for: nothing, nothing but it rests, or a look. */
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
