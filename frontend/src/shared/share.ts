export const canShare = (files: File[]) =>
  files.length > 0 && Boolean(navigator.canShare?.({ files }))

/** On these devices an image belongs into the photo app, which only the share sheet reaches. */
export const prefersSharing = () =>
  Boolean(window.matchMedia?.('(pointer: coarse)').matches) &&
  canShare([new File([''], 'photo.jpg', { type: 'image/jpeg' })])
