import { createPortal } from 'react-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import ModalShell from '../../components/modals/ModalShell'
import { hideThing, nameThing, refuseName, thingPicture, type Thing } from '../../shared/api/things'
import { refreshThings } from './keys'
import NameForm from './NameForm'
import { thingName } from './names'

/** Who or what something in a photo is, and the way to other photos of it. */
export default function ThingDialog({ thing, onClose }: { thing: Thing; onClose: () => void }) {
  const queryClient = useQueryClient()
  const answer = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSuccess: () => {
      onClose()
      return refreshThings(queryClient)
    },
  })
  const name = thing.subject?.name ?? null

  return createPortal(
    // The dialog this one was opened from must not get its keys.
    <div onKeyDown={(event) => event.stopPropagation()}>
      <ModalShell title={thingName(thing)} onClose={onClose}>
        <div className="flex flex-col gap-4 sm:flex-row">
          <img
            src={thingPicture(thing.id)}
            alt={thingName(thing)}
            className="max-h-60 max-w-full self-center rounded-card object-contain sm:w-52 sm:self-start short:max-h-32"
          />
          <div className="min-w-0 flex-1 space-y-4">
            {name && !thing.confirmed ? (
              <p className="text-footnote text-text-muted">
                Arciva thinks that this is {name}. Is that right?
              </p>
            ) : null}
            {name && !thing.confirmed ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={answer.isPending}
                  onClick={() => answer.mutate(() => nameThing(thing.id, name))}
                >
                  Yes
                </button>
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={answer.isPending}
                  onClick={() => answer.mutate(() => refuseName(thing.id))}
                >
                  This is not {name}
                </button>
              </div>
            ) : null}
            <NameForm
              kind={thing.kind}
              name={name}
              busy={answer.isPending}
              onSave={(text) => answer.mutate(() => nameThing(thing.id, text))}
            />
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              <Link to={`/where-else/${thing.id}`} className="btn btn--secondary">
                Where else?
              </Link>
              {name && thing.confirmed ? (
                <button
                  type="button"
                  className="btn btn--plain"
                  disabled={answer.isPending}
                  onClick={() => answer.mutate(() => refuseName(thing.id))}
                >
                  This is not {name}
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn--danger-plain"
                disabled={answer.isPending}
                title="It does not appear in this photo any more. Mark it to get it back."
                onClick={() => answer.mutate(() => hideThing(thing.id))}
              >
                Remove
              </button>
            </div>
            {answer.error ? (
              <p role="alert" className="field-error">
                {answer.error.message}
              </p>
            ) : null}
          </div>
        </div>
      </ModalShell>
    </div>,
    document.body
  )
}
