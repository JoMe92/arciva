// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { PROJECT } from './phoneWithoutServer'
import { pressesNothingForAServer } from './pressEverything'

pressesNothingForAServer(
  `/projects/${PROJECT}`,
  [
    'Export 1 photo > Export',
    'Share and print > Social media image…',
    'Photo panel > Retouch',
    'Layer > Duplicate layer',
  ],
  ['HEADER > Detail', 'HEADER > Edit']
)
