const SOUND_STORAGE_KEY = "califit.sound.v1";

let sharedAudioCtx: AudioContext | null = null;
let audioVisibilityHooked = false;

function hookAudioVisibility(): void {
  if (audioVisibilityHooked || typeof document === "undefined") {
    return;
  }
  audioVisibilityHooked = true;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && sharedAudioCtx !== null && sharedAudioCtx.state === "running") {
      void sharedAudioCtx.suspend().catch(() => undefined);
    }
  });
}

function disconnectAfterStop(osc: OscillatorNode, gain: GainNode): void {
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
}

export function isSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    return raw !== "0";
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Speicher nicht verfügbar (z. B. privater Modus)
  }
}

function sharedAudio(): AudioContext | null {
  if (!isSoundEnabled() || typeof window === "undefined") {
    return null;
  }
  const Ctx = window.AudioContext;
  if (Ctx === undefined) {
    return null;
  }
  try {
    if (sharedAudioCtx === null || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new Ctx();
      hookAudioVisibility();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function playCoin(): void {
  const ctx = sharedAudio();
  if (ctx === null) {
    return;
  }
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(990, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    disconnectAfterStop(osc, gain);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // Auch ohne Ton problemlos weiter.
  }
}

export function playGoalChime(): void {
  const ctx = sharedAudio();
  if (ctx === null) {
    return;
  }
  try {
    const notes = [
      { freq: 587.33, at: 0, dur: 0.12 },
      { freq: 880, at: 0.09, dur: 0.24 },
    ];
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      const start = ctx.currentTime + note.at;
      osc.frequency.setValueAtTime(note.freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.055, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      disconnectAfterStop(osc, gain);
      osc.start(start);
      osc.stop(start + note.dur + 0.02);
    }
  } catch {
    // Auch ohne Ton problemlos weiter.
  }
}

export function playUniqueFanfare(): void {
  const ctx = sharedAudio();
  if (ctx === null) {
    return;
  }
  try {
    const notes = [
      { freq: 523.25, at: 0, dur: 0.14 },
      { freq: 659.25, at: 0.1, dur: 0.14 },
      { freq: 783.99, at: 0.2, dur: 0.16 },
      { freq: 1046.5, at: 0.31, dur: 0.45 },
      { freq: 1318.5, at: 0.34, dur: 0.42 },
    ];
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.at >= 0.3 ? "triangle" : "sine";
      const start = ctx.currentTime + note.at;
      osc.frequency.setValueAtTime(note.freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.065, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      disconnectAfterStop(osc, gain);
      osc.start(start);
      osc.stop(start + note.dur + 0.02);
    }
  } catch {
    // Auch ohne Ton problemlos weiter.
  }
}
