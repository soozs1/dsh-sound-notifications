/**
 * Web Audio engine for the 20 notification sounds.
 * note() and the PLAYERS table below are the canonical sound definitions.
 * All audio is synthesized locally; nothing here touches the network.
 */
import type { SoundId } from '../sound-ids'

interface Vibrato {
  rate: number
  depth: number
}

interface NoteOptions {
  freq: number
  dur: number
  at?: number
  glideTo?: number
  type?: OscillatorType
  gain?: number
  attack?: number
  vibrato?: Vibrato
}

let audioCtx: AudioContext | null = null
let masterGain: GainNode | null = null
let currentVolume = 100

/** Clamp an arbitrary value to the schema's 0..100 range. */
function clampVolume(v: number): number {
  if (!Number.isFinite(v)) return 100
  return Math.min(100, Math.max(0, Math.round(v)))
}

/** Perceptual-ish volume curve. */
function volumeToGain(v: number): number {
  return Math.pow(clampVolume(v) / 100, 1.5) * 0.9
}

/**
 * Lazily create the AudioContext; resume it when suspended (autoplay policy).
 * Never throws: a browser without WebAudio simply plays no sound.
 * @returns whether a usable AudioContext exists.
 */
export function ensureAudio(): boolean {
  try {
    if (!audioCtx) {
      const Ctor = window.AudioContext
        ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (Ctor === undefined) return false
      audioCtx = new Ctor()
      masterGain = audioCtx.createGain()
      masterGain.gain.value = volumeToGain(currentVolume)
      masterGain.connect(audioCtx.destination)
    }
    if (audioCtx.state === 'suspended') {
      // resume() may stay pending until the browser allows audio; a rejection
      // (closed context, unsupported policy) must never surface as unhandled.
      void Promise.resolve(audioCtx.resume()).catch(() => {})
    }
    return true
  } catch {
    return false
  }
}

/**
 * Create/resume the context on the first user gesture, so sounds that arrive
 * later are not blocked by the browser's autoplay policy. The returned
 * disposer removes the gesture listeners (call it on plugin teardown).
 * @returns cleanup for the gesture listeners.
 */
export function installAudioUnlock(): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => {}
  const events = ['pointerdown', 'keydown', 'touchstart'] as const
  let installed = true
  const remove = (): void => {
    if (!installed) return
    installed = false
    for (const event of events) window.removeEventListener(event, unlock, true)
  }
  const unlock = (): void => {
    if (ensureAudio()) remove()
  }
  for (const event of events) {
    window.addEventListener(event, unlock, { capture: true, passive: true })
  }
  return remove
}

/** Update the master gain; takes effect for the next note even before first play. */
export function setVolume(volume: number): void {
  if (!Number.isFinite(volume)) return
  currentVolume = clampVolume(volume)
  if (masterGain) {
    try {
      masterGain.gain.value = volumeToGain(currentVolume)
    } catch {
      // A closed context ignores gain writes; the next ensureAudio() replaces it.
    }
  }
}

/** Close the AudioContext on plugin teardown and forget it for a later re-apply. */
export function disposeAudio(): void {
  const ctx = audioCtx
  audioCtx = null
  masterGain = null
  if (ctx !== null) {
    try {
      void Promise.resolve(ctx.close()).catch(() => {})
    } catch {
      // Already closed / not closable: nothing to release.
    }
  }
}

/** One oscillator note: exponential decay envelope, optional pitch glide and vibrato. */
function note(opts: NoteOptions): void {
  const ctx = audioCtx
  const master = masterGain
  if (!ctx || !master) return
  const t0 = ctx.currentTime + (opts.at ?? 0)
  const dur = opts.dur
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = opts.type ?? 'sine'
  osc.frequency.setValueAtTime(opts.freq, t0)
  if (opts.glideTo) osc.frequency.exponentialRampToValueAtTime(opts.glideTo, t0 + dur)
  const peak = typeof opts.gain === 'number' ? opts.gain : 0.3
  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(peak, t0 + (opts.attack ?? 0.008))
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(gain)
  gain.connect(master)
  let lfo: OscillatorNode | undefined
  let lfoGain: GainNode | undefined
  if (opts.vibrato) {
    lfo = ctx.createOscillator()
    lfoGain = ctx.createGain()
    lfo.frequency.value = opts.vibrato.rate
    lfoGain.gain.value = opts.vibrato.depth
    lfo.connect(lfoGain)
    lfoGain.connect(osc.frequency)
    lfo.start(t0)
    lfo.stop(t0 + dur + 0.05)
  }
  // Release the short-lived graph once the oscillator has finished.
  osc.onended = () => {
    try {
      osc.disconnect()
      gain.disconnect()
      lfo?.disconnect()
      lfoGain?.disconnect()
    } catch {
      // A disposed context already dropped the nodes.
    }
  }
  osc.start(t0)
  osc.stop(t0 + dur + 0.05)
}

const PLAYERS = {
  'soft-ping': () => {
    note({ freq: 880, dur: 0.4, gain: 0.3 })
  },
  'blip': () => {
    note({ freq: 520, glideTo: 390, dur: 0.09, type: 'triangle', gain: 0.4 })
  },
  'tick': () => {
    note({ freq: 1900, dur: 0.035, gain: 0.12 })
  },
  'pulse': () => {
    note({ freq: 660, dur: 0.08, gain: 0.3 })
    note({ freq: 660, at: 0.12, dur: 0.09, gain: 0.3 })
  },
  'bubble-pop': () => {
    note({ freq: 420, glideTo: 1050, dur: 0.07, gain: 0.5 })
    note({ freq: 1600, at: 0.06, dur: 0.03, gain: 0.18 })
  },
  'double-pop': () => {
    note({ freq: 420, glideTo: 1050, dur: 0.07, gain: 0.5 })
    note({ freq: 1600, at: 0.06, dur: 0.03, gain: 0.18 })
    note({ freq: 420, at: 0.11, glideTo: 1050, dur: 0.07, gain: 0.5 })
    note({ freq: 1600, at: 0.17, dur: 0.03, gain: 0.18 })
  },
  'plop': () => {
    note({ freq: 430, glideTo: 160, dur: 0.12, gain: 0.5 })
  },
  'bloop': () => {
    note({ freq: 290, glideTo: 540, dur: 0.16, type: 'triangle', gain: 0.45 })
  },
  'wobble': () => {
    note({ freq: 440, dur: 0.3, gain: 0.32, vibrato: { rate: 14, depth: 38 } })
  },
  'chime': () => {
    note({ freq: 659.25, dur: 0.5, gain: 0.3 })
    note({ freq: 880, at: 0.12, dur: 0.6, gain: 0.32 })
  },
  'bell': () => {
    note({ freq: 784, dur: 0.8, gain: 0.28 })
    note({ freq: 1568, dur: 0.5, gain: 0.1 })
    note({ freq: 2352, dur: 0.3, gain: 0.05 })
  },
  'crystal': () => {
    note({ freq: 1568, dur: 0.35, gain: 0.24 })
    note({ freq: 3136, dur: 0.2, gain: 0.06 })
  },
  'music-box': () => {
    note({ freq: 1046.5, dur: 0.3, gain: 0.26 })
    note({ freq: 1318.5, at: 0.13, dur: 0.3, gain: 0.26 })
    note({ freq: 1568, at: 0.26, dur: 0.4, gain: 0.26 })
  },
  'wind-chime': () => {
    note({ freq: 1318.5, dur: 0.4, gain: 0.16 })
    note({ freq: 1760, at: 0.09, dur: 0.4, gain: 0.16 })
    note({ freq: 2093, at: 0.18, dur: 0.4, gain: 0.16 })
    note({ freq: 2637, at: 0.27, dur: 0.45, gain: 0.16 })
  },
  'rise': () => {
    note({ freq: 300, glideTo: 1200, dur: 0.25, gain: 0.3 })
  },
  'complete': () => {
    note({ freq: 523.25, dur: 0.35, gain: 0.3 })
    note({ freq: 659.25, at: 0.09, dur: 0.35, gain: 0.3 })
    note({ freq: 784, at: 0.18, dur: 0.45, gain: 0.3 })
  },
  'climb': () => {
    note({ freq: 523.25, dur: 0.25, gain: 0.26 })
    note({ freq: 587.33, at: 0.07, dur: 0.25, gain: 0.26 })
    note({ freq: 659.25, at: 0.14, dur: 0.25, gain: 0.26 })
    note({ freq: 784, at: 0.21, dur: 0.3, gain: 0.26 })
  },
  'sparkle': () => {
    note({ freq: 1568, dur: 0.2, gain: 0.14 })
    note({ freq: 2093, at: 0.06, dur: 0.2, gain: 0.14 })
    note({ freq: 2637, at: 0.12, dur: 0.25, gain: 0.14 })
  },
  'alert': () => {
    note({ freq: 880, dur: 0.12, type: 'square', gain: 0.1 })
    note({ freq: 659.25, at: 0.16, dur: 0.18, type: 'square', gain: 0.1 })
  },
  'knock': () => {
    note({ freq: 150, glideTo: 90, dur: 0.08, gain: 0.6 })
    note({ freq: 150, at: 0.18, glideTo: 90, dur: 0.09, gain: 0.6 })
  },
} satisfies Record<SoundId, () => void>

/**
 * Play one of the 20 notification sounds by id; unknown ids are ignored
 * without throwing (own properties only — never inherited Object keys).
 * @returns whether a sound was started.
 */
export function playSound(id: string): boolean {
  if (!Object.hasOwn(PLAYERS, id)) return false
  if (!ensureAudio()) return false
  try {
    PLAYERS[id as SoundId]()
    return true
  } catch {
    return false
  }
}
