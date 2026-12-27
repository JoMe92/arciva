import type { QuickFixProfileState } from '../quickFixState'

/** Those of `native/src/profiles.json` that have a mix instead of colors. A test compares them. */
const GRAY = /acros|monochrome|black-white|sepia/

/** Whether a camera profile develops a RAW photo without its colors. */
export const isGrayProfile = ({ id, own }: QuickFixProfileState) =>
  own ? Boolean(own.look.mix) : id !== null && GRAY.test(id)
