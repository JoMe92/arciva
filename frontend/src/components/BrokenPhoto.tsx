import React from 'react'
import { isNotUploaded, reasonOf } from '../features/workspace/photoFacts'
import WarningIcon from '../shared/icons/WarningIcon'
import { t } from '../shared/i18n'

/** Takes the place of a photo whose file could not be read, or never arrived. The caller names the photo. */
export default function BrokenPhoto({
  large = false,
  codes = [],
}: {
  large?: boolean
  /** What the server says about the file. */
  codes?: string[]
}) {
  const left = isNotUploaded({ metadataWarnings: codes })
  return (
    <span className="@container flex h-full w-full items-center justify-center bg-surface-subtle text-danger">
      <span className="flex max-w-xs flex-col items-center gap-2 p-2 text-center">
        <WarningIcon className={large ? 'h-10 w-10' : 'h-7 w-7'} />
        {/* Small tiles only have room for the sign. */}
        <span
          className={`hidden text-[12px] font-semibold ${left ? '@min-[6rem]:block' : '@min-[8rem]:block'}`}
        >
          {left ? t('Not uploaded') : t('Could not be read')}
        </span>
        {large ? <span className="text-[13px] text-text-muted">{reasonOf(codes)}</span> : null}
      </span>
    </span>
  )
}
