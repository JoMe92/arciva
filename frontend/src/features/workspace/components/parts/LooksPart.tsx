import { LooksGroup } from '../tools/LooksGroup'
import { TableGroup } from '../tools/TableGroup'
import { VersionsGroup } from '../tools/VersionsGroup'

/** What the part "Looks" of the edit panel offers, in this order. */
export function LooksPart() {
  return (
    <>
      <LooksGroup />
      <TableGroup />
      <VersionsGroup />
    </>
  )
}
