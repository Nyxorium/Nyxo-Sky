import {type Client} from '@atproto/lex'
import {type AtIdentifierString, type AtUriString} from '@atproto/syntax'

import {app} from '#/lexicons'
import {listBookmarkRecords} from './bookmarks-repo'
import {type FeedAPI, type FeedAPIResponse} from './types'

function isPostUri(uri: string): uri is AtUriString {
  return uri.startsWith('at://') && uri.includes('/app.bsky.feed.post/')
}

export class BookmarksFeedAPI implements FeedAPI {
  client: Client
  actor: AtIdentifierString

  constructor({
    client,
    feedParams,
  }: {
    client: Client
    feedParams: {actor: AtIdentifierString}
  }) {
    this.client = client
    this.actor = feedParams.actor
  }

  async peekLatest(): Promise<app.bsky.feed.defs.FeedViewPost> {
    const {feed} = await this.fetch({cursor: undefined, limit: 1})
    return feed[0]
  }

  async fetch({
    cursor,
    limit,
  }: {
    cursor: string | undefined
    limit: number
  }): Promise<FeedAPIResponse> {
    const res = await listBookmarkRecords(this.actor, {limit, cursor})

    const uris = res.records
      .map(r => r.value.subject)
      .filter((s): s is string => typeof s === 'string')
      .filter(isPostUri)

    if (!uris.length) {
      return {cursor: res.cursor, feed: []}
    }

    const chunks: AtUriString[][] = []
    for (let i = 0; i < uris.length; i += 25) {
      chunks.push(uris.slice(i, i + 25))
    }

    const results = await Promise.all(
      chunks.map(chunk =>
        this.client.call(app.bsky.feed.getPosts, {uris: chunk}),
      ),
    )

    const posts = results.flatMap(r => r.posts)
    const postsByUri = new Map(posts.map(p => [p.uri, p]))

    const feed = uris
      .map(uri => postsByUri.get(uri))
      .filter((p): p is NonNullable<typeof p> => !!p)
      .map(post => ({post}))

    return {cursor: res.cursor, feed}
  }
}
