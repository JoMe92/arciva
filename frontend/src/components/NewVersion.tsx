import React, { useState } from 'react'
import { useImporting } from '../features/hub/importPhotos'
import { PageNotice } from './PageNotices'
import { useOnNextPage } from '../shared/hooks/useOnNextPage'
import { useNewVersion } from '../shared/newVersion'
import { t } from '../shared/i18n'

/** Offers to load a new version. It never does so by itself, as somebody may be working. */
export default function NewVersion() {
  const load = useNewVersion()
  const importing = useImporting()
  const [later, setLater] = useState(false)
  const shown = useOnNextPage(Boolean(load) && !importing)
  if (!load || later || !shown) return null
  return (
    <PageNotice
      title={t('A new version of Arciva is ready.')}
      closeLabel={t('Later')}
      onClose={() => setLater(true)}
      actions={
        <button type="button" onClick={load} className="btn btn--secondary btn--compact">
          {t('Load it')}
        </button>
      }
    />
  )
}
