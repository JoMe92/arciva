import { LayersGroup } from '../tools/LayersGroup'
import { RetouchGroup } from '../tools/RetouchGroup'

/** What the part "Retouch" of the edit panel offers, in this order. */
export function LocalPart() {
  return (
    <>
      <LayersGroup />
      <RetouchGroup />
    </>
  )
}
