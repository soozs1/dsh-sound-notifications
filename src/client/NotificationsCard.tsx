/**
 * The notifications card on the bundle's configuration page of the sidebar
 * Plugins page. Same visual language as the built-in plugin cards: a header
 * naming the plugin over its controls, which stay visible.
 *
 * The card renders the settings-scope snapshot and overlays only the fields
 * the user is currently changing (a per-field draft). Every accepted write
 * folds back into the snapshot, so the snapshot remains the source of truth
 * and external changes appear without a reload. A refused or failed write
 * drops its draft, reverts the control, and shows an inline error.
 */
import { useRef, useState } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { NotificationSettings } from '../settings-types'
import { SOUND_IDS, type SoundId } from '../sound-ids'
import { PLUGIN_VERSION } from '../version'
import { NOTIFICATION_EVENTS, type NotificationEventId, type NotificationsTabFace, type SettingsField } from './tab-controller'

/** Props the renderer binds for the notifications card. */
export type NotificationsCardProps =
  PropsRuntime<'plugins.bundle.config'>
  & PropsLocale<'dsh.notifications'>
  & InjectFace<NotificationsTabFace>

/** One event row descriptor (locale keys derived from the event id). */
const ROWS: readonly { id: NotificationEventId, nameKey: `${NotificationEventId}.name`, descKey: `${NotificationEventId}.desc` }[] =
  NOTIFICATION_EVENTS.map(id => ({ id, nameKey: `${id}.name`, descKey: `${id}.desc` }))

/** Human label for a sound id ('bubble-pop' -> 'Bubble Pop'). */
function soundLabel(id: SoundId): string {
  return id.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ')
}

/** The row's speaker icon. */
function SpeakerIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H3v6h3l5 4V5z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    </svg>
  )
}

/** The pill switch (styled with DSH design tokens). */
function Switch(props: { checked: boolean, disabled?: boolean, label: string, onChange: (checked: boolean) => void }) {
  return (
    <label className={props.disabled === true ? 'dsh-notif-switch disabled' : 'dsh-notif-switch'} title={props.label}>
      <input
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        onChange={event => props.onChange(event.target.checked)}
        aria-label={props.label}
      />
      <span className="dsh-notif-track"><span className="dsh-notif-thumb" /></span>
    </label>
  )
}

/**
 * Render the notifications card.
 * @param props - locale copy, runtime share, and the injected controller + scope hook.
 * @returns the card, or nothing until the settings section is ready and the page view asks for it.
 */
export function NotificationsCard(props: NotificationsCardProps) {
  const { t, controller, view } = props
  const snapshot = props.useNotifications((snap: ConfigFormSnapshot<NotificationSettings>) => snap)
  // Fields with an optimistic value the Host has not confirmed yet. The
  // snapshot underneath stays authoritative and is never shadowed for long.
  const [draft, setDraft] = useState<Partial<NotificationSettings>>({})
  const [saveError, setSaveError] = useState<SettingsField | null>(null)
  // One monotonic token per field: a stale settlement never clears a newer edit.
  const tokens = useRef<Partial<Record<SettingsField, number>>>({})

  if (view !== 'page') return null
  const base = snapshot.status === 'ready' ? snapshot.value : undefined
  if (base === undefined) return null
  const value: NotificationSettings = { ...base, ...draft }
  const saving = Object.keys(draft).length > 0
  const controlsDisabled = !value.master

  const bump = (field: SettingsField): number => {
    const next = (tokens.current[field] ?? 0) + 1
    tokens.current[field] = next
    return next
  }
  const settle = (field: SettingsField, token: number, ok: boolean): void => {
    if (tokens.current[field] !== token) return // superseded by a newer edit
    setDraft((prev) => {
      if (!(field in prev)) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
    if (!ok) setSaveError(field)
  }
  const stage = <K extends SettingsField>(field: K, val: NotificationSettings[K]): void => {
    bump(field)
    setSaveError(null)
    setDraft(prev => ({ ...prev, [field]: val }))
  }
  const commit = <K extends SettingsField>(field: K, val: NotificationSettings[K]): void => {
    const token = bump(field)
    setSaveError(null)
    setDraft(prev => ({ ...prev, [field]: val }))
    void controller.setField(field, val).then((ok) => { settle(field, token, ok) })
  }
  const change = <K extends SettingsField>(field: K, val: NotificationSettings[K]): void => {
    commit(field, val)
  }

  const title = t('title')

  return (
    <div className="dsh-notif-card">
      <div className="dsh-notif-card-header">
        <span className="dsh-notif-name">{title}</span>
        <span className="dsh-notif-description">{t('description')}</span>
      </div>

      <div className="dsh-notif-card-body">
          <div className="dsh-notif-field">
            <Switch
              checked={value.master}
              label={t('master')}
              onChange={checked => change('master', checked)}
            />
            <span className="dsh-notif-field-label">{t('master')}</span>
          </div>

          <div className="dsh-notif-option">
            <Switch
              checked={value.countSubagents}
              label={t('countSubagents')}
              onChange={checked => change('countSubagents', checked)}
            />
            <div className="dsh-notif-row-text">
              <div className="dsh-notif-row-name">{t('countSubagents')}</div>
              <div className="dsh-notif-row-desc">{t('countSubagents.desc')}</div>
            </div>
          </div>

          <div className={controlsDisabled ? 'dsh-notif-controls dimmed' : 'dsh-notif-controls'}>
            <div className="dsh-notif-field">
              <span className="dsh-notif-field-label">{t('volume')}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={value.volume}
                disabled={controlsDisabled}
                onChange={event => stage('volume', Number(event.currentTarget.value))}
                onPointerUp={event => commit('volume', Number(event.currentTarget.value))}
                onBlur={event => commit('volume', Number(event.currentTarget.value))}
                onKeyUp={(event) => {
                  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
                    commit('volume', Number(event.currentTarget.value))
                  }
                }}
                aria-label={t('volume')}
              />
              <span className="dsh-notif-volume-value">{value.volume}%</span>
            </div>

            {ROWS.map(row => {
              const onField = `${row.id}On` as const
              const soundField = `${row.id}Sound` as const
              const on = value[onField]
              const rowDisabled = controlsDisabled || !on
              return (
                <div key={row.id} className={on ? 'dsh-notif-row' : 'dsh-notif-row off'}>
                  <Switch
                    checked={on}
                    disabled={controlsDisabled}
                    label={t(row.nameKey)}
                    onChange={checked => change(onField, checked)}
                  />
                  <div className="dsh-notif-row-text">
                    <div className="dsh-notif-row-name">{t(row.nameKey)}</div>
                    <div className="dsh-notif-row-desc">{t(row.descKey)}</div>
                  </div>
                  <select
                    className="dsh-notif-sound-select"
                    value={value[soundField]}
                    disabled={rowDisabled}
                    onChange={(event) => {
                      const sound = event.currentTarget.value as SoundId
                      change(soundField, sound)
                    }}
                    aria-label={`${t(row.nameKey)} — ${t('sound')}`}
                  >
                    {SOUND_IDS.map(id => (
                      <option key={id} value={id}>{soundLabel(id)}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="dsh-notif-test-btn"
                    onClick={() => controller.playTest(row.id)}
                    title={t('preview')}
                    aria-label={`${t('preview')}: ${t(row.nameKey)}`}
                    disabled={rowDisabled}
                  >
                    <SpeakerIcon />
                  </button>
                </div>
              )
            })}
          </div>

          <div className="dsh-notif-tab-footer">
            <span className="dsh-notif-version">DSH Notifications v{PLUGIN_VERSION}</span>
            {saveError !== null
              ? <span className="dsh-notif-save-error" role="alert">{t('saveFailed')}</span>
              : saving
                ? <span className="dsh-notif-save-status" role="status">{t('saving')}</span>
                : null}
          </div>
        </div>
    </div>
  )
}
