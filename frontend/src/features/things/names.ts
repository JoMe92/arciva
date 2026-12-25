import type { Subject, Thing, ThingKind } from '../../shared/api/things'
import { t } from '../../shared/i18n'

const KINDS: Record<ThingKind, string> = {
  person: t('Person'),
  animal: t('Animal'),
  thing: t('Thing'),
}

/** What to call it: its name, or what it is. */
export const thingName = ({ subject, label, kind }: Pick<Thing, 'subject' | 'label' | 'kind'>) =>
  subject?.name ?? (kind === 'person' ? KINDS.person : (label ?? KINDS[kind]))

/** Names that fit: a person never gets the one of a thing. */
export const namesFor = (kind: ThingKind, subjects: Subject[] = []) =>
  subjects.flatMap((subject) =>
    subject.name && (subject.kind === 'person') === (kind === 'person') ? [subject.name] : []
  )
