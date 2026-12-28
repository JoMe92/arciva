import { CropGroup } from '../tools/CropGroup'
import { GeometryGroup } from '../tools/GeometryGroup'

/** What the part "Crop" of the edit panel offers, in this order. */
export function CropPart() {
  return (
    <>
      <CropGroup />
      <GeometryGroup />
    </>
  )
}
