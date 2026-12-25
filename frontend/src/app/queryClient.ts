import { QueryClient } from '@tanstack/react-query'
import { isNative } from '../shared/native'

export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      // In a browser, questions wait while the device has no network. The app for phones answers
      // them itself then, so there they always go out.
      queries: { networkMode: isNative() ? 'always' : 'online' },
      // Without a connection, a change would wait silently, and the page would say "Saving…" for
      // as long. This way it fails at once, and the page says so. What the phone app does by
      // itself needs no connection at all.
      mutations: { networkMode: 'always' },
    },
  })
