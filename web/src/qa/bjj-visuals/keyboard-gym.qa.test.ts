import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { MEETING_KEY, type Meeting } from '../../meet/meeting';
import type { OtherPlayer, SharedCharacter } from '../../meet/wire';
import { onNotice, type Notice } from '../../notices';
import { buttonLayout, TrainingScene } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { FakeGame, type Shown } from '../club-entrance/fake-game';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const WALK_MS = 12_000;
const FRAME_MS = 40;
const notices: (Notice | undefined)[] = [];
onNotice((notice) => { notices.push(notice); });

class Emitter {
  private readonly listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  on(event: string, callback: (...args: unknown[]) => void): this {
    const callbacks = this.listeners.get(event) ?? new Set();
    callbacks.add(callback);
    this.listeners.set(event, callbacks);
    return this;
  }
  off(event: string, callback: (...args: unknown[]) => void): this { this.listeners.get(event)?.delete(callback); return this; }
  emit(event: string, ...args: unknown[]): void { for (const callback of this.listeners.get(event) ?? []) callback(...args); }
}

class PeerMeeting implements Meeting {
  players: readonly OtherPlayer[] = [];
  readonly sent: SharedCharacter[] = [];
  readonly given: number[] = [];
  others = (): readonly OtherPlayer[] => this.players;
  here = (_place: string, character: SharedCharacter): void => { this.sent.push({ ...character }); };
  away = (): void => undefined;
  giveFive = (id: number): void => { this.given.push(id); };
  takeFives = (): readonly number[] => [];
}

type Runtime = {
  readonly scene: TrainingScene;
  readonly keyboard: Emitter;
  readonly events: Emitter;
  readonly meeting: PeerMeeting;
  paused: boolean;
  resume: (() => void) | undefined;
};
const runtimes: Runtime[] = [];

beforeEach(() => {
  notices.length = 0;
  runtimes.length = 0;
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const runtime: Runtime = { scene: this, keyboard: new Emitter(), events: new Emitter(), meeting: new PeerMeeting(), paused: false, resume: undefined };
    runtimes.push(runtime);
    const get = this.registry.get.bind(this.registry);
    this.registry.get = (key: string) => key === MEETING_KEY ? runtime.meeting : get(key);
    Object.assign(this, { input: { keyboard: runtime.keyboard }, game: { events: runtime.events }, textures: { exists: () => true } });
    const on = this.events.on.bind(this.events);
    this.events.on = (event, callback, ...rest) => {
      if (event === 'resume') runtime.resume = () => { runtime.paused = false; callback(); };
      return on(event, callback, ...rest);
    };
    this.scene.launch = vi.fn(() => this.scene);
    this.scene.pause = () => { runtime.paused = true; return this.scene; };
    this.init(args[0]);
    create.apply(this, args);
  });
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function club(): { readonly game: FakeGame; readonly runtime: Runtime; readonly player: Shown } {
  const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, {
    size: DESKTOP, hasSounds: false, clock: clockAt('tuesday', 9), player: { age: 30 },
  });
  const runtime = runtimes.at(-1);
  assert(runtime !== undefined);
  const player = game.body();
  for (let elapsed = 0; elapsed < 120_000 && !game.texts().includes('Practice'); elapsed += 100) game.run(100);
  expect(game.texts()).toContain('Practice');
  return { game, runtime, player };
}

function key(runtime: Runtime, code: string, type = 'keydown'): void {
  if (runtime.paused) return;
  runtime.keyboard.emit(type, { type, code, key: code === 'Space' ? ' ' : code, repeat: false,
    altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault: () => undefined });
}

function hold(game: FakeGame, runtime: Runtime, code: string, ms: number): void {
  key(runtime, code);
  game.run(ms, FRAME_MS);
  key(runtime, code, 'keyup');
  game.run(FRAME_MS);
}

function distance(game: FakeGame, player: Shown): number {
  const door = game.doorAt('right');
  return (door.left + door.width / 2 - player.x - player.displayWidth / 2) / Math.min(game.window.width / 800, game.window.height / 600);
}

function tapCommand(game: FakeGame, text: string): void {
  const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === text);
  assert(label !== undefined, `${text} must be available`);
  game.tap(label);
}

describe('desktop keys in the canonical gym', () => {
  it('matches pointer travel beyond one viewport and uses the projected exit with Space', () => {
    const keyboard = club();
    const pointer = club();
    hold(keyboard.game, keyboard.runtime, 'ArrowRight', WALK_MS);
    pointer.game.holdButton('right', WALK_MS, FRAME_MS);
    pointer.game.run(FRAME_MS);
    const right = distance(keyboard.game, keyboard.player);
    hold(keyboard.game, keyboard.runtime, 'ArrowLeft', WALK_MS);
    pointer.game.holdButton('left', WALK_MS, FRAME_MS);
    pointer.game.run(FRAME_MS);
    const left = distance(keyboard.game, keyboard.player);
    expect(left - right, 'held arrows traverse the full enlarged world').toBeGreaterThan(DESKTOP.width / 1.2);
    expect(left, 'keyboard and pointer use the same world bounds').toBeCloseTo(distance(pointer.game, pointer.player), 5);
    expect(keyboard.game.doorAt('right').left).toBeGreaterThan(DESKTOP.width);
    hold(keyboard.game, keyboard.runtime, 'ArrowRight', WALK_MS);
    expect(distance(keyboard.game, keyboard.player)).toBeCloseTo(right, 5);
    expect(keyboard.game.isHandShown('right')).toBe(true);
    key(keyboard.runtime, 'Space');
    key(keyboard.runtime, 'Space', 'keyup');
    for (let elapsed = 0; elapsed < 2000 && keyboard.game.room === 'club'; elapsed += FRAME_MS) keyboard.game.run(FRAME_MS);
    expect(keyboard.game.opened).toEqual(['clubStreet']);
  });

  it('uses the nearer peer rather than a competing projected club door', () => {
    const { game, runtime, player } = club();
    hold(game, runtime, 'ArrowRight', WALK_MS);
    const peer: OtherPlayer = { id: 7, gender: 'boy', age: 40, kimono: 'blue', pose: 'stand', x: 2212 / 2400 };
    runtime.meeting.players = [peer];
    const ready = (): boolean => {
      const body = game.shown().find((shown) => shown.kind === 'image' && shown.depth === -1.5);
      return body !== undefined && game.isHandShown('right') && game.shown().some((shown) => shown.kind === 'circle' && shown.interactive
        && Math.abs(shown.x - body.x - body.displayWidth / 2) < 0.5);
    };
    for (let elapsed = 0; elapsed < 1000 && !ready(); elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(ready(), 'both competing hands and the remote body must be ready').toBe(true);
    key(runtime, 'Space');
    key(runtime, 'Space', 'keyup');
    game.run(FRAME_MS);
    expect(runtime.meeting.given, 'world-nearer peer wins over the competing door').toEqual([7]);
    expect(game.opened).toEqual([]);
    expect(distance(game, player)).toBeCloseTo(53, 5);
    hold(game, runtime, 'ArrowLeft', 1200);
    runtime.meeting.players = [{ ...peer, x: 0.99 }];
    game.run(200);
    key(runtime, 'Space');
    key(runtime, 'Space', 'keyup');
    expect(runtime.meeting.given, 'a distant peer cannot receive another high five').toEqual([7]);
  });

  it('keeps the offscreen exit unavailable and clears held keys through blur and lesson settings', () => {
    const { game, runtime, player } = club();
    hold(game, runtime, 'ArrowRight', WALK_MS);
    key(runtime, 'ArrowLeft');
    game.run(5000, FRAME_MS);
    runtime.events.emit('blur');
    game.run(FRAME_MS);
    const before = distance(game, player);
    expect(before, 'the exit is far across the canonical gym').toBeGreaterThan(1400);
    game.run(500);
    expect(distance(game, player), 'blur releases held movement').toBeCloseTo(before, 5);
    key(runtime, 'Space');
    key(runtime, 'Space', 'keyup');
    expect(game.opened).toEqual([]);
    game.resize(PHONE);
    game.run(FRAME_MS);
    expect(distance(game, player), 'rotation alone keeps world distance').toBeCloseTo(before, 5);
    game.resize(DESKTOP);
    hold(game, runtime, 'ArrowRight', WALK_MS);
    tapCommand(game, 'Practice');
    game.run(1000);
    key(runtime, 'Space');
    key(runtime, 'Space', 'keyup');
    expect(notices).toContain('closePractice');
    expect(game.opened).toEqual([]);
    key(runtime, 'ArrowUp');
    key(runtime, 'ArrowUp', 'keyup');
    key(runtime, 'ArrowLeft');
    game.tap(buttonLayout(DESKTOP.width, DESKTOP.height).settings);
    expect(runtime.paused).toBe(true);
    key(runtime, 'ArrowLeft', 'keyup');
    game.run(1000);
    assert(runtime.resume !== undefined);
    runtime.resume();
    tapCommand(game, 'Close');
    game.run(FRAME_MS);
    const returned = distance(game, player);
    game.run(500);
    expect(distance(game, player), 'settings release cannot queue ordinary movement').toBeCloseTo(returned, 5);
    hold(game, runtime, 'ArrowLeft', 200);
    expect(distance(game, player), 'a fresh key still works after Close').toBeGreaterThan(returned + 20);
  });
});
