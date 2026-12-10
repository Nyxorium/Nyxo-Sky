import {useQuery} from '@tanstack/react-query'

import {listBookmarkRecords} from '#/lib/api/feed/bookmarks-repo'
import {STALE} from '#/state/queries'

export const RQKEY_HAS_BOOKMARKS = (did: string) => ['has-bookmarks', did]

export function useHasBookmarksQuery(did: string) {
  return useQuery({
    queryKey: RQKEY_HAS_BOOKMARKS(did),
    staleTime: STALE.MINUTES.FIVE,
    queryFn: async () => {
      const res = await listBookmarkRecords(did, {limit: 1})
      return res.records.length > 0
    },
  })
}
