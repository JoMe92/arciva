import { thingPicture, type Subject } from '../../shared/api/things'
import PeopleIcon from '../../shared/icons/PeopleIcon'

/** The picture that stands for a person or thing. */
export default function Cover({
  subject,
  className,
}: {
  subject: Pick<Subject, 'kind' | 'cover_thing_id'>
  className: string
}) {
  const shape = subject.kind === 'person' ? 'rounded-full' : 'rounded-card'
  return subject.cover_thing_id ? (
    <img
      src={thingPicture(subject.cover_thing_id)}
      alt=""
      loading="lazy"
      className={`${className} ${shape} border border-border object-cover`}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`${className} ${shape} flex items-center justify-center bg-surface-muted text-text-muted`}
    >
      <PeopleIcon className="h-8 w-8" />
    </span>
  )
}
