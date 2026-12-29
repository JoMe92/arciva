// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { isSmall } from './phoneWithoutServer'
import { pressesNothingForAServer } from './pressEverything'

pressesNothingForAServer('/library', [
  'Add to project > Create',
  isSmall ? 'More actions > Settings' : 'HEADER > Settings',
  'Remove photos > Remove',
])
