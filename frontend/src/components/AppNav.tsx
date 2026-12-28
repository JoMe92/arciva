import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import NoticeBar, { type Notice } from './NoticeBar'
import StoneTrailLogo from './StoneTrailLogo'
import { OverflowMenu, type OverflowMenuItem } from './OverflowMenu'
import { useAuth } from '../features/auth/AuthContext'
import { openHelp } from '../shared/help'
import { usePageTitle } from '../shared/hooks/usePageTitle'
import { useScrollEdges } from '../shared/hooks/useScrollEdges'
import { hasPlugin } from '../shared/native'
import { PhoneIcon } from '../shared/icons/PhoneIcon'
import HelpIcon from '../shared/icons/HelpIcon'
import { ProgressSlot } from '../features/hub/progressSlot'
import LogoutIcon from '../shared/icons/LogoutIcon'
import SettingsIcon from '../shared/icons/SettingsIcon'
import SettingsDialog from './modals/SettingsDialog'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { AgentButton } from '../features/agent/Agent'
import { useNarrowPage } from '../features/agent/agentSize'
import { useNewSelections } from '../features/galleries/useNewSelections'
import { ChevronLeftIcon, FolderIcon } from '../features/workspace/components/icons'
import ArchiveIcon from '../shared/icons/ArchiveIcon'
import LibraryIcon from '../shared/icons/LibraryIcon'
import { LIBRARY_PAGES, libraryPageOf } from './libraryPages'
import { count, t } from '../shared/i18n'

const PAGES = [
  { to: '/', label: t('Projects'), Icon: FolderIcon },
  { to: '/library', label: t('Library'), Icon: LibraryIcon },
  { to: '/archive', label: t('Archive'), Icon: ArchiveIcon },
]

function usePages() {
  const { pathname } = useLocation()
  const inLibrary = Boolean(libraryPageOf(pathname))
  return PAGES.map((page) => ({
    ...page,
    active: pathname === page.to || (page.to === '/library' && inLibrary),
    current: pathname === page.to ? ('page' as const) : undefined,
  }))
}

/** News on a place of the navigation. The name of the link has to say it as well. */
function News({ children }: { children?: number }) {
  return children ? (
    <span aria-hidden="true" className="badge badge--news">
      {children}
    </span>
  ) : null
}

const newsLabel = (label: string, news: number) =>
  news
    ? count(news, '{label}, {n} new selection', '{label}, {n} new selections', { label })
    : undefined

/** Where the user is in the library, and the way to its other pages. */
function LibraryNav() {
  const here = libraryPageOf(useLocation().pathname)
  const news = useNewSelections()
  const watchEdges = useScrollEdges<HTMLElement>()
  const navRef = useRef<HTMLElement | null>(null)
  const setNav = useCallback(
    (nav: HTMLElement | null) => {
      navRef.current = nav
      return watchEdges(nav)
    },
    [watchEdges]
  )
  // The last pages do not fit beside the others on a tablet.
  useEffect(() => {
    navRef.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [here?.to])
  return (
    <nav
      ref={setNav}
      aria-label={t('Library')}
      className="no-scrollbar scrolls-on flex h-12 items-center gap-1 overflow-x-auto border-t border-border px-3 lg:px-6"
    >
      {LIBRARY_PAGES.map(({ to, label, Icon }) => (
        <Link
          key={to}
          to={to}
          aria-current={here?.to === to ? 'page' : undefined}
          aria-label={to === '/galleries' ? newsLabel(label, news) : undefined}
          className="nav-link"
        >
          <Icon className="h-4 w-4" />
          {label}
          {to === '/galleries' ? <News>{news}</News> : null}
        </Link>
      ))}
    </nav>
  )
}

/**
 * Main navigation of compact layouts, at the bottom of the screen. Low screens show it
 * at the left edge, where `.nav-rail` makes room for it.
 */
export function BottomNav({ className = '' }: { className?: string }) {
  const pages = usePages()
  const { short } = useCompactLayout()
  const news = useNewSelections()
  return (
    <nav
      aria-label={t('Main')}
      className={`border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] ${
        short ? 'nav-rail border-r' : `safe-bottom safe-x flex-shrink-0 border-t ${className}`
      }`}
    >
      <div className={short ? 'flex flex-col gap-1 p-1' : 'mx-auto flex max-w-xl gap-1 p-1'}>
        {pages.map(({ to, label, Icon, active, current }) => (
          <Link
            key={to}
            to={to}
            aria-current={current}
            aria-label={to === '/library' ? newsLabel(label, news) : undefined}
            className={`relative flex h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
              short ? '' : 'flex-1'
            } ${
              active
                ? 'bg-[var(--sand-100,#F3EBDD)] text-[var(--text,#1F1E1B)]'
                : 'text-[var(--text-muted,#6B645B)]'
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
            <span>{label}</span>
            {to === '/library' && news ? (
              <span className="absolute left-1/2 top-1 ml-2">
                <News>{news}</News>
              </span>
            ) : null}
          </Link>
        ))}
      </div>
    </nav>
  )
}

/**
 * Header of the pages Projects, Library and Archive. Wide layouts show the main navigation
 * here, and below it the pages of the library. Compact layouts show the page title and the
 * way back, use `BottomNav`, and have the pages of the library in the menu.
 */
export function AppHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [logoutProblem, setLogoutProblem] = useState<Notice | null>(null)
  const { user, logout } = useAuth()
  const { compact } = useCompactLayout()
  const narrow = useNarrowPage()
  const pages = usePages()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const here = libraryPageOf(pathname)
  const news = useNewSelections()
  usePageTitle(title)

  const small = compact || narrow
  const libraryItems: OverflowMenuItem[] =
    compact && here
      ? LIBRARY_PAGES.filter(({ to }) => to !== here.to).map(({ to, label, Icon }) => ({
          key: to,
          label: to === '/galleries' && news ? t('{label} ({news} new)', { label, news }) : label,
          icon: <Icon className="h-5 w-5" />,
          onSelect: () => navigate(to),
        }))
      : []
  const settings: OverflowMenuItem = {
    key: 'settings',
    label: t('Settings'),
    icon: <SettingsIcon className="h-4 w-4" />,
    onSelect: () => setSettingsOpen(true),
    // The pages above it are places to go to.
    separated: libraryItems.length > 0,
  }

  return (
    <header className="group/header safe-top safe-x flex-shrink-0 border-b border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]">
      <div
        className={`flex h-14 items-center gap-2 px-3 lg:h-16 lg:px-6 ${compact ? 'phone-bar' : 'wide-bar'} ${narrow ? '' : 'lg:gap-6'}`}
      >
        {compact && here && pathname !== '/library' ? (
          <Link
            to="/library"
            aria-label={t('Back to the library')}
            title={t('Back to the library')}
            className="icon-button"
          >
            <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
          </Link>
        ) : (
          <StoneTrailLogo className="shrink-0" showLabel={!compact && !narrow} />
        )}
        {compact ? (
          <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
        ) : (
          <nav aria-label={t('Main')} className="flex flex-1 gap-1">
            {pages.map(({ to, label, active, current }) => (
              <Link
                key={to}
                to={to}
                aria-current={current}
                data-active={active || undefined}
                aria-label={to === '/library' ? newsLabel(label, news) : undefined}
                className="nav-link"
              >
                {label}
                {to === '/library' ? <News>{news}</News> : null}
              </Link>
            ))}
          </nav>
        )}
        <div className="flex flex-shrink-0 items-center gap-2">
          <ProgressSlot />
          {children}
          <AgentButton compact={small} />
          {small ? null : (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={t('Application settings')}
              className="btn btn--secondary btn--compact"
            >
              <SettingsIcon className="h-4 w-4" aria-hidden="true" />
              {t('Settings')}
            </button>
          )}
          <OverflowMenu
            items={[
              ...libraryItems,
              ...(hasPlugin('ArcivaBackup')
                ? [
                    {
                      key: 'this-phone',
                      label: t('This phone'),
                      icon: <PhoneIcon className="h-4 w-4" />,
                      onSelect: () => navigate('/this-phone'),
                    },
                  ]
                : []),
              ...(small ? [settings] : []),
              {
                key: 'help',
                label: t('User guide'),
                icon: <HelpIcon className="h-4 w-4" />,
                onSelect: openHelp,
              },
              {
                key: 'logout',
                separated: true,
                label: t('Log out'),
                hint: user?.email,
                icon: <LogoutIcon className="h-4 w-4" />,
                onSelect: () => {
                  logout().catch(({ message }: Error) =>
                    setLogoutProblem({
                      message: t('Could not log out. {message}', { message }),
                      failed: true,
                    })
                  )
                },
              },
            ]}
          />
        </div>
      </div>
      {!compact && here ? <LibraryNav /> : null}
      {logoutProblem ? (
        <NoticeBar notice={logoutProblem} onClose={() => setLogoutProblem(null)} />
      ) : null}
      {settingsOpen
        ? createPortal(<SettingsDialog onClose={() => setSettingsOpen(false)} />, document.body)
        : null}
    </header>
  )
}
