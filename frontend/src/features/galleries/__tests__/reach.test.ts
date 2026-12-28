import { expect, it } from 'vitest'
import { reachOf } from '../reach'

it.each([
  ['localhost', 'computer'],
  ['127.0.0.1', 'computer'],
  ['[::1]', 'computer'],
  ['192.168.1.5', 'network'],
  ['172.20.0.3', 'network'],
  ['172.32.0.3', 'address'],
  ['100.101.102.103', 'network'],
  ['100.200.1.1', 'address'],
  ['[fd7a:115c:a1e0::1]', 'network'],
  ['raspberrypi', 'network'],
  ['raspberrypi.local', 'network'],
  ['pi.tail1234.ts.net', 'network'],
  ['photos.example.com', 'address'],
  ['10.example.com', 'address'],
])('%s is reached from: %s', (hostname, reach) => {
  expect(reachOf(hostname)).toBe(reach)
})
