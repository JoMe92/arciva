import library from './library'
import start from './start'

/** The English text is the key, see docs/frontend/languages.md. */
export default {
  texts: {
    ...start,
    ...library,
  },
  fromServer: {},
}
