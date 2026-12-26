import type React from 'react'

/** The handlers of a button that does something for as long as it is held, also with a key. */
export const holdHandlers = (onChange: (held: boolean) => void) => ({
  onPointerDown: (event: React.PointerEvent) => {
    event.currentTarget.setPointerCapture?.(event.pointerId)
    onChange(true)
  },
  onPointerUp: () => onChange(false),
  onPointerCancel: () => onChange(false),
  onLostPointerCapture: () => onChange(false),
  onKeyDown: (event: React.KeyboardEvent) => {
    if (event.key === ' ' || event.key === 'Enter') onChange(true)
  },
  onKeyUp: () => onChange(false),
  onBlur: () => onChange(false),
  // Phones open a menu when something is held.
  onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
})
