import { useCallback, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  dissolveStacks,
  fetchStacks,
  makeStack,
  type PhotoStack,
} from '../../shared/api/photoStacks'
import { stacksByPhoto } from './photoStacks'

const NONE: PhotoStack[] = []

/** The stacks of a project, and which of them are open on this screen. */
export function usePhotoStacks(
  projectId: string | undefined,
  { photoCount, onError }: { photoCount: number; onError: (error: Error) => void }
) {
  const queryClient = useQueryClient()
  const key = useMemo(() => ['photo-stacks', projectId], [projectId])
  const { data = NONE } = useQuery({
    // Removed photos leave their stack, and come back into it.
    queryKey: [...key, photoCount],
    queryFn: () => fetchStacks(projectId!),
    enabled: Boolean(projectId && photoCount),
    placeholderData: (previous, query) => (query?.queryKey[1] === projectId ? previous : undefined),
  })
  const byPhoto = useMemo(() => stacksByPhoto(data), [data])
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())

  const change = useMutation({
    mutationFn: (action: () => Promise<PhotoStack[]>) => action(),
    onSuccess: (stacks) => queryClient.setQueriesData({ queryKey: key }, stacks),
    onError,
  })
  const { mutate } = change

  const setStackOpen = useCallback((coverId: string, isOpen: boolean) => {
    setOpen((now) => {
      const next = new Set(now)
      if (isOpen) next.add(coverId)
      else next.delete(coverId)
      return next
    })
  }, [])
  const stack = useCallback(
    (photoIds: string[], coverId: string, isOpen = false) =>
      mutate(() => makeStack(projectId!, { cover_id: coverId, asset_ids: photoIds }), {
        onSuccess: () => setStackOpen(coverId, isOpen),
      }),
    [mutate, projectId, setStackOpen]
  )
  const unstack = useCallback(
    (photoIds: string[]) => mutate(() => dissolveStacks(projectId!, photoIds)),
    [mutate, projectId]
  )
  return { byPhoto, open, setStackOpen, stack, unstack }
}
