import React from 'react'

/** Takes the place of a photo whose file could not be read. The caller names the photo. */
export default function BrokenPhoto({ large = false }: { large?: boolean }) {
  return (
    <span className="@container flex h-full w-full items-center justify-center bg-surface-subtle text-danger">
      <span className="flex max-w-xs flex-col items-center gap-2 p-2 text-center">
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className={large ? 'h-10 w-10' : 'h-7 w-7'}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 4 2.8 19.5h18.4L12 4Z" />
          <path d="M12 10v4.5M12 17.2v.1" />
        </svg>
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
