import { expect, it } from 'vitest'
import { asOnPhone } from '../turning'
import turned from './turned.json'

/** `turned.json` is what `turn_edits` of the server makes of `phone`, for 1 to 3 quarters. */
it.each([1, 2, 3])('undoes %s quarters of the server', (quarters) => {
  expect(asOnPhone(turned.server[quarters - 1], quarters)).toEqual(turned.phone)
})

it('leaves photos alone that nobody has turned', () => {
  expect(asOnPhone(turned.phone, 0)).toBe(turned.phone)
  expect(asOnPhone(null, 1)).toBeNull()
})
