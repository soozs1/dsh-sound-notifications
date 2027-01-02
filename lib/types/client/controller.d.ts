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
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client';
import type { NotificationSettings } from '../settings-types';
/** The six playable notification events. */
export type NotificationEvent = 'question' | 'approval' | 'task' | 'job' | 'subagent' | 'error';
/** One pending user interaction, as published by ui-session. */
export interface PendingInteractionLike {
    readonly key: string;
    readonly kind: string;
}
/** Host observable of the effective pending interaction per Session. */
export interface PendingInteractionsSource {
    getSnapshot(): ReadonlyMap<SessionId, PendingInteractionLike>;
    subscribe(listener: () => void): () => void;
}
/** The part of one Session's status the engine reads. */
export interface SessionStatusLike {
    readonly completionFailed?: boolean;
    readonly completionUnread?: boolean;
    readonly pendingInteraction?: PendingInteractionLike | undefined;
}
/** Host observable of the Session status table (`ctx.uiSession.sessionStatus`). */
export interface SessionStatusSource {
    getSnapshot(): ReadonlyMap<SessionId, SessionStatusLike>;
    subscribe(listener: () => void): () => void;
}
/** One background job row from the client jobs roster. */
export interface JobRowLike {
    readonly id: string;
    readonly status: string;
    readonly exitCode?: number;
}
/** The part of the client jobs service the engine uses (`ctx.jobs`). */
export interface JobsServiceLike {
    readonly state: {
        getSnapshot(): {
            readonly rows: Readonly<Record<string, readonly JobRowLike[] | undefined>>;
        };
        subscribe(listener: () => void): () => void;
    };
    watchRows(sessionId: SessionId): () => void;
}
export declare class NotificationsController {
    private readonly scope;
    private readonly sessions;
    private readonly pending;
    private readonly onEvent?;
    /** Last seen pending-interaction key per main Session id (edge detection). */
    private prevPending;
    /** Last seen running bit per main Session id. */
    private prevRunning;
    /** Agent error observed at the end of the previous turn per main Session id. */
    private prevErrorAtEnd;
    /** Last seen running bit per eligible subagent Session id. */
    private prevSubRunning;
    /** Last seen job status per watched main Session id, then job id. */
    private prevJobs;
    /** Active `ctx.jobs.watchRows` releases, one per main Session id. */
    private readonly jobWatchers;
    /** Job id → terminal status already announced (dedupes unowned jobs seen by several Sessions). */
    private readonly announcedJobs;
    /** Sessions currently shown in the main view; only they fire sounds. */
    private readonly main;
    /** Latest list snapshot, used when a Session enters the main view. */
    private lastList;
    /** Last applied volume (avoids redundant gain writes). */
    private appliedVolume;
    private status;
    private jobs;
    private offJobsState;
    constructor(scope: ConfigForm<NotificationSettings>, sessions: ISessions, pending: PendingInteractionsSource, onEvent?: ((event: NotificationEvent, sessionTitle?: string) => void) | undefined);
    /**
     * Attach to the core Session sources; plays an edge sound only for Sessions
     * the main view shows.
     * @returns the disposer that drops every subscription.
     */
    start(): () => void;
    /**
     * Attach the optional status table (`uiSession:sessionStatus`).
     * @returns the disposer detaching this exact source.
     */
    attachStatus(status: SessionStatusSource): () => void;
    /**
     * Attach the optional background-job service (`ctx.jobs`): its state stream
     * and one `watchRows` reference per main Session.
     * @returns the disposer releasing the stream, watchers, and job state.
     */
    attachJobs(jobs: JobsServiceLike): () => void;
    /** Feed one list snapshot: main-view membership, turn ends, subagents and jobs. */
    private observeList;
    /**
     * Classify a finished turn.
     *
     * `prevErrorAtEnd` holds the agent error seen at the PREVIOUS turn end and is
     * never overwritten while a turn is running (an error that becomes visible
     * before the running bit flips can therefore no longer swallow itself). A
     * repeated failure with the same message is recognised through the status
     * table's Host-confirmed `completionFailed` fact.
     */
    private turnEndEvent;
    /** Read `lastAgentError` from the open Session binding, when one exists. */
    private readAgentError;
    /** Feed the pending-interaction map; plays question/approval edges it contains. */
    private observePending;
    /** Play one event's sound when the master toggle and the row toggle both allow it. */
    play(event: NotificationEvent, sessionId?: SessionId): void;
    /** Human-readable Session title for native notification copy, when known. */
    private sessionTitleOf;
    /**
     * Subagent completion edges. Only subagents of a main-view Session are
     * tracked; entries for children that finish while their parent is hidden,
     * or that leave the catalog, are dropped instead of replayed later.
     */
    private observeSubagents;
    /** Keep one job roster watcher per main Session, releasing the rest. */
    private syncJobWatchers;
    private stopAllJobWatchers;
    /** Diff the rosters of every watched main Session. */
    private observeAllJobs;
    /** Diff one Session's job roster by id and play on live→terminal transitions. */
    private observeJobs;
    /** Adopt every live value for a newly shown Session so history never replays. */
    private enterMain;
    /** Drop stale edges when a Session leaves the main view. */
    private leaveMain;
}
//# sourceMappingURL=controller.d.ts.map