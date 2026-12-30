import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  decide,
  pictureUrl,
  stopTurn,
  type AgentAnswer,
  type AgentPlace,
  type AgentTurn,
} from '../../shared/api/agent'
import Disclosure from '../../components/Disclosure'
import Loading from '../../components/Loading'
import LoadFailed from '../../components/LoadFailed'
import { withBase } from '../../shared/api/base'
import ModalShell from '../../components/modals/ModalShell'
import { useBack } from '../../shared/back'
import { useCompactLayout } from '../../shared/hooks/useCompactLayout'
import { useScrollEdges } from '../../shared/hooks/useScrollEdges'
import { newId } from '../../shared/newId'
import { topDialog, useOpenPart, useTopDialog } from '../../shared/openDialogs'
import { besideChat, trapTab } from '../../shared/trapTab'
import { withReset } from '../ai/limitReset'
import { AiMark } from '../ai/AiMark'
import { CloseIcon } from '../workspace/components/icons'
import { useAi } from '../ai/useAi'
import AgentChats from './AgentChats'
import AgentPhotos from './AgentPhotos'
import AnswerText from './AnswerText'
import { setAgentSplit, useAgentSplit, useAgentWidth } from './agentSize'
import {
  dropUnsent,
  setAgentChat,
  setAgentOpen,
  setDraft,
  takePrepared,
  useAgentChat,
  useAsked,
  useDraft,
  usePageContext,
  type PageContext,
  type Unsent,
} from './agentStore'
import ResizeHandle from './ResizeHandle'
import { isGuide, leavesDialog, useAgent, useDialogInTheWay, useOpenPlace } from './useAgent'
import { MAX_PICTURES, usePictures } from './usePictures'
import { readTheGuide } from './controlNames'
import { whatIsOpen } from './whatIsOpen'
import { fromServer, count, t } from '../../shared/i18n'

const muted = 'text-[13px] text-text-muted'
// The panel stands beside a page that has its main action: nothing here is filled.
const pill = 'btn btn--secondary btn--compact'

function examples({ photo_id, selected, project_id }: PageContext): string[] {
  if (selected && selected.length > 1)
    return [
      t('Make these photos a bit brighter'),
      t('Develop them in the style of Saul Leiter'),
      t('Create a new project with these photos'),
    ]
  if (photo_id)
    return [
      t('What works in this photo, and what does not?'),
      t('Develop this photo so that it looks its best, and tell me what you changed'),
      t('Why does it have this rating?'),
      t('How should I crop it?'),
      t('Develop it in the style of Saul Leiter'),
      t('What could I do better when I take a photo like this?'),
    ]
  if (project_id)
    return [
      t('Correct exposure and horizon of all photos here'),
      t('Choose the ten best photos and give them 5 stars'),
      t('Export the photos with 4 stars or more, 2048 pixels wide'),
    ]
  return [
    t('Sort all photos without a project into projects by subject'),
    t('Show me my ten best photos'),
    t('How do I get a blurred background?'),
    t('What can I do with Arciva, and how do I start?'),
  ]
}

const aboutDialog = () => [
  t('What can I do here, and what should I choose?'),
  t('How do I show photos to a client?'),
]

/** Phones show the keyboard above the page, so the chat has to move up. */
function useRoomAboveKeyboard() {
  const [bottom, setBottom] = useState(0)
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    const measure = () =>
      setBottom(Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)))
    measure()
    view.addEventListener('resize', measure)
    view.addEventListener('scroll', measure)
    return () => {
      view.removeEventListener('resize', measure)
      view.removeEventListener('scroll', measure)
    }
  }, [])
  return bottom
}

export default function AgentPanel() {
  const {
    chat,
    several,
    chats,
    turns,
    earlier,
    history,
    working,
    workingIn,
    ask,
    unsent,
    sending,
    undo,
    goOn,
    change,
    remove,
    forget,
  } = useAgent()
  const ai = useAi().data
  const context = usePageContext()
  const text = useDraft()
  const bottom = useRoomAboveKeyboard()
  const { pictures, problem, add, drop, clear, restore } = usePictures(several ? chat : null)
  const [dragging, setDragging] = useState(false)
  // The list of the chats, in the place of the conversation.
  const [choosing, setChoosing] = useState(false)
  // Only a server with one chat: "New chat" deletes it there, so it asks first.
  const [starting, setStarting] = useState(false)
  const { fresh } = useAgentChat()
  const current = chats?.find(({ id }) => id === chat)
  const archived = current?.archived ?? false
  const guideAt = turns?.findIndex(({ steps }) => readTheGuide(steps)) ?? -1
  const fileRef = useRef<HTMLInputElement>(null)
  const examplesRef = useScrollEdges<HTMLUListElement>()
  const panelRef = useRef<HTMLElement>(null)
  const usedRef = useRef(false)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const { compact } = useCompactLayout()
  const width = useAgentWidth()
  const split = useAgentSplit()
  const dialog = useTopDialog()
  const part = useOpenPart()
  /** The chat is beside a dialog, on a phone below it. A question covers the chat instead. */
  const atDialog = Boolean(dialog && !dialog.question)
  const label = atDialog ? [dialog?.title, part].filter(Boolean).join(', ') : context.label
  const suggested = atDialog ? aboutDialog() : examples(context)
  // On a phone, the chat takes the lower half of the page.
  useBack(compact, () => setAgentOpen(false))
  useBack(compact && choosing, () => setChoosing(false))
  const asked = useAsked()
  const [answered, setAnswered] = useState(asked)
  if (asked !== answered) {
    setAnswered(asked)
    setChoosing(false)
  }
  const settled = useRef(false)
  useEffect(() => {
    if (!chats) return
    const prepared = takePrepared()
    // Nobody can write in an archived chat, so what the page has prepared begins a new one.
    if (prepared && archived) {
      setDraft('')
      setAgentChat()
      setDraft(text)
    }
    if (settled.current) return
    settled.current = true
    // Whoever opens the assistant while it works wants to see that.
    if (workingIn && !prepared) setAgentChat(workingIn)
  }, [asked, chats, archived, text, workingIn])
  // Pictures that wait for a request stay with their chat.
  useEffect(() => clear(), [chat, clear])

  useEffect(() => {
    document.body.dataset.agent = 'open'
    return () => {
      delete document.body.dataset.agent
    }
  }, [])
  useLayoutEffect(() => {
    // The page beside it needs the width too.
    document.body.style.setProperty('--agent-width', `${width}px`)
    return () => {
      document.body.style.removeProperty('--agent-width')
    }
  }, [width])
  useEffect(() => {
    // Beside a dialog, keys belong to the one that was used last. A button that disappears,
    // such as "Stop", drops the focus.
    if (document.activeElement !== document.body) return
    if (atDialog && usedRef.current) panelRef.current?.focus({ preventScroll: true })
  })
  useEffect(() => {
    const notice = ({ target }: FocusEvent) => {
      usedRef.current = Boolean(panelRef.current?.contains(target as Node))
    }
    document.addEventListener('focusin', notice)
    return () => document.removeEventListener('focusin', notice)
  }, [])
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    // The keyboard of a phone would hide the examples.
    if (window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus()
    // Escape and "back" are for the chat, which was opened last.
    else if (topDialog()) panel?.focus({ preventScroll: true })
    return () => {
      // A photo that fills the screen needs the focus for its keys.
      if (!panel?.contains(document.activeElement) && document.activeElement !== document.body)
        return
      const open = topDialog()?.panel.current
      const outside = open && !(before?.isConnected && open.contains(before))
      ;(outside ? open : before)?.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    if (asked) inputRef.current?.focus()
  }, [asked])
  // The newest line stays in sight, unless somebody scrolled up to read.
  const atEndRef = useRef(true)
  useLayoutEffect(() => {
    const list = listRef.current
    if (list && !choosing && (turns?.length || unsent.length) && atEndRef.current)
      list.scrollTop = list.scrollHeight
  })
  useEffect(() => {
    // Back from the list, or in another chat: go on writing.
    if (!choosing && window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus()
  }, [chat, choosing])

  const arriving = pictures.some(({ id }) => !id)
  // A picture alone says enough while a photo is open.
  const ready = Boolean(text.trim() || pictures.length) && !arriving
  const send = (wanted: string) => {
    const request =
      wanted.trim() || (pictures.length ? t('Give my photo the look of this picture') : '')
    if (!request || arriving || working || workingIn || sending || archived) return
    atEndRef.current = true
    const { label: _, ...seen } = context
    const sent = pictures.flatMap(({ id }) => id ?? [])
    const about = { ...seen, ...whatIsOpen() }
    ask({ id: newId(), chat, text: request, context: about, pictures: sent, problem: null })
    setDraft('')
    clear()
  }
  const editAgain = (request: Unsent) => {
    setDraft([request.text, text].filter(Boolean).join('\n\n'))
    if (request.pictures.length) restore(request.pictures)
    dropUnsent(({ id }) => id === request.id)
    inputRef.current?.focus()
  }
  const failure = undo.error?.message ?? goOn.error?.message ?? change.error?.message ?? problem

  return (
    <aside
      ref={panelRef}
      aria-label={t('Assistant')}
      // "Back" on a phone looks for these.
      role={atDialog ? 'dialog' : undefined}
      tabIndex={atDialog ? -1 : undefined}
      onKeyDown={(event) => {
        // The page has shortcuts for single keys.
        event.stopPropagation()
        // Not from a menu or a dialog of the chat, which React counts as inside of it.
        if (!event.currentTarget.contains(event.target as Node)) return
        if (besideChat()) trapTab(event, panelRef.current)
        if (event.key === 'Escape') setAgentOpen(false)
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        // The page behind would import them into the library.
        event.preventDefault()
        event.stopPropagation()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        event.stopPropagation()
        setDragging(false)
        add(event.dataTransfer.files)
      }}
      style={{ bottom }}
      className="agent-panel fixed z-(--layer-assistant) flex flex-col overflow-hidden border-border bg-surface text-text outline-none"
    >
      {compact ? null : <ResizeHandle />}
      <header
        className={`flex h-14 flex-shrink-0 items-center gap-1 border-b border-border pr-2 lg:h-16 ${
          several ? 'pl-2' : 'gap-2 pl-4'
        }`}
      >
        {several ? (
          <h2 className="min-w-0 flex-1">
            {/* The name of the chat leads to all of them. */}
            <button
              type="button"
              aria-label={current && !choosing ? `${t('Chats')} (${current.title})` : t('Chats')}
              title={t('Chats')}
              aria-expanded={choosing}
              className="btn btn--plain max-w-full justify-start gap-2 px-2 text-text"
              onClick={() => setChoosing(!choosing)}
            >
              <AiMark className="h-4 w-4 flex-shrink-0 text-ai" />
              <span className="truncate text-subhead">
                {choosing ? t('Chats') : (current?.title ?? t('Assistant'))}
              </span>
              <svg
                viewBox="0 0 24 24"
                className={`h-4 w-4 flex-shrink-0 text-text-muted ${choosing ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </h2>
        ) : (
          <>
            <AiMark className="h-4 w-4 text-ai" />
            <h2 className="flex-1 text-[15px] font-semibold">{t('Assistant')}</h2>
          </>
        )}
        {/* It keeps the chat that is shown. A chat that has not begun is new already. */}
        {(several ? choosing || !fresh || unsent.length : turns?.length) ? (
          <button
            type="button"
            className="btn btn--plain btn--compact flex-shrink-0"
            disabled={!several && (Boolean(working) || forget.isPending)}
            onClick={() => {
              if (!several) return setStarting(true)
              setAgentChat()
              setChoosing(false)
            }}
          >
            {t('New chat')}
          </button>
        ) : null}
        {/* A phone always gives each a half, one above the other. */}
        {compact ? null : (
          <button
            type="button"
            aria-label={t('Half of the screen')}
            title={t('Half of the screen')}
            aria-pressed={split}
            className="icon-button"
            onClick={() => setAgentSplit(!split)}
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
              <rect x="3" y="5" width="18" height="14" rx="2.500" />
              <path d="M12 5v14" />
            </svg>
          </button>
        )}
        <button
          type="button"
          aria-label={t('Close assistant')}
          title={t('Close assistant')}
          className="icon-button"
          onClick={() => setAgentOpen(false)}
        >
          <CloseIcon className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>
      <div
        ref={listRef}
        onScroll={({ currentTarget: list }) => {
          if (choosing) return
          atEndRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 40
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4"
      >
        {!(choosing ? chats : turns) ? (
          history.error ? (
            <LoadFailed onRetry={() => history.refetch()}>
              {chats
                ? t('Could not load the conversation. {message}', {
                    message: history.error.message,
                  })
                : t('Could not load the chats. {message}', { message: history.error.message })}
            </LoadFailed>
          ) : chats ? (
            <Loading>{t('Loading the conversation…')}</Loading>
          ) : (
            <Loading>{t('Loading the chats…')}</Loading>
          )
        ) : null}
        {choosing && chats ? (
          <AgentChats
            chats={chats}
            current={chat}
            openProject={context.project_id}
            workingIn={workingIn ?? (working ? chat : undefined)}
            onOpen={(id) => {
              setAgentChat(id)
              setChoosing(false)
              atEndRef.current = true
            }}
            actions={{
              change: (id, next) => change.mutateAsync({ chat: id, ...next }),
              remove: (id) => remove.mutateAsync(id),
            }}
          />
        ) : null}
        <div className={`agent-column space-y-5 ${choosing ? 'hidden' : ''}`}>
          {earlier ? (
            <p className={`text-center ${muted}`}>
              {count(
                earlier,
                'One earlier request is not shown.',
                '{n} earlier requests are not shown.'
              )}
            </p>
          ) : null}
          {turns && !turns.length && !unsent.length ? (
            <Welcome
              company={ai?.company ?? ''}
              examples={suggested}
              disabled={sending}
              onPick={send}
            />
          ) : null}
          {turns?.map((turn, index) => (
            <Turn
              key={turn.id}
              turn={turn}
              newest={index === turns.length - 1}
              explains={guideAt >= 0 && index >= guideAt}
              undoing={undo.isPending && undo.variables === turn.id}
              onContinue={
                working || workingIn || sending || archived || goOn.isPending
                  ? undefined
                  : () => goOn.mutate(turn.id)
              }
              onUndo={working || undo.isPending ? undefined : () => undo.mutate(turn.id)}
            />
          ))}
          {unsent.map((request) => (
            <UnsentTurn
              key={request.id}
              request={request}
              onRetry={working || workingIn || sending ? undefined : () => ask(request)}
              onEdit={() => editAgain(request)}
            />
          ))}
        </div>
      </div>
      {archived && !choosing ? (
        <div className="safe-bottom flex-shrink-0 border-t border-border px-3 pt-3">
          <div className="agent-column flex flex-wrap items-center gap-2 pb-3">
            {failure ? (
              <p role="alert" className="field-error basis-full px-1">
                {failure}
              </p>
            ) : null}
            <p className={`flex-1 px-1 ${muted}`}>{t('This chat is in the archive.')}</p>
            <button
              type="button"
              className={pill}
              disabled={change.isPending}
              onClick={() => change.mutate({ chat, archived: false })}
            >
              {t('Unarchive')}
            </button>
          </div>
        </div>
      ) : null}
      <form
        hidden={choosing || archived}
        className="safe-bottom flex-shrink-0 border-t border-border px-3 pt-2"
        onSubmit={(event) => {
          event.preventDefault()
          send(text)
        }}
      >
        <div className="agent-column">
          {failure ? (
            <p role="alert" className="field-error px-1 pb-1">
              {failure}
            </p>
          ) : null}
          {workingIn ? (
            <p role="status" className={`flex items-center gap-2 px-1 pb-2 ${muted}`}>
              <span className="flex-1">{t('The assistant is working in another chat.')}</span>
              <button
                type="button"
                className="btn btn--secondary btn--compact flex-shrink-0"
                onClick={() => setAgentChat(workingIn)}
              >
                {t('Go to that chat')}
              </button>
            </p>
          ) : null}
          {label ? (
            <p className="truncate px-1 pb-1 text-[12px] text-text-muted">
              {t('About: {label}', { label })}
            </p>
          ) : null}
          {turns?.length && !working && !workingIn && !text && (context.photo_id || atDialog) ? (
            <div
              role="group"
              aria-label={
                atDialog ? t('Questions about this dialog') : t('Questions about this photo')
              }
              className="agent-questions"
            >
              {suggested.map((request) => (
                <button
                  key={request}
                  type="button"
                  disabled={sending}
                  onClick={() => send(request)}
                  className="btn btn--secondary btn--compact flex-shrink-0"
                >
                  {request}
                </button>
              ))}
            </div>
          ) : null}
          {pictures.length ? (
            <ul
              ref={examplesRef}
              aria-label={t('Attached pictures')}
              className="scrolls-on flex gap-2 overflow-x-auto px-3 pt-3 pb-2"
            >
              {pictures.map(({ key, preview, id }, index) => (
                <li key={key} className="relative shrink-0">
                  <img
                    src={preview}
                    alt={t('Example {value}', { value: index + 1 })}
                    className={`h-16 w-16 rounded-xl object-cover ${id ? '' : 'agent-thinking'}`}
                  />
                  <button
                    type="button"
                    aria-label={t('Remove example {value}', { value: index + 1 })}
                    title={t('Remove example {value}', { value: index + 1 })}
                    onClick={() => drop(key)}
                    className="icon-button absolute -right-2 -top-2"
                  >
                    <CloseIcon className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <input
            ref={fileRef}
            type="file"
            accept="image/*,.heic,.heif,.avif"
            multiple
            hidden
            data-testid="agent-files"
            onChange={(event) => {
              add(event.target.files ?? [])
              event.target.value = ''
            }}
          />
          <div
            className={`mb-3 flex items-end gap-1 rounded-3xl border bg-surface p-1 ${
              dragging ? 'border-ai' : 'border-border-strong'
            } focus-within:border-focus`}
          >
            <button
              type="button"
              aria-label={t('Attach an example picture')}
              title={t('Attach an example picture')}
              disabled={pictures.length >= MAX_PICTURES}
              onClick={() => fileRef.current?.click()}
              className="icon-button"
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
                <path d="m20 11.5-8.2 8.2a5.3 5.3 0 0 1-7.5-7.5l8.6-8.6a3.5 3.5 0 0 1 5 5l-8.6 8.5a1.8 1.8 0 0 1-2.5-2.5l7.9-7.8" />
              </svg>
            </button>
            <textarea
              ref={inputRef}
              aria-label={t('Your request')}
              placeholder={
                dragging ? t('Drop the example picture here') : t('Ask or hand over a task')
              }
              rows={1}
              maxLength={4000}
              value={text}
              onChange={(event) => setDraft(event.target.value)}
              onPaste={(event) => {
                if (!event.clipboardData.files.length) return
                event.preventDefault()
                add(event.clipboardData.files)
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
                event.preventDefault()
                send(text)
              }}
              className="max-h-32 min-h-11 flex-1 resize-none bg-transparent py-3 text-[14px] leading-5 outline-none [field-sizing:content] placeholder:text-text-muted"
            />
            {working ? (
              <button
                type="button"
                aria-label={t('Stop')}
                title={t('Stop')}
                className="icon-button icon-button--stop"
                onClick={() => void stopTurn(working).catch(() => undefined)}
              >
                <span className="h-3.5 w-3.5 rounded-[3px] bg-current" />
              </button>
            ) : (
              <button
                type="submit"
                aria-label={t('Send')}
                title={t('Send')}
                disabled={!ready || sending || Boolean(workingIn)}
                className="icon-button icon-button--send"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 19V5M6 11l6-6 6 6" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </form>
      {starting
        ? createPortal(
            <ModalShell
              title={t('Start a new chat?')}
              onClose={() => setStarting(false)}
              closeDisabled={forget.isPending}
              onPrimary={() => forget.mutate(undefined, { onSuccess: () => setStarting(false) })}
              primaryLabel={t('Delete and start anew')}
              primaryDisabled={forget.isPending}
              danger
            >
              <p className="text-body">
                {t(
                  'This server keeps one chat only, so a new chat deletes this one. What the assistant changed in your photos stays, and can then no longer be undone from the chat.'
                )}
              </p>
              {forget.error ? (
                <p role="alert" className="field-error">
                  {forget.error.message}
                </p>
              ) : null}
            </ModalShell>,
            document.body
          )
        : null}
    </aside>
  )
}

function Welcome({
  company,
  examples: requests,
  disabled,
  onPick,
}: {
  company: string
  examples: string[]
  disabled: boolean
  onPick: (text: string) => void
}) {
  return (
    <div className="space-y-4">
      <p className="text-[14px] leading-relaxed">
        {t(
          'Hand me a task: find, sort, develop or export photos. Attach a picture whose look you like, or name a photographer, and I bring your photo there. Ask me anything about photography or about how this works.'
        )}
      </p>
      <div className="flex flex-col items-start gap-2">
        {requests.map((request) => (
          <button
            key={request}
            type="button"
            disabled={disabled}
            onClick={() => onPick(request)}
            className="min-h-11 rounded-card border border-border px-4 py-2 text-left text-[14px] hover:border-ai disabled:opacity-50 lg:min-h-9 lg:text-[13px]"
          >
            {request}
          </button>
        ))}
      </div>
      <ul className={`list-disc space-y-1 pl-4 ${muted}`}>
        <li>{t('You can undo every change, and your original files stay as they are.')}</li>
        <li>
          {t('I ask before I move anything to the trash. I cannot delete anything for good.')}
        </li>
        <li>
          {t(
            'Your requests, and small versions of photos and pictures I look at, go to {company} and count towards your plan.',
            { company }
          )}
        </li>
      </ul>
    </div>
  )
}

/** What the user has written, on the right as in every chat. */
function Request({ text, pictures }: { text: string; pictures: string[] }) {
  return (
    <>
      {pictures.length ? (
        <div className="flex justify-end gap-2">
          {pictures.map((id, index) => (
            <img
              key={id}
              src={pictureUrl(id)}
              alt={t('Example {value}', { value: index + 1 })}
              loading="lazy"
              className="max-h-32 min-w-0 rounded-card object-contain"
            />
          ))}
        </div>
      ) : null}
      <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-3xl rounded-br-lg bg-surface-muted px-4 py-2 text-body [overflow-wrap:anywhere]">
        {text}
      </p>
    </>
  )
}

/** A request on its way, or one that did not arrive. */
function UnsentTurn({
  request: { text, pictures, problem },
  onRetry,
  onEdit,
}: {
  request: Unsent
  onRetry?: () => void
  onEdit: () => void
}) {
  return (
    <article className="space-y-3">
      <Request text={text} pictures={pictures} />
      {problem === null ? (
        <p role="status" className="text-right text-footnote text-text-muted">
          {t('Sending…')}
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p role="alert" className="field-error basis-full text-right">
            {t('Not sent. {problem}', { problem })}
          </p>
          <button type="button" onClick={onEdit} className="btn btn--plain btn--compact">
            {t('Edit')}
          </button>
          <button
            type="button"
            onClick={onRetry}
            disabled={!onRetry}
            className="btn btn--secondary btn--compact"
          >
            {t('Try again')}
          </button>
        </div>
      )}
    </article>
  )
}

function Turn({
  turn,
  newest,
  explains,
  undoing,
  onContinue,
  onUndo,
}: {
  turn: AgentTurn
  newest: boolean
  /** The guide was read, so names in quotes are those of controls. */
  explains: boolean
  undoing: boolean
  onContinue?: () => void
  onUndo?: () => void
}) {
  const working = turn.state === 'working'
  return (
    <article className="space-y-3">
      <Request text={turn.request} pictures={turn.pictures} />
      <Steps turn={turn} />
      {turn.text ? (
        <AnswerText text={turn.text} explains={explains} working={working} newest={newest} />
      ) : null}
      {!working && turn.sources.length ? <Sources sources={turn.sources} /> : null}
      {turn.question ? <Question turnId={turn.id} question={turn.question} /> : null}
      {turn.undo === 'done' ? null : <AgentPhotos photos={turn.photos} count={turn.photo_count} />}
      {!working && turn.open ? <Guide place={turn.open} newest={newest} /> : null}
      {turn.files.map((file) => (
        <a key={file.url} href={withBase(file.url) ?? undefined} download className={pill}>
          <span className="truncate">{t('Download {name}', { name: file.name })}</span>
        </a>
      ))}
      {turn.state === 'stopped' ? (
        <p className={muted}>{turn.problem ? fromServer(turn.problem) : t('Stopped.')}</p>
      ) : null}
      {turn.state === 'failed' ? (
        <p role="alert" className="field-error">
          {withReset(turn.problem, turn.resets_at)}
        </p>
      ) : null}
      {!working && turn.outcome.length > 0 ? (
        <p className="text-[14px] leading-relaxed">{turn.outcome.map(fromServer).join(' ')}</p>
      ) : null}
      {/* Never by itself: hours later, nobody would watch what it changes. */}
      {newest &&
      !working &&
      !turn.old &&
      turn.undo !== 'done' &&
      (turn.state !== 'done' || turn.left > 0) ? (
        <button
          type="button"
          disabled={!onContinue}
          onClick={onContinue}
          className={`${pill} mr-2`}
        >
          {t('Continue')}
        </button>
      ) : null}
      {working ? null : <Undo turn={turn} undoing={undoing} onUndo={onUndo} />}
    </article>
  )
}

/** From the collection of the application. The assistant cannot add a link. */
function Sources({ sources }: { sources: AgentTurn['sources'] }) {
  return (
    <Disclosure
      title={t('Checked: {value}', { value: sources.map(({ title }) => title).join(', ') })}
    >
      <ul className={`space-y-1 ${muted}`}>
        {sources.flatMap(({ title, urls }) =>
          urls.map((url) => (
            <li key={title + url} className="truncate">
              <a href={url} target="_blank" rel="noreferrer noopener" className="underline">
                {url.replace(/^https:\/\/(www\.)?/, '')}
              </a>
            </li>
          ))
        )}
      </ul>
    </Disclosure>
  )
}

function Guide({ place, newest }: { place: AgentPlace; newest: boolean }) {
  const openPlace = useOpenPlace()
  const { compact } = useCompactLayout()
  const dialog = useDialogInTheWay()
  const inTheWay = leavesDialog(place) ? dialog : undefined
  // What the answer was about opens by itself, but not over a dialog.
  if (!isGuide(place) && !(inTheWay && newest)) return null
  const button = (
    <button
      type="button"
      className={pill}
      disabled={Boolean(inTheWay)}
      onClick={() => {
        // A phone has too little room above the chat to follow the way.
        if (compact) setAgentOpen(false)
        openPlace(place)
      }}
    >
      {place.point_at.length
        ? t('Show me')
        : place.page === 'settings'
          ? t('Open settings')
          : t('Open')}
    </button>
  )
  if (!inTheWay) return button
  return (
    <div className="space-y-1">
      {button}
      <p className="field-hint">
        {t('To go there, close “{dialog}” first.', { dialog: inTheWay })}
      </p>
    </div>
  )
}

const MARKS = {
  working: 'M6 12h.01M12 12h.01M18 12h.01',
  done: 'm5 13 4.5 4.5L19 7.5',
  failed: 'M12 5v9M12 18.5h.01',
  declined: 'M6 12h12',
}

function Steps({ turn }: { turn: AgentTurn }) {
  const { steps, state } = turn
  const list = (
    <ul className="space-y-1">
      {steps.map((step, index) => (
        <li key={index} className={`flex gap-2 ${muted}`}>
          <svg
            viewBox="0 0 24 24"
            className="mt-[3px] h-3.5 w-3.5 flex-shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={MARKS[step.state]} />
          </svg>
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {fromServer(step.label)}
            {step.state === 'declined' ? ` ${t('(you said no)')}` : ''}
            {step.state === 'failed' ? ` ${t('(did not work)')}` : ''}
          </span>
        </li>
      ))}
    </ul>
  )
  if (state === 'working') {
    return (
      <div className="space-y-1">
        {steps.length ? list : null}
        {steps.some((step) => step.state === 'working') || turn.question ? null : (
          <p role="status" className={`agent-thinking ${muted}`}>
            {t('Thinking…')}
          </p>
        )}
      </div>
    )
  }
  if (!steps.length) return null
  return <Disclosure title={count(steps.length, '{n} step', '{n} steps')}>{list}</Disclosure>
}

function Question({
  turnId,
  question,
}: {
  turnId: string
  question: NonNullable<AgentAnswer['question']>
}) {
  const [sent, setSent] = useState(false)
  const answer = (agreed: boolean, choice?: string) => {
    setSent(true)
    decide(turnId, question.id, agreed, choice).catch(() => setSent(false))
  }
  return (
    <Card label={question.sentences.map(fromServer).join(' ')}>
      <AgentPhotos photos={question.photos} count={question.photo_count} short />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={pill} disabled={sent} onClick={() => answer(true)}>
          {fromServer(question.button)}
        </button>
        {question.choices.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={pill}
            disabled={sent}
            onClick={() => answer(true, id)}
          >
            {fromServer(label)}
          </button>
        ))}
        <button type="button" className={pill} disabled={sent} onClick={() => answer(false)}>
          {t('No')}
        </button>
      </div>
    </Card>
  )
}

const Card = ({ label, children }: { label: string; children: ReactNode }) => (
  <div
    role="group"
    aria-label={label}
    className="space-y-3 rounded-card border border-warning-border bg-warning-surface p-3"
  >
    <p className="text-[14px] font-semibold [overflow-wrap:anywhere]">{label}</p>
    {children}
  </div>
)

function Undo({
  turn,
  undoing,
  onUndo,
}: {
  turn: AgentTurn
  undoing: boolean
  onUndo?: () => void
}) {
  const [asking, setAsking] = useState(false)
  if (turn.undo === 'none') return null
  if (turn.undo === 'expired') {
    // What it changed is in the photos. Only the way back is gone.
    return <p className={muted}>{t('This answer is too old to be undone.')}</p>
  }
  if (turn.undo === 'done') {
    return (
      <p role="status" className={muted}>
        {turn.kept
          ? count(
              turn.kept,
              'Undone. One change stays, because it was changed again since.',
              'Undone. {n} changes stay, because they were changed again since.'
            )
          : t('Undone.')}
      </p>
    )
  }
  if (asking) {
    return (
      <Card
        label={
          turn.new_projects.length === 1
            ? t('Undo removes the project “{value}”, with everything you did in it since.', {
                value: turn.new_projects[0],
              })
            : t('Undo removes the {length} new projects, with everything you did in them since.', {
                length: turn.new_projects.length,
              })
        }
      >
        <div className="flex flex-wrap gap-2">
          <button type="button" className={pill} disabled={!onUndo} onClick={onUndo}>
            {undoing ? t('Undoing…') : t('Undo')}
          </button>
          <button
            type="button"
            className={pill}
            disabled={undoing}
            onClick={() => setAsking(false)}
          >
            {t('Keep it')}
          </button>
        </div>
      </Card>
    )
  }
  return (
    <button
      type="button"
      className={pill}
      disabled={!onUndo}
      onClick={() => (turn.new_projects.length ? setAsking(true) : onUndo?.())}
    >
      {undoing ? t('Undoing…') : t('Undo')}
    </button>
  )
}
