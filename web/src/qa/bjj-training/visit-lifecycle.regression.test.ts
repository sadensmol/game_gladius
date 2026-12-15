import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { TRAINER_START } from '../../assets';
import { type Character, CHARACTER_REGISTRY_KEY } from '../../character';
import { saveCharacterDraft } from '../../character-memory';
import { CharacterSetupScene } from '../../scenes/character-setup';
import { CHARACTER_SETUP_SCENE_KEY, TRAINING_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout, TrainingScene } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { boxOf, FakeGame } from '../club-entrance/fake-game';
import { stubDevice } from '../notices/fake-setup-screen';
import { nativeHud } from '../school98/native-hud';

const runtime = vi.hoisted(() => ({ configure: undefined as ((owner: object, property: string, value: object) => object) | undefined }));

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Scene: class {
    constructor() {
      for (const property of ['events', 'scene', 'sound']) {
        let stored: object;
        Object.defineProperty(this, property, {
          get: () => stored,
          set: (value: object) => { stored = runtime.configure?.(this, property, value) ?? value; },
        });
      }
    }
  },
}));

const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };
type Listener = { readonly event: string; readonly call: () => void; readonly once: boolean };
type Drawn = { readonly kind: string; readonly x: number; readonly y: number; readonly words: string; readonly taps: (() => void)[] };

function chain<T extends object>(target: T): T {
  const self: T = new Proxy(target, { get: (object, key) => key in object ? Reflect.get(object, key) : () => self });
  return self;
}

class Cue {
  isPlaying = false;
  isPaused = false;
  pendingRemove = false;
  private readonly completed: (() => void)[] = [];
  private readonly destroyed: (() => void)[] = [];

  constructor(readonly key: string, private readonly playAsset: () => boolean = () => true) {}
  play(): boolean { this.isPlaying = true; return this.playAsset(); }
  stop(): this { this.isPlaying = false; this.isPaused = false; return this; }
  pause(): this { if (this.isPlaying) { this.isPaused = true; this.isPlaying = false; } return this; }
  resume(): this { if (this.isPaused) { this.isPlaying = true; this.isPaused = false; } return this; }
  once(event: string, callback: () => void, context?: object): this {
    if (event === 'complete') this.completed.push(() => callback.call(context));
    if (event === 'destroy') this.destroyed.push(() => callback.call(context));
    return this;
  }
  complete(): void { this.isPlaying = false; for (const callback of this.completed.splice(0)) callback(); }
  destroy(): void {
    if (this.pendingRemove) return;
    this.stop(); this.pendingRemove = true;
    for (const callback of this.destroyed.splice(0)) callback();
    this.completed.length = 0;
  }
}

class ClubApplication {
  game!: FakeGame;
  training!: TrainingScene;
  stopped = false;
  paused = false;
  readonly cues: Cue[] = [];
  readonly globalAudioCalls: string[] = [];
  readonly background = new Cue('qa-location-music');
  readonly registry = new Map<string, unknown>([[CHARACTER_REGISTRY_KEY, PLAYER]]);
  private managed: Cue[] = [];
  private readonly listeners = new Map<object, Listener[]>();
  private readonly queued: (() => void)[] = [];
  private setup: CharacterSetupScene | undefined;
  private setupData: NonNullable<Parameters<CharacterSetupScene['create']>[0]> = {};
  private drawn: Drawn[] = [];
  private hud: ReturnType<typeof nativeHud> | undefined;

  constructor() {
    runtime.configure = (owner, property, value) => this.configure(owner, property, value);
    this.background.play();
    this.managed.push(this.background);
    this.enterClub();
  }

  private emit(owner: object, event: string): void {
    const listeners = this.listeners.get(owner) ?? [];
    this.listeners.set(owner, listeners.filter((listener) => !listener.once || listener.event !== event));
    for (const listener of listeners.filter((listener) => listener.event === event)) listener.call();
  }

  private configure(owner: object, property: string, value: object): object {
    if (!(owner instanceof TrainingScene) && !(owner instanceof CharacterSetupScene)) return value;
    if (owner instanceof TrainingScene) this.training = owner;
    if (property === 'events') {
      const add = (event: string, call: () => void, once: boolean) => {
        this.listeners.set(owner, [...(this.listeners.get(owner) ?? []), { event, call, once }]);
        return value;
      };
      return Object.assign(value, {
        on: (event: string, call: () => void) => add(event, call, false),
        once: (event: string, call: () => void) => add(event, call, true),
        off: (event: string, call: () => void) => { this.listeners.set(owner, (this.listeners.get(owner) ?? []).filter((listener) => listener.event !== event || listener.call !== call)); return value; },
      });
    }
    if (property === 'scene') {
      const plugin = Object.assign(value, {
        launch: (key: string, data?: object) => { this.queued.push(() => this.openSetup(key, data)); return value; },
        sleep: () => { this.queued.push(() => { this.paused = true; }); return value; },
        start: (key: string, data?: object) => {
          this.queued.push(() => {
            this.emit(owner, 'shutdown');
            if (owner === this.training) this.stopped = true;
            if (key === CHARACTER_SETUP_SCENE_KEY) this.openSetup(key, data);
            else {
              assert.equal(key, TRAINING_SCENE_KEY);
              const room = data !== undefined && 'room' in data ? data.room : undefined;
              assert.equal(room, 'bedroom');
              if (!this.stopped) this.emit(this.training, 'shutdown');
              this.openRoom('bedroom');
            }
          });
          return value;
        },
        wake: (key: string) => {
          this.queued.push(() => { assert.equal(key, TRAINING_SCENE_KEY); this.stopped = false; this.paused = false; this.emit(this.training, 'wake'); });
          return value;
        },
        stop: () => { this.queued.push(() => this.emit(owner, 'shutdown')); return value; },
        setVisible: () => value,
      });
      if (owner instanceof TrainingScene) {
        this.hud = nativeHud(owner, plugin);
        return this.hud.plugin;
      }
      return plugin;
    }
    if (property === 'sound') {
      const addAsset = (value as { add: (key: string) => { play: () => boolean } }).add.bind(value);
      const add = (key: string): Cue => {
        const asset = addAsset(key);
        const cue = new Cue(key, () => asset.play());
        this.cues.push(cue);
        this.managed.push(cue);
        return cue;
      };
      return Object.assign(value, {
        add,
        remove: (cue: Cue) => {
          if (!this.managed.includes(cue)) return false;
          cue.destroy(); this.managed = this.managed.filter((other) => other !== cue); return true;
        },
        play: (key: string) => { const cue = add(key); cue.once('complete', cue.destroy, cue); return cue.play(); },
        get: (key: string) => this.managed.find((cue) => cue.key === key) ?? null,
        getAll: (key?: string) => this.managed.filter((cue) => key === undefined || cue.key === key),
        stopByKey: (key: string) => { for (const cue of this.managed.filter((cue) => cue.key === key)) cue.stop(); },
        ...Object.fromEntries(['stopAll', 'removeAll', 'destroy'].map((method) => [method, () => {
          this.globalAudioCalls.push(method);
          for (const cue of this.managed) cue.destroy();
        }])),
      });
    }
    return value;
  }

  private openRoom(room: 'club' | 'bedroom'): void {
    this.paused = false;
    this.stopped = false;
    this.game = new FakeGame({ room, from: room === 'club' ? 'clubStreet' : undefined, kimonoOn: room === 'club' }, {
      clock: clockAt('tuesday', 9), player: PLAYER,
    });
  }

  enterClub(): void {
    if (this.game !== undefined && !this.stopped) this.emit(this.training, 'shutdown');
    this.openRoom('club');
  }

  private openSetup(key: string, data?: object): void {
    assert.equal(key, CHARACTER_SETUP_SCENE_KEY);
    this.setupData = data ?? {};
    this.drawn = [];
    const draw = (kind: string, x = 0, y = 0, words = ''): object => {
      const item: Drawn = { kind, x, y, words, taps: [] };
      this.drawn.push(item);
      const handle: object = chain({ x, y, width: 0, height: 0, on: (event: string, callback: () => void) => { if (event === 'pointerdown') item.taps.push(callback); return handle; } });
      return handle;
    };
    const setup = this.setup ??= new CharacterSetupScene();
    Object.assign(setup, {
      add: chain({
        rectangle: (x: number, y: number) => draw('rectangle', x, y),
        text: (x: number, y: number, words: string) => draw('text', x, y, words),
        image: (x: number, y: number) => draw('image', x, y),
        circle: (x: number, y: number) => draw('other', x, y),
        container: () => draw('other'),
        dom: (x: number, y: number) => draw('other', x, y),
      }),
      cameras: { main: { setBackgroundColor: () => undefined } },
      scale: chain({ width: 720, height: 1280 }),
      events: chain({}), input: chain({}), tweens: chain({}), scene: chain({}),
      registry: { get: (key: string) => this.registry.get(key), set: (key: string, value: unknown) => this.registry.set(key, value) },
    });
    setup.create(this.setupData);
  }

  done(): void {
    const label = this.drawn.find((item) => item.kind === 'text' && item.words === 'Done');
    assert(label !== undefined, 'the actual setup scene must offer Done');
    const button = this.drawn.find((item) => item.kind === 'rectangle' && item.x === label.x && item.y === label.y && item.taps.length > 0);
    assert(button !== undefined);
    for (const callback of button.taps) callback();
    this.flush();
  }

  private flush(): void { while (this.queued.length > 0) this.queued.shift()?.(); this.hud?.update(); }

  settings(): void { this.game.tap(buttonLayout(this.game.window.width, this.game.window.height).settings); this.flush(); }

  freshSetup(): void { this.openSetup(CHARACTER_SETUP_SCENE_KEY, { resumeTraining: false }); }

  leaveVisit(): void { this.emit(this.training, 'shutdown'); this.stopped = true; }

  step(): void {
    if (!this.paused && !this.stopped) this.game.run(100);
    this.flush();
    this.managed = this.managed.filter((cue) => !cue.pendingRemove);
  }

  until(reached: () => boolean): void {
    for (let ms = 0; ms < 120_000 && !reached(); ms += 100) this.step();
    expect(reached(), 'the requested lifecycle state must be reached').toBe(true);
  }

  tap(words: string): void {
    const command = this.game.shown().find((shown) => shown.kind === 'text' && shown.text === words);
    assert(command !== undefined, `${words} must be available`);
    const { left, top, width, height } = boxOf(command);
    this.game.tap({ x: left + width / 2, y: top + height / 2 });
    this.flush();
  }

  currentStart(): Cue | undefined { return this.cues.filter((cue) => cue.key === TRAINER_START.en.key).at(-1); }
}

beforeEach(() => {
  stubDevice();
  const stored = new Map<string, string>([['gladius.language', 'en']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) });
  saveCharacterDraft(PLAYER);
});

afterEach(() => { runtime.configure = undefined; vi.unstubAllGlobals(); });

describe('consecutive club visit lifecycles', () => {
  it.each([
    'retains the club after lesson settings then ordinary settings reuse retained scene data (B1)',
    'returns to a fresh bedroom after lesson settings then ordinary settings reuse retained scene data (B1)',
  ])('%s', () => {
    const app = new ClubApplication();
    app.until(() => app.currentStart()?.isPlaying === true);
    app.currentStart()?.complete();
    app.until(() => app.game.texts().includes('Practice'));
    app.tap('Practice');
    app.settings();
    expect(app.paused).toBe(true);
    app.done();
    expect(app.stopped).toBe(false);
    expect(app.game.room).toBe('club');
    app.tap('Close');
    const previous = app.game;
    app.settings();
    expect(app.paused).toBe(true);
    expect(app.stopped).toBe(false);
    app.done();
    expect({ room: app.game.room, sameScene: app.game === previous, stopped: app.stopped }).toEqual({ room: 'club', sameScene: true, stopped: false });
    expect({ room: app.game.room, freshScene: app.game !== previous, stopped: app.stopped }).toEqual({ room: 'club', freshScene: false, stopped: false });
    app.freshSetup();
    app.done();
    expect({ room: app.game.room, freshScene: app.game !== previous, stopped: app.stopped }).toEqual({ room: 'bedroom', freshScene: true, stopped: false });
  });

  it('waits for the current trainer-start cue after interruption and destroys only owned cues (B2)', () => {
    const app = new ClubApplication();
    app.until(() => app.currentStart()?.isPlaying === true);
    const first = app.currentStart();
    assert(first !== undefined);
    expect(app.game.texts()).not.toContain('Practice');
    app.settings();
    expect(app.paused).toBe(true);
    expect(app.stopped).toBe(false);
    expect(first.isPaused).toBe(true);
    app.done();
    expect(app.game.room).toBe('club');
    expect(first.isPlaying).toBe(true);
    app.leaveVisit();
    expect(first.pendingRemove, 'real visit exit disposes the old owned cue').toBe(true);
    app.enterClub();
    app.until(() => app.currentStart() !== first && app.currentStart()?.isPlaying === true);
    const current = app.currentStart();
    assert(current !== undefined);
    app.step();
    expect({
      practice: app.game.texts().includes('Practice'), currentPlaying: current.isPlaying,
      interruptedCueDestroyed: first.pendingRemove, backgroundPlaying: app.background.isPlaying, globalAudioCalls: app.globalAudioCalls,
    }).toEqual({ practice: false, currentPlaying: true, interruptedCueDestroyed: true, backgroundPlaying: true, globalAudioCalls: [] });
    current.complete();
    app.until(() => !current.isPlaying && app.game.texts().includes('Practice'));
    app.leaveVisit();
    expect(current.pendingRemove, 'cleanup destroys the owned current cue').toBe(true);
    expect(app.background.isPlaying).toBe(true);
    expect(app.globalAudioCalls).toEqual([]);
  });
});
