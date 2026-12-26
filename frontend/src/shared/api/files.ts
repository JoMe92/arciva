/**
 * Loads a file, such as a picture for the editor. Pictures have addresses that the app for
 * phones can answer itself, so nothing is decided here. Workers use it too: it needs no page.
 */
export const loadFile = (url: string, init?: RequestInit): Promise<Response> =>
  fetch(url, { credentials: 'include', ...init })
