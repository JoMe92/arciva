import develop from './develop'
import library from './library'
import start from './start'
import workspace from './workspace'

/** The English text is the key, see docs/frontend/languages.md. */
export default {
  texts: {
    ...start,
    ...library,
    ...workspace,
    ...develop,
  },
  fromServer: {},
}
