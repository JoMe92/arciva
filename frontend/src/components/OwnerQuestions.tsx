import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../features/auth/AuthContext'
import {
  changeUpdateCheck,
  fetchOwnerQuestions,
  OWNER_QUESTIONS_KEY,
  UPDATE_CHECK_KEY,
} from '../shared/api/settings'
import { PageNotice } from './PageNotices'

const SEEN = 'arciva:open-folders-seen'

const seenFolders = () => {
  try {
    return localStorage.getItem(SEEN)
  } catch {
    return null
  }
}

/** Asks the owner of the server once what nobody else can decide. */
export default function OwnerQuestions() {
  const { user } = useAuth()
  const { data } = useQuery({
    queryKey: OWNER_QUESTIONS_KEY,
    queryFn: fetchOwnerQuestions,
    enabled: Boolean(user?.is_owner),
    staleTime: Infinity,
  })
  if (!data) return null
  return (
    <>
      {data.open_folders.length ? <OpenFolders folders={data.open_folders} /> : null}
      {data.updates ? <AskAboutUpdates /> : null}
    </>
  )
}

function AskAboutUpdates() {
  const queryClient = useQueryClient()
  const [later, setLater] = useState(false)
  const answer = useMutation({
    mutationFn: changeUpdateCheck,
    onSuccess: (state) => {
      queryClient.setQueryData(UPDATE_CHECK_KEY, state)
      return queryClient.invalidateQueries({ queryKey: OWNER_QUESTIONS_KEY })
    },
  })
  if (later) return null
  return (
    <PageNotice
      title="May Arciva look for new versions?"
      closeLabel="Ask me later"
      onClose={() => setLater(true)}
      actions={
        <>
          <button
            type="button"
            disabled={answer.isPending}
            onClick={() => answer.mutate(false)}
            className="btn btn--secondary btn--compact"
          >
            No
          </button>
          <button
            type="button"
            disabled={answer.isPending}
            onClick={() => answer.mutate(true)}
            className="btn btn--primary btn--compact"
          >
            Yes, once a day
          </button>
        </>
      }
    >
      It asks GitHub, which then sees the internet address of this server, and nothing else. You can
      change it in the settings.
      {answer.error ? (
        <p role="alert" className="field-error">
          {answer.error.message}
        </p>
      ) : null}
    </PageNotice>
  )
}

function OpenFolders({ folders }: { folders: string[] }) {
  const names = folders.join(', ')
  // Whoever shares the folder on purpose is told only once on this device.
  const [closed, setClosed] = useState(() => seenFolders() === names)
  if (closed) return null
  const close = () => {
    setClosed(true)
    try {
      localStorage.setItem(SEEN, names)
    } catch {
      // Then it comes back with the next visit.
    }
  }
  return (
    <PageNotice
      title="Other people of this computer can open your photos"
      onClose={close}
      actions={
        <a
          href="https://github.com/JoMe92/arciva/blob/main/docs/desktop.md#folders-that-others-can-open"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn--secondary btn--compact"
        >
          How to close the folder
        </a>
      }
    >
      <span className="break-words">Windows lets every account into {names}.</span>
    </PageNotice>
  )
}
