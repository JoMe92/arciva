import { DetailGroup } from '../tools/DetailGroup'
import { GrainGroup } from '../tools/GrainGroup'
import { VignetteGroup } from '../tools/VignetteGroup'

/** What the part "Detail" of the edit panel offers, in this order. */
export function DetailPart() {
  return (
    <>
      <DetailGroup />
      <GrainGroup />
      <VignetteGroup />
    </>
  )
}
