import React from 'react'
import WarningIcon from '../shared/icons/WarningIcon'

/** Takes the place of a photo whose file could not be read. The caller names the photo. */
export default function BrokenPhoto({ large = false }: { large?: boolean }) {
  return (
    <span className="@container flex h-full w-full items-center justify-center bg-surface-subtle text-danger">
      <span className="flex max-w-xs flex-col items-center gap-2 p-2 text-center">
        <WarningIcon className={large ? 'h-10 w-10' : 'h-7 w-7'} />
        {/* Small tiles only have room for the sign. */}
        <span className="hidden text-[12px] font-semibold @min-[8rem]:block">
          Could not be read
        </span>
        {large ? (
          <span className="text-[13px] text-text-muted">
            The file is damaged or missing. If you still have it on the memory card, import it
            again.
          </span>
        ) : null}
      </span>
    </span>
  )
}
