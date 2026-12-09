import {useEffect, useEffectEvent} from 'react'
import {Referrer} from '@bsky.app/expo-bluesky-swiss-army'

import {useAnalytics} from '#/analytics'
import {IS_ANDROID} from '#/env'
import {getAppQrInstallType} from '#/features/appQrCard/urls'
import {device} from '#/storage'

/**
 * Logs the app QR install metric. Must render inside AnalyticsFeaturesContext.
 * The Play referrer is readable on every launch until the first sign-in, so
 * remember that the install was logged.
 */
export function InstallLogger() {
  const ax = useAnalytics()

  const logAppQrInstall = useEffectEvent((referrer: string) => {
    const context = getAppQrInstallType(referrer)
    if (!context || device.get(['appQrCardInstallLogged'])) return
    device.set(['appQrCardInstallLogged'], true)
    ax.metric('appQrCard:install', {context})
  })

  useEffect(() => {
    if (!IS_ANDROID || device.get(['appQrCardInstallLogged'])) return
    void (async () => {
      try {
        const res = await Referrer.getGooglePlayReferrerInfoAsync()
        if (res && res.installReferrer) {
          logAppQrInstall(res.installReferrer)
        }
      } catch {
        // No Play Store, or it failed to answer - nothing to log
      }
    })()
  }, [])

  return null
}
