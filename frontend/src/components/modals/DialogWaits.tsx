import NoConnection from '../NoConnection'
import ModalShell from './ModalShell'

/** Stands for a dialog whose code is not here yet. */
export default function DialogWaits({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <ModalShell title={title} onClose={onClose} done>
      <NoConnection />
    </ModalShell>
  )
}
