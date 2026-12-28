import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import Section from '../../components/Section'
import {
  answerPhotos,
  fetchQuestions,
  mergeSubjects,
  thingPicture,
  type SubjectRef,
} from '../../shared/api/things'
import { t } from '../../shared/i18n'
import { QUESTIONS_KEY, refreshThings } from './keys'

/** Asks about two groups of faces that are probably one person, one question at a time. */
export default function SamePerson() {
  const queryClient = useQueryClient()
  const { data } = useQuery({ queryKey: QUESTIONS_KEY, queryFn: fetchQuestions })
  // Only until the page is opened again, as nothing was decided.
  const [skipped, setSkipped] = useState<string[]>([])
  const answer = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSuccess: () => refreshThings(queryClient),
  })
  const question = data?.find(({ other_thing_id: id }) => !skipped.includes(id))
  if (!question) return null
  const { known, other, known_thing_id: first, other_thing_id: second } = question
  const face = (subject: SubjectRef, thing: string) => (
    <Link
      to={`/people/${subject.id}`}
      className="flex w-28 flex-col items-center gap-1 rounded-item"
    >
      <img
        src={thingPicture(thing)}
        alt=""
        className="aspect-square w-full rounded-full border border-border object-cover"
      />
      <span className="w-full truncate text-center text-body">
        {subject.name ?? t('Without a name')}
      </span>
    </Link>
  )

  return (
    <Section
      page
      title={t('Is this the same person?')}
      hint={t('Each answer helps Arciva to recognise people better.')}
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="flex gap-4">
          {face(known, first)}
          {face(other, second)}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn--secondary"
            disabled={answer.isPending}
            onClick={() => answer.mutate(() => mergeSubjects(known.id, other.id, [first, second]))}
          >
            {t('Yes')}
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            disabled={answer.isPending}
            onClick={() => answer.mutate(() => answerPhotos(known.id, { different: [second] }))}
          >
            {t('No')}
          </button>
          <button
            type="button"
            className="btn btn--plain"
            disabled={answer.isPending}
            onClick={() => setSkipped([...skipped, second])}
          >
            {t('Not sure')}
          </button>
        </div>
      </div>
      {answer.error ? (
        <p role="alert" className="field-error">
          {answer.error.message}
        </p>
      ) : null}
    </Section>
  )
}
