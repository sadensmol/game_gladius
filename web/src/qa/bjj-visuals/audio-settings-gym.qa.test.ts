import EventEmitter from 'eventemitter3';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { BJJ_SPEECH, TRAINER_HELLO, TRAINER_START } from '../../assets';
import { CHARACTER_REGISTRY_KEY, type Character } from '../../character';
import { BACKGROUND_MUSIC, GAME_AUDIO_KEY, GameAudio } from '../../game-audio';
import { GAME_CLOCK_KEY, GameClock } from '../../game-clock';
import { onNotice, type Notice } from '../../notices';
import { CharacterSetupScene } from '../../scenes/character-setup';
import { GameSettingsScene } from '../../scenes/game-settings';
import { CHARACTER_SETUP_SCENE_KEY, GAME_SETTINGS_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout, TrainingScene } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { boxOf, FakeGame, type Shown } from '../club-entrance/fake-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };
const notices: (Notice | undefined)[] = [];
onNotice((notice) => { notices.push(notice); });

class Voice extends EventEmitter {
  isPlaying = false;
  isPaused = false;
  pendingRemove = false;
  constructor(readonly key: string, readonly loop: boolean) { super(); }
  play(): boolean { this.isPlaying = true; this.isPaused = false; return true; }
  pause(): boolean { this.isPaused = this.isPlaying; this.isPlaying = false; return true; }
  resume(): boolean { this.isPlaying = this.isPaused && !this.pendingRemove; this.isPaused = false; return this.isPlaying; }
  stop(): boolean { this.isPlaying = false; this.isPaused = false; return true; }
  finish(): void { if (this.isPlaying && !this.loop) { this.isPlaying = false; this.emit('complete'); } }
  destroy(): void { if (!this.pendingRemove) { this.stop(); this.pendingRemove = true; this.emit('destroy'); this.removeAllListeners(); } }
}

type Field = { value: string; fire: () => void };
const fields: Field[] = [];
const rigs: Rig[] = [];

class Rig {
  game!: FakeGame;
  readonly voices: Voice[] = [];
  readonly globalStops: string[] = [];
  readonly missing = new Set<string>();
  readonly clock: GameClock;
  readonly overrides = new Map<string, unknown>();
  sleeping = false;
  wake: (() => void) | undefined;
  setup: { readonly scene: CharacterSetupScene | GameSettingsScene; readonly nodes: readonly Shown[] } | undefined;
  audio!: GameAudio;
  constructor(readonly training: TrainingScene) {
    const clock = training.registry.get(GAME_CLOCK_KEY);
    assert(clock instanceof GameClock);
    this.clock = clock;
  }

  configure(): void {
    const scene = this.training;
    const get = scene.registry.get.bind(scene.registry);
    Object.assign(scene.registry, {
      get: (key: string) => this.overrides.has(key) ? this.overrides.get(key) : get(key),
      set: (key: string, value: unknown) => { this.overrides.set(key, value); },
    });
    const exists = scene.cache.audio.exists.bind(scene.cache.audio);
    scene.cache.audio.exists = (key: string) => !this.missing.has(key) && exists(key);
    const shared = scene.registry.get(GAME_AUDIO_KEY);
    assert(shared instanceof GameAudio);
    this.audio = shared;
    Object.assign(scene.sound, {
      add: (key: string, config?: { readonly loop?: boolean }) => {
        expect(scene.cache.audio.exists(key), 'a voice uses a decoded cached sound').toBe(true);
        const voice = new Voice(key, config?.loop === true);
        this.voices.push(voice);
        return voice;
      },
      remove: (voice: Voice) => { voice.destroy(); return true; },
      ...Object.fromEntries(['stopAll', 'removeAll', 'destroy'].map((method) => [method, () => {
        this.globalStops.push(method);
        for (const voice of this.voices) voice.destroy();
      }])),
    });
    const on = scene.events.on.bind(scene.events);
    scene.events.on = (event, callback, ...rest) => {
      if (event === 'wake') this.wake = () => { this.sleeping = false; callback(); };
      return on(event, callback, ...rest);
    };
    scene.scene.sleep = () => { this.sleeping = true; return scene.scene; };
    const launch = scene.scene.launch.bind(scene.scene);
    scene.scene.launch = (key: string, data?: object) => {
      if (key === CHARACTER_SETUP_SCENE_KEY || key === GAME_SETTINGS_SCENE_KEY) this.open(key, data);
      else launch(key, data);
      return scene.scene;
    };
  }

  open(key: string, data?: object): void {
    assert(this.game !== undefined);
    const scene = key === CHARACTER_SETUP_SCENE_KEY ? new CharacterSetupScene() : new GameSettingsScene();
    assert(key === CHARACTER_SETUP_SCENE_KEY || key === GAME_SETTINGS_SCENE_KEY);
    const before = new Set(this.game.shown());
    const events = new EventEmitter();
    const manager = {
      wake: () => { assert(this.wake !== undefined); this.wake(); return manager; },
      stop: (target?: string) => {
        if (target !== undefined) return manager;
        events.emit('shutdown');
        for (const node of this.setup?.nodes ?? []) { node.visible = false; node.interactive = false; }
        this.setup = undefined;
        return manager;
      },
      start: () => expect.fail('in-game settings must wake the retained club'),
    };
    Object.assign(scene, {
      add: this.training.add, registry: this.training.registry, scale: this.training.scale,
      events, scene: manager, input: this.training.input, tweens: this.training.tweens,
      cameras: { main: { setBackgroundColor: () => undefined } },
    });
    if (scene instanceof CharacterSetupScene) scene.create(data);
    else scene.create();
    this.setup = { scene, nodes: this.game.shown().filter((node) => !before.has(node)) };
  }

  run(ms: number): void {
    for (let elapsed = 0; elapsed < ms; elapsed += 20) { this.clock.run(20); this.game.run(20, 20); }
  }
  until(reached: () => boolean): void {
    for (let elapsed = 0; elapsed < 120_000 && !reached(); elapsed += 100) {
      for (const voice of this.voices.filter(({ key }) => key === TRAINER_HELLO.en.key || key === TRAINER_START.en.key)) voice.finish();
      this.run(100);
    }
    expect(reached(), `the complete requested lesson state must become observable: ${this.game.texts().join(' | ')}`).toBe(true);
  }
  fire(node: Shown, localX = 0): void {
    const listeners = node.listeners.filter(({ event }) => event === 'pointerdown');
    expect(listeners.length).toBeGreaterThan(0);
    for (const { handler, context } of listeners) handler.call(context, { id: 1, isDown: true }, localX, 0, { stopPropagation: () => undefined });
  }
  words(text: string): void {
    if (this.setup === undefined) {
      const label = this.game.shown().find((node) => node.kind === 'text' && node.text === text);
      assert(label !== undefined, `${text} is available`);
      this.game.tap({ x: label.x, y: label.y });
      return;
    }
    const nodes = this.setup.nodes;
    const label = nodes.find((node) => node.visible && node.kind === 'text' && node.text === text);
    assert(label !== undefined, `${text} is available in actual settings`);
    const target = nodes.find((node) => node.visible && node.kind === 'rectangle' && node.interactive
      && Math.abs(node.x - label.x) < 0.5 && Math.abs(node.y - label.y) < 0.5);
    assert(target !== undefined);
    this.fire(target);
  }
  ready(text: string): boolean {
    const label = this.game.shown().find((node) => node.kind === 'text' && node.text === text);
    return label !== undefined && this.game.shown().some((node) => {
      if (node.kind !== 'rectangle' || !node.interactive) return false;
      const box = boxOf(node);
      return label.x >= box.left && label.x <= box.left + box.width && label.y >= box.top && label.y <= box.top + box.height;
    });
  }
  settings(name: 'settings' | 'gameSettings'): void {
    const { width, height } = this.game.window;
    this.game.tap(buttonLayout(width, height)[name]);
    expect(this.sleeping, `${name} must sleep the retained room; actual lesson texts: ${this.game.texts().join(' | ')}`).toBe(true);
    assert(this.setup !== undefined);
    expect(this.setup.scene instanceof CharacterSetupScene).toBe(name === 'settings');
  }
  toggle(text: string): void {
    assert(this.setup !== undefined);
    const label = this.setup.nodes.find((node) => node.kind === 'text' && node.text === text);
    assert(label !== undefined);
    const target = this.setup.nodes.find((node) => node.kind === 'rectangle' && node.interactive && node.y === label.y && node.x > label.x);
    assert(target !== undefined);
    this.fire(target);
  }
  music(): Voice { const voice = this.voices.find(({ key, isPlaying }) => key === BACKGROUND_MUSIC.key && isPlaying); assert(voice !== undefined); return voice; }
  speech(): Voice { const voice = this.voices.filter(({ key }) => key === BJJ_SPEECH.en.watch.key).at(-1); assert(voice !== undefined); return voice; }
}

beforeEach(() => {
  rigs.length = 0; fields.length = 0; notices.length = 0;
  const storage = new Map([['gladius.character', JSON.stringify(PLAYER)], ['gladius.language', 'en']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
  vi.stubGlobal('document', { createElement: () => {
    let input = () => undefined;
    const field = { value: '', style: {}, blur: () => undefined, addEventListener: (event: string, handler: () => undefined) => { if (event === 'input') input = handler; }, fire: () => input() };
    fields.push(field);
    return field;
  } });
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const rig = rigs.find(({ training }) => training === this) ?? new Rig(this);
    if (!rigs.includes(rig)) rigs.push(rig);
    rig.configure();
    create.apply(this, args);
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function club(): Rig {
  const clock = clockAt('tuesday', 9);
  const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { size: DESKTOP, clock, player: PLAYER });
  const rig = rigs.at(-1);
  assert(rig !== undefined);
  rig.game = game;
  return rig;
}
function body(game: FakeGame): Shown {
  const found = game.shown().find(({ kind, key, depth }) => kind === 'image' && depth === 0 && /^room-(boy|girl)(-moving-(front|side))?$/.test(key));
  assert(found !== undefined);
  return found;
}
function distance(game: FakeGame): number {
  const player = body(game);
  const door = game.doorAt('right');
  return (door.left + door.width / 2 - player.x - player.displayWidth / 2) / Math.min(game.window.width / 800, game.window.height / 600);
}
function classmates(game: FakeGame): Shown[] {
  return game.shown().filter(({ kind, key, depth }) => kind === 'image' && depth !== 0 && /^room-(boy|girl)(-moving-(front|side))?$/.test(key));
}
function poses(game: FakeGame): object[] { return classmates(game).map(({ x, y, displayWidth, angle }) => ({ x, y, displayWidth, angle })); }

describe('shared audio and retained gym settings', () => {
  it('retains the canonical center and lesson time through both settings while cleanup owns only its speech', () => {
    const rig = club();
    rig.until(() => rig.game.texts().includes('Practice'));
    rig.game.holdButton('left', 600);
    rig.run(20);
    const centerDistance = distance(rig.game);
    const music = rig.music();
    rig.words('Practice');
    const first = rig.speech();
    rig.training.sound.add(BJJ_SPEECH.en.watch.key);
    const unrelated = rig.voices.at(-1);
    assert(unrelated !== undefined);
    unrelated.play();
    rig.words('Watch again');
    expect(first.pendingRemove).toBe(true);
    expect(unrelated.isPlaying).toBe(true);
    rig.run(1800);
    const voice = rig.speech();
    const time = rig.clock.totalMs();
    rig.settings('gameSettings');
    rig.game.resize(PHONE);
    rig.run(10_000);
    expect(rig.clock.totalMs()).toBe(time);
    expect(voice.isPaused).toBe(true);
    expect(music.isPlaying).toBe(true);
    expect(unrelated.isPlaying).toBe(true);
    rig.words('Back');
    rig.run(3500);
    expect(rig.game.texts()).not.toContain('Frame');
    rig.run(100);
    expect(rig.game.texts()).toContain('Frame');
    rig.words('Frame');
    rig.until(() => rig.game.texts().some((text) => text.includes('1 / 3')) && rig.ready('Hip escape'));
    rig.settings('settings');
    const answerTime = rig.clock.totalMs();
    const track = rig.setup?.nodes.find((node) => node.kind === 'rectangle' && node.listeners.some(({ event }) => event === 'pointermove'));
    assert(track !== undefined);
    rig.fire(track, 0);
    rig.run(10_000);
    expect(rig.clock.totalMs()).toBe(answerTime);
    rig.words('Done');
    expect(rig.training.registry.get(CHARACTER_REGISTRY_KEY)).toEqual(expect.objectContaining({ age: 3 }));
    expect(rig.game.texts().some((text) => text.includes('1 / 3'))).toBe(true);
    rig.words('Close');
    rig.run(20);
    expect(distance(rig.game), 'settings resize and body edits retain the same canonical center').toBeCloseTo(centerDistance, 5);
    expect(unrelated.isPlaying).toBe(true);
    expect(music.isPlaying).toBe(true);
    rig.game.resize(DESKTOP);
    rig.game.holdButton('right', 16_000);
    rig.game.tapHand('right');
    rig.until(() => rig.game.room === 'clubStreet');
    expect(unrelated.isPlaying).toBe(true);
    expect(music.isPlaying).toBe(true);
    expect(rig.globalStops).toEqual([]);
  });

  it('freezes gathering during invalid settings and resumes it without reviving muted or missing speech', () => {
    const rig = club();
    rig.until(() => rig.game.texts().includes("Let's start the training!"));
    const music = rig.music();
    const phrase = rig.voices.find(({ key, isPlaying }) => key === TRAINER_START.en.key && isPlaying);
    assert(phrase !== undefined);
    rig.settings('gameSettings');
    const frozen = poses(rig.game);
    expect(classmates(rig.game)).toHaveLength(4);
    rig.toggle('Sound effects');
    rig.run(5000);
    expect(poses(rig.game)).toEqual(frozen);
    expect(phrase.pendingRemove).toBe(true);
    expect(music.isPlaying).toBe(true);
    rig.words('Back');
    rig.run(120);
    const moved = poses(rig.game);
    expect(moved, 'return resumes actual classmate gathering, not an idle old formation').not.toEqual(frozen);
    rig.settings('settings');
    const paused = poses(rig.game);
    const name = fields.at(-2);
    assert(name !== undefined);
    name.value = ''; name.fire();
    rig.words('Done');
    expect(rig.sleeping).toBe(true);
    expect(notices).toContain('missingName');
    rig.run(5000);
    expect(poses(rig.game)).toEqual(paused);
    name.value = PLAYER.name; name.fire();
    rig.words('Done');
    rig.until(() => rig.game.texts().includes('Practice'));
    rig.settings('gameSettings');
    rig.toggle('Sound effects');
    for (const sound of Object.values(BJJ_SPEECH.en)) rig.missing.add(sound.key);
    rig.toggle('Music');
    expect(music.pendingRemove).toBe(true);
    rig.toggle('Music');
    expect(rig.music().isPlaying).toBe(true);
    rig.words('Back');
    rig.words('Practice');
    rig.run(5400);
    for (const [index, move] of ['Frame', 'Hip escape', 'Technical stand-up'].entries()) {
      rig.words(move);
      rig.until(() => rig.game.texts().some((text) => text.includes(`${index + 1} / 3`)) && rig.ready(index === 2 ? 'Practice' : 'Frame'));
    }
    expect(phrase.pendingRemove).toBe(true);
    expect(phrase.isPlaying).toBe(false);
    expect(rig.globalStops).toEqual([]);
  });
});
