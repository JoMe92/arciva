export type QuickFixAction = 'auto_exposure' | 'auto_white_balance' | 'auto_crop' | 'all'

export const AUTO_ACTIONS: { key: QuickFixAction; label: string }[] = [
  { key: 'auto_exposure', label: 'Exposure' },
  { key: 'auto_white_balance', label: 'White balance' },
  { key: 'auto_crop', label: 'Crop and align' },
  { key: 'all', label: 'All corrections' },
]
