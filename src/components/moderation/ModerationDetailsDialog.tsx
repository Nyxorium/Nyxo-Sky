import {useState} from 'react'
import {View} from 'react-native'
import {type ModerationCause} from '@bsky/sdk/moderation'
import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'
import {Trans} from '@lingui/react/macro'

import {useGetTimeAgo} from '#/lib/hooks/useTimeAgo'
import {useModerationCauseDescription} from '#/lib/moderation/useModerationCauseDescription'
import {makeProfileLink} from '#/lib/routes/links'
import {listUriToHref} from '#/lib/strings/url-helpers'
import {useSession} from '#/state/session'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useBreakpoints, useGutters, useTheme, web} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {Divider} from '#/components/Divider'
import {InlineLinkText} from '#/components/Link'
import {AppealForm} from '#/components/moderation/AppealForm'
import {type AppModerationCause} from '#/components/Pills'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'

export {useDialogControl as useModerationDetailsDialogControl} from '#/components/Dialog'

export interface ModerationDetailsDialogProps {
  control: Dialog.DialogOuterProps['control']
  modcause?: ModerationCause | AppModerationCause
  modcauses?: ModerationCause[]
}

export function ModerationDetailsDialog(props: ModerationDetailsDialogProps) {
  const isList = !!props.modcauses && props.modcauses.length > 1
  return (
    <Dialog.Outer
      control={props.control}
      nativeOptions={{preventExpansion: true}}>
      <Dialog.Handle />
      {isList ? (
        <ModerationLabelListInner
          causes={props.modcauses!}
          control={props.control}
        />
      ) : (
        <ModerationDetailsDialogInner {...props} />
      )}
    </Dialog.Outer>
  )
}

function ModerationDetailsDialogInner({
  modcause,
  control,
}: ModerationDetailsDialogProps & {
  control: Dialog.DialogOuterProps['control']
}) {
  const t = useTheme()
  const xGutters = useGutters([0, 'base'])
  const {_} = useLingui()
  const desc = useModerationCauseDescription(modcause)
  const {currentAccount} = useSession()
  const timeDiff = useGetTimeAgo({future: true})
  const [isAppealing, setIsAppealing] = useState(false)
  const {gtPhone} = useBreakpoints()

  /*
   * Appeal eligibility: only for label causes on content belonging to the
   * current user, where the label was not self-applied.
   */
  const canAppeal =
    modcause?.type === 'label' &&
    !!currentAccount &&
    modcause.label.src !== currentAccount.did &&
    (modcause.label.uri === currentAccount.did ||
      modcause.label.uri.startsWith(`at://${currentAccount.did}/`))

  let name
  let description
  if (!modcause) {
    name = _(msg`Content Warning`)
    description = _(
      msg`Moderator has chosen to set a general warning on the content.`,
    )
  } else if (modcause.type === 'blocking') {
    if (modcause.source.type === 'list') {
      const list = modcause.source.list
      name = _(msg`User Blocked by List`)
      description = (
        <Trans>
          This user is included in the{' '}
          <InlineLinkText
            label={list.name}
            to={listUriToHref(list.uri)}
            style={[a.text_sm]}>
            {list.name}
          </InlineLinkText>{' '}
          list which you have blocked.
        </Trans>
      )
    } else {
      name = _(msg`User Blocked`)
      description = _(
        msg`You have blocked this user. You cannot view their content.`,
      )
    }
  } else if (modcause.type === 'blocked-by') {
    name = _(msg`User Blocks You`)
    description = _(
      msg`This user has blocked you. You cannot view their content.`,
    )
  } else if (modcause.type === 'block-other') {
    name = _(msg`Content Not Available`)
    description = _(
      msg`This content is not available because one of the users involved has blocked the other.`,
    )
  } else if (modcause.type === 'muted') {
    if (modcause.source.type === 'list') {
      const list = modcause.source.list
      name = _(msg`Account Muted by List`)
      description = (
        <Trans>
          This user is included in the{' '}
          <InlineLinkText
            label={list.name}
            to={listUriToHref(list.uri)}
            style={[a.text_sm]}>
            {list.name}
          </InlineLinkText>{' '}
          list which you have muted.
        </Trans>
      )
    } else {
      name = _(msg`Account Muted`)
      description = _(msg`You have muted this account.`)
    }
  } else if (modcause.type === 'mute-word') {
    name = _(msg`Post Hidden by Muted Word`)
    description = _(msg`You've chosen to hide a word or tag within this post.`)
  } else if (modcause.type === 'hidden') {
    name = _(msg`Post Hidden by You`)
    description = _(msg`You have hidden this post.`)
  } else if (modcause.type === 'reply-hidden') {
    const isYou = currentAccount?.did === modcause.source.did
    name = isYou
      ? _(msg`Reply Hidden by You`)
      : _(msg`Reply Hidden by Thread Author`)
    description = isYou
      ? _(msg`You hid this reply.`)
      : _(msg`The author of this thread has hidden this reply.`)
  } else if (modcause.type === 'label') {
    name = desc.name
    description = (
      <Text emoji style={[t.atoms.text, a.text_md, a.leading_snug]}>
        {desc.description}
      </Text>
    )
  } else {
    // should never happen
    name = ''
    description = ''
  }

  const sourceName =
    desc.source || desc.sourceDisplayName || _(msg`an unknown labeler`)

  if (isAppealing && modcause?.type === 'label') {
    return (
      <Dialog.ScrollableInner
        label={_(msg`Appeal label`)}
        style={web({
          maxWidth: 460,
        })}>
        <AppealForm
          label={modcause.label}
          control={control}
          onPressBack={() => setIsAppealing(false)}
        />
        <Dialog.Close />
      </Dialog.ScrollableInner>
    )
  }

  return (
    <Dialog.ScrollableInner
      label={_(msg`Moderation details`)}
      contentContainerStyle={{
        paddingLeft: 0,
        paddingRight: 0,
        paddingBottom: 0,
      }}
      style={web({
        maxWidth: 460,
      })}>
      <View style={[xGutters, a.pb_lg]}>
        <Text emoji style={[t.atoms.text, a.text_2xl, a.font_bold, a.mb_sm]}>
          {name}
        </Text>
        <Text style={[t.atoms.text, a.text_sm, a.leading_snug]}>
          {description}
        </Text>

        {canAppeal && (
          <View
            style={[
              a.flex_row,
              a.flex_wrap,
              a.gap_sm,
              a.pt_md,
              a.pb_xs,
              a.mt_md,
              a.border_t,
              t.atoms.border_contrast_low,
            ]}>
            <Text
              style={[
                a.text_sm,
                t.atoms.text_contrast_medium,
                gtPhone ? a.flex_1 : a.w_full,
              ]}>
              <Trans>
                You may appeal these labels if you feel they were placed in
                error.
              </Trans>
            </Text>
            <Button
              variant="solid"
              color="primary_subtle"
              size="small"
              label={_(msg`Appeal this label`)}
              style={[gtPhone ? undefined : a.w_full]}
              onPress={() => setIsAppealing(true)}>
              <ButtonText>
                <Trans>Appeal</Trans>
              </ButtonText>
            </Button>
          </View>
        )}

        {desc.isSubjectAccount && (
          <Admonition type="info" style={[a.mt_md]}>
            <Trans>
              This label was applied to the entire user account and will appear
              on all posts.
            </Trans>
          </Admonition>
        )}
      </View>

      {modcause?.type === 'label' && (
        <View
          style={[
            xGutters,
            a.py_md,
            a.border_t,
            !IS_NATIVE && t.atoms.bg_contrast_25,
            t.atoms.border_contrast_low,
            {
              borderBottomLeftRadius: a.rounded_md.borderRadius,
              borderBottomRightRadius: a.rounded_md.borderRadius,
            },
          ]}>
          {modcause.source.type === 'user' ? (
            <Text style={[t.atoms.text, a.text_md, a.leading_snug]}>
              <Trans>This label was applied by the author.</Trans>
            </Text>
          ) : (
            <>
              <View
                style={[
                  a.flex_row,
                  a.justify_between,
                  a.gap_xl,
                  {paddingBottom: 1},
                ]}>
                <Text
                  style={[
                    a.flex_1,
                    a.leading_snug,
                    t.atoms.text_contrast_medium,
                  ]}
                  numberOfLines={1}>
                  <Trans>
                    Source:{' '}
                    <InlineLinkText
                      label={sourceName}
                      to={makeProfileLink({
                        did: modcause.label.src,
                        handle: '',
                      })}
                      onPress={() => control.close()}>
                      {sourceName}
                    </InlineLinkText>
                  </Trans>
                </Text>
                {modcause.label.exp && (
                  <View>
                    <Text
                      style={[
                        a.leading_snug,
                        a.text_sm,
                        a.italic,
                        t.atoms.text_contrast_medium,
                      ]}>
                      <Trans>
                        Expires in {timeDiff(Date.now(), modcause.label.exp)}
                      </Trans>
                    </Text>
                  </View>
                )}
              </View>
            </>
          )}
        </View>
      )}

      {IS_NATIVE && <View style={{height: 40}} />}

      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}

type LabelCause = Extract<ModerationCause, {type: 'label'}>

function ModerationLabelListInner({
  causes,
  control,
}: {
  causes: ModerationCause[]
  control: Dialog.DialogOuterProps['control']
}) {
  const t = useTheme()
  const {_} = useLingui()

  const labelCauses = causes.filter((c): c is LabelCause => c.type === 'label')
  const singleSource =
    labelCauses.length > 1 &&
    labelCauses.every(c => c.label.src === labelCauses[0].label.src)

  if (singleSource) {
    return <SingleSourceLabelList causes={labelCauses} control={control} />
  }

  return (
    <Dialog.ScrollableInner
      label={_(msg`Labels applied to this content`)}
      style={web({maxWidth: 460})}>
      <View style={[a.gap_md]}>
        <Text style={[t.atoms.text, a.text_2xl, a.font_bold]}>
          <Trans>Labels applied to this content</Trans>
        </Text>
        {labelCauses.map(c => (
          <LabelCard
            key={`${c.label.src}:${c.label.val}:${c.label.uri}`}
            cause={c}
            control={control}
          />
        ))}
      </View>
      {IS_NATIVE && <View style={{height: 40}} />}
      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}

function LabelCard({
  cause,
  control,
}: {
  cause: LabelCause
  control: Dialog.DialogOuterProps['control']
}) {
  const t = useTheme()
  const {_} = useLingui()
  const desc = useModerationCauseDescription(cause)
  const timeDiff = useGetTimeAgo({future: true})

  const sourceName =
    desc.source || desc.sourceDisplayName || _(msg`an unknown labeler`)

  return (
    <View
      style={[
        a.border,
        a.rounded_md,
        a.overflow_hidden,
        t.atoms.border_contrast_low,
      ]}>
      <View style={[a.p_md, a.gap_xs]}>
        <View style={[a.flex_row, a.align_center, a.gap_sm, a.flex_wrap]}>
          <Text emoji style={[t.atoms.text, a.text_md, a.font_bold]}>
            {desc.name}
          </Text>
          {desc.isSubjectAccount && (
            <Text style={[t.atoms.text_contrast_medium, a.text_sm]}>
              <Trans>(Account)</Trans>
            </Text>
          )}
        </View>
        <Text
          emoji
          style={[t.atoms.text_contrast_medium, a.text_sm, a.leading_snug]}>
          {desc.description}
        </Text>
      </View>
      <View
        style={[
          a.px_md,
          a.py_sm,
          a.border_t,
          t.atoms.border_contrast_low,
          !IS_NATIVE && t.atoms.bg_contrast_25,
        ]}>
        {cause.source.type === 'user' ? (
          <Text style={[t.atoms.text_contrast_medium, a.text_sm]}>
            <Trans>This label was applied by the author.</Trans>
          </Text>
        ) : (
          <View style={[a.flex_row, a.justify_between, a.gap_xl]}>
            <Text
              style={[a.flex_1, a.text_sm, t.atoms.text_contrast_medium]}
              numberOfLines={1}>
              <Trans>
                Source:{' '}
                <InlineLinkText
                  label={sourceName}
                  to={makeProfileLink({did: cause.label.src, handle: ''})}
                  onPress={() => control.close()}>
                  {sourceName}
                </InlineLinkText>
              </Trans>
            </Text>
            {cause.label.exp && (
              <Text style={[a.text_sm, a.italic, t.atoms.text_contrast_medium]}>
                <Trans>
                  Expires in {timeDiff(Date.now(), cause.label.exp)}
                </Trans>
              </Text>
            )}
          </View>
        )}
      </View>
    </View>
  )
}

function SingleSourceLabelList({
  causes,
  control,
}: {
  causes: LabelCause[]
  control: Dialog.DialogOuterProps['control']
}) {
  const {_} = useLingui()
  const {currentAccount} = useSession()
  const [appealingLabel, setAppealingLabel] = useState<
    LabelCause['label'] | undefined
  >(undefined)

  if (appealingLabel) {
    return (
      <Dialog.ScrollableInner
        label={_(msg`Appeal label`)}
        style={web({maxWidth: 460})}>
        <AppealForm
          label={appealingLabel}
          control={control}
          onPressBack={() => setAppealingLabel(undefined)}
        />
        <Dialog.Close />
      </Dialog.ScrollableInner>
    )
  }

  return (
    <Dialog.ScrollableInner
      label={_(msg`Labels applied to this content`)}
      style={web({maxWidth: 460})}>
      <View>
        <SourceHeader cause={causes[0]} control={control} />
        <View style={[a.pt_sm]}>
          {causes.map((c, i) => (
            <View key={`${c.label.val}:${c.label.uri}`}>
              {i > 0 && <Divider />}
              <GroupedLabelRow
                cause={c}
                onPressAppeal={
                  canAppealLabel(c, currentAccount)
                    ? () => setAppealingLabel(c.label)
                    : undefined
                }
              />
            </View>
          ))}
        </View>
      </View>
      {IS_NATIVE && <View style={{height: 40}} />}
      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}

function canAppealLabel(
  modcause: LabelCause,
  currentAccount: {did: string} | undefined,
) {
  return (
    !!currentAccount &&
    modcause.label.src !== currentAccount.did &&
    (modcause.label.uri === currentAccount.did ||
      modcause.label.uri.startsWith(`at://${currentAccount.did}/`))
  )
}

function SourceHeader({
  cause,
  control,
}: {
  cause: LabelCause
  control: Dialog.DialogOuterProps['control']
}) {
  const t = useTheme()
  const {_} = useLingui()
  const desc = useModerationCauseDescription(cause)

  if (cause.source.type === 'user') {
    return (
      <Text style={[t.atoms.text, a.text_xl, a.font_bold]}>
        <Trans>Applied by the author</Trans>
      </Text>
    )
  }

  const name =
    desc.sourceDisplayName || desc.source || _(msg`an unknown labeler`)

  return (
    <View style={[a.flex_row, a.align_center, a.gap_md, a.pr_3xl]}>
      <UserAvatar avatar={desc.sourceAvi} type="labeler" size={40} />
      <View style={[a.flex_1]}>
        <Text
          emoji
          numberOfLines={1}
          style={[t.atoms.text, a.text_lg, a.font_bold, a.leading_tight]}>
          {name}
        </Text>
        {desc.sourceDisplayName && desc.source ? (
          <InlineLinkText
            label={desc.source}
            to={makeProfileLink({did: cause.label.src, handle: ''})}
            onPress={() => control.close()}
            numberOfLines={1}
            style={[a.text_sm]}>
            {desc.source}
          </InlineLinkText>
        ) : null}
      </View>
    </View>
  )
}

function GroupedLabelRow({
  cause,
  onPressAppeal,
}: {
  cause: LabelCause
  onPressAppeal?: () => void
}) {
  const t = useTheme()
  const {_} = useLingui()
  const desc = useModerationCauseDescription(cause)

  return (
    <View style={[a.py_md, a.flex_row, a.align_center, a.gap_md]}>
      <View style={[a.flex_1, a.gap_xs]}>
        <Text style={[t.atoms.text, a.text_md, a.font_bold]}>{desc.name}</Text>
        {desc.description ? (
          <Text
            style={[t.atoms.text_contrast_medium, a.text_sm, a.leading_snug]}>
            {desc.description}
          </Text>
        ) : null}
      </View>
      {onPressAppeal && (
        <Button
          color="primary_subtle"
          size="small"
          label={_(msg`Appeal this label`)}
          onPress={onPressAppeal}>
          <ButtonText>
            <Trans>Appeal</Trans>
          </ButtonText>
        </Button>
      )}
    </View>
  )
}
