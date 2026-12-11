import EventEmitter from 'eventemitter3';
import { afterEach, expect, it, vi } from 'vitest';

import { wakeAudio } from './audio';

type Manager = EventEmitter & { sounds: unknown[] | null; context: unknown; unlock(): void; destroy(): void };
const { default: BaseManager } = await vi.importActual<{ default: new (game: object) => Manager }>('../node_modules/phaser/src/sound/BaseSoundManager.js');
const { default: WebManager } = await vi.importActual<{ default: { prototype: Pick<Manager, 'unlock' | 'destroy'> } }>('../node_modules/phaser/src/sound/webaudio/WebAudioSoundManager.js');
const boot = vi.hoisted(() => ({ callbacks: undefined as undefined | { preBoot(game: unknown): void; postBoot(game: unknown): void } }));
vi.mock('phaser', () => ({
  AUTO: 'auto', Scale: { RESIZE: 'resize', Events: { RESIZE: 'resize' } }, Scene: class {},
  Game: class { constructor(config: { callbacks: typeof boot.callbacks }) { boot.callbacks = config.callbacks; } },
}));

class Target extends EventTarget {
  private registrations: { type: string; listener: EventListenerOrEventListenerObject; capture: boolean }[] = [];
  get count(): number { return this.registrations.length; }
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, listener, options);
    const capture = typeof options === 'boolean' ? options : options?.capture === true;
    if (listener !== null && !this.registrations.some((entry) => entry.type === type && entry.listener === listener && entry.capture === capture)) {
      this.registrations.push({ type, listener, capture });
    }
  }
  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void {
    super.removeEventListener(type, listener, options);
    const capture = typeof options === 'boolean' ? options : options?.capture === true;
    this.registrations = this.registrations.filter((entry) => entry.type !== type || entry.listener !== listener || entry.capture !== capture);
  }
}

class BrowserManager extends BaseManager {
  override unlock(): void { WebManager.prototype.unlock.call(this); }
  override destroy(): void { WebManager.prototype.destroy.call(this); }
}

afterEach(() => vi.unstubAllGlobals());

it('owns native boot registrations and removes them when destroyed before the first gesture', async () => {
  const page = Object.assign(new Target(), { body: new Target(), documentElement: { lang: '' }, title: '' });
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('location', undefined);
  vi.stubGlobal('WebSocket', undefined);
  vi.stubGlobal('localStorage', { getItem: () => null });
  const context = { state: 'suspended', resume: vi.fn(async () => { throw new DOMException('Refused', 'NotAllowedError'); }),
    close: vi.fn(async () => { context.state = 'closed'; }) };
  const game = {
    events: new EventEmitter(), config: { audio: {} }, cache: { json: new Map(), audio: { exists: () => false } },
    registry: new Map<string, unknown>(), scene: { add: vi.fn() }, sound: undefined as unknown as Manager,
  };
  const sound = new BrowserManager(game);
  Object.assign(sound, { context, locked: true, masterMuteNode: { disconnect: vi.fn() }, masterVolumeNode: { disconnect: vi.fn() } });
  game.sound = sound;
  game.events.once('boot', sound.unlock, sound);
  await import('./main');
  expect(boot.callbacks).toBeDefined();
  boot.callbacks?.preBoot(game);
  game.events.emit('boot');
  boot.callbacks?.postBoot(game);
  expect(page.count).toBeGreaterThan(0);
  expect(page.body.count).toBe(5);

  expect(() => game.events.emit('destroy')).not.toThrow();

  expect(page.count).toBe(0);
  expect(page.body.count).toBe(0);
  expect(game.events.listenerCount('boot')).toBe(0);
  expect(sound.sounds).toBeNull();
  await vi.waitFor(() => expect(sound.context).toBeNull());
});

it('releases a cancelled context registration and isolates a new owner from old promise completion', async () => {
  const page = new Target();
  const pending: (() => void)[] = [];
  const context = { state: 'suspended', resume: () => new Promise<void>((resolve) => pending.push(resolve)) };
  const first = wakeAudio(context, page);
  first.cancel();
  expect(page.count).toBe(0);
  const current = wakeAudio(context, page);
  expect(current).not.toBe(first);
  const registered = page.count;
  expect(registered).toBeGreaterThan(0);
  context.state = 'running';
  pending[0]?.();
  await Promise.resolve();
  await Promise.resolve();
  expect(page.count, 'an old completion cannot release the current owner').toBe(registered);
  pending[1]?.();
  await vi.waitFor(() => expect(page.count).toBe(0));
  current.cancel();
});
