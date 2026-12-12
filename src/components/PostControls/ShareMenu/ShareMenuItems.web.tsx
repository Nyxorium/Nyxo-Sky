import {memo, useMemo} from 'react'
import {Platform} from 'react-native'
import {AtUri} from '@atproto/syntax'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {makeProfileLink} from '#/lib/routes/links'
import {type NavigationProp} from '#/lib/routes/types'
import {shareUrl, simpleShareText} from '#/lib/sharing'
import {toShareUrl} from '#/lib/strings/url-helpers'
import {useProfileShadow} from '#/state/cache/profile-shadow'
import {useSwitchboardPrefs} from '#/state/preferences/switchboard-prefs'
import {useViewTailorPrefs} from '#/state/preferences/view-tailor-prefs'
import {usePublicBookmark} from '#/state/queries/bookmarks/usePublicBookmark'
import {useSession} from '#/state/session'
import {useBreakpoints} from '#/alf'
import {useDialogControl} from '#/components/Dialog'
import {EmbedDialog} from '#/components/dialogs/Embed'
import {SendViaChatDialog} from '#/components/dms/dialogs/ShareViaChatDialog'
import {ArrowOutOfBoxModified_Stroke2_Corner2_Rounded as ArrowOutOfBoxIcon} from '#/components/icons/Arrow'
import {
  Bookmark_Filled_Corner0_Rounded as BookmarkFilledIcon,
  Bookmark_Stroke2_Corner0_Rounded as BookmarkIcon,
} from '#/components/icons/Bookmark'
import {Mark as BlueskyIcon} from '#/components/icons/brands/Mark'
import {ChainLink_Stroke2_Corner0_Rounded as ChainLinkIcon} from '#/components/icons/ChainLink'
import {Clipboard_Stroke2_Corner2_Rounded as ClipboardIcon} from '#/components/icons/Clipboard'
import {CodeBrackets_Stroke2_Corner0_Rounded as CodeBracketsIcon} from '#/components/icons/Code'
import {PaperPlane_Stroke2_Corner0_Rounded as Send} from '#/components/icons/PaperPlane'
import * as Menu from '#/components/Menu'
import {useAgeAssurance} from '#/ageAssurance'
import {useAnalytics} from '#/analytics'
import {IS_WEB} from '#/env'
import {useDevMode} from '#/storage/hooks/dev-mode'
import {isPostLoggedInOnly} from '../util'
import {type ShareMenuItemsProps} from './ShareMenuItems.types'

let ShareMenuItems = ({
  post,
  record,
  timestamp,
  onShare: onShareProp,
}: ShareMenuItemsProps): React.ReactNode => {
  const ax = useAnalytics()
  const {hasSession} = useSession()
  const {gtMobile} = useBreakpoints()
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const embedPostControl = useDialogControl()
  const sendViaChatControl = useDialogControl()
  const [devModeEnabled] = useDevMode()
  const aa = useAgeAssurance()
  const {tailors} = useViewTailorPrefs()
  const {switches} = useSwitchboardPrefs()

  const postUri = post.uri
  const postCid = post.cid
  const postAuthor = useProfileShadow(post.author)

  const {isPubliclyBookmarked, togglePublicBookmark} = usePublicBookmark({
    post,
    enabled: devModeEnabled,
  })

  const {href, bskyUrl, hrefDID} = useMemo(() => {
    const urip = new AtUri(postUri)
    return {
      href: makeProfileLink(postAuthor, 'post', urip.rkey),
      bskyUrl: `https://bsky.app/profile/${postAuthor.handle}/post/${urip.rkey}`,
      hrefDID: `/profile/${postAuthor.did}/post/${urip.rkey}`,
    }
  }, [postUri, postAuthor])

  const activeHref = switches.shareByDID ? hrefDID : href

  const hideInPWI = isPostLoggedInOnly(post)

  const onCopyLink = () => {
    ax.metric('share:press:copyLink', {uri: postUri})
    const url = toShareUrl(activeHref)
    void shareUrl(url)
    onShareProp()
  }

  const onSelectChatToShareTo = (conversation: string) => {
    ax.metric('share:press:dmSelected', {
      uri: postUri,
      authorDid: postAuthor.did,
    })
    navigation.navigate('MessagesConversation', {
      conversation,
      embed: postUri,
      embedSource: 'chatSearch',
    })
  }

  const canEmbed = IS_WEB && gtMobile && !hideInPWI

  /*
   * The browser's own share sheet. Desktop only, and only where the browser
   * has one (e.g. Safari, and Chrome on Mac and Windows; not desktop Firefox).
   */
  const canShareVia =
    IS_WEB && gtMobile && typeof navigator?.share === 'function'

  const onShareVia = () => {
    ax.metric('share:press:nativeShare', {
      uri: postUri,
      authorDid: postAuthor.did,
      entryPoint: 'ShareMenu',
      os: Platform.OS,
    })
    const url = toShareUrl(href)
    const logResult = (status: 'shared' | 'dismissed' | 'failed') => {
      ax.metric('share:nativeShare:result', {
        uri: postUri,
        authorDid: postAuthor.did,
        entryPoint: 'ShareMenu',
        status,
      })
    }
    // Must be called synchronously in the press handler, or browsers block it
    navigator.share({url}).then(
      () => logResult('shared'),
      (e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') {
          logResult('dismissed')
        } else {
          // e.g. the browser refused; copying the link still gets it shared
          logResult('failed')
          void shareUrl(url)
        }
      },
    )
    onShareProp()
  }

  const onShareATURI = () => {
    void simpleShareText(postUri)
  }

  const onShareAuthorDID = () => {
    void simpleShareText(postAuthor.did)
  }

  const copyLinkItem = (
    <Menu.Item
      testID="postDropdownShareBtn"
      label={l`Copy link to post`}
      onPress={onCopyLink}>
      <Menu.ItemText>
        <Trans>Copy link to post</Trans>
      </Menu.ItemText>
      <Menu.ItemIcon icon={ChainLinkIcon} position="right" />
    </Menu.Item>
  )

  const openInBlueskyItem = (
    <Menu.Item
      testID="postDropdownOpenInBskyBtn"
      label={l`Open in Bluesky`}
      onPress={() => {
        window.open(bskyUrl, '_blank', 'noopener')
        onShareProp()
      }}>
      <Menu.ItemText>
        <Trans>Open in Bluesky</Trans>
      </Menu.ItemText>
      <Menu.ItemIcon icon={BlueskyIcon} position="right" />
    </Menu.Item>
  )

  return (
    <>
      <Menu.Outer>
        {!hideInPWI && copyLinkItem}

        {!hideInPWI && tailors.openInBluesky && openInBlueskyItem}

        {hasSession && aa.state.access === aa.Access.Full && (
          <Menu.Item
            testID="postDropdownSendViaDMBtn"
            label={l`Send via chat`}
            onPress={() => {
              ax.metric('share:press:openDmSearch', {
                uri: postUri,
                authorDid: postAuthor.did,
              })
              sendViaChatControl.open()
            }}>
            <Menu.ItemText>
              <Trans>Send via chat</Trans>
            </Menu.ItemText>
            <Menu.ItemIcon icon={Send} position="right" />
          </Menu.Item>
        )}

        {devModeEnabled && (
          <Menu.Item
            testID="postDropdownPublicBookmarkBtn"
            label={l`Save publicly`}
            onPress={() => {
              void togglePublicBookmark()
            }}>
            <Menu.ItemText>
              <Trans>{isPubliclyBookmarked ? 'Saved' : 'Save'} Publicly</Trans>
            </Menu.ItemText>
            <Menu.ItemIcon
              icon={isPubliclyBookmarked ? BookmarkFilledIcon : BookmarkIcon}
              position="right"
            />
          </Menu.Item>
        )}

        {canEmbed && devModeEnabled && (
          <Menu.Item
            testID="postDropdownEmbedBtn"
            label={l`Embed post`}
            onPress={() => {
              ax.metric('share:press:embed', {uri: postUri})
              embedPostControl.open()
            }}>
            <Menu.ItemText>{l`Embed post`}</Menu.ItemText>
            <Menu.ItemIcon icon={CodeBracketsIcon} position="right" />
          </Menu.Item>
        )}

        {canShareVia && (
          <Menu.Item
            testID="postDropdownShareViaBtn"
            label={l`Share via…`}
            onPress={onShareVia}>
            <Menu.ItemText>
              <Trans>Share via…</Trans>
            </Menu.ItemText>
            <Menu.ItemIcon icon={ArrowOutOfBoxIcon} position="right" />
          </Menu.Item>
        )}

        {hideInPWI && (
          <>
            {hasSession && <Menu.Divider />}
            {copyLinkItem}
            {openInBlueskyItem}
            <Menu.LabelText style={{maxWidth: 220}}>
              <Trans>Note: This post is only visible to logged-in users.</Trans>
            </Menu.LabelText>
          </>
        )}

        {devModeEnabled && (
          <>
            <Menu.Divider />
            <Menu.Item
              testID="postAtUriShareBtn"
              label={l`Copy post at:// URI`}
              onPress={onShareATURI}>
              <Menu.ItemText>
                <Trans>Copy post at:// URI</Trans>
              </Menu.ItemText>
              <Menu.ItemIcon icon={ClipboardIcon} position="right" />
            </Menu.Item>
            <Menu.Item
              testID="postAuthorDIDShareBtn"
              label={l`Copy author DID`}
              onPress={onShareAuthorDID}>
              <Menu.ItemText>
                <Trans>Copy author DID</Trans>
              </Menu.ItemText>
              <Menu.ItemIcon icon={ClipboardIcon} position="right" />
            </Menu.Item>
          </>
        )}
      </Menu.Outer>
      {canEmbed && (
        <EmbedDialog
          control={embedPostControl}
          postCid={postCid}
          postUri={postUri}
          record={record}
          postAuthor={postAuthor}
          timestamp={timestamp}
        />
      )}
      <SendViaChatDialog
        control={sendViaChatControl}
        onSelectChat={onSelectChatToShareTo}
      />
    </>
  )
}
ShareMenuItems = memo(ShareMenuItems)
export {ShareMenuItems}
