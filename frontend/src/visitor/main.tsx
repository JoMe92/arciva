import '../index.css'
import { setTexts } from '../shared/i18n'
import { LANGUAGE } from '../shared/language'
import { primeTheme } from '../shared/theme'

primeTheme()
document.documentElement.lang = LANGUAGE

// Some texts are constants outside of components, so the translation has to be there first.
const start = () => import('./start')
void (LANGUAGE === 'de'
  ? import('../locales/de/visitor').then(({ default: texts }) => setTexts(texts)).then(start, start)
  : start())
