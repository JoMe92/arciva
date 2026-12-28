import { useEffect } from 'react'
import { changeMobileData, useMobileData } from '../../shared/mobileData'
import { allowMobileData } from '../../shared/offline'

/** Mobile data that is allowed for a project ends when somebody leaves the project. */
export function useAllowedProject(project: string | undefined) {
  const allowed = useMobileData()?.allowed?.project
  const isAllowed = Boolean(project) && allowed === project
  useEffect(() => {
    if (!isAllowed) return
    return () => void changeMobileData(allowMobileData({})).catch(console.error)
  }, [isAllowed])
}
