/**
 * Event detection for notification sounds.
 *
 * The engine is deliberately built on the small, documented Host observables
 * of DSH rather than on private fields:
 *  - `ctx.sessions.list` — the Session catalog (running bit, subagent rows,
 *    `retainedBy.mainView` for what the user is looking at);
 *  - `ctx.uiSession.pendingInteractions` — the effective pending question /
 *    approval per Session;
 *  - `ctx.uiSession.sessionStatus` (optional sub-service) — the Host-confirmed
 *    "latest completion failed" fact;
 *  - `ctx.jobs` (optional service) — background job rosters via `watchRows`.
 *
 * Every optional source is attached by the client entry through
 * `ctx.inject([...])`; the engine keeps working (with a graceful degradation)
 * when one of them is absent, and notices when it appears or disappears.
 * Only Sessions shown in the main view fire sounds.
 */
import type { ISessions, SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { NotificationSettings } from '../settings-types'
import { playSound, setVolume } from './audio'

/** The six playable notification events. */
export type NotificationEvent = 'question' | 'approval' | 'task' | 'job' | 'subagent' | 'error'

type OnKey = 'questionOn' | 'approvalOn' | 'taskOn' | 'jobOn' | 'subagentOn' | 'errorOn'
type SoundKey = 'questionSound' | 'approvalSound' | 'taskSound' | 'jobSound' | 'subagentSound' | 'errorSound'

const ON_KEY: Record<NotificationEvent, OnKey> = {
  question: 'questionOn',
  approval: 'approvalOn',
  task: 'taskOn',
  job: 'jobOn',
  subagent: 'subagentOn',
  error: 'errorOn',
}

const SOUND_KEY: Record<NotificationEvent, SoundKey> = {
  question: 'questionSound',
  approval: 'approvalSound',
  task: 'taskSound',
  job: 'jobSound',
  subagent: 'subagentSound',
  error: 'errorSound',
}

/** One pending user interaction, as published by ui-session. */
export interface PendingInteractionLike {
  readonly key: string
  readonly kind: string
}

/** Host observable of the effective pending interaction per Session. */
export interface PendingInteractionsSource {
  getSnapshot(): ReadonlyMap<SessionId, PendingInteractionLike>
  subscribe(listener: () => void): () => void
}

/** The part of one Session's status the engine reads. */
export interface SessionStatusLike {
  readonly completionFailed?: boolean
  readonly completionUnread?: boolean
  readonly pendingInteraction?: PendingInteractionLike | undefined
}

/** Host observable of the Session status table (`ctx.uiSession.sessionStatus`). */
export interface SessionStatusSource {
  getSnapshot(): ReadonlyMap<SessionId, SessionStatusLike>
  subscribe(listener: () => void): () => void
}

/** One background job row from the client jobs roster. */
export interface JobRowLike {
  readonly id: string
  readonly status: string
  readonly exitCode?: number
}

/** The part of the client jobs service the engine uses (`ctx.jobs`). */
export interface JobsServiceLike {
  readonly state: {
    getSnapshot(): { readonly rows: Readonly<Record<string, readonly JobRowLike[] | undefined>> }
    subscribe(listener: () => void): () => void
  }
  watchRows(sessionId: SessionId): () => void
}

/** Job states before settlement; everything else is terminal. */
function isLiveJob(status: string): boolean {
  return status === 'running' || status === 'stopping'
}

/** Which sound a live→terminal job transition maps to. */
function jobSettlementEvent(job: JobRowLike): NotificationEvent {
  if (job.status === 'failed') return 'error'
  if (job.status === 'completed' && typeof job.exitCode === 'number' && job.exitCode !== 0) return 'error'
  // 'killed' (stopped by the user / teardown) and any future terminal state
  // count as a finished background job, not as an execution failure.
  return 'job'
}

export class NotificationsController {
  /** Last seen pending-interaction key per main Session id (edge detection). */
  private prevPending = new Map<SessionId, string | undefined>()
  /** Last seen running bit per main Session id. */
  private prevRunning = new Map<SessionId, boolean>()
  /** Agent error observed at the end of the previous turn per main Session id. */
  private prevErrorAtEnd = new Map<SessionId, string | null>()
  /** Last seen running bit per eligible subagent Session id. */
  private prevSubRunning = new Map<SessionId, boolean>()
  /** Last seen job status per watched main Session id, then job id. */
  private prevJobs = new Map<SessionId, Map<string, string>>()
  /** Active `ctx.jobs.watchRows` releases, one per main Session id. */
  private readonly jobWatchers = new Map<SessionId, () => void>()
  /** Job id → terminal status already announced (dedupes unowned jobs seen by several Sessions). */
  private readonly announcedJobs = new Map<string, string>()
  /** Sessions currently shown in the main view; only they fire sounds. */
  private readonly main = new Set<SessionId>()
  /** Latest list snapshot, used when a Session enters the main view. */
  private lastList: SessionListState | undefined
  /** Last applied volume (avoids redundant gain writes). */
  private appliedVolume = Number.NaN
  private status: SessionStatusSource | undefined
  private jobs: JobsServiceLike | undefined
  private offJobsState: (() => void) | undefined

  constructor(
    private readonly scope: ConfigForm<NotificationSettings>,
    private readonly sessions: ISessions,
    private readonly pending: PendingInteractionsSource,
    private readonly onEvent?: (event: NotificationEvent, sessionTitle?: string) => void,
  ) {}

  /**
   * Attach to the core Session sources; plays an edge sound only for Sessions
   * the main view shows.
   * @returns the disposer that drops every subscription.
   */
  start(): () => void {
    const onList = () => this.observeList(this.sessions.list.getSnapshot())
    const onPending = () => this.observePending(this.pending.getSnapshot())
    const offList = this.sessions.list.subscribe(onList)
    const offPending = this.pending.subscribe(onPending)
    onList() // prime: adopt every live value without playing.
    onPending()
    return () => {
      offList()
      offPending()
      this.stopAllJobWatchers()
      this.offJobsState?.()
      this.offJobsState = undefined
      this.prevPending.clear()
      this.prevRunning.clear()
      this.prevErrorAtEnd.clear()
      this.prevSubRunning.clear()
      this.prevJobs.clear()
      this.announcedJobs.clear()
      this.main.clear()
      this.lastList = undefined
      this.appliedVolume = Number.NaN
    }
  }

  /**
   * Attach the optional status table (`uiSession:sessionStatus`).
   * @returns the disposer detaching this exact source.
   */
  attachStatus(status: SessionStatusSource): () => void {
    this.status = status
    return () => {
      if (this.status === status) this.status = undefined
    }
  }

  /**
   * Attach the optional background-job service (`ctx.jobs`): its state stream
   * and one `watchRows` reference per main Session.
   * @returns the disposer releasing the stream, watchers, and job state.
   */
  attachJobs(jobs: JobsServiceLike): () => void {
    this.jobs = jobs
    this.offJobsState = jobs.state.subscribe(() => this.observeAllJobs())
    this.syncJobWatchers()
    this.observeAllJobs()
    return () => {
      if (this.jobs !== jobs) return
      this.offJobsState?.()
      this.offJobsState = undefined
      this.jobs = undefined
      this.stopAllJobWatchers()
      this.prevJobs.clear()
      this.announcedJobs.clear()
    }
  }

  /** Feed one list snapshot: main-view membership, turn ends, subagents and jobs. */
  private observeList(list: SessionListState): void {
    this.lastList = list
    const byId = list.byId

    // Main-view membership is published on every catalog row as `retainedBy`
    // (no per-Session retainInfo subscriptions needed).
    const nextMain = new Set<SessionId>()
    for (const id of Object.keys(byId) as SessionId[]) {
      const summary = byId[id]
      if (summary !== undefined && (summary.retainedBy?.mainView ?? 0) > 0) nextMain.add(id)
    }
    for (const id of [...this.main]) {
      if (!nextMain.has(id)) this.leaveMain(id)
    }
    for (const id of nextMain) {
      if (!this.main.has(id)) this.enterMain(id, list)
    }

    // 1. Turn ends for main Sessions: error when this turn failed, else task-complete.
    for (const id of nextMain) {
      const summary = byId[id]
      if (summary === undefined) continue
      const running = summary.running === true
      const wasRunning = this.prevRunning.get(id) ?? false
      if (wasRunning && !running) this.play(this.turnEndEvent(id), id)
      this.prevRunning.set(id, running)
    }

    this.observeSubagents(list)
    this.syncJobWatchers()
    this.observeAllJobs()
  }

  /**
   * Classify a finished turn.
   *
   * `prevErrorAtEnd` holds the agent error seen at the PREVIOUS turn end and is
   * never overwritten while a turn is running (an error that becomes visible
   * before the running bit flips can therefore no longer swallow itself). A
   * repeated failure with the same message is recognised through the status
   * table's Host-confirmed `completionFailed` fact.
   */
  private turnEndEvent(id: SessionId): NotificationEvent {
    const statusFailed = this.status?.getSnapshot().get(id)?.completionFailed === true
    const { known, error } = this.readAgentError(id)
    const previous = this.prevErrorAtEnd.get(id) ?? null
    let failed: boolean
    if (known) {
      failed = error !== null && (error !== previous || statusFailed)
      this.prevErrorAtEnd.set(id, error)
    } else {
      // The binding may be absent during teardown; the Host status fact is then the only signal.
      failed = statusFailed
    }
    return failed ? 'error' : 'task'
  }

  /** Read `lastAgentError` from the open Session binding, when one exists. */
  private readAgentError(id: SessionId): { known: boolean; error: string | null } {
    try {
      const binding = this.sessions.binding(id)
      if (binding === undefined) return { known: false, error: null }
      return { known: true, error: binding.session.getSnapshot().lastAgentError ?? null }
    } catch {
      return { known: false, error: null }
    }
  }

  /** Feed the pending-interaction map; plays question/approval edges it contains. */
  private observePending(snapshot: ReadonlyMap<SessionId, PendingInteractionLike>): void {
    for (const id of [...this.main]) {
      const interaction = snapshot.get(id)
      const now = interaction?.key
      if (!this.prevPending.has(id)) {
        // First observation of this Session: prime without playing.
        this.prevPending.set(id, now)
        continue
      }
      const before = this.prevPending.get(id)
      if (before === now) continue
      this.prevPending.set(id, now)
      if (now === undefined || interaction === undefined) continue
      // approval keeps its own sound; question, plan-review and any future
      // kind of pending request use the attention sound.
      this.play(interaction.kind === 'approval' ? 'approval' : 'question', id)
    }
  }

  /** Play one event's sound when the master toggle and the row toggle both allow it. */
  play(event: NotificationEvent, sessionId?: SessionId): void {
    const snap = this.scope.getSnapshot()
    if (snap.status !== 'ready' || snap.value === undefined) return
    const s = snap.value
    if (!s.master || !s[ON_KEY[event]]) return
    if (s.volume !== this.appliedVolume) {
      this.appliedVolume = s.volume
      setVolume(s.volume)
    }
    playSound(String(s[SOUND_KEY[event]]))
    try {
      this.onEvent?.(event, this.sessionTitleOf(sessionId))
    } catch {
      // Native notifications are an enhancement; a failure there must not
      // break sound detection or the observation loop.
    }
  }

  /** Human-readable Session title for native notification copy, when known. */
  private sessionTitleOf(sessionId: SessionId | undefined): string | undefined {
    if (sessionId === undefined) return undefined
    const summary = this.lastList?.byId[sessionId]
    if (summary === undefined) return undefined
    return summary.title ?? summary.displayTitle
  }

  /**
   * Subagent completion edges. Only subagents of a main-view Session are
   * tracked; entries for children that finish while their parent is hidden,
   * or that leave the catalog, are dropped instead of replayed later.
   */
  private observeSubagents(list: SessionListState): void {
    const present = new Map<SessionId, boolean>()
    for (const [rawId, summary] of Object.entries(list.byId)) {
      if (summary === undefined || summary.origin !== 'subagent') continue
      const parent = summary.parentId
      if (parent === undefined || !this.main.has(parent)) continue
      present.set(rawId as SessionId, summary.running === true)
    }
    for (const id of [...this.prevSubRunning.keys()]) {
      if (!present.has(id)) this.prevSubRunning.delete(id)
    }
    for (const [id, running] of present) {
      const was = this.prevSubRunning.get(id)
      if (was === undefined) {
        // First sighting is a baseline, never a sound.
        this.prevSubRunning.set(id, running)
        continue
      }
      if (was && !running) this.play('subagent', id)
      this.prevSubRunning.set(id, running)
    }
  }

  /** Keep one job roster watcher per main Session, releasing the rest. */
  private syncJobWatchers(): void {
    const jobs = this.jobs
    if (jobs === undefined) return
    for (const [id, stop] of [...this.jobWatchers]) {
      if (this.main.has(id)) continue
      this.jobWatchers.delete(id)
      this.prevJobs.delete(id)
      try { stop() } catch { /* the service may already be disposing */ }
    }
    for (const id of this.main) {
      if (this.jobWatchers.has(id)) continue
      try {
        const stop = jobs.watchRows(id)
        this.jobWatchers.set(id, stop)
        // A roster that is already cached (another viewer holds it) is a
        // baseline: existing jobs are adopted without sounds.
        this.prevJobs.delete(id)
      } catch {
        // A missing/failed stream must not break the other notifications.
      }
    }
  }

  private stopAllJobWatchers(): void {
    for (const stop of this.jobWatchers.values()) {
      try { stop() } catch { /* ignore */ }
    }
    this.jobWatchers.clear()
  }

  /** Diff the rosters of every watched main Session. */
  private observeAllJobs(): void {
    if (this.jobs === undefined) return
    let snap
    try {
      snap = this.jobs.state.getSnapshot()
    } catch {
      return
    }
    const rows = snap.rows ?? {}
    const presentJobs = new Set<string>()
    for (const id of this.main) {
      if (!this.jobWatchers.has(id)) continue
      const rowKey = String(id)
      const jobs = rows[rowKey] ?? []
      this.observeJobs(id, jobs, presentJobs)
    }
    for (const jobId of [...this.announcedJobs.keys()]) {
      if (!presentJobs.has(jobId)) this.announcedJobs.delete(jobId)
    }
  }

  /** Diff one Session's job roster by id and play on live→terminal transitions. */
  private observeJobs(
    sessionId: SessionId,
    jobs: readonly JobRowLike[],
    presentJobs: Set<string>,
  ): void {
    const previous = this.prevJobs.get(sessionId) ?? new Map<string, string>()
    const now = new Map<string, string>()
    for (const job of jobs) {
      const id = String(job.id)
      const status = String(job.status)
      presentJobs.add(id)
      now.set(id, status)
      const before = previous.get(id)
      if (before === undefined || before === status) continue
      // Only a live job settling counts; a first sighting is a baseline.
      if (!isLiveJob(before) || isLiveJob(status)) continue
      if (this.announcedJobs.get(id) === status) continue
      this.announcedJobs.set(id, status)
      this.play(jobSettlementEvent(job), sessionId)
    }
    this.prevJobs.set(sessionId, now)
  }

  /** Adopt every live value for a newly shown Session so history never replays. */
  private enterMain(id: SessionId, list: SessionListState): void {
    if (this.main.has(id)) return
    this.main.add(id)
    const summary = list.byId[id]
    this.prevRunning.set(id, summary?.running === true)
    this.prevErrorAtEnd.set(id, this.readAgentError(id).error)
    this.prevPending.set(id, this.pending.getSnapshot().get(id)?.key)
    this.prevJobs.delete(id)
    for (const [rawId, child] of Object.entries(list.byId)) {
      if (child?.origin === 'subagent' && child.parentId === id) {
        this.prevSubRunning.set(rawId as SessionId, child.running === true)
      }
    }
  }

  /** Drop stale edges when a Session leaves the main view. */
  private leaveMain(id: SessionId): void {
    if (!this.main.delete(id)) return
    this.prevPending.delete(id)
    this.prevRunning.delete(id)
    this.prevErrorAtEnd.delete(id)
    this.prevJobs.delete(id)
    // Children of a Session that leaves the main view are forgotten: a
    // completion that happens while the user is away must not replay later.
    const byId = this.lastList?.byId
    if (byId !== undefined) {
      for (const [rawId, child] of Object.entries(byId)) {
        if (child?.origin === 'subagent' && child.parentId === id) {
          this.prevSubRunning.delete(rawId as SessionId)
        }
      }
    }
  }
}
