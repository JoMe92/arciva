// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { vi } from 'vitest'
import './withoutServer.test'

/** The same on a small screen that is touched, where many buttons are in other places. */
vi.hoisted(() => {
  const matchMedia = (media: string) =>
    Object.assign(new EventTarget(), {
      matches: /pointer: coarse|hover: none/.test(media),
      media,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
    })
  Object.assign(window, { innerWidth: 412, innerHeight: 915, matchMedia })
})
