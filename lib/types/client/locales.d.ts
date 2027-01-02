/**
 * Notifications card dictionaries (zh + en baselines, plus ru).
 * The English dictionary defines the key set; all dictionaries must stay in
 * balance (the locale registry enforces it at registration).
 */
declare const EN: {
    readonly title: "Sound notifications";
    readonly description: "Play a sound when the agent needs you or finishes work.";
    readonly master: "Enable notifications";
    readonly volume: "Master volume";
    readonly preview: "Preview sound";
    readonly sound: "Sound";
    readonly saving: "Saving…";
    readonly saveFailed: "Could not save. The change was reverted.";
    readonly trayTooltip: "DeepSeek Harness — sound notifications";
    readonly unreadTooltip: "DeepSeek Harness — unread chats: {n}";
    readonly countSubagents: "Count subagent chats";
    readonly 'countSubagents.desc': "Include subagent chats in the unread badge count.";
    readonly 'question.name': "Question asked";
    readonly 'question.desc': "The agent asks a question that blocks the session.";
    readonly 'approval.name': "Approval requested";
    readonly 'approval.desc': "A tool call is waiting for your approval.";
    readonly 'task.name': "Task complete";
    readonly 'task.desc': "The current turn finished successfully.";
    readonly 'job.name': "Background job finished";
    readonly 'job.desc': "A background job completed or was stopped.";
    readonly 'subagent.name': "Subagent finished";
    readonly 'subagent.desc': "A subagent of the current session stopped running.";
    readonly 'error.name': "Error or failure";
    readonly 'error.desc': "The turn ended with an error, or a job failed.";
};
/** The tab's locale key set (the English dictionary is canonical). */
export type NotificationsLocaleKey = keyof typeof EN;
declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface LocaleNamespaceMap {
        /** Notifications tab copy. */
        'dsh.notifications': NotificationsLocaleKey;
    }
}
/** Chinese dictionary: same key set, basic translation. */
export declare const ZH: Record<NotificationsLocaleKey, string>;
/** Russian dictionary: same key set. */
export declare const RU: Record<NotificationsLocaleKey, string>;
/** Spanish dictionary: same key set. */
export declare const ES: Record<NotificationsLocaleKey, string>;
/** English dictionary (typed to the key set). */
export declare const EN_DICT: Record<NotificationsLocaleKey, string>;
export {};
//# sourceMappingURL=locales.d.ts.map