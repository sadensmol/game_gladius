export type AudioSessionPage = { audioSession?: { type: string } };

// the DOM types of TypeScript lack the Audio Session API that Safari ships
declare global {
  interface Navigator {
    readonly audioSession?: { type: string };
  }
}

export type WakeableAudio = { readonly state: string; resume(): Promise<void> };

export type WakeEvents = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

// iOS starts audio only on these gestures, so the touch that began the tap is not one of them
const WAKE_GESTURES = ['touchend', 'pointerup', 'click', 'keydown'] as const;
const RUNNING = 'running';

// Safari mutes Web Audio in Silent Mode unless the page asks for the playback role
export function allowSoundInSilentMode(page: AudioSessionPage): void {
  if (page.audioSession !== undefined) {
    page.audioSession.type = 'playback';
  }
}

const waking = new WeakSet<WakeableAudio>();

export function wakeAudio(context: WakeableAudio, page: WakeEvents, onRefusedGesture?: () => void): void {
  if (context.state === RUNNING || waking.has(context)) {
    return;
  }
  waking.add(context);
  const stopWhenRunning = (): void => {
    if (context.state !== RUNNING) {
      return;
    }
    for (const gesture of WAKE_GESTURES) {
      page.removeEventListener(gesture, tryResume, true);
    }
    waking.delete(context);
  };
  // a refused try only means this event gave no permission; the next gesture tries again
  const tryResume = (event?: Event): void => {
    void context.resume().then(stopWhenRunning, () => {
      if (event !== undefined) {
        onRefusedGesture?.();
      }
    });
  };
  for (const gesture of WAKE_GESTURES) {
    page.addEventListener(gesture, tryResume, true);
  }
  tryResume();
}
