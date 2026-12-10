import {type Client} from '@atproto/lex'
import {type AtIdentifierString} from '@atproto/syntax'

import {com} from '#/lexicons'

const COLLECTION = 'community.lexicon.bookmarks.bookmark'
const pdsCache = new Map<string, Promise<string>>()

interface DidDocService {
  id: string
  type?: string
  serviceEndpoint?: unknown
}
interface DidDoc {
  service?: DidDocService[]
}

export function resolvePds(did: string): Promise<string> {
  let p = pdsCache.get(did)
  if (!p) {
    p = (async () => {
      const url = did.startsWith('did:web:')
        ? `https://${did.slice('did:web:'.length)}/.well-known/did.json`
        : `https://plc.directory/${did}`
      const res = await fetch(url)
      if (!res.ok) throw new Error(`DID resolution failed: ${res.status}`)
      const doc = (await res.json()) as DidDoc
      const svc = doc.service?.find(s => s.id === '#atproto_pds')
      if (typeof svc?.serviceEndpoint !== 'string') {
        throw new Error('No PDS in DID document')
      }
      return svc.serviceEndpoint
    })()
    p.catch(() => pdsCache.delete(did)) // don't cache failures
    pdsCache.set(did, p)
  }
  return p
}

export async function listBookmarkRecords(
  did: string,
  {limit, cursor}: {limit: number; cursor?: string},
): Promise<{
  cursor?: string
  records: {uri: string; value: {subject?: unknown}}[]
}> {
  const pds = await resolvePds(did)
  const qs = new URLSearchParams({
    repo: did,
    collection: COLLECTION,
    limit: String(limit),
  })
  if (cursor) qs.set('cursor', cursor)
  const res = await fetch(`${pds}/xrpc/com.atproto.repo.listRecords?${qs}`)
  if (!res.ok) throw new Error(`listRecords failed: ${res.status}`)
  return res.json()
}

export function rkeyFromUri(uri: string): string {
  return uri.slice(uri.lastIndexOf('/') + 1)
}

export async function listBookmarkIndex(
  did: string,
): Promise<Map<string, string>> {
  const index = new Map<string, string>()
  let cursor: string | undefined
  do {
    const res = await listBookmarkRecords(did, {limit: 100, cursor})
    for (const record of res.records) {
      const subject = record.value.subject
      if (typeof subject === 'string') {
        index.set(subject, rkeyFromUri(record.uri))
      }
    }
    cursor = res.cursor
  } while (cursor)
  return index
}

export async function createBookmarkRecord(
  client: Client,
  did: string,
  subject: string,
): Promise<string> {
  const res = await client.call(com.atproto.repo.createRecord, {
    repo: did as AtIdentifierString,
    collection: COLLECTION,
    record: {
      $type: COLLECTION,
      subject,
      createdAt: new Date().toISOString(),
    },
  })
  return res.uri
}

export async function deleteBookmarkRecord(
  client: Client,
  did: string,
  rkey: string,
): Promise<void> {
  await client.call(com.atproto.repo.deleteRecord, {
    repo: did as AtIdentifierString,
    collection: COLLECTION,
    rkey,
  })
}
