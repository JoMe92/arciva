import { t } from '../../shared/i18n'

/**
 * Whether the assistant knows names of controls, from `how_to` or `layer_template` in
 * agent_tools.py.
 */
export const readTheGuide = (steps: { label: string }[]) =>
  steps.some(({ label }) => /^(Looked at the guide: |Shows you: |Prepared “)/.test(label))

/**
 * An explanation with the names of the controls as they are on the page. The assistant only
 * knows the English ones, and writes them in quotes.
 */
export const withNames = (text: string) =>
  text.replace(/([“„"])([^“”„"\n]+)([”“"])/g, (_, open, name, close) => open + t(name) + close)
