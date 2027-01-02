/**
 * Lazily create the AudioContext; resume it when suspended (autoplay policy).
 * Never throws: a browser without WebAudio simply plays no sound.
 * @returns whether a usable AudioContext exists.
 */
export declare function ensureAudio(): boolean;
/**
 * Create/resume the context on the first user gesture, so sounds that arrive
 * later are not blocked by the browser's autoplay policy. The returned
 * disposer removes the gesture listeners (call it on plugin teardown).
 * @returns cleanup for the gesture listeners.
 */
export declare function installAudioUnlock(): () => void;
/** Update the master gain; takes effect for the next note even before first play. */
export declare function setVolume(volume: number): void;
/** Close the AudioContext on plugin teardown and forget it for a later re-apply. */
export declare function disposeAudio(): void;
/**
 * Play one of the 20 notification sounds by id; unknown ids are ignored
 * without throwing (own properties only — never inherited Object keys).
 * @returns whether a sound was started.
 */
export declare function playSound(id: string): boolean;
//# sourceMappingURL=audio.d.ts.map