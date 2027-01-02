/**
 * The notifications tab's write path. The component renders the scope
 * snapshot and routes every user choice through this controller, which
 * performs ordered `scope.set` writes (auto-save) and test playback.
 */
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client';
import type { NotificationSettings } from '../settings-types';
import type { SoundId } from '../sound-ids';
/** The six notification events in tab row order. */
export declare const NOTIFICATION_EVENTS: readonly ["question", "approval", "task", "job", "subagent", "error"];
/** One notification event id. */
export type NotificationEventId = (typeof NOTIFICATION_EVENTS)[number];
/** A field of the settings section that can be written from the card. */
export type SettingsField = keyof NotificationSettings;
/** The registration-side face the tab's slot entry injects. */
export interface NotificationsTabFace {
    /** Write path and test playback (non-hook member, passed through verbatim). */
    controller: NotificationsTabController;
    hooks: {
        /** The settings scope itself is the snapshot source (uSES shape). */
        notifications: ConfigForm<NotificationSettings>;
    };
}
/** Routes tab writes to the settings scope and plays row test sounds. */
export declare class NotificationsTabController {
    private readonly scope;
    /**
     * Latest queued write per field. Duplicate commits of the same value (the
     * slider's pointerup followed by blur) share one request instead of sending
     * a second one; a different value is always queued in order.
     */
    private readonly queued;
    constructor(scope: ConfigForm<NotificationSettings>);
    /** Build the face the tab's slot registration injects. */
    inject(): NotificationsTabFace;
    /**
     * Queue one field write. Never rejects and never throws into an event
     * handler: transport failures and Host refusals both resolve `false`, which
     * the card uses to revert its optimistic value and show an error.
     * @param field - settings field inside the `notifications` section.
     * @param value - the value the user selected.
     * @returns whether the Host accepted the write.
     */
    setField<K extends SettingsField>(field: K, value: NotificationSettings[K]): Promise<boolean>;
    /** Toggle the master switch (auto-save). */
    setMaster(enabled: boolean): Promise<boolean>;
    /** Move the master volume slider (auto-save). */
    setVolumeSetting(volume: number): Promise<boolean>;
    /** Toggle one event row (auto-save). */
    setEventEnabled(event: NotificationEventId, enabled: boolean): Promise<boolean>;
    /** Pick a row's sound (auto-save). */
    setEventSound(event: NotificationEventId, sound: SoundId): Promise<boolean>;
    /**
     * Play a row's test sound at the current master volume. The click that
     * reaches here is the user gesture that unlocks the AudioContext. A row or
     * master switch that is off stays silent, matching the disabled controls.
     */
    playTest(event: NotificationEventId): void;
}
//# sourceMappingURL=tab-controller.d.ts.map