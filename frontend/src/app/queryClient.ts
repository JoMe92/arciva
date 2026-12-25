import { QueryClient } from '@tanstack/react-query'

export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      // Without a connection, a change would wait silently, and the page would say "Saving…" for
      // as long. This way it fails at once, and the page says so. What the phone app does by
      // itself needs no connection at all.
      mutations: { networkMode: 'always' },
    },
  })
