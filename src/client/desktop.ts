/**
 * Client-side reporter for the Host's native Windows integration.
 * Posts tiny same-origin JSON updates to the Host route; failures are silent
 * (the Host may not be Windows, or an older Host build may not have the route).
 * The reporter also formats localized toast copy and the tray tooltip.
 */
import type { NotificationEvent } from './controller'
import { EN_DICT, RU, ZH, type NotificationsLocaleKey } from './locales'

/** Host route registered by the Windows desktop bridge. */
const ENDPOINT = '/dsh-sound-notifications/notify'

const EVENT_KEYS: Record<NotificationEvent, { name: NotificationsLocaleKey; desc: NotificationsLocaleKey }> = {
  question: { name: 'question.name', desc: 'question.desc' },
  approval: { name: 'approval.name', desc: 'approval.desc' },
  task: { name: 'task.name', desc: 'task.desc' },
  job: { name: 'job.name', desc: 'job.desc' },
  subagent: { name: 'subagent.name', desc: 'subagent.desc' },
  error: { name: 'error.name', desc: 'error.desc' },
}

/** Native-integration face used by the client entry and tests. */
export interface DesktopReporter {
  /** Show a Windows toast for one notification event (subject to caller's gating). */
  notify(event: NotificationEvent, sessionTitle?: string): void
  /** Publish the unread-chat count for the tray badge/tooltip. */
  setUnread(count: number): void
  /** Cancel pending work and stop posting. */
  dispose(): void
}

function languageOf(localeId: string): 'ru' | 'zh' | 'en' {
  const id = String(localeId || 'en').toLowerCase()
  if (id.startsWith('ru')) return 'ru'
  if (id.startsWith('zh')) return 'zh'
  return 'en'
}

function dictionaryOf(localeId: string): Record<NotificationsLocaleKey, string> {
  const language = languageOf(localeId)
  return language === 'ru' ? RU : language === 'zh' ? ZH : EN_DICT
}

function format(template: string, count: number): string {
  return template.replace('{n}', String(count))
}

/**
 * Create the reporter. When there is no browser origin/fetch (unit tests,
 * SSR, non-browser hosts), every method is a no-op.
 */
export function createDesktopReporter(getActiveLocale: () => string): DesktopReporter {
  const canPost = typeof window !== 'undefined'
    && typeof window.location !== 'undefined'
    && typeof window.location.origin === 'string'
    && typeof fetch === 'function'
  if (!canPost) {
    return { notify() {}, setUnread() {}, dispose() {} }
  }

  let disposed = false
  let unread = 0
  let lastSentCount: number | undefined
  let countTimer: ReturnType<typeof setTimeout> | undefined

  const post = (payload: unknown): void => {
    if (disposed) return
    try {
      const result = fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        keepalive: true,
        body: JSON.stringify(payload),
      })
      // Network refusal/404 is expected on non-Windows or older Hosts.
      if (result !== undefined && typeof result.catch === 'function') result.catch(() => {})
    } catch {
      // Ignore: native notifications are an enhancement, never core behaviour.
    }
  }

  const sendCount = (count: number): void => {
    lastSentCount = count
    const dict = dictionaryOf(getActiveLocale())
    const tooltip = count > 0
      ? format(dict.unreadTooltip, count)
      : dict.trayTooltip
    post({ kind: 'count', unread: count, tooltip })
  }

  return {
    notify(event, sessionTitle) {
      if (disposed) return
      const keys = EVENT_KEYS[event]
      const dict = dictionaryOf(getActiveLocale())
      const title = `DSH · ${dict[keys.name] ?? EN_DICT[keys.name]}`
      let body = dict[keys.desc] ?? EN_DICT[keys.desc]
      const cleanSession = typeof sessionTitle === 'string'
        ? sessionTitle.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
        : ''
      if (cleanSession !== '') body += ` — ${cleanSession}`
      if (body.length > 200) body = `${body.slice(0, 197)}…`
      post({ kind: 'toast', title, body })
    },
    setUnread(count) {
      if (disposed) return
      const next = Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0
      if (next === unread && lastSentCount === next) return
      unread = next
      if (countTimer !== undefined) return
      countTimer = setTimeout(() => {
        countTimer = undefined
        if (disposed) return
        if (lastSentCount === unread) return
        sendCount(unread)
      }, 120)
    },
    dispose() {
      disposed = true
      if (countTimer !== undefined) {
        clearTimeout(countTimer)
        countTimer = undefined
      }
    },
  }
}
