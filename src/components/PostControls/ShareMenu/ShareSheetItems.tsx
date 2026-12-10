import {useMemo} from 'react'
import {Linking} from 'react-native'
import {AtUri} from '@atproto/syntax'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {makeProfileLink} from '#/lib/routes/links'
import {type NavigationProp} from '#/lib/routes/types'
import {simpleShareText} from '#/lib/sharing'
import {toShareUrl} from '#/lib/strings/url-helpers'
import {useProfileShadow} from '#/state/cache/profile-shadow'
import {useSwitchboardPrefs} from '#/state/preferences/switchboard-prefs'
import {useViewTailorPrefs} from '#/state/preferences/view-tailor-prefs'
import {usePublicBookmark} from '#/state/queries/bookmarks/usePublicBookmark'
import {precachePost} from '#/state/queries/post'
import {useSession} from '#/state/session'
import {
  Bookmark_Filled_Corner0_Rounded as BookmarkFilledIcon,
  Bookmark_Stroke2_Corner0_Rounded as BookmarkIcon,
} from '#/components/icons/Bookmark'
import {Mark as BlueskyIcon} from '#/components/icons/brands/Mark'
import {Clipboard_Stroke2_Corner2_Rounded as ClipboardIcon} from '#/components/icons/Clipboard'
import {Image_Stroke2_Corner2_Rounded as ImageIcon} from '#/components/icons/Image'
import * as Menu from '#/components/Menu'
import {INSTAGRAM_APPEARANCE} from '#/components/ShareDialog/SharePlatformIcon'
import {
  type ShareAction,
  type ShareAppTile,
} from '#/components/ShareDialog/ShareRow'
import {ShareSheetOuter} from '#/components/ShareDialog/ShareSheet'
import {type ShareSubject} from '#/components/ShareDialog/types'
import {useAnalytics} from '#/analytics'
import {
  useCanSharePostImage,
  useInstagramStoryAvailable,
} from '#/features/postImage'
import {useDevMode} from '#/storage/hooks/dev-mode'
import {usePostBookmark} from '../BookmarkButton'
import {isPostLoggedInOnly} from '../util'
import {type ShareMenuItemsProps} from './ShareMenuItems.types'

/**
 * The share sheet for a post. Adds Save to the shared sheet.
 */
export function ShareSheetItems({
  post,
  postNumbering,
  onShare,
  logContext,
}: ShareMenuItemsProps): React.ReactNode {
  const {hasSession} = useSession()
  const {t: l} = useLingui()
  const [devModeEnabled] = useDevMode()
  const queryClient = useQueryClient()
  const navigation = useNavigation<NavigationProp>()
  const ax = useAnalytics()
  const {tailors} = useViewTailorPrefs()
  const {switches} = useSwitchboardPrefs()

  const postUri = post.uri
  const postAuthor = useProfileShadow(post.author)
  const {isBookmarked, toggleBookmark} = usePostBookmark({
    post,
    logContext,
    entryPoint: 'ShareMenu',
  })
  const {isPubliclyBookmarked, togglePublicBookmark} = usePublicBookmark({
    post,
    enabled: devModeEnabled,
  })

  const {href, hrefDID, bskyUrl} = useMemo(() => {
    const urip = new AtUri(postUri)
    return {
      href: makeProfileLink(postAuthor, 'post', urip.rkey),
      hrefDID: `/profile/${postAuthor.did}/post/${urip.rkey}`,
      bskyUrl: `https://bsky.app/profile/${postAuthor.handle}/post/${urip.rkey}`,
    }
  }, [postUri, postAuthor])

  const activeHref = switches.shareByDID ? hrefDID : href

  const hideInPWI = isPostLoggedInOnly(post)

  const subject: ShareSubject = {
    type: 'post',
    uri: postUri,
    authorDid: postAuthor.did,
    url: toShareUrl(activeHref),
    title: l({
      message: `Post by @${postAuthor.handle} on Bluesky`,
      comment: 'Prefilled subject line when sharing a post to email or Reddit',
    }),
    loggedInOnlyNotice: hideInPWI
      ? l`This post is only visible to logged-in users.`
      : undefined,
    chatEmbed: postUri,
  }

  const canShareImage = useCanSharePostImage(post)
  const canShareStory = useInstagramStoryAvailable({enabled: canShareImage})
  const openPostImage = (mode: 'story' | 'image') => {
    ax.metric('share:press:postImage', {
      uri: postUri,
      authorDid: postAuthor.did,
      mode,
    })
    onShare()
    navigation.navigate('PostImage', {
      name: postAuthor.did,
      rkey: new AtUri(postUri).rkey,
      mode,
      opThreadPostIndex: postNumbering?.opThreadPostIndex,
      opThreadPostCount: postNumbering?.opThreadPostCount,
    })
  }

  const appTiles: ShareAppTile[] = canShareStory
    ? [
        {
          id: 'instagramStory',
          label: l({
            message: 'Story',
            comment:
              'Share menu tile with the Instagram logo that shares the post to an Instagram story',
          }),
          accessibilityLabel: l`Share to Instagram Story`,
          appearance: INSTAGRAM_APPEARANCE,
          before: 'facebook',
          onPress: () => openPostImage('story'),
        },
      ]
    : []

  const imageActions: ShareAction[] = canShareImage
    ? [
        {
          id: 'shareAsImage',
          label: l({
            message: 'As image',
            comment:
              'Share menu item that turns the post into a picture to share or save',
          }),
          accessibilityLabel: l`Share as image`,
          icon: ImageIcon,
          onPress: () => openPostImage('image'),
        },
      ]
    : []

  const openInBskyActions: ShareAction[] = tailors.openInBluesky
    ? [
        {
          id: 'openInBluesky',
          label: l`Open in Bluesky`,
          accessibilityLabel: l`Open in Bluesky`,
          icon: BlueskyIcon,
          onPress: () => {
            void Linking.openURL(bskyUrl)
            onShare()
          },
        },
      ]
    : []

  const saveActions: ShareAction[] =
    hasSession && !devModeEnabled
      ? [
          {
            id: 'save',
            label: isBookmarked
              ? l({
                  message: 'Saved',
                  comment:
                    'Share menu toggle label once the post is in saved posts; tapping again removes it',
                })
              : l({
                  message: 'Save',
                  comment:
                    'Share menu toggle that adds the post to saved posts',
                }),
            accessibilityLabel: isBookmarked
              ? l`Remove from saved posts`
              : l`Add to saved posts`,
            icon: isBookmarked ? BookmarkFilledIcon : BookmarkIcon,
            active: isBookmarked,
            stayOpen: true,
            onPress: () => void toggleBookmark(),
          },
        ]
      : []

  const publicSaveActions: ShareAction[] =
    hasSession && devModeEnabled
      ? [
          {
            id: 'save',
            label: isPubliclyBookmarked
              ? l({
                  message: 'Saved publicly',
                  comment:
                    'Share menu toggle label once the post is in saved posts; tapping again removes it',
                })
              : l({
                  message: 'Save publicly',
                  comment:
                    'Share menu toggle that adds the post to saved posts',
                }),
            accessibilityLabel: isPubliclyBookmarked
              ? l`Remove from saved posts`
              : l`Add to saved posts`,
            icon: isPubliclyBookmarked ? BookmarkFilledIcon : BookmarkIcon,
            active: isPubliclyBookmarked,
            stayOpen: true,
            onPress: () => void togglePublicBookmark(),
          },
        ]
      : []

  const actions = [
    ...saveActions,
    ...publicSaveActions,
    ...openInBskyActions,
    ...imageActions,
  ]

  const onShareATURI = () => {
    void simpleShareText(postUri)
  }

  const onShareAuthorDID = () => {
    void simpleShareText(postAuthor.did)
  }

  return (
    <ShareSheetOuter
      subject={subject}
      actions={actions}
      appTiles={appTiles}
      onShare={onShare}
      onBeforeSendToChat={() => precachePost(queryClient, postUri, post)}>
      {devModeEnabled && (
        <Menu.Group>
          <Menu.Item
            testID="postAtUriShareBtn"
            label={l`Share post at:// URI`}
            onPress={onShareATURI}>
            <Menu.ItemText>
              <Trans>Share post at:// URI</Trans>
            </Menu.ItemText>
            <Menu.ItemIcon icon={ClipboardIcon} position="right" />
          </Menu.Item>
          <Menu.Item
            testID="postAuthorDIDShareBtn"
            label={l`Share author DID`}
            onPress={onShareAuthorDID}>
            <Menu.ItemText>
              <Trans>Share author DID</Trans>
            </Menu.ItemText>
            <Menu.ItemIcon icon={ClipboardIcon} position="right" />
          </Menu.Item>
        </Menu.Group>
      )}
    </ShareSheetOuter>
  )
}
