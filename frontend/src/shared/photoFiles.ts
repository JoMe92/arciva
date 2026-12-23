/** Photos that some systems do not count as images. */
const MORE = ['heic', 'heif', 'hif', 'avif', 'dng', 'raf', 'cr2', 'cr3', 'nef', 'arw', 'rw2', 'orf']

/**
 * What the file dialog offers. With more than images, phones would open their file manager
 * instead of the gallery, and they know their own formats.
 */
export const photoFiles = () =>
  window.matchMedia?.('(pointer: coarse)').matches
    ? 'image/*'
    : ['image/*', ...MORE.map((extension) => `.${extension}`)].join(',')
