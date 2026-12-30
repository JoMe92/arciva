import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../features/auth/AuthContext'
import {
  ANDROID_UPDATE_KEY,
  changeUpdateCheck,
  fetchOwnerQuestions,
  OWNER_QUESTIONS_KEY,
  UPDATE_CHECK_KEY,
} from '../shared/api/settings'
import { useOnNextPage } from '../shared/hooks/useOnNextPage'
import HelpLink from './HelpLink'
import { PageNotice } from './PageNotices'
import { t } from '../shared/i18n'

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
  // Only the question can wait. That others can open the photos is about their safety.
  const asks = useOnNextPage(Boolean(data?.updates))
  if (!data) return null
  return (
    <>
      {data.open_folders.length ? <OpenFolders folders={data.open_folders} /> : null}
      {asks ? <AskAboutUpdates /> : null}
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
      void queryClient.invalidateQueries({ queryKey: ANDROID_UPDATE_KEY })
      return queryClient.invalidateQueries({ queryKey: OWNER_QUESTIONS_KEY })
    },
  })
  if (later) return null
  return (
    <PageNotice
      title={t('May Arciva look for new versions?')}
      closeLabel={t('Ask me later')}
      onClose={() => setLater(true)}
      actions={
        <>
          <button
            type="button"
            disabled={answer.isPending}
            onClick={() => answer.mutate(false)}
            className="btn btn--plain btn--compact"
          >
            {t('No')}
          </button>
          <button
            type="button"
            disabled={answer.isPending}
            onClick={() => answer.mutate(true)}
            className="btn btn--secondary btn--compact"
          >
            {t('Yes, once a day')}
          </button>
        </>
      }
    >
      {t(
        'It asks GitHub, which then sees the internet address of this server, and nothing else. You can change it in the settings.'
      )}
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
      title={t('Other people of this computer can open your photos')}
      onClose={close}
      actions={
        <HelpLink to="openFolders" button>
          {t('How to close the folder')}
        </HelpLink>
      }
    >
      <span className="break-words">
        {t('Windows lets every account into {names}.', { names })}
      </span>
    </PageNotice>
  )
}
