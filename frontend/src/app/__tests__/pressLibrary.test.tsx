// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { pressesNothingForAServer } from './pressEverything'

pressesNothingForAServer('/library', [
  'Add to project > Create',
  'HEADER > Settings',
  'Remove photos > Remove',
])
