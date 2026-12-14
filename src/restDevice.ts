// What the phone does around a rest: keep the screen on while it runs, then beep and vibrate when it is over.
// Every part is optional in browsers (Wake Lock, Web Audio, vibration), so each one that is missing is skipped and
// logged once; the timer itself still runs.

export interface RestDevice {
  /** A rest started. Call it from the tap that ticked the set: iOS only allows sound set up during a tap. */
  begin(): void;
  /** The rest is over: beep, vibrate, let the screen sleep again. */
  ring(): void;
  /** The rest was skipped or dismissed: let the screen sleep again. */
  release(): void;
}

export interface Clock {
  now(): number;
  /** Calls fn every ms milliseconds until the returned function is called. */
  every(ms: number, fn: () => void): () => void;
}

export const browserClock: Clock = {
  now: () => Date.now(),
  every: (ms, fn) => {
    const h = setInterval(fn, ms);
    return () => clearInterval(h);
  },
};

type Warn = (...args: unknown[]) => void;

export function browserRestDevice(warn: Warn): RestDevice {
  let lock: WakeLockSentinel | null = null, wantLock = false, audio: AudioContext | null = null;
  const missing = new Set<string>();
  const skip = (what: string, why: unknown) => {
    if (missing.has(what)) return;
    missing.add(what);
    warn(`Rest timer: ${what} not available –`, why instanceof Error ? why.message : why);
  };

  const lockScreen = () => {
    if (!('wakeLock' in navigator)) return skip('keeping the screen on', 'no Wake Lock in this browser');
    navigator.wakeLock.request('screen').then(l => {
      if (!wantLock) { l.release(); return; }
      lock = l;
    }, e => skip('keeping the screen on', e));
  };
  const unlockScreen = () => {
    wantLock = false;
    if (lock) lock.release().catch(e => skip('releasing the screen', e));
    lock = null;
  };
  // A screen lock ends when the page is hidden; take it again on return if the rest is still running.
  document.addEventListener('visibilitychange', () => {
    if (wantLock && document.visibilityState === 'visible' && !lock) lockScreen();
  });

  const beep = () => {
    if (!audio) return;
    const t = audio.currentTime;
    for (const at of [0, 0.25, 0.5]) {
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.3, t + at);
      gain.gain.exponentialRampToValueAtTime(0.001, t + at + 0.18);
      osc.connect(gain).connect(audio.destination);
      osc.start(t + at);
      osc.stop(t + at + 0.2);
    }
  };

  return {
    begin() {
      wantLock = true;
      if (!lock) lockScreen();
      if (typeof AudioContext === 'undefined') skip('sound', 'no Web Audio in this browser');
      else {
        audio = audio || new AudioContext();
        if (audio.state === 'suspended') audio.resume().catch(e => skip('sound', e));
      }
    },
    ring() {
      beep();
      if (typeof navigator.vibrate === 'function') navigator.vibrate([300, 150, 300]);
      else skip('vibration', 'not supported on this phone (iPhone browsers do not vibrate)');
      unlockScreen();
    },
    release: unlockScreen,
  };
}
