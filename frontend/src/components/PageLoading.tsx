import Loading from './Loading'
import { t } from '../shared/i18n'

/** In place of a page whose code is still on its way, but only if that takes long enough to notice. */
export default function PageLoading() {
  return (
    <main className="app-screen flex bg-surface-subtle">
      <div className="splash m-auto">
        <Loading>{t('Loading…')}</Loading>
      </div>
    </main>
  )
}
