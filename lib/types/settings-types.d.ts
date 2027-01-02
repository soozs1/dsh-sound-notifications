/** Shared shape of the 15 scalar notification settings fields (host + client halves). */
import type { SoundId } from './sound-ids';
export interface NotificationSettings {
    master: boolean;
    volume: number;
    /** Include subagent chats in the unread badge count (default false). */
    countSubagents: boolean;
    questionOn: boolean;
    questionSound: SoundId;
    approvalOn: boolean;
    approvalSound: SoundId;
    taskOn: boolean;
    taskSound: SoundId;
    jobOn: boolean;
    jobSound: SoundId;
    subagentOn: boolean;
    subagentSound: SoundId;
    errorOn: boolean;
    errorSound: SoundId;
}
//# sourceMappingURL=settings-types.d.ts.map