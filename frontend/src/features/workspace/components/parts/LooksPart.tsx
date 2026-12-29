import { LooksGroup } from '../tools/LooksGroup'
import { TableGroup } from '../tools/TableGroup'

/** What the part "Looks" of the edit panel offers, in this order. */
export function LooksPart() {
  return (
    <>
      <LooksGroup />
      <TableGroup />
    </>
  )
}
