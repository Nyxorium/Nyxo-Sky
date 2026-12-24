import {useCallback, useMemo} from 'react'
import {Linking} from 'react-native'
import {AtUri} from '@atproto/syntax'

import {isInvalidHandle} from '#/lib/strings/handles'
import {useSwitchboardPrefs} from '#/state/preferences/switchboard-prefs'
import {IS_WEB} from '#/env'
import {type app} from '#/lexicons'

export function makeProfileLink(
  info: {
    did: string
    handle: string
  },
  ...segments: string[]
) {
  let handleSegment = info.did
  if (info.handle && !isInvalidHandle(info.handle)) {
    handleSegment = info.handle
  }
  return [`/profile`, handleSegment, ...segments].join('/')
}

export function makeCustomFeedLink(
  did: string,
  rkey: string,
  segment?: string,
  feedCacheKey?: 'discover' | 'explore',
) {
  return (
    [`/profile`, did, 'feed', rkey, ...(segment ? [segment] : [])].join('/') +
    (feedCacheKey ? `?feedCacheKey=${encodeURIComponent(feedCacheKey)}` : '')
  )
}

export function makeListLink(did: string, rkey: string, ...segments: string[]) {
  return [`/profile`, did, 'lists', rkey, ...segments].join('/')
}

export function makeTagLink(did: string) {
  return `/search?q=${encodeURIComponent(did)}`
}

export function makeTopicLink(value: string) {
  return `/topic?value=${encodeURIComponent(value)}`
}

export function makeSearchLink(props: {query: string; from?: 'me' | string}) {
  return `/search?q=${encodeURIComponent(
    props.query + (props.from ? ` from:${props.from}` : ''),
  )}`
}

export function makeStarterPackLink(
  starterPackOrName:
    | app.bsky.graph.defs.StarterPackViewBasic
    | app.bsky.graph.defs.StarterPackView
    | string,
  rkey?: string,
) {
  if (typeof starterPackOrName === 'string') {
    return `https://bsky.app/start/${starterPackOrName}/${rkey}`
  } else {
    const uriRkey = new AtUri(starterPackOrName.uri).rkey
    return `https://bsky.app/start/${starterPackOrName.creator.handle}/${uriRkey}`
  }
}

export function useProfileLinks({
  handle,
  DID,
}: {
  handle?: string
  DID?: string
}) {
  const {switches} = useSwitchboardPrefs()
  const identifier = switches.shareByDID ? (DID ?? handle) : (handle ?? DID)
  const {profileHref, bskyURL} = useMemo(
    () => ({
      profileHref: `/profile/${identifier}`,
      bskyURL: `https://bsky.app/profile/${identifier}`,
    }),
    [identifier],
  )
  const onPressOpenInBluesky = useCallback(() => {
    if (!bskyURL) return
    if (IS_WEB) {
      window.open(bskyURL, '_blank', 'noopener')
    } else {
      void Linking.openURL(bskyURL)
    }
  }, [bskyURL])

  return {profileHref, bskyURL, onPressOpenInBluesky}
}
