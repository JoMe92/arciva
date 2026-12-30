import type { PortraitPart } from '../../../shared/api/editTools'
import { t } from '../../../shared/i18n'

const NAMES: Record<PortraitPart['kind'], string> = {
  face: t('Facial skin'),
  eyes: t('Eyes'),
  brows: t('Eyebrows'),
  lips: t('Lips'),
  hair: t('Hair'),
  clothing: t('Clothing'),
}

export const portraitName = (kind: PortraitPart['kind']) => NAMES[kind]
