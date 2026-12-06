import {useEffect, useRef, useState} from 'react'
import {Image, Pressable, View} from 'react-native'
import {KeyboardController} from 'react-native-keyboard-controller'
import {Trans, useLingui} from '@lingui/react/macro'

import {getLinkMeta} from '#/lib/link-meta/link-meta'
import {atoms as a, tokens, useTheme, web} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as TextField from '#/components/forms/TextField'
import {ChainLink_Stroke2_Corner0_Rounded as ChainLinkIcon} from '#/components/icons/ChainLink'
import {
  ChevronBottom_Stroke2_Corner0_Rounded as ChevronBottomIcon,
  ChevronRight_Stroke2_Corner0_Rounded as ChevronRightIcon,
} from '#/components/icons/Chevron'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/TimesLarge'
import {createStaticClick, InlineLinkText} from '#/components/Link'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {IS_LIQUID_GLASS} from '#/env'
import {useSupportPalette} from '../palette'
import {
  formatLinkUrl,
  getLinkHost,
  normalizeProfileLinkUrl,
  validateLinkInput,
} from '../providers'
import {checkSafelink} from '../safelink'
import {usePickLinkIcon, useUploadLinkIcon} from '../state'
import {MAX_TITLE_LENGTH, type ProfileLink} from '../types'
import {ProviderLogo} from './ProviderLogo'
import {SupportedSitesDialog} from './SupportedSitesDialog'

/** The counter stays out of the way until the title is getting long. */
const SHOW_COUNTER_FROM = 20

const LABEL_OPTIONS = [
  {val: 'sexual', name: 'Suggestive'},
  {val: 'nudity', name: 'Nudity'},
  {val: 'porn', name: 'Porn'},
  {val: 'graphic-media', name: 'Graphic media'},
] as const

function sameLabels(a: string[] = [], b: string[] = []) {
  return a.length === b.length && a.every(v => b.includes(v))
}

/**
 * Where the icon comes from on save:
 * - default: keep the saved icon, or fetch the site's for a new destination
 * - site: fetch the site's icon again, replacing whatever is there
 * - custom: use the image the person picked
 */
type IconChoice = 'default' | 'site' | 'custom'

type PickedIcon = NonNullable<
  Awaited<ReturnType<ReturnType<typeof usePickLinkIcon>>>
>

function LabelChip({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string
  selected: boolean
  onPress: () => void
  testID: string
}) {
  return (
    <Button
      testID={testID}
      label={label}
      size="small"
      color={selected ? 'primary' : 'secondary'}
      onPress={onPress}>
      <ButtonText>{label}</ButtonText>
    </Button>
  )
}

function IconPreview({uri}: {uri?: string}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.align_center,
        a.justify_center,
        a.overflow_hidden,
        a.rounded_sm,
        t.atoms.bg_contrast_25,
        {width: 40, height: 40},
      ]}>
      {uri ? (
        <Image
          source={{uri}}
          style={{width: 40, height: 40}}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <ChainLinkIcon size="md" style={t.atoms.text_contrast_medium} />
      )}
    </View>
  )
}

/**
 * Turns a page title into something pill-sized: the part before a separator
 * like " | " or " - " (sites append a tagline or their name), cut back to the
 * last whole word that fits.
 */
function suggestTitle(pageTitle: string | undefined): string {
  const first =
    (pageTitle ?? '').split(/\s+[|\-\u2013\u2014\u00b7]\s+|:\s+/)[0] ?? ''
  const trimmed = first.trim()
  if (trimmed.length <= MAX_TITLE_LENGTH) return trimmed
  const cut = trimmed.slice(0, MAX_TITLE_LENGTH)
  const lastSpace = cut.lastIndexOf(' ')
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim()
}

/**
 * Adds, edits or removes a profile link. Pass the link being edited, or null
 * to add a new one. The caller decides what saving means.
 */
export function LinkFormDialog({
  control,
  link,
  existingUrls,
  onSave,
  onRemove,
}: {
  control: Dialog.DialogControlProps
  link: ProfileLink | null
  /** Other links on the profile, to catch duplicates. */
  existingUrls: string[]
  /** Runs after the sheet closes. */
  onSave: (link: ProfileLink) => void
  /** Runs after the sheet closes. */
  onRemove?: () => void
}) {
  return (
    <Dialog.Outer
      control={control}
      webOptions={{alignCenter: true}}
      /*
       * The link field autofocuses, and a sheet that can grow to full height
       * jumps to it when the keyboard opens, scrolling the title out of view.
       * Keeping the sheet at content height lifts it above the keyboard.
       */
      nativeOptions={{preventExpansion: true}}>
      <Dialog.Handle />
      <LinkFormInner
        link={link}
        existingUrls={existingUrls}
        onSave={onSave}
        onRemove={onRemove}
      />
    </Dialog.Outer>
  )
}

function LinkFormInner({
  link,
  existingUrls,
  onSave,
  onRemove,
}: {
  link: ProfileLink | null
  existingUrls: string[]
  onSave: (link: ProfileLink) => void
  onRemove?: () => void
}) {
  const control = Dialog.useDialogContext()
  const {t: l} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const palette = useSupportPalette()
  const uploadLinkIcon = useUploadLinkIcon()
  const pickLinkIcon = usePickLinkIcon()
  const supportedSitesControl = Dialog.useDialogControl()

  const isEditing = !!link
  const startingInput = link ? formatLinkUrl(link.url) : ''
  const [input, setInput] = useState(startingInput)
  const [touched, setTouched] = useState(false)
  const [title, setTitle] = useState(link?.title ?? '')
  const [labels, setLabels] = useState<string[]>(link?.labels ?? [])
  const toggleLabel = (val: string) =>
    setLabels(prev =>
      prev.includes(val) ? prev.filter(v => v !== val) : [...prev, val],
    )

  const [iconChoice, setIconChoice] = useState<IconChoice>('default')
  const [customIcon, setCustomIcon] = useState<PickedIcon | undefined>()
  const [pickingIcon, setPickingIcon] = useState(false)
  const [iconError, setIconError] = useState(false)
  /* Labels and icon are rarely needed so they sit behind a sub-menu */
  const [optionsOpen, setOptionsOpen] = useState(false)

  const choosePicture = async () => {
    setIconError(false)
    setPickingIcon(true)
    try {
      const picked = await pickLinkIcon()
      if (picked) {
        setCustomIcon(picked)
        setIconChoice('custom')
      }
    } catch {
      setIconError(true)
    } finally {
      setPickingIcon(false)
    }
  }
  const useSiteIcon = () => {
    setIconError(false)
    setCustomIcon(undefined)
    setIconChoice(isEditing ? 'site' : 'default')
  }

  /*
   * Before saving a new destination we ask the link preview service whether
   * the page exists, and fetch the site's icon. Some sites block scrapers, so
   * a failed check is a warning: pressing Save again saves anyway.
   */
  const [reachability, setReachability] = useState<
    'unchecked' | 'checking' | 'reachable' | 'unreachable'
  >('unchecked')
  /*
   * "ko-fi" is invalid until the ".com" lands, so errors only show once Save
   * is pressed, not on every keystroke. An http link is the exception: it
   * shows right away, since typing more can't fix it.
   */
  const [error, setError] = useState<
    'invalid' | 'blocked' | 'shortener' | 'duplicate' | undefined
  >()

  const validation = validateLinkInput(input)
  const provider = validation.provider
  // untouched input keeps the saved link exactly as it was
  const targetUrl =
    link && input.trim() === startingInput ? link.url : validation.url

  /*
   * Suggest a title from the page once the link parses. Only a blank title,
   * or one we filled in earlier, is replaced; anything typed stays. Support
   * links skip this, so they read "Support on <provider>".
   */
  const autoTitle = useRef('')
  useEffect(() => {
    if (
      !targetUrl ||
      provider ||
      validation.isShortener ||
      validation.isInsecure
    ) {
      return
    }
    let cancelled = false
    void getLinkMeta(targetUrl, 8e3).then(meta => {
      if (cancelled || meta.error) return
      setReachability('reachable')
      // a standard.site record's title, like a blog's name, beats the HTML one
      const suggestion = suggestTitle(meta.view?.external?.title || meta.title)
      if (!suggestion) return
      const previousAuto = autoTitle.current
      autoTitle.current = suggestion
      setTitle(prev =>
        prev.trim() && prev !== previousAuto ? prev : suggestion,
      )
    })
    return () => {
      cancelled = true
    }
  }, [targetUrl, provider, validation.isShortener, validation.isInsecure])

  // support links use bundled logos, so an icon choice can't apply to them
  const usesCustomIcon = iconChoice === 'custom' && !!customIcon && !provider
  const iconChanged = !provider && iconChoice !== 'default'

  const nextTitle = title.trim() || undefined
  const isUnchanged =
    isEditing &&
    targetUrl === link.url &&
    nextTitle === link.title &&
    sameLabels(labels, link.labels) &&
    !iconChanged
  const canSave =
    !validation.isEmpty &&
    !validation.isInsecure &&
    !isUnchanged &&
    reachability !== 'checking' &&
    !pickingIcon

  const save = async () => {
    if (!canSave) return
    if (!targetUrl) {
      setError('invalid')
      return
    }
    if (validation.isShortener) {
      setError('shortener')
      ax.metric('profile:links:rejected', {
        reason: 'shortener',
        domain: getLinkHost(targetUrl),
      })
      return
    }
    const normalized = normalizeProfileLinkUrl(targetUrl)
    const isDuplicate = existingUrls.some(
      url => normalizeProfileLinkUrl(url) === normalized,
    )
    if (isDuplicate) {
      setError('duplicate')
      return
    }
    const isNewDestination = targetUrl !== link?.url
    // a saved link has proven itself; only check new destinations
    const needsCheck = isNewDestination && reachability === 'unchecked'
    /*
     * The site's icon is fetched for a new destination, when asked for, or
     * when the link has none yet. An edit that leaves the destination alone
     * keeps its icon, so a picked image isn't swapped for the favicon the
     * next time the link is edited. If a fetch fails, the icon stays as it
     * was. Support links use bundled logos instead.
     */
    const needsIcon =
      !provider &&
      !usesCustomIcon &&
      (isNewDestination || iconChoice === 'site' || !link?.icon)
    let icon = isNewDestination ? undefined : link?.icon
    let iconUrl = isNewDestination ? undefined : link?.iconUrl
    if (usesCustomIcon && customIcon) {
      icon = customIcon.icon
      iconUrl = customIcon.previewUrl
    }
    if (needsCheck || needsIcon || isNewDestination) {
      setReachability('checking')
      const [meta, uploadedIcon, safelinkAction] = await Promise.all([
        needsCheck ? getLinkMeta(targetUrl, 8e3) : undefined,
        needsIcon ? uploadLinkIcon(targetUrl) : undefined,
        // unlike reachability, "save anyway" can't skip this
        isNewDestination ? checkSafelink(targetUrl) : undefined,
      ])
      if (safelinkAction === 'block') {
        setReachability('unchecked')
        setError('blocked')
        ax.metric('profile:links:rejected', {reason: 'safelink'})
        return
      }
      if (meta?.error) {
        setReachability('unreachable')
        return
      }
      if (uploadedIcon) {
        icon = uploadedIcon.icon
        iconUrl = uploadedIcon.previewUrl
      }
    }
    const saved: ProfileLink = {url: targetUrl}
    if (nextTitle) saved.title = nextTitle
    if (labels.length) saved.labels = labels
    if (icon) saved.icon = icon
    if (iconUrl) saved.iconUrl = iconUrl
    // an edit rewrites the same record, so a report on it still points here
    if (link?.uri) saved.uri = link.uri
    control.close(() => onSave(saved))
  }

  const shownError = validation.isInsecure ? 'insecure' : error
  const errorText =
    shownError === 'invalid'
      ? l`That doesn’t look like a link. Try something like yoursite.com.`
      : shownError === 'blocked'
        ? l`This link can’t be added. It goes to a site that’s blocked on Bluesky.`
        : shownError === 'shortener'
          ? l`Short links can’t be added. Use the full link instead.`
          : shownError === 'insecure'
            ? l`Only secure links can be added. Use a link that starts with https://.`
            : shownError === 'duplicate'
              ? l`You’ve already added this link.`
              : reachability === 'unreachable'
                ? l`We couldn’t reach this link. Check it, or save anyway.`
                : undefined

  // the close button sits as far from the top as the content is from the sides
  const closeInset = IS_LIQUID_GLASS ? tokens.space._2xl : tokens.space.xl

  const previewUri = usesCustomIcon
    ? customIcon?.previewUrl
    : iconChoice === 'site'
      ? undefined
      : link?.iconUrl

  const openSupportedSites = async () => {
    await KeyboardController.dismiss()
    supportedSitesControl.open()
  }

  return (
    <Dialog.ScrollableInner
      style={web({maxWidth: 480})}
      label={isEditing ? l`Edit link` : l`Add a link`}>
      <Button
        label={l`Cancel`}
        size="small"
        shape="round"
        color="secondary"
        onPress={() => control.close()}
        style={[a.absolute, a.z_10, {top: closeInset, right: closeInset}]}>
        <ButtonIcon icon={XIcon} />
      </Button>
      <View style={[a.gap_2xl, a.mt_sm]}>
        <View style={[a.gap_sm]}>
          <Text
            style={[
              a.text_2xl,
              a.font_bold,
              a.leading_tight,
              // clear of the close button
              {paddingRight: 48},
            ]}>
            {isEditing ? <Trans>Edit link</Trans> : <Trans>Add a link</Trans>}
          </Text>
          <Text style={[a.text_md, a.leading_snug, t.atoms.text_contrast_high]}>
            <Trans>
              Links show as buttons under your bio. Links to support sites like
              Ko-fi or Patreon show as a green button.{' '}
              <InlineLinkText
                label={l`View all support sites`}
                style={[a.text_md, a.leading_snug]}
                {...createStaticClick(() => void openSupportedSites())}>
                View all support sites
              </InlineLinkText>
            </Trans>
          </Text>
        </View>

        <View style={[a.gap_lg]}>
          <View>
            <TextField.LabelText>
              <Trans>Link</Trans>
            </TextField.LabelText>
            <TextField.Root isInvalid={!!errorText}>
              <TextField.Icon icon={ChainLinkIcon} />
              <Dialog.Input
                testID="profileLinkUrlInput"
                label={l`Link`}
                placeholder="yoursite.com"
                value={input}
                onChangeText={value => {
                  setInput(value)
                  setTouched(true)
                  setReachability('unchecked')
                  setError(undefined)
                }}
                autoFocus
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="url"
                keyboardType="url"
                returnKeyType="done"
                onSubmitEditing={() => void save()}
              />
            </TextField.Root>
            {errorText ? (
              <Text
                style={[a.mt_xs, a.text_sm, {color: t.palette.negative_500}]}>
                {errorText}
              </Text>
            ) : touched && provider ? (
              <View style={[a.flex_row, a.align_start, a.gap_xs, a.mt_xs]}>
                <ProviderLogo
                  provider={provider}
                  size="xs"
                  // sits on the first line of text when the note wraps
                  style={{color: palette.tintText, marginTop: 2}}
                />
                <Text
                  style={[
                    a.flex_1,
                    a.text_sm,
                    a.leading_snug,
                    {color: palette.tintText},
                  ]}>
                  <Trans>
                    {provider.name} is a recognized support link. It gets the
                    green support button.
                  </Trans>
                </Text>
              </View>
            ) : null}
          </View>

          <View>
            <TextField.LabelText>
              <Trans>Title (optional)</Trans>
            </TextField.LabelText>
            <TextField.Root>
              <Dialog.Input
                testID="profileLinkTitleInput"
                label={l`Title`}
                placeholder={
                  provider ? l`Support on ${provider.name}` : l`e.g. Portfolio`
                }
                value={title}
                onChangeText={setTitle}
                maxLength={MAX_TITLE_LENGTH}
                autoCapitalize="words"
                returnKeyType="done"
                onSubmitEditing={() => void save()}
              />
              {title.length >= SHOW_COUNTER_FROM ? (
                <TextField.SuffixText
                  label={l`${title.length} out of ${MAX_TITLE_LENGTH} characters`}
                  style={[
                    a.text_sm,
                    t.atoms.text_contrast_low,
                    {paddingRight: 0},
                  ]}>
                  {title.length}/{MAX_TITLE_LENGTH}
                </TextField.SuffixText>
              ) : null}
            </TextField.Root>
          </View>

          <View style={[a.gap_sm]}>
            <Pressable
              testID="profileLinkMoreOptionsBtn"
              accessibilityRole="button"
              accessibilityLabel={l`Additional options`}
              accessibilityHint={l`${optionsOpen ? 'Collapse' : 'Expand'} additional options`}
              onPress={() => setOptionsOpen(open => !open)}
              style={[a.flex_row, a.align_center, a.gap_xs, a.self_start]}>
              <Text
                style={[
                  a.text_sm,
                  a.font_semi_bold,
                  t.atoms.text_contrast_medium,
                ]}>
                <Trans>Additional options</Trans>
              </Text>
              {optionsOpen ? (
                <ChevronBottomIcon
                  size="1xs"
                  style={[t.atoms.text_contrast_medium]}
                />
              ) : (
                <ChevronRightIcon
                  size="1xs"
                  style={[t.atoms.text_contrast_medium]}
                />
              )}
            </Pressable>

            {optionsOpen ? (
              <View style={[a.gap_lg, a.mt_sm]}>
                {provider ? null : (
                  <View>
                    <TextField.LabelText>
                      <Trans>Icon</Trans>
                    </TextField.LabelText>
                    <View style={[a.flex_row, a.align_center, a.gap_md]}>
                      <IconPreview uri={previewUri} />
                      <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
                        <Button
                          testID="profileLinkChooseIconBtn"
                          label={l`Choose image`}
                          size="small"
                          color="secondary"
                          disabled={pickingIcon}
                          onPress={() => void choosePicture()}>
                          <ButtonText>
                            <Trans>Choose image</Trans>
                          </ButtonText>
                          {pickingIcon && <ButtonIcon icon={Loader} />}
                        </Button>
                        {iconChoice === 'custom' || isEditing ? (
                          <Button
                            testID="profileLinkSiteIconBtn"
                            label={l`Use site icon`}
                            size="small"
                            color="secondary"
                            disabled={iconChoice === 'site'}
                            onPress={useSiteIcon}>
                            <ButtonText>
                              <Trans>Use site icon</Trans>
                            </ButtonText>
                          </Button>
                        ) : null}
                      </View>
                    </View>
                    {iconError ? (
                      <Text
                        style={[
                          a.mt_xs,
                          a.text_sm,
                          {color: t.palette.negative_500},
                        ]}>
                        <Trans>
                          We couldn’t use that image. Try a different one.
                        </Trans>
                      </Text>
                    ) : null}
                  </View>
                )}

                <View>
                  <TextField.LabelText>
                    <Trans>Content labels</Trans>
                  </TextField.LabelText>
                  <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
                    {LABEL_OPTIONS.map(o => (
                      <LabelChip
                        key={o.val}
                        testID={`profileLinkLabel_${o.val}`}
                        label={o.name}
                        selected={labels.includes(o.val)}
                        onPress={() => toggleLabel(o.val)}
                      />
                    ))}
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        </View>

        <View style={[a.gap_sm]}>
          <Button
            testID="profileLinkSaveBtn"
            label={
              reachability === 'unreachable'
                ? l`Save anyway`
                : isEditing
                  ? l`Save changes`
                  : l`Add link`
            }
            onPress={() => void save()}
            disabled={!canSave}
            size="large"
            color="primary"
            style={[
              provider && {backgroundColor: palette.bg},
              !canSave && {opacity: 0.5},
            ]}
            hoverStyle={
              provider ? {backgroundColor: palette.bgHover} : undefined
            }>
            <ButtonText>
              {reachability === 'unreachable' ? (
                <Trans>Save anyway</Trans>
              ) : isEditing ? (
                <Trans>Save changes</Trans>
              ) : (
                <Trans>Add link</Trans>
              )}
            </ButtonText>
            {reachability === 'checking' && <ButtonIcon icon={Loader} />}
          </Button>
          {onRemove ? (
            <Button
              testID="profileLinkRemoveBtn"
              label={l`Remove link`}
              onPress={() => control.close(onRemove)}
              size="large"
              color="negative_subtle">
              <ButtonText>
                <Trans>Remove link</Trans>
              </ButtonText>
            </Button>
          ) : null}
        </View>
      </View>
      <SupportedSitesDialog control={supportedSitesControl} />
    </Dialog.ScrollableInner>
  )
}
