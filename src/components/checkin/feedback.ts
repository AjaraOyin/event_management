"use client";

/** Short success / error sounds generated with WebAudio (no audio files to load) + vibration. */
let ctx: AudioContext | null = null;

function tone(freq: number, start: number, duration: number, type: OscillatorType = "sine") {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
  gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + duration + 0.02);
}

/** Must be called from a user gesture once (iOS only allows audio after a tap). */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function feedback(kind: "success" | "warning" | "error") {
  try {
    if (kind === "success") {
      tone(880, 0, 0.12);
      tone(1320, 0.12, 0.18);
      navigator.vibrate?.(120);
    } else if (kind === "warning") {
      tone(660, 0, 0.18, "triangle");
      tone(660, 0.24, 0.18, "triangle");
      navigator.vibrate?.([100, 80, 100]);
    } else {
      tone(220, 0, 0.35, "square");
      navigator.vibrate?.([250, 100, 250]);
    }
  } catch {
    /* sound and vibration are best-effort */
  }
}
