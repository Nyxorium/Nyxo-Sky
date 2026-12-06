import * as ImagePicker from 'expo-image-picker'
import {type BlobRef} from '@atproto/lex'

import {uploadBlob} from '#/lib/api'
import {blobToDataUri} from '#/lib/media/util'
import {isNetworkError} from '#/lib/strings/errors'
import {logger} from '#/logger'
import {usePdsClient} from '#/state/session'

/**
 * An icon is drawn tiny, so a big file is wasted. Raise this only if the
 * `app.bsky.actor.link` lexicon's `icon` maxSize allows it; a PDS rejects
 * blobs over that.
 */
const MAX_CUSTOM_ICON_BYTES = 1_000_000

const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp']

/**
 * Lets the person pick a square image and uploads it to their PDS, like
 * `useUploadLinkIcon` does for a site's favicon. Resolves to undefined when
 * the picker is cancelled, and throws when the image can't be used (wrong
 * type, too big, or the upload failed) so the form can say so.
 *
 * Also resolves to a data URI for the editor's preview, since the CDN can't
 * serve the blob until a record points at it.
 */
export function usePickLinkIcon() {
  const pdsClient = usePdsClient()
  return async (): Promise<{icon: BlobRef; previewUrl: string} | undefined> => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      // a square crop on native; the web picker ignores this
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    })
    const asset = result.canceled ? undefined : result.assets[0]
    if (!asset) return undefined

    const blob = await (await fetch(asset.uri)).blob()
    const mimeType = blob.type || asset.mimeType || ''
    if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
      throw new Error(`Unsupported icon type: ${mimeType}`)
    }
    if (blob.size > MAX_CUSTOM_ICON_BYTES) {
      throw new Error(`Icon too large: ${blob.size} bytes`)
    }

    try {
      const [{blob: icon}, previewUrl] = await Promise.all([
        uploadBlob(pdsClient, blob, mimeType),
        blobToDataUri(blob),
      ])
      return {icon, previewUrl}
    } catch (e) {
      if (!isNetworkError(e)) {
        logger.error('Failed to upload custom profile link icon', {
          safeMessage: e,
        })
      }
      throw e
    }
  }
}
