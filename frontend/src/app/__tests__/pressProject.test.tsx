// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { isSmall, PROJECT } from './phoneWithoutServer'
import { pressesNothingForAServer } from './pressEverything'

pressesNothingForAServer(
  `/projects/${PROJECT}`,
  [
    'Export 1 photo > Export',
    `${isSmall ? 'More actions' : 'Share and print'} > Social media image…`,
    'Photo panel > Retouch',
    'Photo panel > Heal',
    'Layer > Duplicate layer',
  ],
  isSmall
    ? ['MAIN > Open 1111.jpg, only on this phone', 'Workspace > Edit']
    : ['HEADER > Detail', 'HEADER > Edit']
)
