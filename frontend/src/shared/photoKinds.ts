import type { PhotoKind } from './api/photoKind'
import { t } from './i18n'

export const PHOTO_KINDS: PhotoKind[] = ['photo', 'screenshot', 'document', 'note', 'received']

export const kindLabelOf = (kind: PhotoKind) =>
  ({
    photo: t('Photo'),
    screenshot: t('Screenshot'),
    document: t('Document'),
    note: t('Note', undefined, 'kind'),
    received: t('Received picture'),
  })[kind]

export const isKind = (kind: unknown): kind is PhotoKind => PHOTO_KINDS.includes(kind as PhotoKind)
