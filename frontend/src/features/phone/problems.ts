import { isApple } from '../../shared/native'
import { t } from '../../shared/i18n'

/** What the user can do about a problem of the backup. */
export const problems = (): Record<string, string> => ({
  'not-permitted': isApple()
    ? t(
        'Arciva may not see all photos of this device. Allow “Full Access” in the Settings, under Apps, Arciva, Photos.'
      )
    : t(
        'Arciva may not see all photos of this phone. To change access, touch and hold this app’s icon. Open App info, then Permissions and Photos and videos.'
      ),
  'other-account': t(
    'The backup belongs to another account of this server. Turn it off and on again to use yours.'
  ),
  'signed-out': t('You were logged out. The backup goes on after the next login.'),
  'other-server': t(
    'Another device has the address of your server in this network. The backup waits for yours. If it was set up anew, choose it again on the login page.'
  ),
  'no-library': t(
    'Arciva cannot read its library on this phone. Until then, nothing is sent, as you may have removed some of the photos. The backup tries it again by itself. If this stays, restart the phone.'
  ),
  'no-connection': t('The server does not answer. The backup tries it again later.'),
})
