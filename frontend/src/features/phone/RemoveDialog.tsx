import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import OptionCards from '../../components/OptionCards'
import ModalShell from '../../components/modals/ModalShell'
import { countPhotos } from '../../shared/countPhotos'
import { count, t } from '../../shared/i18n'
import { setRemoved } from '../../shared/library'
import { hasPhoneTrash, trashOnPhone } from '../../shared/phone'
import { useLibraryAction } from './usePhoneLibrary'

export type Removal = {
  /** Those that have left the library. */
  ids: string[]
  /** Whether their files are in the trash of the phone. */
  fromPhone: boolean
  message: string
}

type From = 'arciva' | 'phone'

const removedText = (n: number) =>
  count(
    n,
    '{n} photo is removed from Arciva. It is still in the gallery.',
    '{n} photos are removed from Arciva. They are still in the gallery.'
  )
const deletedText = (n: number) =>
  count(n, '{n} photo is in the trash of this phone.', '{n} photos are in the trash of this phone.')
const keptText = (n: number) =>
  count(
    n,
    '{n} photo stays, because Android does not let Arciva delete it, or because it has just changed.',
    '{n} photos stay, because Android does not let Arciva delete them, or because they have just changed.'
  )

/** Without a server: asks whether photos leave only Arciva, or also the phone. */
export default function RemoveDialog({
  ids,
  onRemoved,
  onClose,
}: {
  ids: string[]
  onRemoved: (removal: Removal) => void
  onClose: () => void
}) {
  const [from, setFrom] = useState<From>('arciva')
  const [kept, setKept] = useState(0)
  const trash = useQuery({ queryKey: ['phone-trash'], queryFn: hasPhoneTrash, staleTime: Infinity })
  const remove = useLibraryAction(async (chosen: From) => {
    if (chosen === 'arciva') {
      await setRemoved(ids, true)
      return onRemoved({ ids, fromPhone: false, message: removedText(ids.length) })
    }
    const { photos, kept: left } = await trashOnPhone(ids)
    // The user has said no to Android, or nothing could go. Then the choice is open again.
    if (!photos.length) return setKept(left)
    const message = [deletedText(photos.length), left ? keptText(left) : ''].filter(Boolean)
    onRemoved({ ids: photos, fromPhone: true, message: message.join(' ') })
  })
  return createPortal(
    <ModalShell
      title={t('Remove photos')}
      subtitle={countPhotos(ids.length)}
      onClose={onClose}
      closeDisabled={remove.isPending}
      danger={from === 'phone'}
      primaryLabel={from === 'phone' ? t('Delete from this phone…') : t('Remove')}
      primaryDisabled={remove.isPending}
      onPrimary={() => remove.mutate(from)}
    >
      <div className="space-y-4 text-body">
        <OptionCards
          legend={t('Where from')}
          name="remove-from"
          value={from}
          disabled={remove.isPending}
          onChange={(next) => {
            setFrom(next)
            setKept(0)
          }}
          options={[
            {
              value: 'arciva',
              title: t('Only from Arciva'),
              text: t(
                'The photos stay in the gallery. Under “This phone”, you can bring them back with their stars and edits.'
              ),
            },
            {
              value: 'phone',
              title: t('Also from this phone'),
              text:
                trash.data === false
                  ? t(
                      'Only from Android 11, because older versions have no trash. Delete them in the gallery app instead.'
                    )
                  : t('The photos go to the trash of this phone. Android asks you once more.'),
              disabled: !trash.data,
            },
          ]}
        />
        {from === 'phone' ? (
          <p className="message message--warning">
            {t(
              'This may be the only copy, because no server has it. Android empties its trash by itself after some time. If you restore a photo in the gallery app before, its stars and edits are there again.'
            )}
          </p>
        ) : null}
        {kept ? (
          <p role="alert" className="message message--warning">
            {keptText(kept)}
          </p>
        ) : null}
        {remove.error ? (
          <p role="alert" className="message message--danger">
            {remove.error.message}
          </p>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
