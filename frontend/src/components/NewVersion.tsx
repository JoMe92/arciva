import React, { useState } from 'react'
import { useImport } from '../features/hub/importPhotos'
import { useNewVersion } from '../shared/newVersion'

/** Offers to load a new version. It never does so by itself, as somebody may be working. */
export default function NewVersion() {
  const load = useNewVersion()
  const importing = useImport()?.running ?? false
  const [later, setLater] = useState(false)
  if (!load || later || importing) return null
  return (
    <div
      role="status"
      className="fixed inset-x-4 top-3 z-[80] mx-auto flex max-w-sm items-center gap-1 rounded-card border border-border bg-surface py-1 pl-4 pr-1 text-body text-text shadow-xl"
    >
      <span className="flex-1">A new version of Arciva is ready.</span>
      <button type="button" onClick={load} className="btn btn--primary btn--compact">
        Load it
      </button>
      <button
        type="button"
        aria-label="Later"
        title="Later"
        onClick={() => setLater(true)}
        className="icon-button"
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  )
}
