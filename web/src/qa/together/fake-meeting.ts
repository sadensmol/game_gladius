import { expect, vi } from 'vitest';

import { BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE } from '../../assets';
import { type Meeting, MEETING_KEY } from '../../meet/meeting';
import type { OtherPlayer, SharedCharacter } from '../../meet/wire';
import { pushUpButtonPlace } from '../../scenes/club';
import { buttonLayout, handPlace, TrainingScene } from '../../scenes/training';
import type { FakeGame, Shown } from '../club-entrance/fake-game';

const FRAME_MS = 50;
const SAME_PLACE = 0.5;

// the other player is a boy, so the tests know him from the girl who plays
export const BOY_PLAYER: OtherPlayer = { id: 7, x: 0.5, pose: 'stand', gender: 'boy', age: 30, kimono: 'blue' };

type Handler = (...args: unknown[]) => void;
type Svg = (key: string, url: string, size?: object) => unknown;

// the other players that the server would name, and what the game would send
export class FakeMeeting implements Meeting {
  players: readonly OtherPlayer[] = [];
  comingFives: number[] = [];
  readonly sent: { readonly place: string; readonly character: SharedCharacter }[] = [];
  readonly given: number[] = [];
  aways = 0;

  readonly others = (): readonly OtherPlayer[] => this.players;
  readonly here = (place: string, character: SharedCharacter): void => {
    this.sent.push({ place, character: { ...character } });
  };
  readonly away = (): void => {
    this.aways += 1;
  };
  readonly giveFive = (to: number): void => {
    this.given.push(to);
  };
  readonly takeFives = (): readonly number[] => this.comingFives.splice(0);
}

// loads also after the start of a screen, as in Phaser: from start() on, and ready at a later frame
class LateLoader {
  private waiting: string[] = [];
  private isStarted = false;
  private listeners: { readonly event: string; readonly handler: Handler; readonly context: unknown; readonly isOnce: boolean }[] = [];

  constructor(
    private readonly keys: Set<string>,
    private readonly load: Svg,
  ) {}

  svg(key: string, url: string, size?: object): this {
    if (!this.keys.has(key)) {
      this.load(key, url, size);
      this.waiting.push(key);
    }
    return this;
  }

  audio(): this {
    return this;
  }

  on(event: string, handler: Handler, context?: unknown): this {
    this.listeners.push({ event, handler, context, isOnce: false });
    return this;
  }

  once(event: string, handler: Handler, context?: unknown): this {
    this.listeners.push({ event, handler, context, isOnce: true });
    return this;
  }

  off(event: string, handler?: Handler): this {
    this.listeners = this.listeners.filter((listener) => listener.event !== event || (handler !== undefined && listener.handler !== handler));
    return this;
  }

  start(): void {
    this.isStarted = true;
  }

  isLoading(): boolean {
    return this.isStarted;
  }

  finish(): void {
    if (!this.isStarted) {
      return;
    }
    this.isStarted = false;
    const loaded = this.waiting;
    this.waiting = [];
    for (const key of loaded) {
      this.keys.add(key);
    }
    for (const key of loaded) {
      this.emit(`filecomplete-svg-${key}`, [key, 'svg']);
      this.emit('filecomplete', [key, 'svg']);
    }
    this.emit('complete', [this, loaded.length, 0]);
  }

  private emit(event: string, args: readonly unknown[]): void {
    const called = this.listeners.filter((listener) => listener.event === event);
    this.listeners = this.listeners.filter((listener) => !called.includes(listener) || !listener.isOnce);
    for (const { handler, context } of called) {
      handler.apply(context, [...args]);
    }
  }
}

// puts the meeting into the registry of every screen that a test opens, until vi.restoreAllMocks()
export function meetIn(meeting: Meeting): void {
  const { preload, create, update } = TrainingScene.prototype;
  // a picture stays loaded in the next rooms of the same game
  const loadedKeys = new WeakMap<TrainingScene, Set<string>>();
  const loaders = new WeakMap<TrainingScene, LateLoader>();
  const keysOf = (scene: TrainingScene): Set<string> => {
    const keys = loadedKeys.get(scene) ?? new Set<string>();
    loadedKeys.set(scene, keys);
    return keys;
  };
  vi.spyOn(TrainingScene.prototype, 'preload').mockImplementation(function (this: TrainingScene) {
    const { svg } = this.load;
    const keys = keysOf(this);
    Object.assign(this.load, {
      svg: (key: string, url: string, size?: object) => {
        keys.add(key);
        return Reflect.apply(svg, this.load, [key, url, size]);
      },
    });
    preload.call(this);
    Object.assign(this.load, { svg });
  });
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const { registry, load } = this;
    const keys = keysOf(this);
    const loader = new LateLoader(keys, (key, url, size) => Reflect.apply(load.svg, load, [key, url, size]));
    const get = (key: string): unknown => (key === MEETING_KEY ? meeting : registry.get(key));
    loaders.set(this, loader);
    Object.assign(this, {
      registry: { get, has: (key: string) => get(key) !== undefined },
      load: loader,
      textures: { exists: (key: string) => keys.has(key) },
    });
    create.apply(this, args);
  });
  vi.spyOn(TrainingScene.prototype, 'update').mockImplementation(function (this: TrainingScene, ...args) {
    loaders.get(this)?.finish();
    update.apply(this, args);
  });
}

// the real time runs along
export function live(game: FakeGame, ms: number): void {
  for (let passed = 0; passed < ms; passed += FRAME_MS) {
    vi.advanceTimersByTime(FRAME_MS);
    game.run(FRAME_MS, FRAME_MS);
  }
}

export function otherBodies(game: FakeGame): readonly Shown[] {
  return [BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE].flatMap((picture) => game.pictures(picture)).filter(({ depth }) => depth === -1.5);
}

// the body of the only other character
export function otherBody(game: FakeGame): Shown {
  const bodies = otherBodies(game);
  const [body] = bodies;
  expect(bodies, `${game.room}: other characters`).toHaveLength(1);
  if (body === undefined) {
    throw new Error(`no other character in ${game.room}`);
  }
  return body;
}

// the round buttons that are no arrow, no settings, no food and no hand of a door
export function otherHands(game: FakeGame): readonly Shown[] {
  const { width, height } = game.window;
  const known = [
    ...Object.values(buttonLayout(width, height)),
    pushUpButtonPlace(width, height),
    ...(['door', 'leftDoor', 'trainDoor', 'restaurant'] as const).map((part) => handPlace(part, width, height)),
  ];
  return game
    .shown()
    .filter(({ kind, interactive, x, y }) => kind === 'circle' && interactive && known.every((place) => Math.hypot(place.x - x, place.y - y) > SAME_PLACE));
}
