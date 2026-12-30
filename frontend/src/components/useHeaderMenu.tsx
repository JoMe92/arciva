import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../features/auth/AuthContext'
import { openHelp } from '../shared/help'
import { t } from '../shared/i18n'
import HelpIcon from '../shared/icons/HelpIcon'
import LogoutIcon from '../shared/icons/LogoutIcon'
import SettingsIcon from '../shared/icons/SettingsIcon'
import { canDo } from '../shared/library'
import SettingsDialog from './modals/SettingsDialog'
import NoticeBar, { type Notice } from './NoticeBar'
import type { OverflowMenuItem } from './OverflowMenu'

/** The application entries after the actions of a page or draft. */
export function useHeaderMenu({
  settingsInMenu,
  save,
}: {
  settingsInMenu: boolean
  /** The editor reports a failed save and offers recovery in place. */
  save?: () => Promise<boolean>
}) {
  const { user, logout } = useAuth()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [logoutProblem, setLogoutProblem] = useState<Notice | null>(null)
  const [pending, setPending] = useState<'saving' | 'logout' | null>(null)
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])

  const choose = async (entry: 'settings' | 'logout') => {
    if (pending) return
    // Changing the language in Settings reloads the page.
    if (save) {
      setPending('saving')
      const saved = await save()
      if (!active.current) return
      setPending(null)
      if (!saved) return
    }
    if (entry === 'settings') return setSettingsOpen(true)
    setLogoutProblem(null)
    setPending('logout')
    try {
      await logout()
    } catch (error) {
      setLogoutProblem({
        message: t('Could not log out. {message}', { message: (error as Error).message }),
        failed: true,
      })
    } finally {
      setPending(null)
    }
  }
  const openSettings = () => void choose('settings')
  const items: OverflowMenuItem[] = []
  if (settingsInMenu)
    items.push({
      key: 'settings',
      separated: true,
      label: t('Settings'),
      icon: <SettingsIcon className="h-4 w-4" />,
      onSelect: openSettings,
    })
  items.push({
    key: 'help',
    label: t('User guide'),
    icon: <HelpIcon className="h-4 w-4" />,
    onSelect: openHelp,
  })
  if (canDo('server'))
    items.push({
      key: 'logout',
      separated: true,
      label: t('Log out'),
      hint: user?.email,
      icon: <LogoutIcon className="h-4 w-4" />,
      onSelect: () => void choose('logout'),
    })

  const dialogs = (
    <>
      {logoutProblem ? (
        <NoticeBar notice={logoutProblem} onClose={() => setLogoutProblem(null)} />
      ) : null}
      {settingsOpen
        ? createPortal(<SettingsDialog onClose={() => setSettingsOpen(false)} />, document.body)
        : null}
    </>
  )
  return { items, openSettings, dialogs, pending }
}
