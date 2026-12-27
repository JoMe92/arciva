import type { QuickFixProfileState } from '../quickFixState'

/** Those of `native/src/profiles.json` that have a mix instead of colors. A test compares them. */
const GRAY = /acros|monochrome|black-white|sepia/

/** Whether a camera profile develops a RAW photo without its colors. */
export const isGrayProfile = ({ id, own }: QuickFixProfileState) =>
  own ? Boolean(own.look.mix) : id !== null && GRAY.test(id)

const FILTERS = /^(ye|r|g)$/
const NAMES: Record<string, string> = {
  'sony-black-white': 'Black & White (BW)',
  'sony-sepia': 'Sepia (SE)',
}

/** Its name as in the list of the profiles, without asking the server. */
export function grayProfileName({ id, own }: QuickFixProfileState): string {
  if (own) return own.name
  if (!id) return ''
  const words = id.split('-').slice(1)
  const written = words.map((word) => {
    if (word === 'acros') return 'ACROS'
    const title = word.charAt(0).toUpperCase() + word.slice(1)
    return FILTERS.test(word) ? `+ ${title}` : title
  })
  return NAMES[id] ?? written.join(' ')
}
