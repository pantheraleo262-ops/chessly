/**
 * Zero-latency, 100% offline procedural Web Audio API chess sound engine.
 * Synthesizes tactile wood/glass foley and subtle classification accents
 * without any external audio assets.
 */
import type { MoveClassification } from "@/lib/analysis/types";
import type { SoundPack } from "@/lib/preferences/userPrefs";

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {
      // ignore resume before user gesture
    });
  }
  return audioCtx;
}

export function unlockAudio(): void {
  getContext();
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const len = Math.floor(ctx.sampleRate * 0.08);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.015));
  }
  noiseBuffer = buf;
  return buf;
}

function jitter(pct = 0.04): number {
  return 1 + (Math.random() * 2 - 1) * pct;
}

function playWoodTap(ctx: AudioContext, atTime: number, freq: number, vol: number, dur = 0.065) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq * 1.35, atTime);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq), atTime + dur * 0.65);

  gain.gain.setValueAtTime(0.001, atTime);
  gain.gain.linearRampToValueAtTime(vol, atTime + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, atTime + dur);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(atTime);
  osc.stop(atTime + dur + 0.01);

  // Subtle wooden transient click
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(freq * 3.2, atTime);
  filter.Q.setValueAtTime(1.8, atTime);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(vol * 0.45, atTime);
  nGain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.025);

  src.connect(filter);
  filter.connect(nGain);
  nGain.connect(ctx.destination);
  src.start(atTime);
  src.stop(atTime + 0.03);
}

function playGlassTone(
  ctx: AudioContext,
  atTime: number,
  freq: number,
  vol: number,
  dur = 0.14,
  type: OscillatorType = "sine",
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, atTime);

  gain.gain.setValueAtTime(0.001, atTime);
  gain.gain.linearRampToValueAtTime(vol, atTime + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, atTime + dur);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(atTime);
  osc.stop(atTime + dur + 0.01);
}

export interface MoveSoundEvent {
  isCapture?: boolean;
  isCastle?: boolean;
  isCheck?: boolean;
  isCheckmate?: boolean;
  isDraw?: boolean;
  isPromotion?: boolean;
  classification?: MoveClassification;
}

export function playMoveSound(
  event: MoveSoundEvent,
  pack: SoundPack,
  volume: number,
  muted: boolean,
): void {
  if (muted || pack === "off" || volume <= 0.01) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const v = Math.max(0.02, Math.min(1, volume)) * 0.34;
  const pitchVar = jitter(0.04); // +/- 4% organic pitch variation

  if (event.isCheckmate) {
    // Warm triumphant major triad cadence
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      playGlassTone(ctx, now + idx * 0.055, f, v * 0.75, 0.38, pack === "glass" ? "sine" : "triangle");
    });
    return;
  }

  if (event.isDraw) {
    playGlassTone(ctx, now, 523.25, v * 0.6, 0.18);
    playGlassTone(ctx, now + 0.11, 392.0, v * 0.55, 0.28);
    return;
  }

  if (event.isPromotion) {
    // Bright ascending harmonic triad
    [523.25, 659.25, 783.99].forEach((f, idx) => {
      playGlassTone(ctx, now + idx * 0.05, f * pitchVar, v * 0.7, 0.2);
    });
  } else if (event.isCastle) {
    // Two staggered wooden slide-taps 110ms apart
    if (pack === "glass") {
      playGlassTone(ctx, now, 340 * pitchVar, v * 0.85, 0.09, "triangle");
      playGlassTone(ctx, now + 0.11, 410 * pitchVar, v * 0.85, 0.09, "triangle");
    } else {
      playWoodTap(ctx, now, 175 * pitchVar, v, 0.07);
      playWoodTap(ctx, now + 0.11, 210 * pitchVar, v * 0.95, 0.07);
    }
  } else if (event.isCapture) {
    // Deeper, punchier double-impact snap
    if (pack === "glass") {
      playGlassTone(ctx, now, 280 * pitchVar, v, 0.09, "triangle");
      playGlassTone(ctx, now + 0.022, 460 * pitchVar, v * 0.75, 0.08, "sine");
    } else {
      playWoodTap(ctx, now, 145 * pitchVar, v * 1.15, 0.075);
      playWoodTap(ctx, now + 0.024, 260 * pitchVar, v * 0.9, 0.05);
    }
  } else {
    // Standard move: crisp warm thock
    if (pack === "glass") {
      playGlassTone(ctx, now, 390 * pitchVar, v * 0.75, 0.08, "sine");
    } else {
      playWoodTap(ctx, now, 190 * pitchVar, v, 0.06);
    }
  }

  if (event.isCheck) {
    // Crisp resonant metallic ping
    playGlassTone(ctx, now + 0.03, 987.77, v * 0.55, 0.22, "sine");
  }

  // Playful subtle classification accents
  playClassificationAccent(event.classification, pack, volume, muted, 0.055);
}

export function playClassificationAccent(
  classification: MoveClassification | undefined,
  pack: SoundPack,
  volume: number,
  muted: boolean,
  delaySec = 0,
): void {
  if (!classification || muted || pack === "off" || volume <= 0.01) return;
  const ctx = getContext();
  if (!ctx) return;

  const t = ctx.currentTime + delaySec;
  const v = Math.max(0.02, Math.min(1, volume)) * 0.22;

  switch (classification) {
    case "brilliant": {
      // Shimmering crystalline ascending sparkle arpeggio
      [783.99, 987.77, 1174.66, 1567.98].forEach((f, idx) => {
        playGlassTone(ctx, t + idx * 0.05, f, v * 0.85, 0.26, "sine");
      });
      break;
    }
    case "great": {
      // Clean confident two-note chime
      playGlassTone(ctx, t, 659.25, v * 0.8, 0.16, "sine");
      playGlassTone(ctx, t + 0.07, 880.0, v * 0.85, 0.22, "sine");
      break;
    }
    case "tricky": {
      // Playful mischievous marimba/pluck interval
      playGlassTone(ctx, t, 587.33, v * 0.75, 0.12, "triangle");
      playGlassTone(ctx, t + 0.065, 622.25, v * 0.75, 0.16, "triangle");
      break;
    }
    case "blunder":
    case "miss": {
      // Gentle comedic low wooden bonk / downward thud
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(72, t + 0.16);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(v * 1.1, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.18);
      break;
    }
    default:
      break;
  }
}

export function playDrillSuccessSound(pack: SoundPack, volume: number, muted: boolean): void {
  if (muted || pack === "off" || volume <= 0.01) return;
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const v = Math.max(0.02, Math.min(1, volume)) * 0.26;
  [587.33, 739.99, 880, 1174.66].forEach((f, idx) => {
    playGlassTone(ctx, now + idx * 0.055, f, v, 0.28, "sine");
  });
}
