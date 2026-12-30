// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { pressesNothingForAServer } from './pressEverything'

pressesNothingForAServer('/', [
  'New project > Create project',
  'Actions for Trip > Project settings',
])
pressesNothingForAServer('/archive', ['HEADER > More actions'])
pressesNothingForAServer('/this-phone', [
  'MAIN > Add albums',
  'MAIN > Bring back…',
  'Bring photos back > Select all',
  'MAIN > Read a file…',
])
