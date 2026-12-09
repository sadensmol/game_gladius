import { describe, expect, it, vi } from 'vitest';

import { allowSoundInSilentMode, wakeAudio } from './audio';

const PLAYBACK = 'playback';
// Safari's audio session starts in the "auto" type, which Web Audio treats as "ambient"
const SAFARI_START_TYPE = 'auto';
const SESSION_TYPES = ['auto', 'playback', 'transient', 'transient-solo', 'ambient', 'play-and-record'];
const GESTURES = ['touchend', 'pointerup', 'click', 'keydown'] as const;

type ResumeOutcome = 'stays-asleep' | 'runs' | 'refused';

// as strict as an AudioContext: the state changes only when the resume promise settles
class FakeAudio {
  state: string;
  resumes = 0;

  constructor(
    state: string,
    private readonly outcomeOf: (resume: number) => ResumeOutcome,
  ) {
    this.state = state;
  }

  resume(): Promise<void> {
    this.resumes += 1;
    const outcome = this.outcomeOf(this.resumes);
    if (outcome === 'refused') {
      return Promise.reject(new DOMException('resume needs a user gesture', 'NotAllowedError'));
    }
    if (outcome === 'runs') {
      return Promise.resolve().then(() => {
        this.state = 'running';
      });
    }
    return Promise.resolve();
  }
}

type Registration = { type: string; listener: EventListenerOrEventListenerObject; capture: boolean };

// a real EventTarget that also counts the listeners still attached
class FakePage extends EventTarget {
  private readonly registrations: Registration[] = [];

  get listenerCount(): number {
    return this.registrations.length;
  }

  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: AddEventListenerOptions | boolean): void {
    super.addEventListener(type, listener, options);
    if (listener === null) {
      return;
    }
    const capture = typeof options === 'boolean' ? options : (options?.capture ?? false);
    if (this.find(type, listener, capture) !== undefined) {
      return;
    }
    const registration = { type, listener, capture };
    this.registrations.push(registration);
    if (typeof options === 'object') {
      options.signal?.addEventListener('abort', () => this.forget(registration));
      if (options.once === true) {
        super.addEventListener(type, () => this.forget(registration), { once: true, capture });
      }
    }
  }

  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: EventListenerOptions | boolean): void {
    super.removeEventListener(type, listener, options);
    if (listener === null) {
      return;
    }
    const capture = typeof options === 'boolean' ? options : (options?.capture ?? false);
    const registration = this.find(type, listener, capture);
    if (registration !== undefined) {
      this.forget(registration);
    }
  }

  private find(type: string, listener: EventListenerOrEventListenerObject, capture: boolean): Registration | undefined {
    return this.registrations.find((r) => r.type === type && r.listener === listener && r.capture === capture);
  }

  private forget(registration: Registration): void {
    const index = this.registrations.indexOf(registration);
    if (index >= 0) {
      this.registrations.splice(index, 1);
    }
  }
}

// proving that nothing more happens needs a pause: every pending promise settles within it
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe('allowSoundInSilentMode', () => {
  it('asks the audio session for the playback type', () => {
    const page = { audioSession: { type: SAFARI_START_TYPE } };

    allowSoundInSilentMode(page);

    expect(page.audioSession.type).toBe(PLAYBACK);
  });

  it('sets the type on the page own audio session, whose type is an accessor that accepts only known types', () => {
    class AudioSession {
      #type = SAFARI_START_TYPE;

      get type(): string {
        return this.#type;
      }

      set type(value: string) {
        if (!SESSION_TYPES.includes(value)) {
          throw new TypeError(`unknown audio session type ${value}`);
        }
        this.#type = value;
      }
    }
    const session = new AudioSession();
    const page = { audioSession: session };

    allowSoundInSilentMode(page);

    expect(page.audioSession, 'the page keeps its own audio session').toBe(session);
    expect(session.type).toBe(PLAYBACK);
  });
});

describe('wakeAudio', () => {
  it('asks asleep audio to start right away', () => {
    const audio = new FakeAudio('suspended', () => 'stays-asleep');

    wakeAudio(audio, new FakePage());

    expect(audio.resumes).toBe(1);
  });

  it('asks interrupted audio to start right away, like asleep audio', () => {
    const audio = new FakeAudio('interrupted', () => 'stays-asleep');

    wakeAudio(audio, new FakePage());

    expect(audio.resumes).toBe(1);
  });

  for (const gesture of GESTURES) {
    it(`asks asleep audio to start again on a ${gesture}`, async () => {
      const audio = new FakeAudio('suspended', () => 'stays-asleep');
      const page = new FakePage();
      wakeAudio(audio, page);
      await settle();
      const before = audio.resumes;

      page.dispatchEvent(new Event(gesture));

      await vi.waitFor(() => {
        expect(audio.resumes - before, `resumes after a ${gesture}`).toBe(1);
      });
    });
  }

  it('keeps listening after a refused try and asks again on the next finger lift', async () => {
    const audio = new FakeAudio('suspended', () => 'refused');
    const page = new FakePage();
    wakeAudio(audio, page);
    await settle();

    page.dispatchEvent(new Event('touchend'));

    await vi.waitFor(() => {
      expect(audio.resumes, 'resumes after a refused try and a finger lift').toBe(2);
    });
  });

  it('tries on each later gesture until the audio runs, then stops listening and asks no more', async () => {
    const audio = new FakeAudio('suspended', (resume) => (resume < 3 ? 'stays-asleep' : 'runs'));
    const page = new FakePage();
    wakeAudio(audio, page);
    await settle();

    page.dispatchEvent(new Event('touchend'));
    await settle();
    page.dispatchEvent(new Event('keydown'));

    await vi.waitFor(() => {
      expect(audio.state, 'the audio runs').toBe('running');
      expect(page.listenerCount, 'listeners left on the page').toBe(0);
    });
    expect(audio.resumes, 'resumes until the audio runs').toBe(3);

    for (const gesture of GESTURES) {
      page.dispatchEvent(new Event(gesture));
    }
    await settle();

    expect(audio.resumes, 'resumes after the audio runs').toBe(3);
  });

  it('adds no second set of listeners when it is called again while the audio still sleeps', async () => {
    const audio = new FakeAudio('suspended', () => 'stays-asleep');
    const page = new FakePage();
    wakeAudio(audio, page);
    wakeAudio(audio, page);
    await settle();
    const before = audio.resumes;

    page.dispatchEvent(new Event('touchend'));
    await settle();

    expect(audio.resumes - before, 'resumes after one finger lift').toBe(1);
  });
});
