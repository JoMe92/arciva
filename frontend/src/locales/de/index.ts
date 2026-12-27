import assistant from './assistant'
import creations from './creations'
import develop from './develop'
import devices from './devices'
import library from './library'
import phone from './phone'
import fromServer from './server'
import sharing from './sharing'
import sorting from './sorting'
import start from './start'
import visitor from './visitor'
import workspace from './workspace'

/** The English text is the key, see docs/frontend/languages.md. */
export default {
  texts: {
    ...start,
    ...visitor,
    ...library,
    ...workspace,
    ...develop,
    ...devices,
    ...phone,
    ...sorting,
    ...creations,
    ...assistant,
    ...sharing,
  },
  fromServer,
}
