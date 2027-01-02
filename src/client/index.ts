/**
 * dsh-notifications — Browser half.
 * Binds the plugin's settings namespace, runs the notification engine at
 * plugin level (sounds fire even while the settings UI is closed), attaches
 * optional DSH sources when the profile provides them, registers the card
 * dictionaries and stylesheet, and contributes the notifications card to the
 * sidebar Plugins page on the bundle's own configuration page.
 */
// Type-only: pulls the settings domain's ctx.configForms Context merge.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
// Type-only: pulls the locale package's ctx.locale Context merge.
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the Plugins page slot contract (plugins.bundle.config).
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
// Type-only: pulls the Session UI status sources (ctx.uiSession) and the
// optional sessionStatus sub-service declaration.
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
// Type-only: pulls the optional background-job service (ctx.jobs).
import type {} from '@deepseek-ai/dsh-api-job-controller/client'
// Type-only: pulls the slot registry service (ctx.slots).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { NotificationSettings } from '../settings-types'
import { NotificationsController } from './controller'
import { disposeAudio, installAudioUnlock } from './audio'
import { createDesktopReporter } from './desktop'
import { EN_DICT, ES, RU, ZH } from './locales'
import { NOTIFICATIONS_CSS } from './styles'
import { NotificationsTabController } from './tab-controller'
import { NotificationsCard } from './NotificationsCard'

/** The settings namespace (the cordis entry id of the Host row). */
const NS = 'notifications'
/** Locale namespace for the card copy (dot form, per locale convention). */
const LOCALE_NS = 'dsh.notifications' as const
/** The bundle's package name: stylesheet tag owner and plugins.bundle.config key. */
const PACKAGE_ID = 'dsh-sound-notifications'

/**
 * Required services (cordis fiber inject). Only services that every Web
 * profile carrying a configuration form has are required; the status table
 * (`uiSession:sessionStatus`) and the job service (`jobs`) are attached
 * optionally below so the plugin still loads — and still plays pending and
 * completion sounds — when a deployment omits one of them.
 */
export const inject = ['slots', 'locale', 'sessions', 'configForms', 'uiSession']

/**
 * Mount the notification engine and the settings tab.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  const scope = ctx.configForms.get<NotificationSettings>(NS)

  // Native Windows tray/toast reporter. It is a silent no-op without a browser
  // origin (tests/SSR) or when the Host has no Windows bridge.
  const reporter = createDesktopReporter(() => ctx.locale.getSnapshot().active)

  // Continuous observation even while settings are closed (not part of the component).
  const controller = new NotificationsController(
    scope,
    ctx.sessions,
    ctx.uiSession.pendingInteractions,
    (event, sessionTitle) => reporter.notify(event, sessionTitle),
  )
  ctx.effect(() => controller.start(), 'dsh-notifications: session observation')
  ctx.effect(() => () => reporter.dispose(), 'dsh-notifications: desktop reporter')

  // Optional: Host-confirmed completion failure fact and unread-chat count
  // (reading records). Without it the engine degrades to the open-session
  // error watermark and the tray badge simply keeps its last count.
  ctx.inject(['uiSession', 'uiSession:sessionStatus'], (statusCtx) => {
    statusCtx.effect(() => {
      const status = statusCtx.uiSession.sessionStatus
      const detachStatus = controller.attachStatus(status)
      const syncUnread = (): void => {
        const snap = scope.getSnapshot()
        const includeSubagents = snap.status === 'ready' && snap.value?.countSubagents === true
        const byId = ctx.sessions.list.getSnapshot().byId
        let count = 0
        for (const [id, entry] of status.getSnapshot()) {
          if (!includeSubagents && byId[id]?.origin === 'subagent') continue
          if (entry.completionUnread === true || entry.pendingInteraction !== undefined) count += 1
        }
        reporter.setUnread(count)
      }
      const offStatus = status.subscribe(syncUnread)
      // Subagent rows arrive/leave through the Session catalog; the badge
      // preference itself arrives through the settings snapshot.
      const offList = ctx.sessions.list.subscribe(syncUnread)
      const offScope = scope.subscribe(syncUnread)
      syncUnread()
      return () => {
        offStatus()
        offList()
        offScope()
        detachStatus()
        reporter.setUnread(0)
      }
    }, 'dsh-notifications: status outcome source')
  })

  // Optional: background-job rosters (ctx.jobs) for the Sessions in the main view.
  ctx.inject(['jobs'], (jobsCtx) => {
    jobsCtx.effect(() => controller.attachJobs(jobsCtx.jobs), 'dsh-notifications: background jobs')
  })

  // Unlock WebAudio on the first user gesture; close the context on teardown.
  ctx.effect(() => {
    const releaseUnlock = installAudioUnlock()
    return () => {
      releaseUnlock()
      disposeAudio()
    }
  }, 'dsh-notifications: audio lifecycle')

  // Card dictionaries (zh + en baselines, plus ru; balance enforced at registration).
  ctx.effect(
    () => ctx.locale.register(LOCALE_NS, { en: EN_DICT, zh: ZH, ru: RU, es: ES }),
    'dsh-notifications: locale',
  )

  // One tagged stylesheet, removed together with the plugin.
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const tagId = `${PACKAGE_ID}/tab`
    const selector = `style[data-plugin-css="${tagId}"]`
    if (document.querySelector(selector) !== null) return () => {}
    const tag = document.createElement('style')
    tag.dataset.plugin = PACKAGE_ID
    tag.dataset.pluginCss = tagId
    tag.textContent = NOTIFICATIONS_CSS
    document.head.appendChild(tag)
    return () => { tag.remove() }
  }, 'dsh-notifications: styles')

  // The notifications card on the bundle's configuration page. Keyed by the
  // bundle's package name; the page dispatches the entry on the bundle's
  // detail page (view 'page').
  const cardController = new NotificationsTabController(scope)
  ctx.slots.inject('plugins.bundle.config', function* () {
    yield ctx.slots.register({
      name: 'plugins.bundle.config',
      key: PACKAGE_ID,
      locale: LOCALE_NS,
      inject: () => cardController.inject(),
    }, NotificationsCard)
  })
}
