import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { FolderIcon, PreviewIcon, ShortcutIcon } from '../features/workspace/components/icons'
import { useShortcuts } from '../shared/hooks/useShortcuts'
import ArchiveIcon from '../shared/icons/ArchiveIcon'
import LibraryIcon from '../shared/icons/LibraryIcon'
import PaletteIcon from '../shared/icons/PaletteIcon'
import LinkIcon from '../shared/icons/LinkIcon'
import NewTabIcon from '../shared/icons/NewTabIcon'
import SettingsIcon from '../shared/icons/SettingsIcon'
import ContextMenu from './ContextMenu'
import type { MenuItem } from './MenuEntries'
import { menuPlace, type MenuPlace } from './menuPlace'
import SettingsDialog from './modals/SettingsDialog'
import { pageMenuItems } from './pageMenu'
import ShortcutsDialog from './ShortcutsDialog'
import { t } from '../shared/i18n'
import { canDo } from '../shared/library'

const PAGES = [
  { to: '/', label: t('Projects'), Icon: FolderIcon, shortcut: t('Shift + P') },
  { to: '/library', label: t('Library'), Icon: LibraryIcon, shortcut: t('Shift + L') },
  { to: '/archive', label: t('Archive'), Icon: ArchiveIcon, shortcut: t('Shift + A') },
  ...(canDo('server')
    ? [
        {
          to: '/color-profiles',
          label: t('Color profiles'),
          Icon: PaletteIcon,
          // Its letter compares photos in a project.
          shortcut: undefined,
        },
      ]
    : []),
]

/** The menu for everything without one of its own, and the shortcuts for every page. */
export default function AppMenu() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [menu, setMenu] = useState<{ place: MenuPlace; link?: string; items: MenuItem[] } | null>(
    null
  )
  const [shortcutsShown, setShortcutsShown] = useState(false)
  const [settingsShown, setSettingsShown] = useState(false)
  const closeMenu = useCallback(() => setMenu(null), [])
  const closeShortcuts = useCallback(() => setShortcutsShown(false), [])

  useShortcuts({
    '?': () => setShortcutsShown(true),
    'shift+p': () => navigate('/'),
    'shift+l': () => navigate('/library'),
    'shift+a': () => navigate('/archive'),
  })

  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      if (event.defaultPrevented) return
      const target = event.target instanceof Element ? event.target : null
      // Phones open links and save pictures this way, and have the navigation at hand.
      if ((event as PointerEvent).pointerType === 'touch') return
      const place = menuPlace(event)
      if (!place) return
      const link = target?.closest('a')?.href
      // Behind a dialog, nothing can be done before it is closed.
      if (!link && target?.closest('[role="dialog"], .dialog-backdrop')) return
      setMenu({ place, link: link || undefined, items: link ? [] : pageMenuItems() })
    }
    document.addEventListener('contextmenu', handleContextMenu)
    return () => document.removeEventListener('contextmenu', handleContextMenu)
  }, [])

  const link = menu?.link
  const linkItems: MenuItem[] = link
    ? [
        {
          key: 'open',
          label: t('Open'),
          icon: <PreviewIcon className="h-5 w-5" />,
          onSelect: () => {
            const url = new URL(link)
            if (url.origin === window.location.origin) navigate(url.pathname + url.search)
            else window.open(link, '_blank', 'noopener')
          },
        },
        {
          key: 'tab',
          label: t('Open in new tab'),
          icon: <NewTabIcon className="h-5 w-5" />,
          onSelect: () => window.open(link, '_blank', 'noopener'),
        },
        // Only there with https or on the same computer.
        ...(navigator.clipboard
          ? [
              {
                key: 'copy',
                label: t('Copy link'),
                icon: <LinkIcon className="h-5 w-5" />,
                onSelect: () => void navigator.clipboard.writeText(link).catch(() => undefined),
              },
            ]
          : []),
      ]
    : []
  const generalItems: MenuItem[] = [
    ...PAGES.filter(({ to }) => to !== pathname).map(({ to, label, Icon, shortcut }, index) => ({
      key: to,
      label,
      icon: <Icon className="h-5 w-5" />,
      shortcut,
      separated: !index,
      onSelect: () => navigate(to),
    })),
    {
      key: 'shortcuts',
      separated: true,
      label: t('Keyboard shortcuts'),
      icon: <ShortcutIcon className="h-5 w-5" />,
      shortcut: '?',
      onSelect: () => setShortcutsShown(true),
    },
    {
      key: 'settings',
      label: t('Settings'),
      icon: <SettingsIcon className="h-5 w-5" />,
      onSelect: () => setSettingsShown(true),
    },
  ]

  return (
    <>
      {menu ? (
        <ContextMenu
          place={menu.place}
          label={link ? t('Link') : t('Page')}
          items={link ? linkItems : [...menu.items, ...generalItems]}
          onClose={closeMenu}
        />
      ) : null}
      {shortcutsShown ? <ShortcutsDialog onClose={closeShortcuts} /> : null}
      {settingsShown ? <SettingsDialog onClose={() => setSettingsShown(false)} /> : null}
    </>
  )
}
