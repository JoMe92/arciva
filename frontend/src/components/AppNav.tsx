import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import StoneTrailLogo from './StoneTrailLogo'
import { OverflowMenu, type OverflowMenuItem } from './OverflowMenu'
import UserMenu from '../features/auth/UserMenu'
import { useAuth } from '../features/auth/AuthContext'
import LogoutIcon from '../shared/icons/LogoutIcon'
import SettingsIcon from '../shared/icons/SettingsIcon'
import GeneralSettingsDialog from './modals/GeneralSettingsDialog'
import ProjectSettingsButton from './ProjectSettingsButton'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { FolderIcon } from '../features/workspace/components/icons'

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

const LibraryIcon = ({ className }: { className?: string }) => (
  <svg {...iconProps} className={className}>
    <rect x="3.5" y="6.5" width="14" height="13" rx="2" />
    <path d="M7 3.5h11.5a2 2 0 0 1 2 2V16" />
    <path d="m4 16.5 3.8-3.8a1.5 1.5 0 0 1 2.1 0l5.6 5.8" />
    <circle cx="13" cy="10.5" r="1" />
  </svg>
)

const ArchiveIcon = ({ className }: { className?: string }) => (
  <svg {...iconProps} className={className}>
    <rect x="3.5" y="5" width="17" height="4.5" rx="1.8" />
    <path d="M5 9.5V18a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18V9.5" />
    <path d="M9 14h6" />
  </svg>
)

const PAGES = [
  { to: '/', label: 'Projects', Icon: FolderIcon },
  // The trash belongs to the library.
  { to: '/library', label: 'Library', Icon: LibraryIcon, also: '/trash' },
  { to: '/archive', label: 'Archive', Icon: ArchiveIcon },
]

function usePages() {
  const { pathname } = useLocation()
  return PAGES.map((page) => ({
    ...page,
    active: pathname === page.to || pathname === page.also,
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
  /** Actions shown in the menu of compact layouts, next to the settings and logging out. */
  menuItems?: OverflowMenuItem[]
  children?: React.ReactNode
}) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { logout } = useAuth()
  const { compact } = useCompactLayout()
  const pages = usePages()

  return (
    <header className="safe-top safe-x flex-shrink-0 border-b border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]">
      <div className="flex h-14 items-center gap-2 px-3 lg:h-16 lg:gap-6 lg:px-6">
        <StoneTrailLogo className="shrink-0" showLabel={!compact} />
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
          {children}
          {compact ? (
            <OverflowMenu
              items={[
                ...menuItems,
                {
                  key: 'settings',
                  label: 'Settings',
                  icon: <SettingsIcon className="h-4 w-4" />,
                  onSelect: () => setSettingsOpen(true),
                },
                {
                  key: 'logout',
                  label: 'Log out',
                  icon: <LogoutIcon className="h-4 w-4" />,
                  onSelect: () => {
                    logout().catch(() => window.alert('Could not log out. Please try again.'))
                  },
                },
              ]}
            />
          ) : (
            <>
              <ProjectSettingsButton
                onClick={() => setSettingsOpen(true)}
                title="Application settings"
              />
              <UserMenu variant="compact" />
            </>
          )}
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
