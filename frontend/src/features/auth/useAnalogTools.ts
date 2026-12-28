import { useCallback } from 'react'
import { changeMe } from '../../shared/api/auth'
import { canDo } from '../../shared/library'
import { useAuth } from './AuthContext'

/**
 * Whether to offer the tools for scans of film. This belongs to the account, as it depends
 * on the photos and not on the device.
 */
export function useAnalogTools() {
  const { user, noteChange } = useAuth()
  const chosen = user?.analog_tools
  const change = useCallback(
    async (analog_tools: boolean) => {
      noteChange({ analog_tools })
      try {
        await changeMe({ analog_tools })
      } catch (error) {
        noteChange({ analog_tools: !analog_tools })
        throw error
      }
    },
    [noteChange]
  )
  // Only a server develops scans.
  if (!canDo('film-analysis')) return { analogTools: false, changeAnalogTools: undefined }
  return {
    // The app for phones may be newer than the server, which then always had these tools.
    analogTools: chosen ?? true,
    changeAnalogTools: chosen === undefined ? undefined : change,
  }
}
