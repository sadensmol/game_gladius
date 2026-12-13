export type AudioSessionPage = { audioSession?: { type: string } };

// the DOM types of TypeScript lack the Audio Session API that Safari ships
declare global {
  interface Navigator {
    readonly audioSession?: { type: string };
  }
}

export type WakeableAudio = { readonly state: string; resume(): Promise<void> };

type GestureTarget = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

export type WakeEvents = GestureTarget & { readonly body?: GestureTarget };

export type AudioRecovery = { readonly unlock: () => void; readonly cancel: () => void };

// native unlock also attempts down events; a refused down must re-arm before the allowed release
const WAKE_GESTURES = ['touchstart', 'touchend', 'mousedown', 'mouseup', 'pointerup', 'click', 'keydown'] as const;
const RUNNING = 'running';

// Safari mutes Web Audio in Silent Mode unless the page asks for the playback role
export function allowSoundInSilentMode(page: AudioSessionPage): void {
  if (page.audioSession !== undefined) {
    page.audioSession.type = 'playback';
  }
}

const waking = new WeakMap<WakeableAudio, AudioRecovery & { readonly wake: () => void }>();

export function wakeAudio(context: WakeableAudio, page: WakeEvents, onRefusedGesture?: () => void): AudioRecovery {
  const existing = waking.get(context);
  if (existing !== undefined) {
    existing.wake();
    return existing;
  }
  let cancelled = false;
  let listening = false;
  const resume = context.resume.bind(context);
  const pending = new Set<() => void>();
  const native: { type: string; listener: EventListenerOrEventListenerObject; capture: boolean }[] = [];
  let restoreResume: (() => void) | undefined;
  const stopListening = (): void => {
    for (const gesture of WAKE_GESTURES) {
      page.removeEventListener(gesture, tryResume, true);
    }
    listening = false;
  };
  const cancel = (): void => {
    if (cancelled) return;
    cancelled = true;
    stopListening();
    restoreResume?.();
    for (const registration of native) {
      page.body?.removeEventListener(registration.type, registration.listener, registration.capture);
    }
    native.length = 0;
    for (const abort of [...pending]) abort();
    onRefusedGesture = undefined;
    waking.delete(context);
  };
  const unlock = (): void => {
    if (cancelled || onRefusedGesture === undefined) return;
    const body = page.body;
    if (body === undefined) {
      onRefusedGesture();
      return;
    }
    const add = body.addEventListener;
    body.addEventListener = (type, listener, options) => {
      if (listener !== null) native.push({ type, listener, capture: typeof options === 'boolean' ? options : options?.capture === true });
      add.call(body, type, listener, options);
    };
    try {
      onRefusedGesture();
    } finally {
      body.addEventListener = add;
    }
  };
  const ownedResume = (): Promise<void> => new Promise((resolve, reject) => {
    if (cancelled) {
      reject(new DOMException('Audio recovery cancelled', 'AbortError'));
      return;
    }
    const abort = (): void => {
      pending.delete(abort);
      reject(new DOMException('Audio recovery cancelled', 'AbortError'));
    };
    pending.add(abort);
    try {
      resume().then(() => {
        pending.delete(abort);
        if (!cancelled) resolve();
      }, (error: unknown) => {
        pending.delete(abort);
        reject(error);
      });
    } catch (error) {
      pending.delete(abort);
      reject(error);
    }
  });
  const tryResume = (event?: Event): void => {
    if (cancelled || context.state === 'closed') return;
    if (event !== undefined && restoreResume === undefined) {
      // native body handlers run in this dispatch too; cancellation must settle their resume promises as refusal
      const previous = context.resume;
      context.resume = ownedResume;
      const restore = (): void => {
        if (context.resume === ownedResume) context.resume = previous;
        restoreResume = undefined;
      };
      restoreResume = restore;
      queueMicrotask(restore);
    }
    void ownedResume().then(() => {
      if (!cancelled && context.state === RUNNING) stopListening();
    }, () => {
      if (!cancelled && event !== undefined) unlock();
    });
  };
  const recovery = {
    cancel, unlock,
    wake: (): void => {
      if (cancelled) return;
      if (context.state === 'closed') {
        cancel();
        return;
      }
      if (context.state === RUNNING) {
        stopListening();
        return;
      }
      if (listening) return;
      listening = true;
      for (const gesture of WAKE_GESTURES) {
        page.addEventListener(gesture, tryResume, true);
      }
      tryResume();
    },
  };
  waking.set(context, recovery);
  recovery.wake();
  return recovery;
}
