import { Fragment, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import Field from '../../components/Field'
import Loading from '../../components/Loading'
import LoadFailed from '../../components/LoadFailed'
import List, { ListRow } from '../../components/List'
import Section from '../../components/Section'
import type { AgentChat } from '../../shared/api/agent'
import { listProjects } from '../../shared/api/projects'
import { formatClock, formatDate, formatNumber } from '../../shared/format'
import { t } from '../../shared/i18n'

type Task = { do: 'rename' | 'move' | 'delete'; chat: AgentChat }
type Change = { title?: string; project_id?: string | null; archived?: boolean }

export type ChatActions = {
  /** Renames a chat, puts it into a project or the archive, or takes it out again. */
  change: (chat: string, next: Change) => Promise<unknown>
  remove: (chat: string) => Promise<unknown>
}

/** A part of the list with a heading. Folders of the user would be one more kind of it. */
export type ChatGroup = { key: string; title: string | null; chats: AgentChat[] }

/**
 * The chats of the open project first, then those of other projects, then the rest. They
 * arrive with the one that was used last first, and stay in that order.
 */
export function groupChats(chats: AgentChat[], openProject?: string): ChatGroup[] {
  const here: ChatGroup = { key: 'here', title: t('In this project'), chats: [] }
  const free: ChatGroup = { key: 'free', title: t('Without a project'), chats: [] }
  const others = new Map<string, ChatGroup>()
  for (const chat of chats) {
    if (!chat.project_id) free.chats.push(chat)
    else if (chat.project_id === openProject) here.chats.push(chat)
    else {
      const title = chat.project_title ?? t('Project')
      const group = others.get(chat.project_id) ?? { key: chat.project_id, title, chats: [] }
      others.set(chat.project_id, group)
      group.chats.push(chat)
    }
  }
  const groups = [here, ...others.values(), free].filter((group) => group.chats.length)
  // A heading alone would only say that there are no projects.
  return groups.length === 1 && groups[0] === free ? [{ ...free, title: null }] : groups
}

/** When the last request was asked: the time today, else the day. */
export function lastAsked(iso: string, now = new Date()): string {
  const asked = new Date(iso)
  return asked.toDateString() === now.toDateString() ? formatClock(asked) : formatDate(asked)
}

/** All chats of the account, in the place of the conversation. */
export default function AgentChats({
  chats,
  current,
  openProject,
  workingIn,
  onOpen,
  actions,
}: {
  chats: AgentChat[]
  /** The chat that is shown behind the list. */
  current: string
  /** The project of the page, whose chats come first. */
  openProject?: string
  /** The chat in which the assistant works. */
  workingIn?: string
  onOpen: (chat: string) => void
  actions: ChatActions
}) {
  const [archive, setArchive] = useState(false)
  const [task, setTask] = useState<Task | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const archived = chats.filter((chat) => chat.archived)
  const groups = archive
    ? [{ key: 'archive', title: null, chats: archived }]
    : groupChats(
        chats.filter((chat) => !chat.archived),
        openProject
      )
  const toArchive = (chat: AgentChat) => {
    setProblem(null)
    actions
      .change(chat.id, { archived: !chat.archived })
      .catch((error: Error) => setProblem(error.message))
  }

  const rows = ({ title, chats: shown }: ChatGroup) => (
    <List label={title ?? t('Chats')} empty={t('The archive is empty.')}>
      {shown.map((chat) => {
        const working = chat.id === workingIn
        return (
          <ListRow
            key={chat.id}
            title={chat.title}
            current={chat.id === current}
            detail={
              working ? (
                <span className="agent-thinking text-ai">
                  {t('Working…', undefined, 'the assistant')}
                </span>
              ) : (
                lastAsked(chat.updated_at)
              )
            }
            onOpen={() => onOpen(chat.id)}
            actions={[
              {
                key: 'rename',
                label: t('Rename…'),
                onSelect: () => setTask({ do: 'rename', chat }),
              },
              {
                key: 'move',
                label: t('Move to a project…'),
                onSelect: () => setTask({ do: 'move', chat }),
              },
              {
                key: 'archive',
                label: chat.archived ? t('Unarchive') : t('Archive', undefined, 'put away'),
                onSelect: () => toArchive(chat),
              },
              {
                key: 'delete',
                label: t('Delete…'),
                danger: true,
                onSelect: () => setTask({ do: 'delete', chat }),
              },
            ]}
          />
        )
      })}
    </List>
  )

  return (
    <div className="agent-column space-y-4">
      {archive ? (
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={t('Back to the chats')}
            title={t('Back to the chats')}
            className="icon-button icon-button--plain"
            onClick={() => setArchive(false)}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m14.500 6-6 6 6 6" />
            </svg>
          </button>
          <h3 className="text-body font-semibold">{t('Archived chats')}</h3>
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="field-error">
          {problem}
        </p>
      ) : null}
      {groups.map((group) =>
        group.title ? (
          <Section key={group.key} title={group.title}>
            {rows(group)}
          </Section>
        ) : (
          <Fragment key={group.key}>{rows(group)}</Fragment>
        )
      )}
      {groups.length ? null : (
        <List
          empty={
            archived.length
              ? t('All chats are in the archive.')
              : t('No chats yet. Your first request begins one.')
          }
        />
      )}
      {!archive && archived.length ? (
        <List>
          <ListRow
            title={t('Archived chats')}
            detail={formatNumber(archived.length)}
            onOpen={() => setArchive(true)}
          />
        </List>
      ) : null}
      {task ? <ChatTask task={task} actions={actions} onClose={() => setTask(null)} /> : null}
    </div>
  )
}

/** One dialog for what needs a field or a second look. */
function ChatTask({
  task: { do: wanted, chat },
  actions,
  onClose,
}: {
  task: Task
  actions: ChatActions
  onClose: () => void
}) {
  const [title, setTitle] = useState(chat.title)
  const [project, setProject] = useState(chat.project_id ?? '')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // The same list as the start page, so it is there already most of the time.
  const {
    data: projects,
    error,
    refetch,
  } = useQuery({
    queryKey: ['projects'],
    queryFn: listProjects,
    enabled: wanted === 'move',
  })
  const ready = wanted === 'move' ? Boolean(projects) : wanted !== 'rename' || Boolean(title.trim())
  const run = () => {
    if (!ready || busy) return
    setBusy(true)
    setProblem(null)
    const done =
      wanted === 'delete'
        ? actions.remove(chat.id)
        : actions.change(
            chat.id,
            wanted === 'rename' ? { title: title.trim() } : { project_id: project || null }
          )
    done.then(onClose, (error: Error) => {
      setBusy(false)
      setProblem(error.message)
    })
  }
  const formId = 'agent-chat-task'
  return createPortal(
    <ModalShell
      title={
        wanted === 'rename'
          ? t('Rename chat')
          : wanted === 'move'
            ? t('Project of the chat')
            : t('Delete chat')
      }
      subtitle={chat.title}
      onClose={onClose}
      closeDisabled={busy}
      formId={formId}
      primaryLabel={wanted === 'rename' ? t('Rename') : wanted === 'move' ? t('Save') : t('Delete')}
      primaryDisabled={busy || !ready}
      danger={wanted === 'delete'}
      ofAssistant
    >
      <form
        id={formId}
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          run()
        }}
      >
        {wanted === 'rename' ? (
          <Field label={t('Name')} error={problem}>
            {(field) => (
              <input
                {...field}
                value={title}
                maxLength={120}
                autoFocus
                enterKeyHint="done"
                onChange={(event) => setTitle(event.target.value)}
              />
            )}
          </Field>
        ) : wanted === 'move' && !projects ? (
          error ? (
            <LoadFailed onRetry={refetch}>
              {t('Could not load the projects. {message}', { message: error.message })}
            </LoadFailed>
          ) : (
            <Loading>{t('Loading the projects…')}</Loading>
          )
        ) : wanted === 'move' ? (
          <Field
            label={t('Project')}
            hint={t(
              'This only says where the list shows the chat. A request is always about the page that is open.'
            )}
            error={problem}
          >
            {(field) => (
              <select
                {...field}
                value={project}
                onChange={(event) => setProject(event.target.value)}
              >
                <option value="">{t('No project')}</option>
                {/* An archived project may be missing from the list. */}
                {chat.project_id && !projects?.some(({ id }) => id === chat.project_id) ? (
                  <option value={chat.project_id}>{chat.project_title ?? t('Project')}</option>
                ) : null}
                {projects?.map(({ id, title: name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          <p className="text-body">
            {t(
              'Its requests and example pictures are deleted. What the assistant changed in your photos stays, and can then no longer be undone from this chat.'
            )}
          </p>
        )}
        {problem && wanted === 'delete' ? (
          <p role="alert" className="field-error">
            {problem}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
