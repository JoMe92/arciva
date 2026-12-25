import React, { useState } from 'react'
import { useImporting } from '../features/hub/importPhotos'
import { PageNotice } from './PageNotices'
import { useNewVersion } from '../shared/newVersion'

/** Offers to load a new version. It never does so by itself, as somebody may be working. */
export default function NewVersion() {
  const load = useNewVersion()
  const importing = useImporting()
  const [later, setLater] = useState(false)
  if (!load || later || importing) return null
  return (
    <PageNotice
      title="A new version of Arciva is ready."
      closeLabel="Later"
      onClose={() => setLater(true)}
      actions={
        <button type="button" onClick={load} className="btn btn--primary btn--compact">
          Load it
        </button>
      }
    />
  )
}
