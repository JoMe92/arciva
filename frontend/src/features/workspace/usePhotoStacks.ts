import { useCallback, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  dissolveStacks,
  fetchStacks,
  makeStack,
  type PhotoStack,
} from '../../shared/api/photoStacks'
import { stacksByPhoto } from './photoStacks'
import { t } from '../../shared/i18n'
import { formatNumber } from '../../shared/format'

const NONE: PhotoStack[] = []

type Step = { description: string; undo: () => void; redo: () => void }

/** The stacks of a project, and which of them are open on this screen. */
export function usePhotoStacks(
  projectId: string | undefined,
  {
    photoCount,
    onError,
    pushStep,
  }: {
    photoCount: number
    onError: (error: Error) => void
    pushStep?: (step: Step) => void
  }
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
  /** Changes the stacks as one step that can be undone. */
  const run = useCallback(
    (
      description: string,
      photoIds: string[],
      action: () => Promise<PhotoStack[]>,
      onSuccess?: () => void
    ) => {
      // Look up each selected photo once. Restore affected stacks in their original order.
      const touched = new Set<PhotoStack>()
      for (const id of photoIds) {
        const stack = byPhoto.get(id)
        if (stack) touched.add(stack)
      }
      const before = touched.size ? data.filter((stack) => touched.has(stack)) : []
      const restore = async () => {
        let stacks = await dissolveStacks(projectId!, photoIds)
        for (const stack of before) stacks = await makeStack(projectId!, stack)
        return stacks
      }
      mutate(action, {
        onSuccess: () => {
          onSuccess?.()
          pushStep?.({ description, undo: () => mutate(restore), redo: () => mutate(action) })
        },
      })
    },
    [byPhoto, data, mutate, projectId, pushStep]
  )
  const stack = useCallback(
    (photoIds: string[], coverId: string, isOpen = false) =>
      run(
        t('stack of {length} photos', { length: formatNumber(photoIds.length) }),
        photoIds,
        () => makeStack(projectId!, { cover_id: coverId, asset_ids: photoIds }),
        () => setStackOpen(coverId, isOpen)
      ),
    [projectId, run, setStackOpen]
  )
  const unstack = useCallback(
    (photoIds: string[]) =>
      run(t('stack dissolved'), photoIds, () => dissolveStacks(projectId!, photoIds)),
    [projectId, run]
  )
  return { byPhoto, open, setStackOpen, stack, unstack }
}
