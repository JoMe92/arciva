import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import StoneTrailLogo from './StoneTrailLogo'
import { OverflowMenu, type OverflowMenuItem } from './OverflowMenu'
import { useAuth } from '../features/auth/AuthContext'
import { openHelp } from '../shared/help'
import { usePageTitle } from '../shared/hooks/usePageTitle'
import HelpIcon from '../shared/icons/HelpIcon'
import { ProgressSlot } from '../features/hub/progressSlot'
import LogoutIcon from '../shared/icons/LogoutIcon'
import SettingsIcon from '../shared/icons/SettingsIcon'
import GeneralSettingsDialog from './modals/GeneralSettingsDialog'
import ProjectSettingsButton from './ProjectSettingsButton'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { AgentButton } from '../features/agent/Agent'
import { useNarrowPage } from '../features/agent/agentSize'
import { FolderIcon } from '../features/workspace/components/icons'
import ArchiveIcon from '../shared/icons/ArchiveIcon'
import LibraryIcon from '../shared/icons/LibraryIcon'

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

const PAGES = [
  { to: '/', label: 'Projects', Icon: FolderIcon },
  // The other pages belong to the library.
  {
    to: '/library',
    label: 'Library',
    Icon: LibraryIcon,
    also: [
      '/trash',
      '/similar',
      '/galleries',
      '/creations',
      '/color-profiles',
      '/people',
      '/where-else',
    ],
  },
  { to: '/archive', label: 'Archive', Icon: ArchiveIcon },
]

function usePages() {
  const { pathname } = useLocation()
  return PAGES.map((page) => ({
    ...page,
    active: pathname === page.to || page.also?.includes(pathname.replace(/^(\/[^/]+)\/.*/, '$1')),
    current: pathname === page.to ? ('page' as const) : undefined,
  }))
}

/**
 * Main navigation of compact layouts, at the bottom of the screen. Low screens show it
 * at the left edge, where `.nav-rail` makes room for it.
 */
export function BottomNav({ className = '' }: { className?: string }) {
  const pages = usePages()
  const { short } = useCompactLayout()
  return (
    <nav
      aria-label="Main"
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
            className={`flex h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
              short ? '' : 'flex-1'
            } ${
              active
                ? 'bg-[var(--sand-100,#F3EBDD)] text-[var(--text,#1F1E1B)]'
                : 'text-[var(--text-muted,#6B645B)]'
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  )
}

/**
 * Header of the pages Projects, Library and Archive. Wide layouts show the main
 * navigation here, compact layouts show the page title and use `BottomNav`.
 */
export function AppHeader({
  title,
  menuItems = [],
  children,
}: {
  title: string
  /** Actions in the menu of compact and narrow layouts, next to the settings and logging out. */
  menuItems?: OverflowMenuItem[]
  children?: React.ReactNode
}) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { logout } = useAuth()
  const { compact } = useCompactLayout()
  const narrow = useNarrowPage()
  const pages = usePages()
  usePageTitle(title)

  const small = compact || narrow
  const settings: OverflowMenuItem = {
    key: 'settings',
    label: 'Settings',
    icon: <SettingsIcon className="h-4 w-4" />,
    onSelect: () => setSettingsOpen(true),
  }

  return (
    <header className="group/header safe-top safe-x flex-shrink-0 border-b border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]">
      <div
        className={`flex h-14 items-center gap-2 px-3 lg:h-16 lg:px-6 ${narrow ? '' : 'lg:gap-6'}`}
      >
        <StoneTrailLogo className="shrink-0" showLabel={!compact && !narrow} />
        {compact ? (
          <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
        ) : (
          <nav aria-label="Main" className="flex flex-1 gap-1">
            {pages.map(({ to, label, active, current }) => (
              <Link
                key={to}
                to={to}
                aria-current={current}
                className={`inline-flex h-9 items-center rounded-full px-4 text-[13px] font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--sand-100,#F3EBDD)] text-[var(--text,#1F1E1B)]'
                    : 'text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]'
                }`}
              >
                {label}
              </Link>
            ))}
          </nav>
        )}
        <div className="flex flex-shrink-0 items-center gap-2">
          <ProgressSlot />
          {children}
          <AgentButton compact={small} />
          {small ? null : (
            <ProjectSettingsButton
              onClick={() => setSettingsOpen(true)}
              title="Application settings"
            />
          )}
          <OverflowMenu
            items={[
              ...(small ? [...menuItems, settings] : []),
              {
                key: 'help',
                label: 'User guide',
                icon: <HelpIcon className="h-4 w-4" />,
                onSelect: openHelp,
              },
              {
                key: 'logout',
                separated: true,
                label: 'Log out',
                icon: <LogoutIcon className="h-4 w-4" />,
                onSelect: () => {
                  logout().catch(() => window.alert('Could not log out. Please try again.'))
                },
              },
            ]}
          />
        </div>
      </div>
      {settingsOpen
        ? createPortal(
            <GeneralSettingsDialog open onClose={() => setSettingsOpen(false)} />,
            document.body
          )
        : null}
    </header>
  )
}
