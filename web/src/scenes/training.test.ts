import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it, afterEach, assert, beforeEach, vi } from 'vitest';
import { ROOM_WIDTH, roomScale, sideTiles, wallAndFloorTiles } from './room-geometry';
import { BED_BLANKET, GIRL, GIRL_MOVING_SIDE, GIRL_GI, GIRL_SITTING, KIMONO, KITCHEN_BASE_CABINET_OPEN, KITCHEN_WALL_CABINET_OPEN, WARDROBE_OPEN, STAR, STREET_CORNER, STREET_DOG_BUKHANKA, SIGHTS, CLUB_DOOR, WORN_BELT_GREY_WHITE, WORN_BELT_WHITE, PLATE, BELT_GREY_WHITE, BELT_WHITE, COOKED_PASTA, FRIDGE_OPEN } from '../assets';
import { GameClock, MINUTE_MS } from '../game-clock';
import { PERSON_SIZE, personGait } from '../person-motion';
import { PERSON_DRAWN_SHARE } from './person-place';
import { STREET_WIDTH, streetBox } from './street-world';
import { warmUpAt } from '../warm-up';
import { pushUpButtonPlace } from './club';
import { CHARACTER_SETUP_SCENE_KEY } from './scene-keys';
import { buttonLayout, TrainingScene, type RoomName, handPlace } from './training';
import { inventoryButtonPlace } from './inventory-bar';
import { clearLog, shownNotices, clockAt } from '../test-support/native-hud';
import { FakeKeyboardGame, type KeyCode, type KeyOptions, comeInWithSettings } from '../test-support/scene-helpers';
import { menuLayout } from './mcdonalds-menu';
import { BOY_PLAYER, FakeMeeting, meetIn } from '../test-support/meet-server';
import { FakeRunGame, FRAME_MS, stubEnglishStorage, boundsOf, type Shown as RunShown, type SyntheticPointer } from '../test-support/run-game';
import { type Inventory, WATER_BOTTLE_SIPS, emptyInventory } from '../inventory';
import { loadInventory, saveInventory } from '../inventory-memory';
import { ITEM_SOURCES } from '../item-sources';
import { onNotice, type Notice } from '../notices';
import { TEXTS } from '../texts';
import { type Belt, type Character } from '../character';
import { DOOR_TIME_MS, FakeGame, type Shown, type Box, boxOf, portalBox, use } from '../test-support/fake-game';
import { combatButtons, isCombatButton } from '../test-support/combat-buttons';
import { englishDevice, SchoolGame, approachSchool, startSchoolDrill, useSchool } from '../test-support/school-harness';
import { installActualSessions, sessionFrame, socketForNewGame, startActualGame } from '../test-support/combined-game';
import type * as Phaser from 'phaser';

const sceneRuntime = vi.hoisted(() => ({
  scene: undefined as unknown,
  scenes: [] as object[],
  onConstruct: undefined as ((scene: any) => void) | undefined,
}));
vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Loader: { Events: { COMPLETE: 'complete', FILE_COMPLETE: 'filecomplete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class {
    constructor(_config?: unknown) {
      sceneRuntime.scenes.push(this);
      sceneRuntime.onConstruct?.(this);
    }
  },
}));



type DrawnCircle = { readonly x: number; readonly y: number; readonly radius: number; readonly color: number };
type MovementDrawing = {
  readonly nodes: Shown[];
  readonly circles: ReadonlyMap<Shown, readonly DrawnCircle[]>;
};

function recordMovementDrawing(): MovementDrawing[] {
  const recordings: MovementDrawing[] = [];
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const nodes: Shown[] = [];
    const circles = new Map<Shown, DrawnCircle[]>();
    recordings.push({ nodes, circles });
    const move = (node: Shown, index: number): void => {
      const previous = nodes.indexOf(node);
      assert(previous >= 0, 'display-list operations must target a recorded object');
      nodes.splice(previous, 1);
      nodes.splice(index, 0, node);
    };
    const relative = (node: Shown, other: Shown, above: boolean): void => {
      if (node === other) return;
      assert(nodes.includes(other), 'the relative display-list target must exist');
      const previous = nodes.indexOf(node);
      assert(previous >= 0);
      nodes.splice(previous, 1);
      nodes.splice(nodes.indexOf(other) + Number(above), 0, node);
    };
    const children = {
      list: nodes,
      depthSort: () => { nodes.sort((a, b) => a.depth - b.depth); },
      queueDepthSort: () => undefined,
      bringToTop: (node: Shown) => { move(node, nodes.length - 1); return children; },
      sendToBack: (node: Shown) => { move(node, 0); return children; },
      moveAbove: (node: Shown, other: Shown) => { relative(node, other, true); return children; },
      moveBelow: (node: Shown, other: Shown) => { relative(node, other, false); return children; },
      moveTo: (node: Shown, index: number) => { move(node, index); return children; },
    };
    Object.assign(this, { children: new Proxy(children, {
      get: (target, key) => {
        assert(key in target, `unrecorded display-list operation: ${String(key)}`);
        return Reflect.get(target, key);
      },
    }) });
    const register = (node: Shown): void => {
      nodes.push(node);
      Object.assign(node, {
        displayList: children,
        setAbove: (other: Shown) => { relative(node, other, true); return node; },
        setBelow: (other: Shown) => { relative(node, other, false); return node; },
        setToTop: () => { move(node, nodes.length - 1); return node; },
        setToBack: () => { move(node, 0); return node; },
      });
    };
    const addImage = this.add.image.bind(this.add);
    this.add.image = (...params) => {
      const image = addImage(...params);
      register(image as unknown as Shown);
      return image;
    };
    const addGraphics = this.add.graphics.bind(this.add);
    this.add.graphics = (...params) => {
      const graphics = addGraphics(...params);
      const node = graphics as unknown as Shown;
      register(node);
      let color = 0;
      const clear = graphics.clear.bind(graphics);
      graphics.clear = () => { circles.set(node, []); clear(); return graphics; };
      const fillStyle = graphics.fillStyle.bind(graphics);
      graphics.fillStyle = (next, alpha) => { color = next; fillStyle(next, alpha); return graphics; };
      graphics.fillCircle = (x, y, radius) => {
        const drawn = circles.get(node) ?? [];
        drawn.push({ x, y, radius, color });
        circles.set(node, drawn);
        return graphics;
      };
      return graphics;
    };
    create.apply(this, args);
  });
  return recordings;
}



type Circle = { readonly x: number; readonly y: number; readonly radius: number; readonly color: number };
type PhoneInventoryRecording = {
  readonly rectangles: { readonly node: Shown; readonly color: number | undefined; readonly fillAlpha: number | undefined }[];
  readonly circles: Map<Shown['listeners'], Circle[]>;
  readonly flips: Map<Shown['listeners'], boolean>;
};

function recordPhoneInventory(): PhoneInventoryRecording[] {
  const recordings: PhoneInventoryRecording[] = [];
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const recording: PhoneInventoryRecording = { rectangles: [], circles: new Map(), flips: new Map() };
    recordings.push(recording);
    const addRectangle = this.add.rectangle.bind(this.add);
    this.add.rectangle = (...params) => {
      const rectangle = addRectangle(...params);
      const node = rectangle as unknown as Shown;
      recording.rectangles.push({ node, color: params[4], fillAlpha: params[5] });
      rectangle.setSize = (width, height = width) => {
        node.displayWidth = width;
        node.displayHeight = height;
        return rectangle;
      };
      return rectangle;
    };
    const addImage = this.add.image.bind(this.add);
    this.add.image = (...params) => {
      const image = addImage(...params);
      const node = image as unknown as Shown;
      image.setFlipX = (flip) => { recording.flips.set(node.listeners, flip); return image; };
      return image;
    };
    const addGraphics = this.add.graphics.bind(this.add);
    this.add.graphics = (...params) => {
      const graphics = addGraphics(...params);
      const node = graphics as unknown as Shown;
      let color = 0;
      const clear = graphics.clear.bind(graphics);
      graphics.clear = () => { recording.circles.set(node.listeners, []); clear(); return graphics; };
      const fillStyle = graphics.fillStyle.bind(graphics);
      graphics.fillStyle = (next, alpha) => { color = next; fillStyle(next, alpha); return graphics; };
      graphics.fillCircle = (x, y, radius) => {
        const circles = recording.circles.get(node.listeners) ?? [];
        circles.push({ x, y, radius, color });
        recording.circles.set(node.listeners, circles);
        return graphics;
      };
      return graphics;
    };
    create.apply(this, args);
  });
  return recordings;
}

describe('room-geometry', () => {
describe('room tiling at fractional scales', () => {
  it.each([
    { width: 820, height: 1180 },
    { width: 390, height: 844 },
    { width: 400, height: 300 },
  ])('uses one wall image when the wall fills $width by $height', ({ width, height }) => {
    expect(sideTiles(wallAndFloorTiles(width, height, roomScale(width, height)).wallpaper, width)).toHaveLength(1);
  });

  it('still tiles a real gap on both sides of a wide train wall', () => {
    const tiles = sideTiles({ x: 400, y: 0, width: 800, height: 420 }, 1600);
    expect(tiles).toHaveLength(3);
    expect(Math.min(...tiles.map(({ x }) => x))).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map(({ x, width }) => x + width))).toBeGreaterThanOrEqual(1600);
  });
});
});

describe('club-key-lifecycle', () => {
  beforeEach(() => { sceneRuntime.onConstruct = (scene: any) => {
      if (!(scene instanceof TrainingScene)) return;
      runtime.scene = scene;
      runtime.resume = undefined;
      runtime.labels = [];
      runtime.hits = [];
      let events: unknown;
      let factory: unknown;
      Object.defineProperty(scene, 'events', {
        get: () => events,
        set: (value: { on: (event: string, handler: () => void) => unknown }) => {
          const on = value.on;
          value.on = (event, handler) => {
            if (event === 'wake') runtime.resume = handler;
            return on(event, handler);
          };
          events = value;
        },
      });
      Object.defineProperty(scene, 'add', {
        get: () => factory,
        set: (value: Phaser.GameObjects.GameObjectFactory) => {
          const text = value.text.bind(value);
          value.text = (...args) => {
            const label = text(...args);
            runtime.labels.push(label);
            return label;
          };
          const rectangle = value.rectangle.bind(value);
          value.rectangle = (...args) => {
            const shape = rectangle(...args);
            const hit = { shape, enabled: false };
            runtime.hits.push(hit);
            const enable = shape.setInteractive.bind(shape);
            shape.setInteractive = (...options) => { hit.enabled = true; return enable(...options); };
            shape.disableInteractive = () => {
              hit.enabled = false;
              Object.assign(shape, { interactive: false });
              return shape;
            };
            return shape;
          };
          factory = value;
        },
      });}; });
  afterEach(() => { sceneRuntime.onConstruct = undefined; });
const runtime = ({
  scene: undefined as unknown,
  resume: undefined as (() => void) | undefined,
  labels: [] as Phaser.GameObjects.Text[],
  hits: [] as { readonly shape: Phaser.GameObjects.Rectangle; enabled: boolean }[],
});



const WINDOW = { width: 1180, height: 820 };
const SHORT_MS = 300;
const JUMP_MS = 1_000;
const PREPARATION_LIMIT_MS = 120_000;
const GAME_KEYS = ['ArrowRight', 'ArrowUp', 'Space'] as const;

function until(game: FakeKeyboardGame, reached: () => boolean): void {
  for (let elapsed = 0; elapsed < PREPARATION_LIMIT_MS && !reached(); elapsed += 100) {
    game.run(100);
  }
  expect(reached(), `the full requested state becomes observable: ${runtime.labels.filter((label) => label.visible).map((label) => label.text).join(' | ')}`).toBe(true);
}

function command(words: string): Phaser.GameObjects.Text | undefined {
  return runtime.labels.find((label) => label.visible && label.text === words && runtime.hits.some(({ shape, enabled }) =>
    shape.visible && enabled && Math.abs(label.x - shape.x) <= shape.displayWidth / 2 && Math.abs(label.y - shape.y) <= shape.displayHeight / 2));
}

function tapCommand(game: FakeKeyboardGame, words: string): void {
  const label = command(words);
  assert(label !== undefined, `${words} must be available`);
  game.tap({ x: label.x, y: label.y });
}

beforeEach(() => {
  clearLog();
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('club keyboard lifecycle', () => {
  it('refuses manual warm-up movement and restores walking, jumping and the exit after preparation', () => {
    const quiet = new FakeKeyboardGame({ room: 'club', from: 'clubStreet', kimonoOn: true });
    const game = new FakeKeyboardGame({ room: 'club', from: 'clubStreet', kimonoOn: true });

    for (const key of ['ArrowLeft', 'ArrowRight'] as const) {
      clearLog();
      game.keyDown(key);
      expect.soft(shownNotices(), `${key}: warm-up refusal before Up`).toEqual(['finishWarmUp']);
      clearLog();
      for (let repeat = 0; repeat < 3; repeat += 1) {
        game.repeatKey(key);
        game.run(100);
        quiet.run(100);
      }
      expect(shownNotices(), `${key}: repeats and frames emit no extra notices`).toEqual([]);
      expect(game.place(), `${key}: horizontal input preserves automatic movement`).toEqual(quiet.place());
      game.tapKey('ArrowUp');
      expect(shownNotices(), 'Up independently explains its refusal').toEqual(['finishWarmUp']);
      game.run(SHORT_MS);
      quiet.run(SHORT_MS);
      expect(game.place(), `${key}: only automatic warm-up movement`).toEqual(quiet.place());
      game.keyUp(key);
    }
    expect(game.isTextShown('Practice')).toBe(false);
    until(game, () => game.isTextShown('Practice'));
    const standing = game.place();
    game.holdKey('ArrowRight', SHORT_MS);
    expect(game.place().x - standing.x).toBeGreaterThan(20);
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(JUMP_MS, standing.y)).toBe(1);
    game.walkTo('door');
    game.tapKey('Space');
    game.run(JUMP_MS);
    expect(game.opened).toEqual(['clubStreet']);
  });

  it.each(['resting', 'doing push-ups'] as const)('explains each horizontal refusal while %s without repeat spam', (state) => {
    const data = state === 'resting'
      ? { room: 'bedroom' as const }
      : { room: 'club' as const, from: 'clubStreet' as const, kimonoOn: true, late: true };
    const quiet = new FakeKeyboardGame(data);
    const game = new FakeKeyboardGame(data);
    const notice = state === 'resting' ? 'getUp' : 'doPushUps';
    for (const player of [quiet, game]) {
      if (state === 'resting') {
        player.walkTo('bed');
        player.tapKey('Space');
        expect(player.isPictureShown(BED_BLANKET)).toBe(true);
      } else {
        player.tap(pushUpButtonPlace(WINDOW.width, WINDOW.height));
        expect(player.isTextShown('1 / 100')).toBe(true);
      }
    }

    for (const key of ['ArrowLeft', 'ArrowRight'] as const) {
      clearLog();
      game.keyDown(key);
      expect.soft(shownNotices(), `${key}: ${state} refusal before Up`).toEqual([notice]);
      clearLog();
      for (let repeat = 0; repeat < 3; repeat += 1) {
        game.repeatKey(key);
        game.run(100);
        quiet.run(100);
      }
      expect(shownNotices(), `${key}: repeats and frames emit no extra notices`).toEqual([]);
      expect(game.place(), `${key}: only the existing ${state} pose changes`).toEqual(quiet.place());
      game.tapKey('ArrowUp');
      expect(shownNotices(), 'Up independently explains its refusal').toEqual([notice]);
      game.run(SHORT_MS);
      quiet.run(SHORT_MS);
      expect(game.place(), `${key}: movement remains blocked after Up`).toEqual(quiet.place());
      game.keyUp(key);
    }
  });

  it('blocks ordinary keys during practice and restores them after the third completed answer', () => {
    const game = new FakeKeyboardGame({ room: 'club', from: 'clubStreet', kimonoOn: true });
    until(game, () => game.isTextShown('Practice'));
    game.walkTo('door');
    tapCommand(game, 'Practice');
    until(game, () => command('Frame') !== undefined);
    const before = game.place();

    for (const key of GAME_KEYS) game.keyDown(key);
    game.run(SHORT_MS);
    expect(game.place(), 'ordinary keys cannot move the practicing player').toEqual(before);
    expect(game.opened, 'space cannot use the nearby club exit').toEqual([]);
    expect(runtime.labels.some((label) => label.visible && label.text.endsWith('0 / 3'))).toBe(true);
    for (const key of GAME_KEYS) game.keyUp(key);

    for (const [index, move] of ['Frame', 'Hip escape', 'Technical stand-up'].entries()) {
      tapCommand(game, move);
      until(game, () => runtime.labels.some((label) => label.visible && label.text.endsWith(`${index + 1} / 3`))
        && command(index === 2 ? 'Practice' : 'Frame') !== undefined);
    }
    expect(game.isTextShown('Practice')).toBe(true);
    const standing = game.place();
    game.run(SHORT_MS);
    expect(game.place(), 'no jump or walk queues behind practice').toEqual(standing);
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(JUMP_MS, standing.y)).toBe(1);
    game.holdKey('ArrowLeft', SHORT_MS);
    expect(standing.x - game.place().x).toBeGreaterThan(20);
    game.walkTo('door');
    game.tapKey('Space');
    game.run(JUMP_MS);
    expect(game.opened).toEqual(['clubStreet']);
  });

  it('forgets an arrow released in paused lesson settings before ordinary controls return', () => {
    const game = new FakeKeyboardGame({ room: 'club', from: 'clubStreet', kimonoOn: true });
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    until(game, () => game.isTextShown('Practice'));
    tapCommand(game, 'Practice');
    until(game, () => command('Frame') !== undefined);
    tapCommand(game, 'Frame');
    until(game, () => runtime.labels.some((label) => label.visible && label.text.endsWith('1 / 3')) && command('Frame') !== undefined);
    let paused = false;
    const launch = vi.fn(() => scene.scene);
    scene.scene.launch = launch;
    scene.scene.sleep = () => { paused = true; return scene.scene; };
    const keyboard = scene.input.keyboard;
    assert(keyboard !== null);
    const emit = keyboard.emit.bind(keyboard);
    vi.spyOn(keyboard, 'emit').mockImplementation((event, ...args) => paused ? false : emit(event, ...args));

    game.keyDown('ArrowRight');
    game.tap(buttonLayout(WINDOW.width, WINDOW.height).settings);
    expect(launch).toHaveBeenCalledWith(CHARACTER_SETUP_SCENE_KEY, { resumeTraining: true });
    expect(paused).toBe(true);
    game.keyUp('ArrowRight');
    game.run(FRAME_MS);
    assert(runtime.resume !== undefined);
    paused = false;
    runtime.resume();
    expect(runtime.labels.some((label) => label.visible && label.text.endsWith('1 / 3'))).toBe(true);
    tapCommand(game, 'Close');
    game.run(FRAME_MS);
    const standing = game.place();
    game.run(SHORT_MS);
    expect(game.place(), 'a key released in settings must not resume a walk').toEqual(standing);

    game.holdKey('ArrowRight', SHORT_MS);
    expect(game.place().x - standing.x, 'a fresh press still walks').toBeGreaterThan(20);
  });
});
});

describe('desktop-keys', () => {
const WINDOW = { width: 1180, height: 820 };
const SHORT_MS = 300;
// longer than a jump
const JUMP_MS = 1_000;
// longer than from the use of a door to the next room
const DOOR_MS = 1_000;
// through a whole room, and a key held for a long time
const LONG_MS = 5_000;
// a walk of SHORT_MS is far longer, in window pixels
const WALKED = 20;
const WARM_UP_LIMIT_MS = 120_000;
const TRAINER_START = 'ვიწყებთ ვარჯიშს!';

const EVERY_ROOM: readonly RoomName[] = [
  'bedroom',
  'hall',
  'kitchen',
  'toilet',
  'mcdonalds',
  'corridor',
  'lift',
  'ground',
  'street',
  'varketili',
  'firstTrain',
  'stationSquare',
  'passage',
  'stationSquare2',
  'secondTrain',
  'technicalUniversity',
  'universityStreet',
  'clubStreet',
  'club',
];
const KEYS: readonly KeyCode[] = ['ArrowLeft', 'ArrowUp', 'Space'];
const PUSH_UP_BUTTON = pushUpButtonPlace(WINDOW.width, WINDOW.height);
const FIELDS: readonly KeyOptions[] = [{ tagName: 'INPUT' }, { tagName: 'TEXTAREA' }];
const SHORTCUTS: readonly KeyOptions[] = [{ ctrlKey: true }, { altKey: true }, { metaKey: true }];

// beside its left door, with no hand
function inHall(): FakeKeyboardGame {
  return new FakeKeyboardGame({ room: 'hall', from: 'bedroom' });
}

function inKitchen(kimonoOn = false): FakeKeyboardGame {
  return new FakeKeyboardGame({ room: 'kitchen', from: 'hall', kimonoOn });
}

function expectStands(game: FakeKeyboardGame, label: string): void {
  const before = game.place().x;
  game.run(SHORT_MS);
  expect(game.place().x, label).toBe(before);
}

function expectWalksRight(game: FakeKeyboardGame, label: string): void {
  const before = game.place().x;
  game.run(SHORT_MS);
  expect(game.place().x - before, label).toBeGreaterThan(WALKED);
}

// at a door, so each key has something to do
function expectOnlyPlainKeysWork(ignored: readonly KeyOptions[]): void {
  const game = inHall();
  game.walkTo('door');
  const before = game.place();
  for (const options of ignored) {
    const label = JSON.stringify(options);
    game.holdKey('ArrowLeft', SHORT_MS, options);
    expect(game.place(), `left, ${label}`).toEqual(before);
    game.tapKey('ArrowUp', options);
    expect(game.jumpsIn(JUMP_MS), `up, ${label}`).toBe(0);
    game.tapKey('Space', options);
    game.run(DOOR_MS);
    expect(game.opened, `space, ${label}`).toEqual([]);
  }
  expect(game.prevented, 'keys kept from the browser').toEqual([]);

  game.tapKey('ArrowUp');
  expect(game.jumpsIn(JUMP_MS), 'the plain up key').toBe(1);
  game.tapKey('Space');
  game.run(DOOR_MS);
  expect(game.opened, 'the plain space key').toEqual(['kitchen']);
}

describe('the arrow keys', () => {
  it('walk while held and stop on release (TECH-133 AC1)', () => {
    const game = inHall();
    const start = game.place().x;

    game.holdKey('ArrowRight', JUMP_MS);
    const right = game.place().x;
    expect(right - start, 'to the right').toBeGreaterThan(WALKED);
    expectStands(game, 'after the release of the right arrow');

    game.holdKey('ArrowLeft', SHORT_MS);
    expect(right - game.place().x, 'to the left').toBeGreaterThan(WALKED);
    expectStands(game, 'after the release of the left arrow');
  });

  it('stand with both held, and walk on with the one that stays down (TECH-133 AC1)', () => {
    const game = inHall();

    game.keyDown('ArrowRight');
    expectWalksRight(game, 'one key');
    game.keyDown('ArrowLeft');
    expectStands(game, 'both keys');
    game.keyUp('ArrowLeft');
    expectWalksRight(game, 'the key that stays down');
  });

  it('walk on in the next room when held through a door (TECH-133 AC1)', () => {
    const game = inHall();

    game.keyDown('ArrowRight');
    game.run(LONG_MS);
    game.tapKey('Space');
    game.run(DOOR_MS);
    expect(game.room).toBe('kitchen');
    expectWalksRight(game, 'in the next room, with no new key event');
    game.keyUp('ArrowRight');
    expectStands(game, 'after the release');
  });

  it('let go in the setup screen do not walk on after it (TECH-133 AC1)', () => {
    const game = inHall();
    game.walkTo('door');

    game.keyDown('ArrowLeft');
    const before = game.place().x;
    game.run(SHORT_MS);
    expect(before - game.place().x, 'the walk before').toBeGreaterThan(WALKED);
    game.visitSetup(() => game.keyUp('ArrowLeft'));
    expect(game.room, 'settings retain the hall rather than reconstructing the bedroom').toBe('hall');
    expectStands(game, 'after the setup screen');

    const start = game.place().x;
    game.holdKey('ArrowLeft', SHORT_MS);
    expect(start - game.place().x, 'a new press').toBeGreaterThan(WALKED);
  });

  it('jump once with each press of the up arrow (TECH-133 AC2)', () => {
    const game = inHall();

    game.tapKey('ArrowUp');
    expect(game.jumpsIn(2 * JUMP_MS), 'the first press').toBe(1);
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(2 * JUMP_MS), 'the second press').toBe(1);
  });

  it('jump once in a walk, however long the up arrow is down (TECH-133 AC2)', () => {
    const game = inHall();
    const start = game.place();

    game.keyDown('ArrowRight');
    game.keyDown('ArrowUp');
    let jumps = game.jumpsIn(JUMP_MS, start.y);
    for (let repeats = 0; repeats < 10; repeats += 1) {
      game.repeatKey('ArrowUp');
      jumps += game.jumpsIn(SHORT_MS, start.y);
    }

    expect(jumps, 'jumps').toBe(1);
    expect(game.place().x - start.x, 'the walk').toBeGreaterThan(WALKED);
  });

  it('let go when the window loses the focus (TECH-133 AC8)', () => {
    const game = inHall();

    game.keyDown('ArrowRight');
    expectWalksRight(game, 'before');
    game.loseFocus();
    expectStands(game, 'after the focus is lost');
    game.keyDown('ArrowRight');
    expectWalksRight(game, 'a new press');
  });
});

describe('the space key', () => {
  it('opens the door with the hand (TECH-133 AC3)', () => {
    const game = inHall();
    game.walkTo('door');

    game.tapKey('Space');
    game.run(DOOR_MS);

    expect(game.opened).toEqual(['kitchen']);
  });

  it('uses a thing once, however long it is down (TECH-133 AC3)', () => {
    const game = new FakeKeyboardGame({ room: 'bedroom' });
    game.walkTo('bed');

    game.keyDown('Space');
    expect(game.isPictureShown(BED_BLANKET), 'in the bed').toBe(true);
    game.repeatKey('Space');
    expect(game.isPictureShown(BED_BLANKET), 'in the bed with the key still down').toBe(true);
  });

  it('opens no door from far away (TECH-133 AC3)', () => {
    const game = new FakeKeyboardGame({ room: 'corridor', from: 'kitchen' });

    game.tapKey('Space');
    game.run(DOOR_MS);
    expect(game.opened, 'between the two doors').toEqual([]);
    game.walkTo('door');
    game.tapKey('Space');
    game.run(DOOR_MS);
    expect(game.opened, 'at the door').toEqual(['lift']);
  });

  it('opens no door with a crossed-out hand (TECH-133 AC3)', () => {
    const openedAtDoor = (kimonoOn: boolean): readonly (RoomName | undefined)[] => {
      const game = new FakeKeyboardGame({ room: 'kitchen', from: 'hall', kimonoOn }, 3);
      game.walkTo('door');
      game.tapKey('Space');
      game.run(DOOR_MS);
      return game.opened;
    };

    expect(openedAtDoor(false), 'without the kimono the hand is crossed out').toEqual([]);
    expect(openedAtDoor(true), 'in the kimono').toEqual(['corridor']);
  });

  it('uses the nearest of two hands (TECH-133 AC4)', () => {
    const base = inKitchen();
    const wall = inKitchen();
    const { x: baseX } = base.hand('baseCabinet');
    const { x: wallX } = base.hand('wallCabinet');
    expect(baseX, 'the base cabinet is left of the wall cabinet').toBeLessThan(wallX);

    base.walkToX(baseX - 30);
    wall.walkToX(wallX);
    for (const game of [base, wall]) {
      expect([game.isHandShown('baseCabinet'), game.isHandShown('wallCabinet')], 'both hands').toEqual([true, true]);
      game.tapKey('Space');
      game.run(SHORT_MS);
    }

    const openCabinets = (game: FakeKeyboardGame): readonly boolean[] => [
      game.isPictureShown(KITCHEN_BASE_CABINET_OPEN),
      game.isPictureShown(KITCHEN_WALL_CABINET_OPEN),
    ];
    expect(openCabinets(base), 'nearer to the base cabinet').toEqual([true, false]);
    expect(openCabinets(wall), 'nearer to the wall cabinet').toEqual([false, true]);
  });

  it('puts the kimono in the open wardrobe on and off (TECH-133 AC4)', () => {
    const game = new FakeKeyboardGame({ room: 'toilet', from: 'bedroom' }, 3);
    const state = (): readonly boolean[] => {
      game.tapKey('Space');
      game.run(SHORT_MS);
      // a character in the kimono stands in side view; in home clothes it faces the player
      return [game.isPictureShown(WARDROBE_OPEN), game.isPictureShown(KIMONO), game.isPictureShown(GIRL_MOVING_SIDE)];
    };
    game.walkTo('wardrobe');

    expect(state(), 'opens the wardrobe: open, the kimono in it, not worn').toEqual([true, true, false]);
    expect(game.hand('kimono').x, 'the kimono hand ties with the wardrobe hand').toBe(game.hand('wardrobe').x);
    expect(game.isHandShown('kimono'), 'the tied stored-item hand is available').toBe(true);
    expect(state(), 'puts the kimono on').toEqual([true, false, true]);
    expect(state(), 'puts the kimono back').toEqual([true, true, false]);
  });
});

describe('the keys in the rooms', () => {
  it('walk and jump in every room (TECH-133 AC5)', () => {
    for (const room of EVERY_ROOM) {
      const game = new FakeKeyboardGame({ room, kimonoOn: room === 'club' });
      if (room === 'club') {
        for (let passed = 0; passed < WARM_UP_LIMIT_MS && !game.isTextShown(TRAINER_START); passed += FRAME_MS) {
          game.run(FRAME_MS);
        }
        expect(game.isTextShown(TRAINER_START), 'ordinary club controls after warm-up').toBe(true);
      }
      const start = game.place();
      game.holdKey('ArrowRight', SHORT_MS);
      const right = game.place().x;
      game.holdKey('ArrowLeft', SHORT_MS);
      // the character may stand at an end of the room
      expect(right - start.x + (right - game.place().x), `${room}: the walk`).toBeGreaterThan(WALKED);
      game.tapKey('ArrowUp');
      expect(game.jumpsIn(JUMP_MS, start.y), `${room}: the jump`).toBe(1);
    }
  });

  it('go on after the character goes through the doors (TECH-133 AC5)', () => {
    const game = new FakeKeyboardGame({ room: 'bedroom' });

    for (const next of ['hall', 'kitchen']) {
      game.holdKey('ArrowRight', LONG_MS);
      game.tapKey('Space');
      game.run(DOOR_MS);
      expect(game.room).toBe(next);
    }
    const start = game.place();
    game.holdKey('ArrowRight', SHORT_MS);
    expect(game.place().x - start.x, 'the walk in the kitchen').toBeGreaterThan(WALKED);
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(JUMP_MS), 'the jump in the kitchen').toBe(1);
  });

  it('get the character only up from the bed and the sofa (TECH-133 AC7)', () => {
    for (const { room, part, picture } of [
      { room: 'bedroom', part: 'bed', picture: BED_BLANKET },
      { room: 'hall', part: 'sofa', picture: GIRL_SITTING },
    ] as const) {
      const game = new FakeKeyboardGame({ room });
      game.walkTo(part);
      const standing = game.place();

      game.tapKey('Space');
      game.run(SHORT_MS);
      expect(game.isPictureShown(picture), `on the ${part}`).toBe(true);
      const resting = game.place();
      game.holdKey('ArrowLeft', SHORT_MS);
      game.tapKey('ArrowUp');
      game.run(SHORT_MS);
      expect(game.place(), `on the ${part} after the arrows`).toEqual(resting);

      game.tapKey('Space');
      game.run(SHORT_MS);
      expect(game.isPictureShown(picture), `up from the ${part}`).toBe(false);
      expect(game.place(), `beside the ${part}`).toEqual(standing);
    }
  });

  it('do nothing during the push-ups (TECH-133 AC7)', () => {
    const inFirstPushUp = (): { readonly game: FakeKeyboardGame; readonly floorY: number } => {
      const game = new FakeKeyboardGame({ room: 'club', from: 'clubStreet', kimonoOn: true, late: true });
      const start = game.place();
      game.holdKey('ArrowLeft', SHORT_MS);
      expect(start.x - game.place().x, 'a walk before the first push-up').toBeGreaterThan(WALKED);
      game.tap(PUSH_UP_BUTTON);
      return { game, floorY: start.y };
    };
    const { game: untouched } = inFirstPushUp();
    const { game, floorY } = inFirstPushUp();

    for (const key of KEYS) {
      game.keyDown(key);
    }
    game.run(SHORT_MS);
    untouched.run(SHORT_MS);
    expect(game.place(), 'the place in a push-up').toEqual(untouched.place());
    expect(game.isTextShown('1 / 100'), 'one push-up counted').toBe(true);

    for (const key of KEYS) {
      game.keyUp(key);
    }
    for (let done = 1; done < 100; done += 1) {
      game.tap(PUSH_UP_BUTTON);
    }
    game.tapKey('ArrowUp');
    for (let passed = 0; passed < LONG_MS && game.isTextShown('100 / 100'); passed += FRAME_MS) {
      game.run(FRAME_MS);
    }
    expect(game.isTextShown('100 / 100'), 'the counter after the last push-up').toBe(false);
    expect(game.jumpsIn(JUMP_MS, floorY), 'the up arrow pressed in a push-up').toBe(0);
    for (let passed = 0; passed < WARM_UP_LIMIT_MS && !game.isTextShown(TRAINER_START); passed += FRAME_MS) {
      game.run(FRAME_MS);
    }
    expect(game.isTextShown(TRAINER_START), 'ordinary club controls after warm-up').toBe(true);
    const standingY = game.place().y;
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(JUMP_MS, standingY), 'the up arrow after push-ups and warm-up').toBe(1);
  });

  it("do nothing behind the open menu of the McDonald's (TECH-133 AC7)", () => {
    const game = new FakeKeyboardGame({ room: 'mcdonalds', from: 'clubStreet' });
    const isMenuOpen = (): boolean => game.isTextShown('×');
    game.walkTo('counter');
    game.keyDown('ArrowRight');
    const start = game.place().x;
    game.run(100);
    expect(game.place().x, 'a walk before the menu').toBeGreaterThan(start);

    game.tap(game.hand('counter'));
    expect(isMenuOpen(), 'the menu after a tap on the hand').toBe(true);
    game.run(SHORT_MS);
    const { y } = game.place();
    expectStands(game, 'the key held since before the menu');
    game.keyDown('ArrowLeft');
    expectStands(game, 'a new key');
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(JUMP_MS, y), 'the up arrow').toBe(0);
    game.tapKey('Space');
    expect(isMenuOpen(), 'the menu after the space').toBe(true);
    game.keyUp('ArrowLeft');
    game.keyUp('ArrowRight');

    const { close } = menuLayout(WINDOW.width, WINDOW.height);
    game.tap({ x: close.x + close.width / 2, y: close.y + close.height / 2 });
    expect(isMenuOpen(), 'the menu after a tap on its cross').toBe(false);
    expectStands(game, 'with the keys released behind the menu');
    game.keyDown('ArrowRight');
    expectWalksRight(game, 'after the menu');
  });
});

describe('the keys outside the game', () => {
  it('move nothing in a text field (TECH-133 AC6)', () => {
    expectOnlyPlainKeysWork(FIELDS);
  });

  it('move nothing with Ctrl, Alt or Cmd (TECH-133 AC6)', () => {
    expectOnlyPlainKeysWork([{ altKey: true }, { metaKey: true }]);
    // TECH-161 AC1 enables Ctrl+direction running; Ctrl+Up and Ctrl+Space stay inert
    const game = inHall();
    game.walkTo('door');
    game.tapKey('ArrowUp', { ctrlKey: true });
    expect(game.jumpsIn(JUMP_MS), 'up, {"ctrlKey":true}').toBe(0);
    game.tapKey('Space', { ctrlKey: true });
    game.run(DOOR_MS);
    expect(game.opened, 'space, {"ctrlKey":true}').toEqual([]);
    expect(game.prevented, 'keys kept from the browser').toEqual([]);
  });

  it('end a walk when released in a text field or with Ctrl, Alt or Cmd (TECH-133 AC6)', () => {
    for (const options of [...FIELDS, ...SHORTCUTS]) {
      const game = inHall();
      game.keyDown('ArrowRight');
      expectWalksRight(game, 'the walk');
      game.keyUp('ArrowRight', options);
      expectStands(game, JSON.stringify(options));
    }
  });
});
});

describe('key-events', () => {
const SHORT_MS = 300;

describe('the key events of the browser', () => {
  it('end a walk with Cmd, because macOS does not tell of an arrow let go while Cmd is down (TECH-133)', () => {
    const game = new FakeKeyboardGame({ room: 'hall', from: 'bedroom' });
    const walk = (): number => {
      const before = game.place().x;
      game.run(SHORT_MS);
      return game.place().x - before;
    };

    game.keyDown('ArrowRight');
    expect(walk(), 'before').toBeGreaterThan(0);
    game.keyDown('MetaLeft', { metaKey: true });
    game.keyUp('MetaLeft');
    expect(walk(), 'after Cmd').toBe(0);
    game.keyDown('ArrowRight');
    expect(walk(), 'a new press').toBeGreaterThan(0);
  });

  it('count once when several come in one frame (TECH-133)', () => {
    const game = new FakeKeyboardGame({ room: 'bedroom' });
    game.walkTo('bed');

    game.tapKey('Space');
    // the third event of the frame: Phaser gives the first two again
    game.keyDown('ArrowUp');
    game.run(SHORT_MS);

    expect(game.isPictureShown(BED_BLANKET), 'in the bed').toBe(true);
  });
});
});

describe('peer-hand', () => {
  beforeEach(() => { sceneRuntime.onConstruct = (scene: any) => {
      if (!(scene instanceof TrainingScene)) return;
      runtime.circles = [];
      runtime.images = [];
      let factory: unknown;
      Object.defineProperty(scene, 'add', {
        get: () => factory,
        set: (value: Phaser.GameObjects.GameObjectFactory) => {
          const circle = value.circle.bind(value);
          value.circle = (...args) => {
            const hit = circle(...args);
            if ('interactive' in hit && typeof hit.interactive === 'boolean') runtime.circles.push(hit as Circle);
            return hit;
          };
          const image = value.image.bind(value);
          value.image = (...args) => {
            const picture = image(...args);
            runtime.images.push(picture);
            return picture;
          };
          factory = value;
        },
      });}; });
  afterEach(() => { sceneRuntime.onConstruct = undefined; });
type Circle = Pick<Phaser.GameObjects.Arc, 'x' | 'y' | 'displayWidth' | 'visible'> & { readonly interactive: boolean };

const runtime = ({ circles: [] as Circle[], images: [] as Phaser.GameObjects.Image[] });



const WINDOW = { width: 1180, height: 820 };
const SETTLE_LIMIT_MS = 2_000;
const CROSS_ROOM_MS = 10_000;
const KNOWN_BUTTONS = [
  ...Object.values(buttonLayout(WINDOW.width, WINDOW.height)),
  pushUpButtonPlace(WINDOW.width, WINDOW.height),
  ...combatButtons(WINDOW.width, WINDOW.height),
  ...(['door', 'leftDoor', 'trainDoor', 'restaurant'] as const).map((part) => handPlace(part, WINDOW.width, WINDOW.height)),
];

let meeting: FakeMeeting;

function peerHands(): readonly Circle[] {
  return runtime.circles.filter((circle) => circle.visible && circle.interactive
    && KNOWN_BUTTONS.every((known) => Math.hypot(circle.x - known.x, circle.y - known.y) > 0.5));
}

function until(game: FakeKeyboardGame, reached: () => boolean): void {
  for (let elapsed = 0; elapsed < SETTLE_LIMIT_MS && !reached(); elapsed += FRAME_MS) game.run(FRAME_MS);
  expect(reached(), 'the complete peer-hand state becomes observable').toBe(true);
}

beforeEach(() => {
  meeting = new FakeMeeting();
  meetIn(meeting);
});

afterEach(() => { vi.restoreAllMocks(); });

describe('Space on a peer hand', () => {
  it('uses an eligible peer once, celebrates, and preserves busy, cooldown and held-repeat guards', () => {
    const game = new FakeKeyboardGame({ room: 'passage', from: 'stationSquare' });
    const highFiveHands = () => runtime.circles.filter((circle) => circle.visible && circle.interactive
      && 'name' in circle && circle.name === 'high-five-hand');
    game.holdKey('ArrowRight', 600);
    const own = meeting.sent.at(-1)?.character;
    assert(own !== undefined);
    meeting.players = [{ ...BOY_PLAYER, x: own.x, busy: true }];
    until(game, () => runtime.images.some((image) => image.visible && image.depth === -1.5) && highFiveHands().length === 0);
    game.tapKey('Space');
    expect(meeting.given, 'a busy peer cannot receive a high five').toEqual([]);
    expect(game.isPictureShown(STAR)).toBe(false);

    meeting.players = [{ ...BOY_PLAYER, x: own.x }];
    until(game, () => highFiveHands().length === 1 && runtime.images.some((image) => image.visible && image.depth === -1.5));
    expect(game.isHandShown('leftDoor')).toBe(false);
    expect(game.isHandShown('door')).toBe(false);
    const remote = runtime.images.find((image) => image.visible && image.depth === -1.5);
    assert(remote !== undefined);
    const floor = { own: game.place().y, peer: remote.y };
    let highestOwn = floor.own;
    let highestPeer = floor.peer;

    game.keyDown('Space');
    for (let elapsed = 0; elapsed < 300; elapsed += FRAME_MS) {
      game.run(FRAME_MS);
      highestOwn = Math.min(highestOwn, game.place().y);
      highestPeer = Math.min(highestPeer, remote.y);
    }
    expect.soft(meeting.given, 'Space sends the displayed peer id').toEqual([BOY_PLAYER.id]);
    expect.soft(game.isPictureShown(STAR), 'the high five produces celebration stars').toBe(true);
    expect.soft(highestOwn, 'the local character celebrates').toBeLessThan(floor.own - 1);
    expect.soft(highestPeer, 'the peer celebrates').toBeLessThan(floor.peer - 1);
    game.keyUp('Space');
    game.tapKey('Space');
    expect.soft(meeting.given, 'a fresh press within the cooldown sends no duplicate').toEqual([BOY_PLAYER.id]);

    game.keyDown('Space');
    for (let repeat = 0; repeat < 3; repeat += 1) {
      game.repeatKey('Space');
      game.run(500);
    }
    expect.soft(meeting.given, 'a held repeat stays one even after the cooldown ends').toEqual([BOY_PLAYER.id]);
    game.keyUp('Space');
    game.tapKey('Space');
    expect.soft(meeting.given, 'a fresh press after cooldown works again').toEqual([BOY_PLAYER.id, BOY_PLAYER.id]);
    game.run(1_400);
    const sentBeforePointer = meeting.given.length;
    const hand = highFiveHands()[0];
    assert(hand !== undefined);
    game.tap(hand);
    until(game, () => meeting.given.length === sentBeforePointer + 1 && game.isPictureShown(STAR));
    expect(meeting.given.at(-1), 'the same hand still works through its pointer path').toBe(BOY_PLAYER.id);
  });

  it.each([{ nearest: 'peer', peerX: 0 }, { nearest: 'room', peerX: 0.1 }] as const)(
    'selects the nearer $nearest hand when peer and room hands coexist', ({ nearest, peerX }) => {
      const game = new FakeKeyboardGame({ room: 'passage', from: 'stationSquare' });
      game.holdKey('ArrowLeft', CROSS_ROOM_MS);
      meeting.players = [{ ...BOY_PLAYER, x: peerX }];
      until(game, () => peerHands().length === 1 && game.isHandShown('leftDoor'));
      const peer = peerHands()[0];
      assert(peer !== undefined);
      const peerDistance = Math.abs(peer.x - game.middleX());
      const roomDistance = Math.abs(game.hand('leftDoor').x - game.middleX());
      if (nearest === 'peer') expect(peerDistance).toBeLessThan(roomDistance);
      else expect(roomDistance).toBeLessThan(peerDistance);

      game.tapKey('Space');
      game.run(1_000);
      expect.soft(meeting.given, 'only the nearest eligible hand acts').toEqual(nearest === 'peer' ? [BOY_PLAYER.id] : []);
      expect(game.opened, 'the peer hand must not open the farther room door').toEqual(nearest === 'room' ? ['stationSquare'] : []);
    },
  );
});
});

describe('space-accessibility', () => {
const CROSS_ROOM_MS = 10_000;
const DOOR_MS = 1_000;

function approachHand(game: FakeKeyboardGame, part: Parameters<FakeKeyboardGame['hand']>[0]): void {
  const goal = game.hand(part).x;
  const key = goal < game.middleX() ? 'ArrowLeft' : 'ArrowRight';
  game.keyDown(key);
  for (let elapsed = 0; elapsed < CROSS_ROOM_MS && (game.middleX() < goal) === (key === 'ArrowRight'); elapsed += FRAME_MS) {
    const before = game.middleX();
    game.run(FRAME_MS);
    if (game.middleX() === before) break;
  }
  game.keyUp(key);
  game.run(FRAME_MS);
  expect(game.isHandShown(part), `${part}: its hand is within reach`).toBe(true);
}

describe('essential Space targets', () => {
  it.each([8, 30])('keeps the kimono and kitchen exit selectable at age %i', (age) => {
    const wardrobe = new FakeKeyboardGame({ room: 'toilet', from: 'bedroom' }, age);
    approachHand(wardrobe, 'wardrobe');
    expect(wardrobe.isHandShown('wardrobe'), 'the wardrobe is within reach').toBe(true);
    wardrobe.tapKey('Space');
    expect(wardrobe.isPictureShown(WARDROBE_OPEN), 'Space opens the wardrobe').toBe(true);
    expect(wardrobe.isPictureShown(KIMONO), 'the required kimono is available').toBe(true);
    approachHand(wardrobe, 'kimono');
    wardrobe.tapKey('Space');
    expect.soft(wardrobe.isPictureShown(GIRL_MOVING_SIDE), 'the next Space puts on the required kimono, which stands in side view').toBe(true);
    expect.soft(wardrobe.isPictureShown(KIMONO), 'the worn kimono leaves the wardrobe').toBe(false);

    const kitchen = new FakeKeyboardGame({ room: 'kitchen', from: 'hall', kimonoOn: true }, age);
    approachHand(kitchen, 'door');
    expect(kitchen.isHandShown('door'), 'the unbarred exit is within reach').toBe(true);
    kitchen.tapKey('Space');
    kitchen.run(DOOR_MS);
    expect(kitchen.opened, 'Space opens the exit instead of sitting on a competing chair').toEqual(['corridor']);
  });
});
});

describe('running', () => {
const SAMPLE_MS = 200;
const TOUCH_COOLDOWN_MS = 400;
const EXPECTED_RUN_RATIO = 7;
const RATIO_PRECISION = 1;

function streetWorldX(game: FakeRunGame): number {
  const corner = game.pictures(STREET_CORNER)[0];
  expect(corner, 'street corner anchor must be rendered').toBeDefined();
  const scale = roomScale(game.window.width, game.window.height);
  expect(scale).toBeGreaterThan(0);
  return (game.bodyMiddleX() - (corner?.x ?? 0)) / scale;
}

function measureWalk(game: FakeRunGame, direction: 'left' | 'right'): number {
  const key = direction === 'right' ? 'ArrowRight' : 'ArrowLeft';
  const before = streetWorldX(game);
  game.keyDown(key);
  game.run(SAMPLE_MS);
  game.keyUp(key);
  return Math.abs(streetWorldX(game) - before);
}

function measureTouchWalk(game: FakeRunGame, direction: 'left' | 'right', pointerId = 1): number {
  const before = streetWorldX(game);
  game.buttonDown(direction, pointerId);
  game.run(SAMPLE_MS);
  game.buttonUp(direction, pointerId);
  return Math.abs(streetWorldX(game) - before);
}

function doubleTapHoldTouch(
  game: FakeRunGame,
  direction: 'left' | 'right',
  firstHoldMs: number,
  gapMs: number,
  secondHoldMs: number,
  firstPointer = 1,
  secondPointer = 2,
): number {
  game.buttonDown(direction, firstPointer);
  game.run(firstHoldMs);
  game.buttonUp(direction, firstPointer);
  game.run(gapMs);
  const before = streetWorldX(game);
  game.buttonDown(direction, secondPointer);
  game.run(secondHoldMs);
  return Math.abs(streetWorldX(game) - before);
}

function walkToX(game: FakeRunGame, goalX: number): void {
  const key = goalX < game.bodyMiddleX() ? 'ArrowLeft' : 'ArrowRight';
  game.keyDown(key);
  for (let elapsed = 0; elapsed < 10_000 && (game.bodyMiddleX() < goalX) === (key === 'ArrowRight'); elapsed += FRAME_MS) {
    game.run(FRAME_MS);
  }
  game.keyUp(key);
  game.run(FRAME_MS);
}

beforeEach(() => {
  vi.useFakeTimers();
  stubEnglishStorage();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TECH-161 desktop running (AC1)', () => {
  it('AC1-happy runs faster than each character walk with Ctrl and restores walking or stops on release', () => {
    for (const player of [
      { gender: 'girl' as const, age: 30 },
      { gender: 'boy' as const, age: 8 },
    ]) {
      const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { player });
      const walkRight = measureWalk(game, 'right');
      expect(walkRight, `${player.gender} ${player.age}: baseline walk`).toBeGreaterThan(10);

      game.keyDown('ControlLeft');
      const runRightStart = streetWorldX(game);
      game.keyDown('ArrowRight');
      game.run(SAMPLE_MS);
      const runRight = streetWorldX(game) - runRightStart;
      expect(runRight / walkRight, `${player.gender} ${player.age}: Ctrl+Right ratio`).toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

      game.keyUp('ControlLeft');
      const restoredStart = streetWorldX(game);
      game.run(SAMPLE_MS);
      const restored = streetWorldX(game) - restoredStart;
      expect(restored / walkRight, `${player.gender} ${player.age}: releasing Ctrl restores walking`).toBeCloseTo(1, RATIO_PRECISION);

      game.keyUp('ArrowRight');
      const stoppedStart = streetWorldX(game);
      game.run(SAMPLE_MS);
      expect(streetWorldX(game), `${player.gender} ${player.age}: releasing direction stops`).toBe(stoppedStart);

      game.keyDown('ControlLeft');
      const runLeftStart = streetWorldX(game);
      game.keyDown('ArrowLeft');
      game.run(SAMPLE_MS);
      const runLeft = runLeftStart - streetWorldX(game);
      game.keyUp('ArrowLeft');
      game.keyUp('ControlLeft');
      expect(runLeft / walkRight, `${player.gender} ${player.age}: Ctrl+Left ratio`).toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    }
  });

  it('AC1-edge handles ControlRight mid-walk, opposing direction neutral, and inert Ctrl-alone or Alt/Meta', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walkRight = measureWalk(game, 'right');

    game.keyDown('ArrowRight');
    const midStart = streetWorldX(game);
    game.keyDown('ControlRight');
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - midStart) / walkRight, 'ControlRight added mid-walk runs').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

    const opposeStart = streetWorldX(game);
    game.keyDown('ArrowLeft');
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'opposing directions with Ctrl stay neutral').toBe(opposeStart);

    const resumeLeftStart = streetWorldX(game);
    game.keyUp('ArrowRight');
    game.run(SAMPLE_MS);
    expect((resumeLeftStart - streetWorldX(game)) / walkRight, 'remaining direction keeps running with Ctrl').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );
    game.keyUp('ArrowLeft');
    game.keyUp('ControlRight');

    const idleStart = streetWorldX(game);
    game.keyDown('ControlLeft');
    game.run(SAMPLE_MS);
    game.keyUp('ControlLeft');
    game.keyDown('AltLeft');
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    game.keyUp('ArrowRight');
    game.keyUp('AltLeft');
    game.keyDown('MetaLeft');
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    game.keyUp('ArrowRight');
    game.keyUp('MetaLeft');
    expect(streetWorldX(game), 'Ctrl alone and Alt/Meta do not move').toBe(idleStart);
  });
});

describe('TECH-161 touch running (AC2)', () => {
  it('AC2-happy runs on same-direction tap-release-second-hold until release while single holds walk', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walkRight = measureTouchWalk(game, 'right', 1);
    expect(walkRight).toBeGreaterThan(10);
    game.run(TOUCH_COOLDOWN_MS);

    const runRight = doubleTapHoldTouch(game, 'right', 100, 100, SAMPLE_MS, 2, 3);
    expect(runRight / walkRight, 'touch double-tap-hold right runs').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

    game.buttonUp('right', 3);
    const afterRelease = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'release stops touch run immediately').toBe(afterRelease);

    const nextSingle = measureTouchWalk(game, 'right', 4);
    expect(nextSingle / walkRight, 'subsequent single hold only walks').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    const runLeft = doubleTapHoldTouch(game, 'left', 100, 100, SAMPLE_MS, 5, 6);
    game.buttonUp('left', 6);
    expect(runLeft / walkRight, 'touch double-tap-hold left runs').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
  });

  it('AC2-edge enforces timing limits, opposite-direction rejection, duplicate-down guard, and cancel stop', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    const withinWindow = doubleTapHoldTouch(game, 'right', 280, 280, SAMPLE_MS, 2, 3);
    expect(withinWindow / walk, '280ms hold and 280ms gap still qualify to run').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.buttonCancel('right', 3);
    const afterCancel = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'pointer cancellation stops running with no drift').toBe(afterCancel);

    const longFirst = doubleTapHoldTouch(game, 'right', 320, 100, SAMPLE_MS, 4, 5);
    game.buttonUp('right', 5);
    expect(longFirst / walk, 'first hold > 300ms walks only').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    const expiredGap = doubleTapHoldTouch(game, 'right', 100, 320, SAMPLE_MS, 6, 7);
    game.buttonUp('right', 7);
    expect(expiredGap / walk, 'gap > 300ms walks only').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('left', 8);
    game.run(100);
    game.buttonUp('left', 8);
    game.run(100);
    const oppositeStart = streetWorldX(game);
    game.buttonDown('right', 9);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 9);
    expect(Math.abs(streetWorldX(game) - oppositeStart) / walk, 'opposite-direction tap walks only').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    const dupStart = streetWorldX(game);
    game.buttonDown('right', 10);
    game.buttonDown('right', 10);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 10);
    expect(Math.abs(streetWorldX(game) - dupStart) / walk, 'duplicate pointerdown without release walks only').toBeCloseTo(1, RATIO_PRECISION);
  });
});

describe('TECH-161 restrictions and cancellation (AC3)', () => {
  it('AC3-happy clears running on blur and both settings screens without a stuck run on return', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureWalk(game, 'right');

    game.keyDown('ControlLeft');
    game.keyDown('ArrowRight');
    const runStart = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - runStart) / walk, 'running before blur').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

    game.loseFocus();
    const afterBlur = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'stopped after blur').toBe(afterBlur);
    game.keyUp('ControlLeft');
    game.keyUp('ArrowRight');
    expect(measureWalk(game, 'right') / walk, 'plain arrow after blur walks').toBeCloseTo(1, RATIO_PRECISION);

    const touchRun = doubleTapHoldTouch(game, 'right', 100, 100, SAMPLE_MS, 2, 3);
    expect(touchRun / walk, 'running before character settings').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.visitSettings('character');
    const afterCharSettings = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'stopped on return from character settings').toBe(afterCharSettings);
    expect(measureTouchWalk(game, 'right', 4) / walk, 'single touch hold after character settings walks').toBeCloseTo(1, RATIO_PRECISION);

    game.keyDown('ControlLeft');
    game.keyDown('ArrowLeft');
    const beforeGameSettings = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect((beforeGameSettings - streetWorldX(game)) / walk, 'running before game settings').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.visitSettings('game', () => {
      game.keyUp('ControlLeft');
      game.keyUp('ArrowLeft');
    });
    const afterGameSettings = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'stopped on return from game settings').toBe(afterGameSettings);
    expect(measureWalk(game, 'left') / walk, 'plain arrow after game settings walks').toBeCloseTo(1, RATIO_PRECISION);
  });

  it('AC3-negative refuses running while resting, behind open menu, in text/contenteditable fields, and on Ctrl+Up/Space', () => {
    const bedroom = new FakeRunGame({ room: 'bedroom' });
    const baseStart = bedroom.bodyMiddleX();
    bedroom.keyDown('ArrowLeft');
    bedroom.run(SAMPLE_MS);
    bedroom.keyUp('ArrowLeft');
    const baseWalk = baseStart - bedroom.bodyMiddleX();
    expect(baseWalk, 'baseline walk left in bedroom').toBeGreaterThan(10);

    bedroom.keyDown('ControlLeft');
    const ctrlStart = bedroom.bodyMiddleX();
    bedroom.keyDown('ArrowLeft');
    bedroom.run(SAMPLE_MS);
    const ctrlRun = ctrlStart - bedroom.bodyMiddleX();
    bedroom.keyUp('ArrowLeft');
    bedroom.keyUp('ControlLeft');
    expect(ctrlRun / baseWalk, 'running works in bedroom before resting').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

    walkToX(bedroom, handPlace('bed', bedroom.window.width, bedroom.window.height).x);
    bedroom.tapKey('Space');
    bedroom.run(SAMPLE_MS);
    expect(bedroom.pictures(BED_BLANKET).length, 'lying in bed').toBeGreaterThan(0);
    const restingX = bedroom.bodyMiddleX();
    bedroom.keyDown('ControlLeft');
    bedroom.keyDown('ArrowLeft');
    bedroom.run(SAMPLE_MS);
    bedroom.keyUp('ArrowLeft');
    bedroom.keyUp('ControlLeft');
    expect(bedroom.bodyMiddleX(), 'Ctrl+Arrow cannot move while in bed').toBe(restingX);

    const mcd = new FakeRunGame({ room: 'mcdonalds', from: 'clubStreet' });
    walkToX(mcd, handPlace('counter', mcd.window.width, mcd.window.height).x);
    mcd.tapPoint(handPlace('counter', mcd.window.width, mcd.window.height));
    expect(mcd.texts().some(({ text }) => text === '×'), 'McDonald menu is open').toBe(true);
    const menuX = mcd.bodyMiddleX();
    mcd.keyDown('ControlLeft');
    mcd.keyDown('ArrowRight');
    mcd.run(SAMPLE_MS);
    expect(mcd.bodyMiddleX(), 'Ctrl+Arrow cannot move behind open menu').toBe(menuX);
    mcd.keyUp('ArrowRight');
    mcd.keyUp('ControlLeft');
    const close = menuLayout(mcd.window.width, mcd.window.height).close;
    mcd.tapPoint({ x: close.x + close.width / 2, y: close.y + close.height / 2 });
    expect(mcd.bodyMiddleX(), 'closing menu does not leave stuck movement').toBe(menuX);

    const hall = new FakeRunGame({ room: 'hall', from: 'bedroom' });
    walkToX(hall, handPlace('door', hall.window.width, hall.window.height).x);
    const atDoorX = hall.bodyMiddleX();
    const floorY = hall.bodyY();
    for (const field of [
      { tagName: 'INPUT', ctrlKey: true },
      { tagName: 'TEXTAREA', ctrlKey: true },
      { tagName: 'DIV', isContentEditable: true, ctrlKey: true },
    ]) {
      hall.keyDown('ArrowLeft', field);
      hall.run(SAMPLE_MS);
      hall.keyUp('ArrowLeft', field);
      expect(hall.bodyMiddleX(), `typing target ${JSON.stringify(field)} moves nothing`).toBe(atDoorX);
    }
    hall.tapKey('ArrowUp', { ctrlKey: true });
    let jumped = false;
    for (let elapsed = 0; elapsed < 800; elapsed += FRAME_MS) {
      hall.run(FRAME_MS);
      if (hall.bodyY() < floorY - 25) jumped = true;
    }
    expect(jumped, 'Ctrl+ArrowUp does not jump').toBe(false);
    hall.tapKey('Space', { ctrlKey: true });
    hall.run(1_000);
    expect(hall.opened, 'Ctrl+Space does not open nearby door').toEqual([]);
  });
});

describe('TECH-161 responsive world coordinates and rotation (AC10)', () => {
  it('AC10-happy preserves world position, fixed controls, and reachable hands across desktop/phone/tablet rotations', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureWalk(game, 'right');

    game.keyDown('ControlLeft');
    const startX = streetWorldX(game);
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - startX) / walk, 'running advances before rotation').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.keyUp('ArrowRight');
    game.keyUp('ControlLeft');

    const worldPos = streetWorldX(game);
    for (const size of [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ]) {
      game.resize(size);
      expect(streetWorldX(game), `${size.width}x${size.height}: world position invariant`).toBeCloseTo(worldPos, 1);
      const controls = buttonLayout(size.width, size.height);
      for (const [name, place] of Object.entries(controls)) {
        expect(place.radius, `${size.width}x${size.height} ${name} radius`).toBeGreaterThan(0);
        expect(place.x - place.radius, `${size.width}x${size.height} ${name} left in view`).toBeGreaterThanOrEqual(-0.5);
        expect(place.x + place.radius, `${size.width}x${size.height} ${name} right in view`).toBeLessThanOrEqual(size.width + 0.5);
        expect(place.y - place.radius, `${size.width}x${size.height} ${name} top in view`).toBeGreaterThanOrEqual(-0.5);
        expect(place.y + place.radius, `${size.width}x${size.height} ${name} bottom in view`).toBeLessThanOrEqual(size.height + 0.5);
      }
    }

    game.resize({ width: 390, height: 844 });
    game.keyDown('ArrowRight');
    for (let elapsed = 0; elapsed < 12_000 && game.interactiveHands().length === 0; elapsed += FRAME_MS) {
      game.run(FRAME_MS);
    }
    game.keyUp('ArrowRight');
    const hand = game.interactiveHands()[0];
    expect(hand, 'nearby portal hand stays reachable after phone rotation').toBeDefined();
    if (hand !== undefined) {
      game.tapPoint(hand);
      game.run(1_000);
      expect(game.room, 'tapping reachable hand opens next street').toBe('samgoriSight');
    }
  });

  it('AC10-edge survives zero-size suspension during a run and recovers clean world coordinates on restore', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureWalk(game, 'right');

    game.keyDown('ControlLeft');
    const startX = streetWorldX(game);
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - startX) / walk, 'running before zero-size suspension').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    const beforeZero = streetWorldX(game);

    game.resize({ width: 0, height: 0 });
    game.run(SAMPLE_MS);
    game.resize({ width: 390, height: 844 });
    game.keyUp('ArrowRight');
    game.keyUp('ControlLeft');

    const afterRestore = streetWorldX(game);
    expect(Number.isFinite(afterRestore), 'restored world coordinate is finite').toBe(true);
    expect(afterRestore, 'zero-size suspension preserves world position').toBeCloseTo(beforeZero, 1);

    const idleCheck = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'no drift after release and restore').toBe(idleCheck);
  });
});
});

describe('running-touch', () => {
const SAMPLE_MS = 200;
const TOUCH_COOLDOWN_MS = 400;
const EXPECTED_RUN_RATIO = 7;
const RATIO_PRECISION = 1;

function streetWorldX(game: FakeRunGame): number {
  const corner = game.pictures(STREET_CORNER)[0];
  expect(corner, 'street corner anchor must be rendered').toBeDefined();
  const scale = roomScale(game.window.width, game.window.height);
  expect(scale).toBeGreaterThan(0);
  return (game.bodyMiddleX() - (corner?.x ?? 0)) / scale;
}

function measureTouchWalk(game: FakeRunGame, direction: 'left' | 'right', pointerId = 1): number {
  const before = streetWorldX(game);
  game.buttonDown(direction, pointerId);
  game.run(SAMPLE_MS);
  game.buttonUp(direction, pointerId);
  return Math.abs(streetWorldX(game) - before);
}

beforeEach(() => {
  vi.useFakeTimers();
  stubEnglishStorage();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TECH-161 touch and pointer running regressions', () => {
  it('runs on a same-frame double-tap with zero gap between release and second press', () => {
    // Fails if gap > 0 rejects a same-frame touch double-tap (gap === 0).
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 2);
    game.run(100);
    game.buttonUp('right', 2);

    const beforeRun = streetWorldX(game);
    game.buttonDown('right', 3);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - beforeRun) / walk, 'same-frame gap === 0 double-tap runs').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );

    game.buttonUp('right', 3);
    const afterRelease = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'release stops same-frame double-tap run').toBe(afterRelease);
  });

  it('stops an active touch run and clears tap history on pointerupoutside', () => {
    // Fails if pointerupoutside leaves an active on-screen run stuck or armed.
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 2);
    game.run(100);
    game.buttonUp('right', 2);
    game.run(100);
    const beforeRun = streetWorldX(game);
    game.buttonDown('right', 3);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - beforeRun) / walk, 'touch run active before pointerupoutside').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );

    game.buttonUpOutside(3);
    const afterOutside = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'pointerupoutside stops active touch run immediately').toBe(afterOutside);

    const nextSingle = measureTouchWalk(game, 'right', 4);
    expect(nextSingle / walk, 'next single hold after pointerupoutside walks only').toBeCloseTo(1, RATIO_PRECISION);
  });

  it('rejects a canceled first tap so the following touch press only walks', () => {
    // Fails if pointer.wasCanceled on TOUCH_CANCEL still arms lastTap.
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 2);
    game.run(100);
    game.buttonCancel('right', 2);
    game.run(100);

    const beforePress = streetWorldX(game);
    game.buttonDown('right', 3);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 3);
    expect((streetWorldX(game) - beforePress) / walk, 'press after canceled first tap walks only').toBeCloseTo(
      1,
      RATIO_PRECISION,
    );
  });

  it('rejects overlapping multi-touch presses without triggering or arming a run', () => {
    // Fails if overlapping pointers trigger running or arm lastTap for the next press.
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 2);
    game.run(60);
    const overlapStart = streetWorldX(game);
    game.buttonDown('right', 3);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - overlapStart) / walk, 'overlapping second pointer on same button walks only').toBeCloseTo(
      1,
      RATIO_PRECISION,
    );

    game.buttonUp('right', 2);
    game.buttonUp('right', 3);
    game.run(100);

    const afterOverlapStart = streetWorldX(game);
    game.buttonDown('right', 4);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 4);
    expect((streetWorldX(game) - afterOverlapStart) / walk, 'press after overlapping release walks only').toBeCloseTo(
      1,
      RATIO_PRECISION,
    );
  });

  it('runs when desktop Ctrl is held with an on-screen direction hold and restores walking on Ctrl release', () => {
    // Fails if desktop Ctrl does not accelerate an on-screen direction button hold.
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.keyDown('ControlLeft');
    const runStart = streetWorldX(game);
    game.buttonDown('right', 2);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - runStart) / walk, 'Ctrl with on-screen right hold runs').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );

    game.keyUp('ControlLeft');
    const walkStart = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - walkStart) / walk, 'releasing Ctrl while holding on-screen direction restores walking').toBeCloseTo(
      1,
      RATIO_PRECISION,
    );

    game.buttonUp('right', 2);
    const stopX = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'releasing on-screen direction stops movement').toBe(stopX);
  });
});
});

describe('merge-interactions', () => {
const SAMPLE_MS = 100;
const EXPECTED_RUN_RATIO = 7;
const RATIO_PRECISION = 1;

const notices: Notice[] = [];
onNotice((notice) => {
  if (notice !== undefined) notices.push(notice);
});

function tapText(game: FakeRunGame, label: string): void {
  const item = game.texts().find((shown) => shown.text.trim() === label);
  expect(item, `expected visible button text "${label}"`).toBeDefined();
  if (item === undefined) return;
  const box = boundsOf(item);
  game.tapPoint({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  game.run(FRAME_MS);
}

function mallHand(game: FakeRunGame): RunShown | undefined {
  const sight = game.pictures(SIGHTS.isani)[0];
  if (sight === undefined) return undefined;
  const box = boundsOf(sight);
  return game.interactiveHands().find(
    (hand) => hand.x >= box.left && hand.x <= box.left + box.width && hand.y >= box.top && hand.y <= box.top + box.height,
  );
}

function enterIsaniShop(game: FakeRunGame): void {
  game.keyDown('ArrowRight');
  for (let elapsed = 0; elapsed < 12_000 && mallHand(game) === undefined; elapsed += FRAME_MS) {
    game.run(FRAME_MS);
  }
  game.keyUp('ArrowRight');
  const hand = mallHand(game);
  expect(hand, 'nearby Isani shopping centre hand').toBeDefined();
  if (hand !== undefined) {
    game.tapPoint(hand);
    game.run(1_000);
  }
  expect(game.room).toBe('isaniShopping');
}

function approachShopCounter(game: FakeRunGame): RunShown {
  const counterHand = (): RunShown | undefined =>
    game.interactiveHands().find((hand) => hand.x > game.window.width * 0.25);
  if (counterHand() === undefined) {
    game.keyDown('ArrowRight');
    for (let elapsed = 0; elapsed < 8_000 && counterHand() === undefined; elapsed += FRAME_MS) {
      game.run(FRAME_MS);
    }
    game.keyUp('ArrowRight');
  }
  const hand = counterHand();
  expect(hand, 'shop counter hand').toBeDefined();
  return hand ?? expect.fail('missing shop counter hand');
}

beforeEach(() => {
  vi.useFakeTimers();
  stubEnglishStorage();
  notices.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TECH-161 merged feature interactions with main', () => {
  it('clears desktop running when opening the phone viewer on a train and leaves no stuck run on close', () => {
    // Fails if openPhone/close forgets clearAllMotion or isBusy ignores phoneMove.
    const withPhone: Inventory = {
      slots: [{ item: 'phone', sourceId: ITEM_SOURCES.phone }, undefined, undefined, undefined],
      selected: 0,
    };
    saveInventory(withPhone);
    const game = new FakeRunGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true, inventory: withPhone });

    const walkStart = game.bodyMiddleX();
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    game.keyUp('ArrowRight');
    const walk = Math.abs(game.bodyMiddleX() - walkStart);
    expect(walk).toBeGreaterThan(5);

    game.keyDown('ControlLeft');
    const runStart = game.bodyMiddleX();
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    expect(Math.abs(game.bodyMiddleX() - runStart) / walk, 'running on train before opening phone').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );

    tapText(game, TEXTS.en.phone.use);
    expect(game.texts().some(({ text }) => text.trim() === TEXTS.en.bjj.close), 'phone viewer opened').toBe(true);

    const openX = game.bodyMiddleX();
    game.run(SAMPLE_MS);
    expect(game.bodyMiddleX(), 'opening phone stops active Ctrl+Arrow run').toBe(openX);

    game.keyUp('ArrowRight');
    game.keyUp('ControlLeft');
    game.keyDown('ControlLeft');
    game.keyDown('ArrowLeft');
    game.run(SAMPLE_MS);
    expect(game.bodyMiddleX(), 'Ctrl+Arrow cannot move while phone viewer is open').toBe(openX);
    game.keyUp('ArrowLeft');
    game.keyUp('ControlLeft');

    tapText(game, TEXTS.en.bjj.close);
    const closedX = game.bodyMiddleX();
    game.run(SAMPLE_MS);
    expect(game.bodyMiddleX(), 'closing phone viewer leaves no stuck movement').toBe(closedX);
  });

  it('hides water and household actions behind the open Isani shop catalogue and refuses shopping during active towel use', () => {
    // Fails if open Isani shop leaks water/household controls or mutates slots while busy with towel.
    const carried: Inventory = {
      slots: [
        { item: 'towel', sourceId: ITEM_SOURCES.towel },
        { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: WATER_BOTTLE_SIPS },
        undefined,
        undefined,
      ],
      selected: 1,
    };
    saveInventory(carried);
    const game = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true, inventory: carried });
    enterIsaniShop(game);
    const hand = approachShopCounter(game);
    expect(game.texts().some(({ text }) => text.trim() === TEXTS.en.inventory.drink), 'drink action visible before opening shop').toBe(true);

    game.tapPoint(hand);
    game.run(FRAME_MS);
    expect(game.texts().some(({ text }) => text.trim() === TEXTS.en.inventory.drink), 'open shop catalogue hides water drink action').toBe(false);
    tapText(game, '×');

    const withTowelSelected: Inventory = { ...loadInventory(), selected: 0 };
    saveInventory(withTowelSelected);
    const busyGame = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true, inventory: withTowelSelected });
    enterIsaniShop(busyGame);
    const busyHand = approachShopCounter(busyGame);
    tapText(busyGame, TEXTS.en.inventory.dry);
    expect(loadInventory().using?.kind, 'towel drying started').toBe('dry');

    busyGame.tapPoint(busyHand);
    busyGame.run(FRAME_MS);
    tapText(busyGame, TEXTS.en.inventory.items.apple);
    tapText(busyGame, TEXTS.en.shop.take);
    expect(notices, 'active towel use refuses shopping with inventoryBusy').toContain('inventoryBusy');
    expect(loadInventory().slots[2], 'busy refusal does not add apple').toBeUndefined();
    expect(loadInventory().slots[0]?.item, 'busy refusal preserves towel').toBe('towel');
  });
});
});

describe('gym-actor', () => {
const DESKTOP = { width: 1280, height: 720 };
const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };
const FRAME_MS = 40;
const BODIES = /^room-(boy|girl)(-moving-(front|side))?$/;

type ImageRecord = { readonly node: Shown; flipX: boolean; tint: number | undefined; destroyed: boolean };
type Club = { readonly game: FakeGame; readonly images: readonly ImageRecord[]; readonly player: ImageRecord };
const recordings: ImageRecord[][] = [];

beforeEach(() => {
  recordings.length = 0;
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const images: ImageRecord[] = [];
    recordings.push(images);
    const addImage = this.add.image.bind(this.add);
    this.add.image = (...params) => {
      const image = addImage(...params);
      const record: ImageRecord = { node: image as unknown as Shown, flipX: false, tint: undefined, destroyed: false };
      images.push(record);
      image.setFlipX = (flipX) => { record.flipX = flipX; return image; };
      image.setTint = (tint) => { record.tint = tint; return image; };
      image.clearTint = () => { record.tint = undefined; return image; };
      const destroy = image.destroy.bind(image);
      image.destroy = (...params) => { record.destroyed = true; destroy(...params); };
      return image;
    };
    create.apply(this, args);
  });
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function club(player: Partial<Character>): Club {
  const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, {
    clock: clockAt('tuesday', 9), size: DESKTOP, hasSounds: false, player,
  });
  const images = recordings.at(-1);
  assert(images !== undefined);
  const playerImage = images.find(({ node }) => BODIES.test(node.key));
  assert(playerImage !== undefined, 'the initial room creates its local actor before classmates arrive');
  return { game, images, player: playerImage };
}

function playerBody({ player }: Club): ImageRecord {
  expect(player.destroyed, 'the same real player actor remains alive').toBe(false);
  expect(player.node.visible, 'the real player actor remains visible').toBe(true);
  expect(BODIES.test(player.node.key), 'the player uses a body texture through its poses').toBe(true);
  return player;
}

function followsActor(current: Club, belt: Belt): ImageRecord {
  const body = playerBody(current);
  const shown = current.images.filter(({ node, destroyed }) => !destroyed && node.visible &&
    (node.key === `room-${WORN_BELT_WHITE.key}` || node.key === `room-${WORN_BELT_GREY_WHITE.key}`));
  if (belt === 'none') {
    expect(shown, 'explicit none has no belt, including on other actors').toHaveLength(0);
    return body;
  }
  expect(shown, 'exactly one selected belt on the local actor').toHaveLength(1);
  const selected = shown[0] ?? expect.fail('missing selected belt');
  expect(selected.node.key).toBe(`room-${belt === 'white' ? WORN_BELT_WHITE.key : WORN_BELT_GREY_WHITE.key}`);
  for (const key of ['x', 'y', 'displayWidth', 'displayHeight', 'originX', 'originY', 'angle', 'depth'] as const) {
    expect(selected.node[key], `belt and observed actor share ${key}, without another camera transform`).toBeCloseTo(body.node[key], 6);
  }
  expect(selected.flipX, 'the selected belt faces with its actor').toBe(body.flipX);
  expect(selected.tint, 'the selected belt does not acquire the kimono tint').toBeUndefined();
  return body;
}

function control(game: FakeGame, words: string): Shown | undefined {
  const label = game.shown().find((node) => node.kind === 'text' && node.text.replace(/\s+/g, ' ').trim() === words);
  if (label === undefined) return undefined;
  const x = label.x + (0.5 - label.originX) * label.displayWidth;
  const y = label.y + (0.5 - label.originY) * label.displayHeight;
  return game.shown().filter((node) => node.interactive && node.listeners.some(({ event }) => event === 'pointerdown') &&
    x >= node.x - node.originX * node.displayWidth && x <= node.x + (1 - node.originX) * node.displayWidth &&
    y >= node.y - node.originY * node.displayHeight && y <= node.y + (1 - node.originY) * node.displayHeight).at(-1);
}

function until(game: FakeGame, reached: () => boolean): void {
  for (let elapsed = 0; elapsed < 120_000 && !reached(); elapsed += FRAME_MS) game.run(FRAME_MS, FRAME_MS);
  expect(reached(), 'the complete requested actor and lesson state').toBe(true);
}

function command(game: FakeGame, words: string): void {
  const target = control(game, words) ?? expect.fail(`missing interactive ${words}`);
  game.tap({ x: target.x, y: target.y });
}

describe('selected belt on the shared scrolling gym actor (TECH-142 AC5)', () => {
  it('keeps one white belt on the walking and jumping actor while the camera pans and the viewport rotates', () => {
    const current = club({ gender: 'girl', age: 30, belt: 'white', kimono: 'black' });
    const { game } = current;
    until(game, () => control(game, 'Practice') !== undefined);
    followsActor(current, 'white');
    const door = game.pictures(CLUB_DOOR)[0] ?? expect.fail('missing actual gym door');
    const initialDoorX = door.x;
    for (let sample = 0; sample < 40; sample += 1) {
      game.holdButton('left', 500, FRAME_MS);
      expect(followsActor(current, 'white').flipX).toBe(true);
    }
    expect(door.x - initialDoorX, 'an observed fixed landmark pans by more than a viewport').toBeGreaterThan(DESKTOP.width);
    for (const size of [PORTRAIT, LANDSCAPE, DESKTOP]) {
      game.resize(size);
      followsActor(current, 'white');
    }
    for (let sample = 0; sample < 40; sample += 1) {
      game.holdButton('right', 500, FRAME_MS);
      expect(followsActor(current, 'white').flipX).toBe(false);
    }
    game.run(FRAME_MS, FRAME_MS);
    const onFloor = playerBody(current).node.y;
    game.holdButton('up', 100, 20);
    expect(followsActor(current, 'white').node.y).toBeLessThan(onFloor);
    game.resize(PORTRAIT);
    followsActor(current, 'white');
    game.resize(DESKTOP);
    followsActor(current, 'white');
  });

  it('keeps the selected grey-white belt on a child boy through warm-up rolls floor poses and a zero-size rotation interruption', () => {
    const current = club({ gender: 'boy', age: 3, belt: 'grey-white', kimono: 'none' });
    const { game } = current;
    let sawRoll = false;
    for (let elapsed = 0; elapsed < 120_000 && control(game, 'Practice') === undefined; elapsed += FRAME_MS) {
      game.run(FRAME_MS, FRAME_MS);
      const body = followsActor(current, 'grey-white');
      if (Math.abs(body.node.angle) > 45) sawRoll = true;
    }
    expect(sawRoll, 'the actual warm-up actor performed a floor roll').toBe(true);
    expect(control(game, 'Practice')).toBeDefined();
    game.holdButton('left', 2_000, FRAME_MS);
    followsActor(current, 'grey-white');
    command(game, 'Practice');
    until(game, () => control(game, 'Frame') !== undefined);
    followsActor(current, 'grey-white');
    command(game, 'Frame');
    until(game, () => game.texts().some((words) => words.includes('1 / 3')) && control(game, 'Hip escape') !== undefined);
    command(game, 'Hip escape');
    until(game, () => game.texts().some((words) => words.includes('2 / 3')) && Math.abs(playerBody(current).node.angle) > 45);
    followsActor(current, 'grey-white');
    game.resize(PORTRAIT);
    const angle = followsActor(current, 'grey-white').node.angle;
    game.resize({ width: 0, height: 0 });
    game.run(500, FRAME_MS);
    game.resize(PORTRAIT);
    expect(followsActor(current, 'grey-white').node.angle, 'hidden time does not advance the floor action').toBeCloseTo(angle, 6);
    expect(game.texts().some((words) => words.includes('2 / 3'))).toBe(true);
    game.resize(LANDSCAPE);
    followsActor(current, 'grey-white');
    until(game, () => control(game, 'Technical stand-up') !== undefined);
    command(game, 'Technical stand-up');
    until(game, () => game.texts().some((words) => words.includes('3 / 3')) && control(game, 'Practice') !== undefined);
    followsActor(current, 'grey-white');
  });

  it('keeps explicit none beltless through scrolling and training without hiding a selected-belt control', () => {
    const current = club({ gender: 'girl', age: 50, belt: 'none', kimono: 'grey' });
    const { game } = current;
    until(game, () => control(game, 'Practice') !== undefined);
    game.holdButton('left', 20_000, FRAME_MS);
    followsActor(current, 'none');
    game.resize(PORTRAIT);
    followsActor(current, 'none');
    game.resize(DESKTOP);
    command(game, 'Practice');
    until(game, () => control(game, 'Frame') !== undefined);
    followsActor(current, 'none');
    command(game, 'Frame');
    until(game, () => game.texts().some((words) => words.includes('1 / 3')) && control(game, 'Hip escape') !== undefined);
    command(game, 'Hip escape');
    until(game, () => Math.abs(playerBody(current).node.angle) > 45);
    followsActor(current, 'none');
    command(game, 'Close');
    game.run(FRAME_MS, FRAME_MS);
    followsActor(current, 'none');
    const selected = club({ gender: 'girl', age: 50, belt: 'white', kimono: 'grey' });
    followsActor(selected, 'white');
  });
});
});

describe('movement-order', () => {
const SIZE = { width: 1280, height: 720 };
const FRAME_MS = 20;
const CYCLE_MS = 2_000;

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function expectClothingOrder(drawing: MovementDrawing): void {
  const order = drawing.nodes.sort((a, b) => a.depth - b.depth).filter((node) => node.visible && node.alpha > 0);
  const body = order.find((node) => /^room-girl-moving-side$/.test(node.key)) ?? expect.fail('missing side-facing player');
  const clothes = order.find((node) => node.key === 'room-girl-gi-moving-side') ?? expect.fail('missing side-facing kimono');
  const belt = order.find((node) => [WORN_BELT_WHITE, WORN_BELT_GREY_WHITE].some(({ key }) => node.key === `room-${key}`)) ?? expect.fail('missing selected belt');
  const arms = order.filter((node) => node.kind === 'graphics' && node.x === body.x && node.y === body.y);
  const near = arms.filter((node) => drawing.circles.get(node)?.some(({ radius, color }) => radius === 13 && color === 0xe0b48a));
  const far = arms.filter((node) => drawing.circles.get(node)?.some(({ radius, color }) => radius === 13 && color === 0xc99b70));
  expect(near, 'identify the near hand by its actual skin-colored drawing, not graphics creation index').toHaveLength(1);
  expect(far, 'identify the shaded far hand separately from the interaction button').toHaveLength(1);
  expect(order.indexOf(far[0]!), 'far arm stays behind the torso').toBeLessThan(order.indexOf(body));
  expect(order.indexOf(body), 'kimono covers the torso').toBeLessThan(order.indexOf(clothes));
  expect(order.indexOf(clothes), 'belt covers the kimono waist').toBeLessThan(order.indexOf(belt));
  expect(order.indexOf(belt), 'the swinging near hand must occlude the waist belt, not wear belt paint').toBeLessThan(order.indexOf(near[0]!));
}

describe('actor-local belt and arm order (TECH-155)', () => {
  it('keeps the waist belt between the torso and near hand through both walking cycles', () => {
    const recordings = recordMovementDrawing();
    const game = new FakeGame({ room: 'hall', kimonoOn: true }, {
      size: SIZE, hasSounds: false, player: { gender: 'girl', age: 18, kimono: 'black', belt: 'white' },
    });
    const drawing = recordings.at(-1) ?? expect.fail('missing scene drawing');
    for (const direction of ['left', 'right'] as const) {
      for (let elapsed = 0; elapsed < CYCLE_MS; elapsed += FRAME_MS) {
        game.holdButton(direction, FRAME_MS, FRAME_MS);
        expectClothingOrder(drawing);
      }
      game.run(FRAME_MS, FRAME_MS);
    }
  });

  it('keeps a lazily dressed belt below the near hand when a carried plate already exists', () => {
    const recordings = recordMovementDrawing();
    const game = new FakeGame({ room: 'toilet', from: 'bedroom', carried: 'plate' }, {
      size: SIZE, hasSounds: false, player: { gender: 'girl', age: 18, kimono: 'black', belt: 'grey-white' },
    });
    expect(game.pictures(PLATE)).toHaveLength(1);
    expect(game.pictures(WORN_BELT_GREY_WHITE)).toHaveLength(0);
    game.walk('right');
    game.tap(handPlace('wardrobe', SIZE.width, SIZE.height));
    game.tap(handPlace('kimono', SIZE.width, SIZE.height));
    expect(game.pictures(WORN_BELT_GREY_WHITE), 'the ordinary wardrobe action equips the selected belt').toHaveLength(1);
    const drawing = recordings.at(-1) ?? expect.fail('missing scene drawing');
    for (const direction of ['left', 'right', 'left'] as const) {
      game.holdButton(direction, FRAME_MS, FRAME_MS);
      expectClothingOrder(drawing);
      game.resize({ width: 390, height: 844 });
      game.holdButton(direction, FRAME_MS, FRAME_MS);
      expectClothingOrder(drawing);
      game.resize(SIZE);
    }
  });
});
});

describe('phone-inventory-clearance', () => {
const PHONE = { width: 390, height: 844 };
const DRESSED_X = 194.103;
const FRAME = 400;
// Independent artwork ink bounds; deriving these from HUD placement would hide this defect.
const FRONT_BELT = { left: 138.5, top: 220.5, width: 123, height: 63 };
const SIDE_BELT = { left: 151.5, top: 220.5, width: 99, height: 63 };
const STANDING_HANDS = [
  { left: 100, top: 260, width: 24, height: 24 },
  { left: 276, top: 260, width: 24, height: 24 },
];

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function intersects(a: Box, b: Box): boolean {
  return a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;
}

function project(body: Shown, ink: Box, flip: boolean): Box {
  return {
    left: body.x + ((flip ? FRAME - ink.left - ink.width : ink.left) / FRAME - body.originX) * body.displayWidth,
    top: body.y + (ink.top / FRAME - body.originY) * body.displayHeight,
    width: ink.width / FRAME * body.displayWidth,
    height: ink.height / FRAME * body.displayHeight,
  };
}

describe('phone inventory clears the worn belt (TECH-155 B1)', () => {
  it.each([
    { pose: 'stop after a left walk', leftMs: 500, rightMs: 0, x: 126.828, flip: true, side: false },
    { pose: 'left walk', leftMs: 180, rightMs: 0, x: 169.884, flip: true, side: true },
    { pose: 'right reversal', leftMs: 500, rightMs: 180, x: 151.047, flip: false, side: true },
  ])('keeps the phone inventory button off the belt and hands at $pose without merging touch targets', (sample) => {
    const recordings = recordPhoneInventory();
    const game = new FakeGame({ room: 'toilet', from: 'bedroom', inventory: emptyInventory() }, {
      size: PHONE, hasSounds: false, player: { gender: 'girl', age: 18, kimono: 'black', belt: 'white' },
    });
    use(game, 'wardrobe');
    use(game, 'kimono');
    expect(game.pictures(WORN_BELT_WHITE)).toHaveLength(1);
    for (let steps = 0; steps < 500 && Math.abs(game.body().x - DRESSED_X) > 0.15; steps += 1) {
      const distance = DRESSED_X - game.body().x;
      const ms = Math.abs(distance) > 3 ? 20 : 1;
      game.holdButton(distance < 0 ? 'left' : 'right', ms, ms);
    }
    game.run(40, 20);
    expect(game.body().x).toBeCloseTo(DRESSED_X, 0);
    game.holdButton('left', sample.leftMs, 20);
    if (!sample.side || sample.rightMs > 0) game.run(40, 20);
    if (sample.rightMs > 0) game.holdButton('right', sample.rightMs, 20);

    const body = game.body();
    const recording = recordings.at(-1) ?? expect.fail('the real room must create its drawing');
    expect(body.x, 'captured actor position, independent of inventory placement').toBeCloseTo(sample.x, 0);
    expect(body.displayWidth).toBeCloseTo(224.25, 3);
    expect(body.displayHeight).toBeCloseTo(224.25, 3);
    expect(body.angle).toBe(0);
    // the kimono stands in side view toward the last walk, as it walks
    expect(body.key).toBe('room-girl-moving-side');
    expect(recording.flips.get(body.listeners)).toBe(sample.flip);
    const slots = recording.rectangles.filter(({ node, color, fillAlpha }) =>
      node.visible && node.alpha > 0 && node.interactive && color === 0xffffff && fillAlpha === 0.9);
    expect(slots, 'the closed phone inventory shows no slots').toHaveLength(0);
    expect(game.shown().some((node) => node.kind === 'text' && node.text === 'Inventory · Empty'), 'the closed phone inventory shows no caption').toBe(false);
    const place = inventoryButtonPlace(PHONE.width, PHONE.height) ?? expect.fail('a phone window has an inventory button');
    const inventoryButton = game.shown().find((node) => node.kind === 'circle' && node.interactive && node.x === place.x && node.y === place.y);
    assert(inventoryButton !== undefined, 'the inventory button must remain usable');
    const regions = [{ name: 'belt ink', box: project(body, sample.side ? SIDE_BELT : FRONT_BELT, sample.flip) }];
    if (sample.side) {
      const hands = game.shown().filter((node) => node.kind === 'graphics' && node.x === body.x && node.y === body.y)
        .flatMap((node) => recording.circles.get(node.listeners) ?? [])
        .filter(({ radius, color }) => radius === 13 && color === 0xe0b48a);
      expect(hands, 'record the actual near hand, not the round interaction button').toHaveLength(1);
      const hand = hands[0] ?? expect.fail('missing physical near hand');
      regions.push({ name: 'near-hand ink', box: project(body, {
        left: hand.x - hand.radius, top: hand.y - hand.radius, width: 2 * hand.radius, height: 2 * hand.radius,
      }, false) });
    } else {
      for (const hand of STANDING_HANDS) regions.push({ name: 'standing-hand ink', box: project(body, hand, false) });
    }
    const paint = [{ name: 'inventory button', box: boxOf(inventoryButton) }];
    expect.soft(paint.flatMap((hud) => regions.filter((region) => intersects(hud.box, region.box))
      .map((region) => ({ hud: hud.name, actor: region.name, hudBox: hud.box, actorBox: region.box }))),
    `${sample.pose}: visible inventory paint must not cover independent belt/hand landmarks`).toEqual([]);

    const movement = (['left', 'right', 'up'] as const).map((name) => {
      const point = buttonLayout(PHONE.width, PHONE.height)[name];
      const node = game.shown().find((node) => node.kind === 'circle' && node.interactive && node.x === point.x && node.y === point.y);
      assert(node !== undefined, `the actual ${name} control remains usable`);
      return node;
    });
    const targets = [inventoryButton, ...movement];
    for (const [index, node] of targets.entries()) {
      const box = boxOf(node);
      expect(box.width, 'minimum touch width').toBeGreaterThanOrEqual(44);
      expect(box.height, 'minimum touch height').toBeGreaterThanOrEqual(44);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.left + box.width).toBeLessThanOrEqual(PHONE.width);
      expect(box.top + box.height).toBeLessThanOrEqual(PHONE.height);
      expect(node.listeners.some(({ event }) => event === 'pointerdown'), 'the usable target retains its pointer handler').toBe(true);
      for (const other of targets.slice(index + 1)) expect(intersects(box, boxOf(other)), 'separate inventory and movement hit regions').toBe(false);
      const top = game.shown().filter((other) => other.interactive && (other.kind === 'circle'
        ? Math.hypot(node.x - other.x, node.y - other.y) <= other.displayWidth / 2
        : node.x >= other.x - other.originX * other.displayWidth && node.x <= other.x + (1 - other.originX) * other.displayWidth
          && node.y >= other.y - other.originY * other.displayHeight && node.y <= other.y + (1 - other.originY) * other.displayHeight)).at(-1);
      expect(top?.listeners, 'the intended control receives the center touch, not an overlapping object').toBe(node.listeners);
    }
  });
});
});

describe('school-lifecycle', () => {
function expectBelt(game: SchoolGame, belt: Belt, checkpoint: string): void {
  const textures = game.shown().filter(({ kind, key }) => kind === 'image' &&
    (key === `room-${WORN_BELT_WHITE.key}` || key === `room-${WORN_BELT_GREY_WHITE.key}`)).map(({ key }) => key);
  expect(textures, `${checkpoint}: exactly the selected belt, no duplicate or stale alternative`).toEqual(
    belt === 'none' ? [] : [`room-${belt === 'white' ? WORN_BELT_WHITE.key : WORN_BELT_GREY_WHITE.key}`],
  );
  expect(game.data.room, `${checkpoint}: the same school scene`).toBe('school98');
}

beforeEach(() => englishDevice());
afterEach(() => vi.unstubAllGlobals());

describe('selected belt through the actual school lesson lifecycle (TECH-142 B1)', () => {
  it.each(['white', 'grey-white', 'none'] as const)('keeps %s before practice and after Close success and next-lesson replacement', (belt) => {
    const game = new SchoolGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true }, undefined, { belt });
    approachSchool(game, 'teacher');
    expect(game.canTap(/Learn with the teacher/)).toBe(true);
    expectBelt(game, belt, 'before practice');

    startSchoolDrill(game);
    game.until(() => game.canTap(/^Frame$/i));
    expectBelt(game, belt, 'during the first school lesson');
    game.tap(/^Frame$/i);
    game.until(() => game.canTap(/^Frame$/i) && /1\s*\/\s*3/.test(game.texts()));
    game.tap(/^Close$/i);
    game.until(() => game.canTap(/Learn with the teacher/) && !game.canTap(/^Close$/i));
    expectBelt(game, belt, 'after Close');

    startSchoolDrill(game);
    for (const move of [/^Frame$/i, /^Hip escape$/i, /^Technical stand-up$/i]) {
      game.until(() => game.canTap(move));
      game.tap(move);
    }
    game.until(() => game.canTap(/Learn with the teacher/) && /1\s*\/\s*5/.test(game.texts()));
    expectBelt(game, belt, 'after successful school completion');

    useSchool(game, 'hall');
    game.clock.snapshot = { totalMs: 910_000, elapsedMs: 430_000, mode: 'shared' };
    useSchool(game, 'classroomB');
    startSchoolDrill(game, 1);
    game.until(() => game.canTap(/^Bridge$/i));
    expectBelt(game, belt, 'after the actual school wrapper replaces the lesson');
    game.tap(/^Close$/i);
    game.until(() => game.canTap(/Learn with the teacher/) && !game.canTap(/^Close$/i));
    expectBelt(game, belt, 'after closing the replacement lesson');
    expect(game.opened, 'only explicit classroom navigation restarts the school room').toEqual(['school98', 'school98']);
    expect(game.data.schoolArea).toBe('classroomB');
  });
});
});

describe('settings-continuity', () => {
type Game = ReturnType<typeof comeInWithSettings>;

function until(game: Game, reached: () => boolean): void {
  for (let elapsed = 0; elapsed < 120_000 && !reached(); elapsed += 40) game.run(40);
  expect(reached(), 'the complete requested lesson state').toBe(true);
}

function editBelt(game: Game, belt: Belt): void {
  const time = game.clock.totalMs();
  const previous = game.character();
  game.button('settings');
  expect(game.current()).toBe('character-setup');
  expect(game.launches.at(-1)).toEqual({ key: 'character-setup', data: { resumeTraining: true } });
  expect(game.transitions.at(-2)).toBe('sleep:training');
  if (belt === 'none') {
    const white = game.shown().find((node) => node.kind === 'image' && node.key === BELT_WHITE.key) ?? expect.fail('missing belt choice row');
    const none = game.shown().filter((node) => node.kind === 'text' && node.text === 'Ø' && node.y === white.y);
    expect(none, 'one explicit no-belt choice on the belt row').toHaveLength(1);
    game.tap(none[0] ?? expect.fail('missing no-belt choice'));
  } else {
    game.picture(belt === 'white' ? BELT_WHITE.key : BELT_GREY_WHITE.key);
  }
  game.run(10_000);
  expect(game.clock.totalMs(), 'settings time never consumes gameplay time').toBe(time);
  expect(game.character(), 'draft selection does not replace the active character before Done').toBe(previous);
  game.words('Done');
  expect(game.current()).toBe('training');
  expect(game.character()).toMatchObject({ belt });
  expect(game.clock.totalMs()).toBe(time);
  expect(game.transitions.slice(-2)).toEqual(['wake:training', 'stop:character-setup']);
}

function belts(game: Game): { white: number; grey: number } {
  return { white: game.pictures(WORN_BELT_WHITE).length, grey: game.pictures(WORN_BELT_GREY_WHITE).length };
}

function control(game: Game, words: string) {
  const label = game.shown().find((node) => node.kind === 'text' && node.text === words);
  if (label === undefined) return undefined;
  const x = label.x + (0.5 - label.originX) * label.displayWidth;
  const y = label.y + (0.5 - label.originY) * label.displayHeight;
  return game.shown().filter((node) => node.interactive && node.listeners.some(({ event }) => event === 'pointerdown') &&
    x >= node.x - node.originX * node.displayWidth && x <= node.x + (1 - node.originX) * node.displayWidth &&
    y >= node.y - node.originY * node.displayHeight && y <= node.y + (1 - node.originY) * node.displayHeight).at(-1);
}

function command(game: Game, words: string): void {
  const target = control(game, words) ?? expect.fail(`missing interactive command ${words}`);
  game.tap({ x: target.x, y: target.y });
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('selected belt through real shared settings (TECH-142 AC7)', () => {
  it('refreshes white grey-white and none before practice without losing room clothes items or cooking', () => {
    const options = { roomData: { room: 'kitchen', from: 'hall', kimonoOn: true }, player: { kimono: 'blue' } } as const;
    const reference = comeInWithSettings('en', options);
    const game = comeInWithSettings('en', options);
    for (const part of ['fridge', 'pasta', 'stove', 'wallCabinet', 'plate'] as const) {
      reference.useHand(part);
      game.useHand(part);
    }
    reference.run(40);
    game.run(40);
    expect(game.pictures(FRIDGE_OPEN)).toHaveLength(1);
    expect(game.pictures(PLATE)).toHaveLength(1);
    const body = game.bodies().map(({ x, y, displayWidth, displayHeight, angle }) => ({ x, y, displayWidth, displayHeight, angle }));
    const countdown = game.texts();
    const observed = [];
    for (const belt of ['grey-white', 'none', 'white'] as const) {
      editBelt(game, belt);
      expect(game.room()).toBe('kitchen');
      expect(game.pictures(FRIDGE_OPEN)).toHaveLength(1);
      expect(game.pictures(PLATE)).toHaveLength(1);
      const current = game.bodies();
      expect(current).toHaveLength(body.length);
      body.forEach((before, index) => {
        for (const key of ['x', 'y', 'displayWidth', 'displayHeight', 'angle'] as const) expect(current[index]?.[key]).toBeCloseTo(before[key], 6);
      });
      expect(game.texts()).toEqual(countdown);
      observed.push(belts(game));
    }
    for (let elapsed = 0; elapsed < 30_000 && game.pictures(COOKED_PASTA).length === 0; elapsed += 40) {
      game.run(40);
      reference.run(40);
      expect(game.pictures(COOKED_PASTA).length, 'cooking finishes on the uninterrupted control frame').toBe(reference.pictures(COOKED_PASTA).length);
    }
    expect(game.pictures(COOKED_PASTA)).toHaveLength(1);
    expect(game.pictures(PLATE)).toHaveLength(1);
    expect(game.transitions.filter((event) => event.startsWith('restart:'))).toEqual([]);
    expect(observed, 'each real settings return refreshes only the selected belt').toEqual([{ white: 0, grey: 1 }, { white: 0, grey: 0 }, { white: 1, grey: 0 }]);
  });

  it('preserves demonstration answers and unfinished motion through belt edits and keeps the belt after success', () => {
    const game = comeInWithSettings('en');
    until(game, () => control(game, 'Practice') !== undefined);
    game.words('Practice');
    game.run(200);
    editBelt(game, 'grey-white');
    expect(belts(game)).toEqual({ white: 0, grey: 1 });
    game.run(5_199);
    expect(control(game, 'Frame')).toBeUndefined();
    game.run(1);
    expect(control(game, 'Frame')).toBeDefined();
    command(game, 'Frame');
    until(game, () => game.texts().some((words) => words.includes('1 / 3')) && control(game, 'Hip escape') !== undefined);
    command(game, 'Hip escape');
    game.run(200);
    expect(game.texts().join(' | ')).toContain('2 / 3');
    expect(control(game, 'Technical stand-up')).toBeUndefined();
    const pose = game.bodies().map(({ x, y, displayWidth, displayHeight, angle }) => ({ x, y, displayWidth, displayHeight, angle }));
    editBelt(game, 'none');
    expect(game.texts().join(' | ')).toContain('2 / 3');
    expect(control(game, 'Technical stand-up')).toBeUndefined();
    expect(game.bodies().map(({ x, y, displayWidth, displayHeight, angle }) => ({ x, y, displayWidth, displayHeight, angle }))).toEqual(pose);
    expect(belts(game)).toEqual({ white: 0, grey: 0 });
    until(game, () => game.texts().some((words) => words.includes('2 / 3')) && control(game, 'Technical stand-up') !== undefined);
    editBelt(game, 'white');
    expect(game.texts().join(' | ')).toContain('2 / 3');
    expect(belts(game)).toEqual({ white: 1, grey: 0 });
    command(game, 'Technical stand-up');
    until(game, () => game.texts().some((words) => words.includes('3 / 3')) && game.texts().some((words) => words.includes('Well done! All three moves are correct!')) && control(game, 'Practice') !== undefined);
    expect(game.room()).toBe('club');
    expect(game.transitions.filter((event) => event === 'sleep:training')).toHaveLength(3);
    expect(game.transitions.filter((event) => event === 'wake:training')).toHaveLength(3);
    expect(belts(game), 'successful practice must not hide the belt selected through settings').toEqual({ white: 1, grey: 0 });
  });

  it('refreshes the ordinary club outfit after Close and refuses invalid Done without losing the retained game', () => {
    const game = comeInWithSettings('en', { roomData: { carried: 'plate' } });
    until(game, () => control(game, 'Practice') !== undefined);
    game.words('Practice');
    game.run(200);
    game.words('Close');
    game.run(40);
    expect(game.texts()).toContain('Practice');
    expect(game.pictures(PLATE)).toHaveLength(1);
    const active = game.character();
    const time = game.clock.totalMs();
    game.button('settings');
    game.field(0, '   ');
    game.words('Done');
    game.run(10_000);
    expect(game.current()).toBe('character-setup');
    expect(game.character()).toBe(active);
    expect(game.clock.totalMs()).toBe(time);
    expect(game.transitions.filter((event) => event === 'wake:training')).toHaveLength(0);
    game.field(0, 'Nika');
    game.picture(BELT_GREY_WHITE.key);
    game.words('Done');
    expect(game.room()).toBe('club');
    expect(game.pictures(PLATE)).toHaveLength(1);
    expect(game.texts()).toContain('Practice');
    const grey = belts(game);
    editBelt(game, 'none');
    expect(game.pictures(PLATE)).toHaveLength(1);
    expect(belts(game)).toEqual({ white: 0, grey: 0 });
    editBelt(game, 'white');
    expect(game.pictures(PLATE)).toHaveLength(1);
    expect(game.room()).toBe('club');
    expect(game.texts()).toContain('Practice');
    expect(grey, 'ordinary club return refreshes the grey-white belt after Close').toEqual({ white: 0, grey: 1 });
    expect(belts(game)).toEqual({ white: 1, grey: 0 });
  });
});
});

describe('7x run boundaries, invariants, and non-touch pointer guard', () => {
  const SAMPLE_MS = 100;
  const TOUCH_COOLDOWN_MS = 400;
  const EXPECTED_RUN_RATIO = 7;
  const RATIO_PRECISION = 1;

  function streetWorldX(game: FakeRunGame): number {
    const corner = game.pictures(STREET_CORNER)[0];
    expect(corner, 'street corner anchor must be rendered').toBeDefined();
    const scale = roomScale(game.window.width, game.window.height);
    return (game.bodyMiddleX() - (corner?.x ?? 0)) / scale + streetBox(game.room ?? 'samgoriStreet', 'door').x;
  }

  function clubWorldX(game: FakeRunGame): number {
    const door = game.pictures(CLUB_DOOR)[0];
    expect(door, 'club door anchor must be rendered').toBeDefined();
    return (game.bodyMiddleX() - (door?.x ?? 0)) / roomScale(game.window.width, game.window.height);
  }

  function directionCircle(game: FakeRunGame, direction: 'left' | 'right'): RunShown {
    const point = game.buttonCenter(direction);
    const target = game
      .shown()
      .filter((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - point.x, shown.y - point.y) <= shown.displayWidth / 2)
      .at(-1);
    return target ?? expect.fail(`missing ${direction} button circle`);
  }

  function dispatchPointer(target: RunShown, event: 'pointerdown' | 'pointerup' | 'pointerout', pointer: SyntheticPointer): void {
    const eventData = { stopPropagation: () => undefined };
    for (const { handler, context } of target.listeners.filter((listener) => listener.event === event)) {
      handler.call(context, pointer, 0, 0, eventData);
    }
  }

  function mouseDown(game: FakeRunGame, direction: 'left' | 'right', pointerId: number): SyntheticPointer {
    const pointer: SyntheticPointer = {
      id: pointerId, pointerId, wasTouch: false, wasCanceled: false,
      downTime: game.nowMs, upTime: 0, time: game.nowMs, event: { timeStamp: game.nowMs },
    };
    dispatchPointer(directionCircle(game, direction), 'pointerdown', pointer);
    return pointer;
  }

  function mouseUp(game: FakeRunGame, direction: 'left' | 'right', pointer: SyntheticPointer): void {
    pointer.upTime = game.nowMs;
    pointer.time = game.nowMs;
    pointer.event = { timeStamp: game.nowMs };
    const target = directionCircle(game, direction);
    dispatchPointer(target, 'pointerup', pointer);
    dispatchPointer(target, 'pointerout', pointer);
  }

  function measureMouseWalk(game: FakeRunGame, direction: 'left' | 'right', pointerId: number): number {
    const before = streetWorldX(game);
    const pointer = mouseDown(game, direction, pointerId);
    game.run(SAMPLE_MS);
    mouseUp(game, direction, pointer);
    return Math.abs(streetWorldX(game) - before);
  }

  function tapText(game: FakeRunGame, label: string): void {
    const item = game.texts().find((shown) => shown.text.trim() === label);
    expect(item, `expected visible button text "${label}"`).toBeDefined();
    if (item === undefined) return;
    const box = boundsOf(item);
    game.tapPoint({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    game.run(FRAME_MS);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    stubEnglishStorage();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('preserves warm-up 1.5x pace, street NPC speed, and game clock rate during 7x running', () => {
    const start = { player: { gender: 'boy' as const, age: 30 }, playerX: 600, doorX: 700 };
    let arrivingMs = 0;
    while (arrivingMs < 30_000 && warmUpAt(arrivingMs, start).stage === 'arriving') arrivingMs += 50;
    expect(warmUpAt(arrivingMs, start).stage).toBe('running');
    const slowestRunMs = (1_000 * 2 * 1_040) / (1.5 * personGait('girl', 7).walkSpeed);
    expect(warmUpAt(arrivingMs + slowestRunMs * 0.5, start).stage).toBe('running');
    expect(warmUpAt(arrivingMs + slowestRunMs + 100, start).stage).toBe('liningUp');

    const walkingGame = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const runningGame = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walkStart = streetWorldX(walkingGame);
    const runStart = streetWorldX(runningGame);
    walkingGame.keyDown('ArrowRight');
    walkingGame.run(SAMPLE_MS);
    walkingGame.keyUp('ArrowRight');
    runningGame.keyDown('ControlLeft');
    runningGame.keyDown('ArrowRight');
    runningGame.run(SAMPLE_MS);
    runningGame.keyUp('ArrowRight');
    runningGame.keyUp('ControlLeft');

    expect((streetWorldX(runningGame) - runStart) / (streetWorldX(walkingGame) - walkStart)).toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    const walkDog = walkingGame.pictures(STREET_DOG_BUKHANKA)[0];
    const runDog = runningGame.pictures(STREET_DOG_BUKHANKA)[0];
    expect(walkDog).toBeDefined();
    expect(runDog?.x).toBeCloseTo(walkDog?.x ?? -1, 6);

    const clock = new GameClock();
    const beforeMs = clock.totalMs();
    clock.run(3_000);
    expect(clock.totalMs() - beforeMs).toBeCloseTo(MINUTE_MS, 6);
  });

  it('clamps 7x running inside bedroom, train, club, and street bounds with camera follow, reachable hands, and phone-viewer cancellation', () => {
    const adultHalfDrawn = (PERSON_SIZE * PERSON_DRAWN_SHARE) / 2;

    const bedroom = new FakeRunGame({ room: 'bedroom' });
    bedroom.keyDown('ControlLeft');
    bedroom.keyDown('ArrowLeft');
    bedroom.run(1_000);
    expect(bedroom.bodyMiddleX()).toBeGreaterThanOrEqual(adultHalfDrawn - 1);
    bedroom.keyUp('ArrowLeft');
    bedroom.keyDown('ArrowRight');
    bedroom.run(1_000);
    expect(bedroom.bodyMiddleX()).toBeLessThanOrEqual(ROOM_WIDTH - adultHalfDrawn + 1);
    bedroom.keyUp('ArrowRight');
    bedroom.keyUp('ControlLeft');

    const club = new FakeRunGame({ room: 'club', from: 'clubStreet', kimonoOn: true });
    for (let elapsed = 0; elapsed < 120_000 && !club.texts().some(({ text }) => text.trim() === 'Practice'); elapsed += 200) {
      club.run(200, 200);
    }
    const clubWalkStart = clubWorldX(club);
    club.keyDown('ArrowLeft');
    club.run(SAMPLE_MS);
    club.keyUp('ArrowLeft');
    const clubWalk = clubWalkStart - clubWorldX(club);
    club.keyDown('ControlLeft');
    const clubRunStart = clubWorldX(club);
    club.keyDown('ArrowLeft');
    club.run(SAMPLE_MS);
    expect((clubRunStart - clubWorldX(club)) / clubWalk).toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    club.run(2_500);
    expect(club.pictures(CLUB_DOOR)[0]?.x).toBeGreaterThan(club.window.width);
    club.keyUp('ArrowLeft');
    club.keyDown('ArrowRight');
    club.run(2_500);
    club.keyUp('ArrowRight');
    club.keyUp('ControlLeft');
    const rightClubDoor = club.pictures(CLUB_DOOR)[0];
    assert(rightClubDoor !== undefined);
    const doorBox = boundsOf(rightClubDoor);
    const clubExitHand = club.interactiveHands().find(
      (hand) => hand.x >= doorBox.left && hand.x <= doorBox.left + doorBox.width && hand.y >= doorBox.top && hand.y <= doorBox.top + doorBox.height,
    );
    assert(clubExitHand !== undefined);
    club.tapPoint(clubExitHand);
    club.run(1_000);
    expect(club.room).toBe('clubStreet');

    const street = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    street.keyDown('ControlLeft');
    street.keyDown('ArrowLeft');
    street.run(3_000);
    street.keyUp('ArrowLeft');
    expect(streetWorldX(street)).toBeCloseTo(adultHalfDrawn, 0);
    const leftCornerX = street.pictures(STREET_CORNER)[0]?.x ?? -1;
    expect(leftCornerX).toBeGreaterThan(street.window.width);
    street.keyDown('ArrowRight');
    street.run(3_000);
    street.keyUp('ArrowRight');
    expect(streetWorldX(street)).toBeCloseTo(STREET_WIDTH - adultHalfDrawn, 0);
    expect(street.pictures(STREET_CORNER)[0]?.x ?? street.window.width + 1).toBeLessThan(street.window.width);
    street.keyDown('ArrowLeft');
    for (let elapsed = 0; elapsed < 2_000 && street.interactiveHands().length === 0; elapsed += FRAME_MS) street.run(FRAME_MS);
    street.keyUp('ArrowLeft');
    street.keyUp('ControlLeft');
    const portalHand = street.interactiveHands()[0];
    assert(portalHand !== undefined);
    street.tapPoint(portalHand);
    street.run(1_000);
    expect(street.room).toBe('samgoriSight');

    const withPhone: Inventory = {
      slots: [{ item: 'phone', sourceId: ITEM_SOURCES.phone }, undefined, undefined, undefined],
      selected: 0,
    };
    saveInventory(withPhone);
    const train = new FakeRunGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true, inventory: withPhone });
    const trainWalkStart = train.bodyMiddleX();
    train.keyDown('ArrowRight');
    train.run(SAMPLE_MS);
    train.keyUp('ArrowRight');
    const trainWalk = train.bodyMiddleX() - trainWalkStart;
    train.keyDown('ControlLeft');
    const trainRunStart = train.bodyMiddleX();
    train.keyDown('ArrowRight');
    train.run(SAMPLE_MS);
    expect((train.bodyMiddleX() - trainRunStart) / trainWalk).toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    tapText(train, TEXTS.en.phone.use);
    expect(train.texts().some(({ text }) => text.trim() === TEXTS.en.bjj.close)).toBe(true);
    const phoneOpenX = train.bodyMiddleX();
    train.run(SAMPLE_MS);
    expect(train.bodyMiddleX()).toBe(phoneOpenX);
    train.keyUp('ArrowRight');
    train.keyUp('ControlLeft');
    train.keyDown('ControlLeft');
    train.keyDown('ArrowLeft');
    train.run(SAMPLE_MS);
    expect(train.bodyMiddleX()).toBe(phoneOpenX);
    train.keyUp('ArrowLeft');
    train.keyUp('ControlLeft');
    tapText(train, TEXTS.en.bjj.close);
    const phoneClosedX = train.bodyMiddleX();
    train.run(SAMPLE_MS);
    expect(train.bodyMiddleX()).toBe(phoneClosedX);
  });

  it('keeps rapid non-touch (wasTouch: false) double-presses at 1x walking speed in both directions', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureMouseWalk(game, 'right', 1);
    expect(walk).toBeGreaterThan(10);
    game.run(TOUCH_COOLDOWN_MS);

    for (const [index, direction] of (['right', 'left'] as const).entries()) {
      const first = mouseDown(game, direction, 10 + index * 2);
      game.run(100);
      mouseUp(game, direction, first);
      game.run(100);
      const beforeSecond = streetWorldX(game);
      const second = mouseDown(game, direction, 11 + index * 2);
      game.run(SAMPLE_MS);
      mouseUp(game, direction, second);
      expect(Math.abs(streetWorldX(game) - beforeSecond) / walk).toBeCloseTo(1, RATIO_PRECISION);
      game.run(TOUCH_COOLDOWN_MS);
    }
  });

  it('keeps a touch tap followed within 300ms by a non-touch (wasTouch: false) press at 1x walking speed', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureMouseWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 2);
    game.run(100);
    game.buttonUp('right', 2);
    game.run(100);

    const beforeMouse = streetWorldX(game);
    const mouse = mouseDown(game, 'right', 3);
    game.run(SAMPLE_MS);
    mouseUp(game, 'right', mouse);
    expect((streetWorldX(game) - beforeMouse) / walk).toBeCloseTo(1, RATIO_PRECISION);

    game.run(100);
    const beforeTouch = streetWorldX(game);
    game.buttonDown('right', 4);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 4);
    expect((streetWorldX(game) - beforeTouch) / walk).toBeCloseTo(1, RATIO_PRECISION);
  });

  it('runs at 7x when desktop Ctrl is held with a non-touch (wasTouch: false) button hold and restores 1x on Ctrl release', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureMouseWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.keyDown('ControlLeft');
    const runStart = streetWorldX(game);
    const pointer = mouseDown(game, 'right', 2);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - runStart) / walk).toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

    game.keyUp('ControlLeft');
    const walkStart = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - walkStart) / walk).toBeCloseTo(1, RATIO_PRECISION);

    mouseUp(game, 'right', pointer);
    const stoppedX = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game)).toBe(stoppedX);
  });
});

describe('door bottom beside the combat buttons', () => {
  // fails when the attack or defense button takes a tap on the bottom of a door that its plain hand opens (TECH-178 B1)
  it('opens the bedroom door with a tap on its bottom in every landscape window', () => {
    for (const size of [{ width: 1180, height: 820 }, { width: 844, height: 390 }, { width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
      const game = new FakeGame({ room: 'bedroom' }, { size });
      game.approach('right');
      const { left, top, width, height } = game.doorAt('right');
      game.tap({ x: left + width / 2, y: top + 0.95 * height });
      game.run(DOOR_TIME_MS);
      expect(game.opened, `${size.width}x${size.height}: rooms opened`).toEqual(['hall']);
    }
  });
});

type PairPlace = Readonly<{ attack: Readonly<{ x: number; y: number; radius: number }>; defense: Readonly<{ x: number; y: number; radius: number }> }>;

// the attack button is right of the defense button in both window shapes
function combatPair(game: FakeGame): PairPlace {
  const discs = game.shown().filter((shown) => shown.kind === 'circle' && isCombatButton(shown))
    .map(({ x, y, displayWidth }) => ({ x, y, radius: displayWidth / 2 })).sort((a, b) => b.x - a.x);
  expect(discs, `${game.room}: attack and defense shown`).toHaveLength(2);
  const [attack, defense] = discs;
  if (attack === undefined || defense === undefined) return expect.fail('no pair');
  return { attack, defense };
}

function pairsWhileWalking(game: FakeGame): readonly PairPlace[] {
  const pairs: PairPlace[] = [];
  for (const direction of ['left', 'right', 'left'] as const) {
    for (let step = 0; step < 120; step += 1) {
      game.holdButton(direction, 50);
      pairs.push(combatPair(game));
    }
  }
  return pairs;
}

function discsApart(a: Readonly<{ x: number; y: number; radius: number }>, b: Readonly<{ x: number; y: number; radius: number }>): number {
  return Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius;
}

describe('fixed combat buttons', () => {
  function expectTallColumn(room: 'street' | 'toilet', width: number, height: number): void {
    const game = new FakeGame({ room }, { size: { width, height } });
    game.run(200);
    const jump = buttonLayout(width, height).up;
    const action = pushUpButtonPlace(width, height);
    const pairs = pairsWhileWalking(game);
    const [first] = pairs;
    if (first === undefined) return expect.fail('no pair');
    expect(pairs.filter((pair) => JSON.stringify(pair) !== JSON.stringify(first)), 'places other than the first one').toEqual([]);
    expect(first.attack.x, 'attack over jump').toBeCloseTo(jump.x, 0);
    expect(first.defense.x, 'defense over the action slot').toBeCloseTo(action.x, 0);
    expect(first.defense.y, 'one row').toBeCloseTo(first.attack.y, 0);
    expect(first.attack.y, 'above jump').toBeLessThan(jump.y);
    expect(discsApart(first.attack, jump), 'right above jump').toBeGreaterThanOrEqual(0);
    expect(discsApart(first.attack, jump), 'right above jump').toBeLessThanOrEqual(40);
  }

  function expectWideRow(room: 'bedroom' | 'kitchen' | 'street', width: number, height: number): void {
    const game = new FakeGame({ room }, { size: { width, height } });
    game.run(200);
    const jump = buttonLayout(width, height).up;
    const action = pushUpButtonPlace(width, height);
    const pairs = pairsWhileWalking(game);
    const [first] = pairs;
    if (first === undefined) return expect.fail('no pair');
    expect(pairs.filter((pair) => JSON.stringify(pair) !== JSON.stringify(first)), 'places other than the first one').toEqual([]);
    expect(first.attack.y, 'attack in the row of jump').toBeCloseTo(jump.y, 0);
    expect(first.defense.y, 'defense in the row of jump').toBeCloseTo(jump.y, 0);
    expect(first.attack.x, 'attack left of the action slot').toBeLessThan(action.x);
    expect(first.defense.x, 'defense left of attack').toBeLessThan(first.attack.x);
  }

  it('keeps attack right above jump and defense right above the action slot while walking through the street in a 390 x 844 window', () => {
    expectTallColumn('street', 390, 844);
  });

  it('keeps attack right above jump and defense right above the action slot while walking through the toilet in a 820 x 1180 window', () => {
    expectTallColumn('toilet', 820, 1180);
  });

  it('keeps attack and defense in the row of jump while walking through the bedroom in a 1180 x 820 window', () => {
    expectWideRow('bedroom', 1180, 820);
  });

  it('keeps attack and defense in the row of jump while walking through the kitchen in a 1180 x 820 window', () => {
    expectWideRow('kitchen', 1180, 820);
  });

  it('keeps attack and defense in the row of jump while walking through the street in a 844 x 390 window', () => {
    expectWideRow('street', 844, 390);
  });

  it('shows attack and defense in the row of jump clear of every door and control in the bedroom, hall and kitchen in landscape windows', () => {
    const doors = { bedroom: ['door', 'toiletDoor'], hall: ['leftDoor', 'door'], kitchen: ['leftDoor', 'door'] } as const;
    for (const size of [{ width: 844, height: 390 }, { width: 1180, height: 820 }, { width: 1440, height: 900 }]) {
      const controls = [...Object.values(buttonLayout(size.width, size.height)), pushUpButtonPlace(size.width, size.height)];
      const jump = buttonLayout(size.width, size.height).up;
      for (const room of ['bedroom', 'hall', 'kitchen'] as const) {
        const game = new FakeGame({ room }, { size });
        game.run(200);
        const where = `${room} ${size.width}x${size.height}`;
        const { attack, defense } = combatPair(game);
        for (const [name, disc] of [['attack', attack], ['defense', defense]] as const) {
          expect(disc.y, `${where}: ${name} in the row of jump`).toBeCloseTo(jump.y, 0);
          expect(2 * disc.radius, `${where}: ${name} touch size`).toBeGreaterThanOrEqual(44);
          for (const control of controls) expect(discsApart(disc, control), `${where}: ${name} off a control`).toBeGreaterThanOrEqual(0);
          for (const part of doors[room]) {
            const door = portalBox(room, part, game.shown());
            if (door === undefined) return expect.fail(`${where}: no ${part} picture`);
            const nearestX = Math.max(door.left, Math.min(disc.x, door.left + door.width));
            const nearestY = Math.max(door.top, Math.min(disc.y, door.top + door.height));
            expect(Math.hypot(disc.x - nearestX, disc.y - nearestY), `${where}: ${name} off the ${part}`).toBeGreaterThanOrEqual(disc.radius);
          }
        }
        expect(discsApart(attack, defense), `${where}: attack off defense`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  // fails when a visible hand lies under the fixed attack or defense button (TECH-194 AC7: move the hand, not the pair)
  it.each([
    { room: 'street', width: 390, height: 844 },
    { room: 'street', width: 1180, height: 820 },
    { room: 'toilet', width: 820, height: 1180 },
    { room: 'hall', width: 1440, height: 900 },
  ] as const)('keeps every visible hand clear of attack and defense while walking through the $room in a $width x $height window', ({ room, width, height }) => {
    const game = new FakeGame({ room }, { size: { width, height } });
    game.run(200);
    const controls = [...Object.values(buttonLayout(width, height)), pushUpButtonPlace(width, height)];
    const covered = new Set<string>();
    for (const direction of ['left', 'right', 'left'] as const) {
      for (let step = 0; step < 120; step += 1) {
        game.holdButton(direction, 50);
        const shown = game.shown().filter(({ kind, visible }) => kind === 'circle' && visible);
        const pair = shown.filter((circle) => isCombatButton(circle));
        const hands = shown.filter((circle) => circle.interactive && !isCombatButton(circle) &&
          controls.every((control) => Math.hypot(circle.x - control.x, circle.y - control.y) > 0.5));
        for (const disc of pair) {
          for (const hand of hands) {
            if (Math.hypot(disc.x - hand.x, disc.y - hand.y) < (disc.displayWidth + hand.displayWidth) / 2) {
              covered.add(`hand at (${Math.round(hand.x)}, ${Math.round(hand.y)}) under the button at (${Math.round(disc.x)}, ${Math.round(disc.y)})`);
            }
          }
        }
      }
    }
    expect([...covered], 'hands under the pair').toEqual([]);
  });
});

type PointerHandler = (pointer: Readonly<{ id: number; x: number; y: number; wasCanceled: boolean }>) => void;

// the fake screen has no input plugin: this one keeps the pointer listeners of the scene, so a tap on attack or defense ends
function sceneInput(): { up: (x: number, y: number) => void } {
  const listeners: Map<string, PointerHandler>[] = [];
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const own = new Map<string, PointerHandler>();
    listeners.push(own);
    const input: object = new Proxy({}, {
      get: (_target, key) => key === 'on' ? (event: string, handler: PointerHandler) => { own.set(event, handler); return input; } : () => input,
    });
    Object.assign(this, { input });
    create.apply(this, args);
  });
  return { up: (x, y) => listeners.at(-1)?.get('pointerup')?.({ id: 1, x, y, wasCanceled: false }) };
}

function useCombatButton(game: FakeGame, input: ReturnType<typeof sceneInput>, slot: 'attack' | 'defense'): void {
  const place = combatPair(game)[slot];
  const disc = game.shown().find((shown) => isCombatButton(shown) && Math.hypot(shown.x - place.x, shown.y - place.y) < 0.5)
    ?? expect.fail(`no ${slot} button`);
  for (const { handler, context } of disc.listeners.filter(({ event }) => event === 'pointerdown')) {
    handler.call(context, { id: 1, x: place.x, y: place.y }, 0, 0, { stopPropagation: () => undefined });
  }
  input.up(place.x, place.y);
}

function sideTurns(game: FakeGame, ms: number): readonly (boolean | undefined)[] {
  const turns: (boolean | undefined)[] = [];
  for (let passed = 0; passed < ms; passed += 100) {
    game.run(100);
    const side = game.pictures(GIRL_MOVING_SIDE);
    expect(side, `${passed} ms: the moving body in side view`).toHaveLength(1);
    turns.push(side[0]?.flipX);
  }
  return turns;
}

describe('kimono facing side', () => {
  function standingView(game: FakeGame) {
    return { front: game.pictures(GIRL).length, side: game.pictures(GIRL_MOVING_SIDE).map(({ flipX }) => flipX === true ? 'left' : 'right') };
  }

  it('stands in side view toward the side of the last walk in the kimono, left and then right', () => {
    const game = new FakeGame({ room: 'hall', kimonoOn: true });
    game.run(200);
    game.holdButton('left', 300);
    game.run(500);
    expect(standingView(game), 'stopped after a walk to the left').toEqual({ front: 0, side: ['left'] });
    game.holdButton('right', 300);
    game.run(500);
    expect(standingView(game), 'stopped after a walk to the right').toEqual({ front: 0, side: ['right'] });
  });

  it('stands a new kimono character in side view facing right', () => {
    const game = new FakeGame({ room: 'hall', kimonoOn: true });
    game.run(500);
    expect(standingView(game)).toEqual({ front: 0, side: ['right'] });
  });

  it('turns only the kimono to its side: home clothes and the school uniform face the player after the same walk', () => {
    for (const [outfit, data, expected] of [
      ['kimono', { room: 'hall', kimonoOn: true }, { front: 0, side: ['left'] }],
      ['home clothes', { room: 'hall' }, { front: 1, side: [] }],
      ['school uniform', { room: 'hall', outfit: 'schoolUniform' }, { front: 1, side: [] }],
    ] as const) {
      const game = new FakeGame(data);
      game.run(200);
      game.holdButton('left', 300);
      game.run(500);
      expect(standingView(game), outfit).toEqual(expected);
    }
  });
});

describe('solo combat side', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('turns the solo attack to the side of the last walk, left and then right', () => {
    const input = sceneInput();
    const game = new FakeGame({ room: 'hall', kimonoOn: true });
    game.run(200);
    game.holdButton('left', 300);
    game.run(500);
    useCombatButton(game, input, 'attack');
    expect(sideTurns(game, 1800), 'the attack after a walk to the left is mirrored to the left').toEqual(Array.from({ length: 18 }, () => true));
    game.run(600);
    game.holdButton('right', 300);
    game.run(500);
    useCombatButton(game, input, 'attack');
    expect(sideTurns(game, 1800), 'the attack after a walk to the right is not mirrored').toEqual(Array.from({ length: 18 }, () => false));
  });

  it('turns the solo defense to the side of the last walk to the left', () => {
    const input = sceneInput();
    const game = new FakeGame({ room: 'hall', kimonoOn: true });
    game.run(200);
    game.holdButton('left', 300);
    game.run(500);
    useCombatButton(game, input, 'defense');
    expect(sideTurns(game, 1800), 'the defense after a walk to the left is mirrored to the left').toEqual(Array.from({ length: 18 }, () => true));
  });
});

describe('connected own movement', () => {
  let network: ReturnType<typeof installActualSessions> | undefined;

  afterEach(() => {
    network?.destroy();
    network = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('moves the own character on the first frame after a press, before the server answers', () => {
    vi.useFakeTimers();
    network = installActualSessions({ managed: true });
    const game = startActualGame({ room: 'bedroom' });
    const socket = socketForNewGame(0);
    sessionFrame(socket, 480_000);
    game.run(100);
    const middle = (): number => {
      const { x, originX, displayWidth } = game.body();
      return x + (0.5 - originX) * displayWidth;
    };
    const before = middle();
    game.key('ArrowRight');
    game.run(20);
    expect(socket.intents().some(({ body }) => body.case === 'move' && body.value.direction === 1), 'the move is sent').toBe(true);
    expect(middle() - before, 'moved before any answer').toBeGreaterThan(1);
  });
});

describe('discovery interactions', () => {
  const shortcut = /a shortcut for birds[.!]?$/i;
  const room = { room: 'passage', from: 'stationSquare' } as const;
  let storage: Map<string, string>;
  let network: ReturnType<typeof installActualSessions> | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    storage = stubEnglishStorage();
  });

  afterEach(() => {
    network?.destroy();
    network = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function walkToMiddle(game: FakeRunGame): void {
    const center = game.window.width / 2;
    const direction = game.bodyMiddleX() < center ? 'ArrowRight' : 'ArrowLeft';
    game.keyDown(direction);
    for (let frame = 0; frame < 140 && Math.abs(game.bodyMiddleX() - center) > 8; frame += 1) game.run(FRAME_MS);
    game.keyUp(direction);
    game.run(FRAME_MS);
    expect(Math.abs(game.bodyMiddleX() - center)).toBeLessThanOrEqual(8);
  }

  function handAtMiddle(game: FakeRunGame): RunShown {
    const center = game.window.width / 2;
    const hand = game.interactiveHands().find((node) => Math.abs(node.x - center) < 55);
    return hand ?? expect.fail('a nearby discovery offers a hand at the passage wall');
  }

  function hasCaption(game: FakeRunGame): boolean {
    return game.texts().some(({ text }) => shortcut.test(text));
  }

  function pressSpace(game: ReturnType<typeof startActualGame>): void {
    game.key('Space');
    game.key('Space', 'keyup');
    game.run(FRAME_MS);
  }

  function textRevealedIn(language: string): readonly string[] {
    storage.set('gladius.language', language);
    const game = new FakeRunGame(room);
    walkToMiddle(game);
    const before = new Set(game.texts().map(({ text }) => text));
    game.tapKey('Space');
    game.run(FRAME_MS);
    return game.texts().map(({ text }) => text).filter((text) => !before.has(text));
  }

  it('reveals the same passage surprise by tap and Space', () => {
    const tapped = new FakeRunGame(room);
    walkToMiddle(tapped);
    tapped.tapPoint(handAtMiddle(tapped));
    tapped.run(FRAME_MS);
    const keyed = new FakeRunGame(room);
    walkToMiddle(keyed);
    keyed.tapKey('Space');
    keyed.run(FRAME_MS);
    expect(tapped.texts().filter(({ text }) => shortcut.test(text)).map(({ text }) => text)).toHaveLength(1);
    expect(keyed.texts().filter(({ text }) => shortcut.test(text)).map(({ text }) => text))
      .toEqual(tapped.texts().filter(({ text }) => shortcut.test(text)).map(({ text }) => text));
  });

  it('blocks passage discovery input while the phone inventory card is open', () => {
    const size = { width: 390, height: 844 };
    const game = new FakeRunGame(room, { size });
    const button = inventoryButtonPlace(size.width, size.height) ?? expect.fail('the phone has an inventory button');
    const cardIsOpen = () => game.texts().some(({ text }) => text === 'Inventory · Empty');
    walkToMiddle(game);
    const hand = handAtMiddle(game);
    const point = { x: hand.x, y: hand.y };
    const stalePress = hand.listeners.find(({ event }) => event === 'pointerdown')
      ?? expect.fail('the discovery hand accepts touch before the card opens');
    expect(cardIsOpen()).toBe(false);
    game.tapPoint(button);
    expect(cardIsOpen()).toBe(true);

    game.tapKey('Space');
    game.run(FRAME_MS);
    expect(hasCaption(game), 'Space must not reveal behind the open inventory card').toBe(false);
    expect(cardIsOpen()).toBe(true);

    stalePress.handler.call(stalePress.context, { id: 1, wasTouch: true }, 0, 0, { stopPropagation: () => undefined });
    expect(hasCaption(game), 'a captured hand press must not reveal behind the card').toBe(false);
    expect(cardIsOpen()).toBe(true);

    game.tapPoint(point);
    expect(cardIsOpen(), 'the outside touch dismisses the card instead of reaching the old hand').toBe(false);
    game.run(FRAME_MS);
    expect(hasCaption(game), 'the touch that closed the card must not reveal').toBe(false);
    game.tapKey('Space');
    game.run(FRAME_MS);
    expect(hasCaption(game), 'a fresh nearby Space press reveals after closing').toBe(true);
  });

  it('clears an active passage reveal when the phone inventory card opens without replaying on close', () => {
    const size = { width: 390, height: 844 };
    const game = new FakeRunGame(room, { size });
    const button = inventoryButtonPlace(size.width, size.height) ?? expect.fail('the phone has an inventory button');
    const cardIsOpen = () => game.texts().some(({ text }) => text === 'Inventory · Empty');
    walkToMiddle(game);
    game.tapKey('Space');
    game.run(FRAME_MS);
    expect(hasCaption(game)).toBe(true);

    game.tapPoint(button);
    expect(cardIsOpen()).toBe(true);
    expect(hasCaption(game), 'opening the card clears the active reveal before the next frame').toBe(false);
    game.tapPoint(button);
    expect(cardIsOpen()).toBe(false);
    game.run(FRAME_MS);
    expect(hasCaption(game), 'closing the card must not replay the reveal').toBe(false);
  });

  it('keeps the fox touch and Practice control usable at 750 by 331', () => {
    // Fails when Practice intercepts a touch at the visible fox hand.
    const require = createRequire(import.meta.url);
    const phaserRoot = dirname(require.resolve('phaser/package.json'));
    const Circle: typeof Phaser.Geom.Circle = require(join(phaserRoot, 'src/geom/circle/Circle.js'));
    const circleContains: typeof Phaser.Geom.Circle.Contains = require(join(phaserRoot, 'src/geom/circle/Contains.js'));
    const Rectangle: typeof Phaser.Geom.Rectangle = require(join(phaserRoot, 'src/geom/rectangle/Rectangle.js'));
    const rectContains: typeof Phaser.Geom.Rectangle.Contains = require(join(phaserRoot, 'src/geom/rectangle/Contains.js'));
    const InputPlugin: { prototype: {
      sortGameObjects(objects: RunShown[], pointer: { camera: { renderList: readonly RunShown[] } }): RunShown[];
    } } = require(join(phaserRoot, 'src/input/InputPlugin.js'));
    const game = new FakeRunGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { size: { width: 750, height: 331 } });
    const caption = 'The quiet fan club.';
    const words = () => game.texts().map(({ text }) => text);
    const foxHand = () => game.interactiveHands().find(({ name }) => name === 'discovery-hand');
    const practiceButton = () => {
      const label = game.texts().find(({ text }) => text === 'Practice');
      return label && game.shown().find((node) =>
        node.kind === 'rectangle' && node.interactive && node.x === label.x && node.y === label.y);
    };
    const topHit = (point: { x: number; y: number }) => {
      const renderList = game.shown();
      const hits = renderList.filter((node) => {
        if (!node.interactive) return false;
        if (node.kind === 'circle') return circleContains(new Circle(node.x, node.y, node.displayWidth / 2), point.x, point.y);
        const { left, top, width, height } = boundsOf(node);
        return rectContains(new Rectangle(left, top, width, height), point.x, point.y);
      });
      return InputPlugin.prototype.sortGameObjects(hits, { camera: { renderList } })[0];
    };

    for (let step = 0; step < 1200 && !practiceButton(); step += 1) game.run(100, 100);
    const practice = practiceButton() ?? expect.fail('the warm-up offers the ordinary Practice control');
    game.keyDown('ArrowLeft');
    for (let step = 0; step < 900 && (foxHand()?.x ?? 0) < 262; step += 1) game.run(20);
    game.keyUp('ArrowLeft');
    expect(foxHand(), 'the fox hand is visible after the camera follows the player').toBeDefined();

    game.tapKey('Space');
    expect(words()).toContain(caption);
    game.run(2_100);
    expect(words()).not.toContain(caption);

    const hand = foxHand() ?? expect.fail('the fox hand returns after the caption closes');
    const handHit = topHit(hand);
    game.tapPoint(hand);
    expect(words(), handHit === practice ? 'Practice intercepted the fox touch' : 'a fox touch reveals the same caption')
      .toContain(caption);
    expect(handHit).toBe(hand);
    expect(words()).toContain('Practice');
    expect(words()).not.toContainEqual(expect.stringContaining('0 / 3'));

    game.run(2_100);
    expect(foxHand()).toBeDefined();
    const ready = practiceButton() ?? expect.fail('Practice remains usable while the fox hand is visible');
    expect(topHit(ready)).toBe(ready);
    game.tapPoint(ready);
    expect(words()).toContainEqual(expect.stringContaining('0 / 3'));
  });

  it('rejects a stale hand from outside reach and accepts a fresh nearby press', () => {
    const game = new FakeRunGame(room);
    walkToMiddle(game);
    const hand = handAtMiddle(game);
    const press = hand.listeners.find(({ event }) => event === 'pointerdown') ?? expect.fail('the hand accepts a pointer press');
    game.keyDown('ArrowRight');
    game.run(420);
    game.keyUp('ArrowRight');
    expect(Math.abs(game.bodyMiddleX() - game.window.width / 2)).toBeGreaterThan(90);
    press.handler.call(press.context, { id: 1, wasTouch: true }, 0, 0, { stopPropagation: () => undefined });
    game.tapKey('Space');
    game.run(FRAME_MS);
    expect(hasCaption(game)).toBe(false);
    walkToMiddle(game);
    game.tapKey('Space', { tagName: 'INPUT' });
    game.run(FRAME_MS);
    expect(hasCaption(game), 'typing must not use the discovery').toBe(false);
    game.tapKey('Space');
    game.run(FRAME_MS);
    expect(hasCaption(game)).toBe(true);
  });

  it('gives an eligible peer priority over the discovery on Space', () => {
    const meeting = new FakeMeeting();
    meetIn(meeting);
    const game = new FakeRunGame(room);
    walkToMiddle(game);
    handAtMiddle(game);
    const own = meeting.sent.at(-1)?.character ?? expect.fail('the local position is published');
    meeting.players = [{ ...BOY_PLAYER, x: own.x }];
    game.run(300);
    game.tapKey('Space');
    game.run(FRAME_MS);
    expect(meeting.given).toEqual([BOY_PLAYER.id]);
    expect(hasCaption(game)).toBe(false);
  });

  it('rejects a captured discovery press when a peer takes priority and restores the discovery after the peer leaves', () => {
    const meeting = new FakeMeeting();
    meetIn(meeting);
    const game = new FakeRunGame(room);
    walkToMiddle(game);
    const press = handAtMiddle(game).listeners.find(({ event }) => event === 'pointerdown')
      ?? expect.fail('the hand accepts a pointer press');
    const own = meeting.sent.at(-1)?.character ?? expect.fail('the local position is published');
    meeting.players = [{ ...BOY_PLAYER, x: own.x }];
    game.run(300);
    press.handler.call(press.context, { id: 1, wasTouch: true }, 0, 0, { stopPropagation: () => undefined });
    game.run(FRAME_MS);
    expect(hasCaption(game)).toBe(false);
    meeting.players = [];
    game.run(300);
    game.tapKey('Space');
    game.run(FRAME_MS);
    expect(hasCaption(game)).toBe(true);
  });

  it('shows the passage caption in English and Georgian', () => {
    expect(textRevealedIn('en')).toContain('A shortcut for birds.');
    expect(textRevealedIn('ka')).toContain('მოკლე გზა ჩიტებისთვის.');
  });

  it('does not reuse one Cyrillic caption when the player switches between Russian and Ukrainian', () => {
    expect(textRevealedIn('ru')).toContain('Короткий путь для птиц.');
    expect(textRevealedIn('uk')).toContain('Короткий шлях для птахів.');
  });

  it('keeps a managed discovery on the activating client without sending a gameplay intent', () => {
    const connected = installActualSessions({ managed: true });
    network = connected;
    const owner = startActualGame(room);
    const ownerSocket = socketForNewGame(0);
    const peer = startActualGame(room);
    const peerSocket = socketForNewGame(1);
    sessionFrame(ownerSocket, 480_000);
    sessionFrame(peerSocket, 480_000, 1, undefined, { actor: { worldX: 620, floorY: 580, pose: 1, direction: 0 } });
    owner.run(140);
    peer.run(140);
    const ownerIntents = ownerSocket.intents().length;
    const peerIntents = peerSocket.intents().length;
    const before = owner.body().x;
    pressSpace(owner);
    peer.run(FRAME_MS);
    expect(owner.words()).toContainEqual(expect.stringMatching(shortcut));
    expect(peer.words()).not.toContainEqual(expect.stringMatching(shortcut));
    expect(ownerSocket.intents()).toHaveLength(ownerIntents);
    expect(peerSocket.intents()).toHaveLength(peerIntents);
    expect(owner.body().x).toBe(before);
  });

  it('refuses a prediction-only approach until the server confirms arrival', () => {
    network = installActualSessions({ managed: true });
    const game = startActualGame(room);
    const socket = socketForNewGame(0);
    const actor = { worldX: 315, floorY: 580, pose: 1, direction: 0 } as const;
    sessionFrame(socket, 480_000, 1, undefined, { actor });
    game.run(100);
    game.key('ArrowRight');
    game.run(100);
    const { x, originX, displayWidth } = game.body();
    expect(Math.abs(x + (0.5 - originX) * displayWidth - game.window.width / 2)).toBeLessThan(75 * roomScale(game.window.width, game.window.height));
    const before = socket.intents().length;
    pressSpace(game);
    expect(game.words()).not.toContainEqual(expect.stringMatching(shortcut));
    expect(socket.intents()).toHaveLength(before);
    game.key('ArrowRight', 'keyup');
    sessionFrame(socket, 480_100, 2, undefined, { actor: { ...actor, worldX: 400 } });
    game.run(160);
    pressSpace(game);
    expect(game.words()).toContainEqual(expect.stringMatching(shortcut));
  });

  it('clears an active reveal immediately on leaving reach and does not replay on return', () => {
    const game = new FakeRunGame(room);
    walkToMiddle(game);
    game.tapKey('Space');
    game.run(FRAME_MS);
    expect(hasCaption(game)).toBe(true);
    game.keyDown('ArrowRight');
    game.run(420);
    game.keyUp('ArrowRight');
    expect(hasCaption(game)).toBe(false);
    walkToMiddle(game);
    expect(hasCaption(game)).toBe(false);
    game.tapKey('Space');
    game.run(FRAME_MS);
    expect(hasCaption(game)).toBe(true);
  });

  it('dismisses a reveal through either settings screen without replaying on wake', () => {
    const game = new FakeRunGame(room);
    walkToMiddle(game);
    for (const settings of ['character', 'game'] as const) {
      game.tapKey('Space');
      game.run(FRAME_MS);
      expect(hasCaption(game), `before ${settings} settings`).toBe(true);
      game.visitSettings(settings, () => {
        game.tapKey('Space');
        expect(hasCaption(game), `during ${settings} settings`).toBe(false);
      });
      game.run(FRAME_MS);
      expect(hasCaption(game), `after returning from ${settings} settings`).toBe(false);
    }
  });
});
