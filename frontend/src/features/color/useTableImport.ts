import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { importLookupTable, type LookupTable } from '../../shared/api/lookupTables'
import { TABLES_KEY } from './colorValues'
import { t } from '../../shared/i18n'

export const TABLE_FILES = '.cube,.3dl,.png,.tif,.tiff'
const MAX_NAME = 80

/** Imports files of lookup tables one after another. */
export function useTableImport(onAdded?: (added: LookupTable[]) => void) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const add = async (files: File[]) => {
    if (!files.length || busy) return
    setBusy(true)
    setError(null)
    const added: LookupTable[] = []
    const failed: string[] = []
    for (const file of files) {
      const name = file.name.replace(/\.[^.]+$/, '').slice(0, MAX_NAME) || t('Lookup table')
      try {
        added.push(await importLookupTable(file, name))
      } catch (reason) {
        failed.push(`${file.name}: ${reason instanceof Error ? reason.message : t('not imported')}`)
      }
    }
    if (failed.length) setError(failed.join(' '))
    if (added.length) {
      await queryClient.invalidateQueries({ queryKey: TABLES_KEY })
      onAdded?.(added)
    }
    setBusy(false)
  }
  return { add: (files: File[]) => void add(files), busy, error }
}
