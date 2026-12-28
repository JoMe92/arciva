import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  editsState,
  editsToSave,
  noteEditsAsked,
  noteEditsSaved,
  readEditsFile,
  useLibraryOpen,
} from '../../shared/library'
import { count, t } from '../../shared/i18n'
import { saveFileAs } from '../../shared/native'
import { useLibraryAction } from './usePhoneLibrary'

const KEY = ['phone-library', 'edits-file']

export const useEditsState = () =>
  useQuery({
    queryKey: KEY,
    queryFn: editsState,
    enabled: useLibraryOpen(),
    refetchInterval: 60_000,
  })

/** What to tell afterwards. Null if the user went back without saving. */
export async function saveEdits(): Promise<string | null> {
  // What changes while the user looks for a place is not in the file.
  const at = Date.now()
  const found = await editsToSave()
  if (!found) return t('There is nothing to save yet.')
  const name = `${t('Arciva edits')} ${new Date(at).toLocaleDateString('sv')}.json`
  if (!(await saveFileAs(new File([found.text], name, { type: 'application/json' })))) return null
  await noteEditsSaved(at)
  return [
    count(
      found.photos,
      'Saved, with what you did with {n} photo.',
      'Saved, with what you did with {n} photos.'
    ),
    found.left
      ? count(
          found.left,
          '{n} photo is left out, because it is not on this phone any more and was never read.',
          '{n} photos are left out, because they are not on this phone any more and were never read.'
        )
      : '',
  ]
    .filter(Boolean)
    .join(' ')
}

async function readEdits(file: File): Promise<string> {
  const { photos, missing, left } = await readEditsFile(file)
  return [
    count(photos, 'The file has {n} photo. It was read.', 'The file has {n} photos. It was read.'),
    missing
      ? count(
          missing,
          '{n} of them is not on this phone. If it comes, it has its stars and edits.',
          '{n} of them are not on this phone. If they come, they have their stars and edits.'
        )
      : '',
    left
      ? count(
          left,
          'The edits of {n} photo need a server and are left out.',
          'The edits of {n} photos need a server and are left out.'
        )
      : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export const useSaveEdits = () => useLibraryAction(saveEdits)
export const useReadEdits = () => useLibraryAction(readEdits)

/** The user has seen the reminder, and the next one comes in a month. */
export function useLater() {
  const queryClient = useQueryClient()
  return () => void noteEditsAsked().then(() => queryClient.invalidateQueries({ queryKey: KEY }))
}
