import {useCallback, useMemo} from 'react'
import {Trans, useLingui} from '@lingui/react/macro'
import {useQuery, useQueryClient} from '@tanstack/react-query'

import {
  createBookmarkRecord,
  deleteBookmarkRecord,
  listBookmarkIndex,
  rkeyFromUri,
} from '#/lib/api/feed/bookmarks-repo'
import {useCleanError} from '#/lib/hooks/useCleanError'
import {type Shadow} from '#/state/cache/post-shadow'
import {RQKEY_ROOT} from '#/state/queries/post-feed'
import {useAppviewClient, useSession} from '#/state/session'
import {Trash as TrashIcon} from '#/components/icons/lucide/Trash'
import * as toast from '#/components/Toast'
import {type app} from '#/lexicons'

const RQKEY = (did: string | undefined) => ['public-bookmarks-index', did]

/**
 * The viewer's public bookmarks, as `subject URI -> rkey`. The appview has no
 * viewer state for these, so this index is how we know a post is saved
 * publicly and which record to delete. It's kept up to date optimistically
 * by `usePublicBookmark`.
 */
function usePublicBookmarkIndex(enabled: boolean) {
  const {currentAccount} = useSession()
  const did = currentAccount?.did
  return useQuery({
    queryKey: RQKEY(did),
    queryFn: () => listBookmarkIndex(did!),
    enabled: enabled && !!did,
    staleTime: 1000 * 60 * 5,
  })
}

export function usePublicBookmark({
  post,
  enabled = true,
}: {
  post: Shadow<app.bsky.feed.defs.PostView>
  enabled?: boolean
}) {
  const {t: l} = useLingui()
  const {currentAccount} = useSession()
  const did = currentAccount?.did
  // Same session client as the private bookmarks
  const client = useAppviewClient()
  const queryClient = useQueryClient()
  const cleanError = useCleanError()
  const {data: index} = usePublicBookmarkIndex(enabled)

  const isPubliclyBookmarked = !!index?.has(post.uri)

  const undoLabel = l({
    message: `Undo`,
    context: `Button label to undo saving/removing a post from saved posts.`,
  })

  const showError = useCallback(
    (e: unknown) => {
      const {raw, clean} = cleanError(e)
      toast.show(clean || raw || String(e), {type: 'error'})
    },
    [cleanError],
  )

  const updateIndex = useCallback(
    (fn: (map: Map<string, string>) => void) => {
      queryClient.setQueryData<Map<string, string>>(RQKEY(did), prev => {
        const next = new Map(prev)
        fn(next)
        return next
      })
    },
    [queryClient, did],
  )

  const refreshTab = useCallback(() => {
    if (!did) return
    void queryClient.invalidateQueries({
      queryKey: [RQKEY_ROOT, `bookmarks|${did}`],
      refetchType: 'none',
    })
  }, [queryClient, did])

  const save = useCallback(async (): Promise<boolean> => {
    if (!did) return false
    try {
      const uri = await createBookmarkRecord(client, did, post.uri)
      updateIndex(map => map.set(post.uri, rkeyFromUri(uri)))
      refreshTab()
      return true
    } catch (e) {
      showError(e)
      return false
    }
  }, [client, did, post.uri, updateIndex, refreshTab, showError])

  const remove = useCallback(async (): Promise<boolean> => {
    const rkey = index?.get(post.uri)
    if (!did || !rkey) return false
    try {
      await deleteBookmarkRecord(client, did, rkey)
      updateIndex(map => map.delete(post.uri))
      refreshTab()
      toast.show(
        <toast.CompactOuter>
          <toast.Icon icon={TrashIcon} />
          <toast.CompactText>
            <Trans>Removed from public saved posts</Trans>
          </toast.CompactText>
          <toast.Action label={undoLabel} onPress={() => save()}>
            {undoLabel}
          </toast.Action>
        </toast.CompactOuter>,
      )
      return true
    } catch (e) {
      showError(e)
      return false
    }
  }, [
    client,
    did,
    index,
    post.uri,
    updateIndex,
    refreshTab,
    showError,
    undoLabel,
    save,
  ])

  const togglePublicBookmark = useCallback(async (): Promise<
    'saved' | undefined
  > => {
    if (isPubliclyBookmarked) {
      await remove()
    } else if (await save()) {
      return 'saved'
    }
  }, [isPubliclyBookmarked, save, remove])

  return useMemo(
    () => ({isPubliclyBookmarked, togglePublicBookmark}),
    [isPubliclyBookmarked, togglePublicBookmark],
  )
}
