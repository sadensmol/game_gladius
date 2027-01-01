import { BJJ_COACH, DOOR } from '../assets';
import { type Box, DOOR_BOX, FLOOR_BOX, ROOM_HEIGHT, ROOM_WIDTH, roomScale } from './room-geometry';
import { schoolRoomBoxes } from './school-environment';
import { afterEach, assert, describe, expect, it, vi, beforeEach } from 'vitest';
import { openCombinedGame, BufferedSocket, EPOCH, installActualSessions, sessionFrame, socketForNewGame, startActualGame, type Node } from '../test-support/combined-game';
import { inventoryLayout, addInventoryBar, inventoryButtonPlace, inventoryPanelLayout, type InventoryPanelLayout } from './inventory-bar';
import { BUTTON_PITCH, type ButtonPlace } from './button-place';
import { clockStripHeight } from './clock-place';
import { pushUpButtonPlace } from './club';
import { combatButtonPlaces } from './combat-controls';
import { handPlace, TrainingScene, type RoomName, buttonLayout } from './training';
import { approachSchool, startSchoolDrill, useSchool } from '../test-support/school-harness';
import { TEXTS } from '../texts';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { showNotice, onNotice, type Notice } from '../notices';
import { boxOf, FakeGame, goThrough, isHandAt, use, walkTo, type Point, jump, MINUTE_MS, type End } from '../test-support/fake-game';
import { BELT_GREY_WHITE, BELT_WHITE, KIMONO, WORN_BELT_GREY_WHITE, WORN_BELT_WHITE, CLUB_DOOR, APPLE, COOKIES, DISH_BURGER, PLATE as PLATE_PICTURE, CAKE } from '../assets';
import { type Belt, KIMONO_COLORS } from '../character';
import { type Inventory, type InventorySlot, emptyInventory } from '../inventory';
import { type Pose } from '../meet/gen/gladius/meet/v1/meet_pb';
import { DISH_PICTURES } from './mcdonalds-dishes';
import { menuLayout } from './mcdonalds-menu';
import { GameClock } from '../game-clock';
import { loadInventory } from '../inventory-memory';
import { approachDrawnSource, closeInventoryCard, comeInWithSettings, inventoryButton, openInventoryCard } from '../test-support/scene-helpers';
import { type Language } from '../language';
import { TRAINING_SCENE_KEY } from './scene-keys';
import { gameKey, isGameKeyPress } from './game-keys';
import { ITEM_CUE_TEXTS } from './item-cue-texts';
import type * as Phaser from 'phaser';

const sceneRuntime = ({ scene: undefined as unknown, scenes: [] as object[] });
vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) { sceneRuntime.scene = this; sceneRuntime.scenes.push(this); } },
}));

vi.mock('../notices', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../notices')>();
  return { ...actual, showNotice: vi.fn((...args: Parameters<typeof actual.showNotice>) => actual.showNotice(...args)) };
});



type Rect = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly centerY: number;
};

type SchoolTargetId = 'classroomA' | 'classroomB' | 'cafe' | 'hall' | 'teacher' | 'counter' | 'seat' | 'sink';

type CombinedGame = ReturnType<typeof openCombinedGame>;

function startGame(
  data: Parameters<typeof openCombinedGame>[0],
  options: { readonly size?: { readonly width: number; readonly height: number }; readonly language?: Language } = {},
): CombinedGame {
  const game = openCombinedGame(data);
  if (options.language !== undefined) {
    game.device.localStorage.setItem('gladius.language', options.language);
  }
  for (const [key, value] of Object.entries(game.device)) {
    vi.stubGlobal(key, value);
  }
  game.start();
  if (options.size !== undefined) {
    game.resize(options.size);
    game.run(20);
  }
  return game;
}

function nodeRect(node: Node): Rect {
  const left = node.x - node.originX * node.displayWidth;
  const top = node.y - node.originY * node.displayHeight;
  const width = node.displayWidth;
  const height = node.displayHeight;
  return { left, top, right: left + width, bottom: top + height, width, height, centerX: left + width / 2, centerY: top + height / 2 };
}

function boxGap(a: Rect, b: Rect): number {
  return Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
}

function boxesOverlap(a: Rect, b: Rect): boolean {
  return boxGap(a, b) < 0;
}

function captionTarget(game: CombinedGame, text: string): { readonly label: Node; readonly hit: Node; readonly labelRect: Rect; readonly hitRect: Rect } {
  const label = game.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text === text);
  expect(label, `caption text "${text}" must be visible`).toBeDefined();
  assert(label !== undefined);
  const hit = game.shown(TRAINING_SCENE_KEY).filter((node) =>
    node.kind === 'rectangle' && node.interactive && Math.abs(node.x - label.x) <= 1 && Math.abs(node.y - label.y) <= 1,
  ).at(-1);
  expect(hit, `interactive hit rectangle for "${text}" must match its label`).toBeDefined();
  assert(hit !== undefined);
  return { label, hit, labelRect: nodeRect(label), hitRect: nodeRect(hit) };
}

function displayedSlots(game: CombinedGame): readonly Node[] {
  openInventoryCard(game);
  const expected = inventoryLayout(game.window.width, game.window.height);
  expect(expected).toHaveLength(4);
  return expected.map((box, index) => {
    const node = game.shown(TRAINING_SCENE_KEY).find((candidate) =>
      candidate.kind === 'rectangle'
      && candidate.interactive
      && Math.abs(candidate.x - (box.x + box.width / 2)) < 0.5
      && Math.abs(candidate.displayWidth - box.width) < 0.5
      && Math.abs(candidate.displayHeight - box.height) < 0.5,
    );
    expect(node, `inventory slot ${index} must be visible and interactive`).toBeDefined();
    assert(node !== undefined);
    return node;
  });
}

function renderedHallDoors(game: CombinedGame): Readonly<Record<'classroomA' | 'classroomB' | 'cafe', Rect>> {
  const doors = game.pictures(DOOR.key).map(nodeRect).sort((a, b) => a.left - b.left);
  expect(doors, 'school hall must render its exit door and three interior doors').toHaveLength(4);
  const [, classroomA, classroomB, cafe] = doors;
  assert(classroomA !== undefined && classroomB !== undefined && cafe !== undefined);
  return { classroomA, classroomB, cafe };
}

function renderedReturnDoor(game: CombinedGame): Rect {
  const door = game.pictures(DOOR.key)[0];
  expect(door, 'school room must render its left return door').toBeDefined();
  assert(door !== undefined);
  return nodeRect(door);
}

function renderedTeacher(game: CombinedGame): Rect {
  const coach = game.pictures(BJJ_COACH.key)[0];
  expect(coach, 'school classroom must render its teacher image').toBeDefined();
  assert(coach !== undefined);
  return nodeRect(coach);
}

function independentTargetRect(width: number, height: number, id: SchoolTargetId): Rect {
  const scale = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
  const leftOrigin = (width - ROOM_WIDTH * scale) / 2;
  const floor = (height * FLOOR_BOX.y) / ROOM_HEIGHT;
  const fromFloor = (x: number, up: number, w: number, h: number): Rect => {
    const left = leftOrigin + x * scale;
    const top = floor - up * scale;
    const rw = w * scale;
    const rh = h * scale;
    return { left, top, right: left + rw, bottom: top + rh, width: rw, height: rh, centerX: left + rw / 2, centerY: top + rh / 2 };
  };
  switch (id) {
    case 'hall': {
      const rightDoorLeft = width - scale * (ROOM_WIDTH - DOOR_BOX.x);
      const rw = scale * DOOR_BOX.width;
      const rh = scale * DOOR_BOX.height;
      const left = width - rightDoorLeft - rw;
      const top = floor - rh;
      return { left, top, right: left + rw, bottom: top + rh, width: rw, height: rh, centerX: left + rw / 2, centerY: top + rh / 2 };
    }
    case 'classroomA': return fromFloor(245, 220, 110, 220);
    case 'classroomB': return fromFloor(445, 220, 110, 220);
    case 'cafe': return fromFloor(645, 220, 110, 220);
    case 'teacher': return fromFloor(460, 210, 240, 240);
    case 'counter': return fromFloor(250, 100, 190, 140);
    case 'seat': return fromFloor(510, 15, 90, 150);
    case 'sink': return fromFloor(670, 100, 100, 140);
  }
}

function walkToX(game: CombinedGame, targetX: number): void {
  const tolerance = Math.max(12, 60 * Math.min(game.window.width / ROOM_WIDTH, game.window.height / ROOM_HEIGHT));
  for (let step = 0; step < 500; step += 1) {
    const actor = game.body();
    const middle = actor.x + (0.5 - actor.originX) * actor.displayWidth;
    if (Math.abs(middle - targetX) <= tolerance) return;
    game.holdKey(middle < targetX ? 'ArrowRight' : 'ArrowLeft', Math.abs(middle - targetX) < 6 ? 5 : 40);
  }
  expect.fail(`player did not reach x=${targetX}`);
}

function visitBothSettings(game: CombinedGame): void {
  for (const route of ['settings', 'gameSettings'] as const) {
    game.button(route);
    expect(game.current()).toBe(route === 'settings' ? 'character-setup' : 'game-settings');
    if (route === 'settings') game.field(0, 'Edited Nika');
    game.run(2_000);
    game.text(route === 'settings' ? 'Done' : 'Back');
    expect(game.current()).toBe(TRAINING_SCENE_KEY);
  }
}

describe('inventory-actions', () => {
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const CAKE = { item: 'cake', sourceId: 'kitchen.fridge.cake' } as const;

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('contextual inventory pointer targets', () => {
  it.each([
    { kind: 'dry', item: 'towel', sourceId: 'toilet.wardrobe.towel', action: 'Dry', remainingMs: 1600 },
    { kind: 'brush', item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush', action: 'Brush teeth', remainingMs: 2600 },
  ] as const)('retains $kind through settings and a door reached by the actual character center', ({ kind, item, sourceId, action, remainingMs }) => {
    const entry = { item, sourceId };
    const game = openCombinedGame({ room: 'toilet', from: 'bedroom', inventory: { slots: [entry, PLATE, undefined, undefined], selected: 0 } });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    const door = handPlace('leftDoor', game.window.width, game.window.height);
    for (let step = 0; step < 300; step += 1) {
      if (game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - door.x, node.y - door.y) < 1)) break;
      const actor = game.body();
      game.holdKey(actor.x + (0.5 - actor.originX) * actor.displayWidth < door.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    expect(game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - door.x, node.y - door.y) < 1)).toBe(true);
    game.text(action); game.run(400);
    for (const settings of ['settings', 'gameSettings'] as const) {
      game.button(settings); game.run(4000);
      expect(game.checkpoint()).toMatchObject({ using: { slot: 0, elapsedMs: 400, kind } });
      game.text(settings === 'settings' ? 'Done' : 'Back');
    }
    game.tap(door); game.until(() => game.room() === 'bedroom');
    expect(game.transitions.at(-1)?.data?.inventory).toEqual({ slots: [entry, PLATE, undefined, undefined], selected: 0, using: { slot: 0, elapsedMs: 400, kind } });
    game.run(remainingMs - 1);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 0, elapsedMs: remainingMs + 399, kind } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [entry, PLATE, null, null], selected: 0 });
  });

  it.each([
    { width: 390, height: 844, command: 'Practice' },
    { width: 320, height: 568, command: 'Practice' },
    { width: 390, height: 844, command: 'Next lesson' },
    { width: 320, height: 568, command: 'Next lesson' },
  ])('keeps school $command, its summary and Eat separate at $width by $height through rotation', ({ width, height, command }) => {
    const game = openCombinedGame({
      room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true,
      inventory: { slots: [APPLE, CAKE, PLATE, undefined], selected: 0 },
    });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    game.clock().run(380 * 3_000);
    game.run(20);
    if (command === 'Next lesson') {
      startSchoolDrill(game);
      for (const move of ['Frame', 'Hip escape', 'Technical stand-up']) {
        game.until(() => {
          const label = game.shown().find((node) => node.kind === 'text' && node.text === 'Frame');
          return label !== undefined && game.shown().some((node) => node.kind === 'rectangle' && node.interactive
            && node.x === label.x && Math.abs(node.y - label.y) < node.displayHeight / 2);
        });
        game.text(move);
      }
      game.until(() => game.words().some((words) => /1\s*\/\s*5/.test(words)));
      useSchool(game, 'hall');
      game.clock().run(50 * 3_000);
      useSchool(game, 'classroomB');
    }
    approachSchool(game, 'teacher');
    for (const size of [{ width, height }, { width: height, height: width }, { width, height }]) {
      game.resize(size);
      const eatLabel = game.shown().find((node) => node.kind === 'text' && node.text === 'Eat');
      const commandLabel = game.shown().find((node) => node.kind === 'text' && node.text === TEXTS.en.school.teacher);
      const summary = game.shown().find((node) => node.kind === 'text' && node.text.includes(TEXTS.en.school.nextAt) && node.text.includes('\n'));
      assert(eatLabel !== undefined && commandLabel !== undefined && summary !== undefined);
      const eat = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === eatLabel.x && node.y === eatLabel.y);
      const lesson = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === commandLabel.x && node.y === commandLabel.y);
      assert(eat !== undefined && lesson !== undefined);
      expect.soft(Math.abs(eat.x - lesson.x) >= (eat.displayWidth + lesson.displayWidth) / 2 + 8
        || Math.abs(eat.y - lesson.y) >= (eat.displayHeight + lesson.displayHeight) / 2 + 8,
      `${size.width}x${size.height}: full lesson and food targets keep an eight-pixel gap`).toBe(true);
      expect.soft(Math.abs(eat.x - summary.x) >= (eat.displayWidth + summary.displayWidth) / 2 + 8
        || Math.abs(eat.y - summary.y) >= (eat.displayHeight + summary.displayHeight) / 2 + 8,
      `${size.width}x${size.height}: actual school summary stays eight pixels clear`).toBe(true);
      expect.soft(eat.y - eat.displayHeight / 2).toBeGreaterThanOrEqual(0);
      expect.soft(eat.y + eat.displayHeight / 2).toBeLessThanOrEqual(size.height);
      expect(eat.displayHeight).toBeGreaterThanOrEqual(44);
      expect(lesson.displayHeight).toBeGreaterThanOrEqual(44);
    }
    game.text('Eat');
    expect(game.controlsUsed.at(-1), 'a real topmost pointer dispatch chooses Eat, not the school command').toBe('Eat');
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, CAKE, PLATE, null], selected: 0, using: { slot: 0, elapsedMs: 0 } });
    game.run(1500);
    openInventoryCard(game);
    const cakeSlot = inventoryLayout(width, height)[1];
    assert(cakeSlot !== undefined);
    const displayedCakeSlot = game.shown().find((node) => node.kind === 'rectangle' && node.interactive
      && node.x === cakeSlot.x + cakeSlot.width / 2 && node.displayWidth === cakeSlot.width && node.displayHeight === cakeSlot.height);
    assert(displayedCakeSlot !== undefined, 'select the actual school-projected second slot');
    game.tap(displayedCakeSlot);
    expect(game.words()).toContain('Eat');
    approachSchool(game, 'teacher');
    game.text(TEXTS.en.school.teacher);
    expect(game.controlsUsed.at(-1)).toBe(TEXTS.en.school.teacher);
    game.run(20);
    expect(game.words()).not.toContain('Eat');
    expect(game.checkpoint()).toEqual({ slots: [null, CAKE, PLATE, null], selected: 1 });
  });

  it('keeps Eat separate from Practice after rotation without disabling the Practice target', () => {
    const game = openCombinedGame({
      room: 'club', from: 'clubStreet', kimonoOn: true,
      inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 },
    });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    game.until(() => game.words().includes('Practice'));
    for (const size of [
      { width: 1180, height: 820 }, { width: 820, height: 1180 },
      { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 320, height: 568 },
    ]) {
      game.resize(size);
      const eatLabel = game.shown().find((node) => node.kind === 'text' && node.text === 'Eat');
      const practiceLabel = game.shown().find((node) => node.kind === 'text' && node.text === 'Practice');
      assert(eatLabel !== undefined && practiceLabel !== undefined);
      const eat = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === eatLabel.x && node.y === eatLabel.y);
      const practice = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === practiceLabel.x && node.y === practiceLabel.y);
      assert(eat !== undefined && practice !== undefined);
      expect(Math.abs(eat.y - practice.y), `${size.width}x${size.height}: complete targets remain separate`)
        .toBeGreaterThan((eat.displayHeight + practice.displayHeight) / 2);
      expect(eat.y - eat.displayHeight / 2).toBeGreaterThanOrEqual(0);
      expect(eat.y + eat.displayHeight / 2).toBeLessThanOrEqual(size.height);
    }
    game.text('Practice');
    expect(game.controlsUsed.at(-1)).toBe('Practice');
    game.run(20);
    expect(game.words()).not.toContain('Eat');
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, PLATE, null, null], selected: 0 });
  });

  it('draws Eat above world hands while leaving the independent source available after food use', () => {
    const game = openCombinedGame({
      room: 'street', from: 'ground', kimonoOn: true,
      inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 },
    });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    const source = game.pictures('room-apple').find((node) => node.depth !== game.body().depth);
    assert(source !== undefined);
    for (let step = 0; step < 300; step += 1) {
      const middle = game.body().x + (0.5 - game.body().originX) * game.body().displayWidth;
      if (Math.abs(middle - source.x) <= 20) break;
      game.holdKey(middle < source.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    // the hand of the source, over it or moved straight up or down off the attack and defense buttons
    const hand = game.shown().find((node) => node.kind === 'circle' && node.interactive && node.x === source.x);
    const label = game.shown().find((node) => node.kind === 'text' && node.text === 'Eat');
    assert(hand !== undefined && label !== undefined);
    const action = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === label.x && node.y === label.y);
    assert(action !== undefined);
    expect(action.depth).toBeGreaterThan(hand.depth);
    expect(label.depth).toBeGreaterThan(hand.depth);
    game.text('Eat');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 0 } });
    game.run(1500);
    const slot = inventoryLayout(game.window.width, game.window.height)[1];
    assert(slot !== undefined);
    game.tap({ x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 });
    game.tap({ x: hand.x, y: hand.y });
    expect(game.checkpoint()).toEqual({
      slots: [{ item: 'apple', sourceId: 'street.apple' }, PLATE, null, null], selected: 0,
    });
  });
});
});

describe('inventory-checkpoint', () => {
const runtime = sceneRuntime;


const require = createRequire(import.meta.url);
const phaserRoot = dirname(require.resolve('phaser/package.json'));
type NativeSystems = Phaser.Scenes.Systems & { destroy: () => void };
const Systems: new (...args: ConstructorParameters<typeof Phaser.Scenes.Systems>) => NativeSystems = require(join(phaserRoot, 'src/scene/Systems.js'));
const SceneManager: typeof Phaser.Scenes.SceneManager = require(join(phaserRoot, 'src/scene/SceneManager.js'));
const Scene: typeof Phaser.Scene = require(join(phaserRoot, 'src/scene/Scene.js'));
const Emitter: typeof Phaser.Events.EventEmitter = require(join(phaserRoot, 'src/events/EventEmitter.js'));
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;

afterEach(() => { runtime.scenes.length = 0; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function systemsFor(scene: TrainingScene): NativeSystems {
  const systems = new Systems(scene, { key: 'training' });
  systems.events = scene.events;
  systems.settings.status = 5;
  systems.settings.active = true;
  systems.settings.visible = true;
  Object.assign(scene, { sys: systems });
  return systems;
}

function managerFor(scene: TrainingScene): Phaser.Scenes.SceneManager {
  const manager = new SceneManager(scene.game, []);
  const systemScene = new Scene('__SYSTEM');
  systemScene.sys.events = new Emitter();
  Object.assign(manager, { scenes: [scene], systemScene });
  return manager;
}

describe('inventory checkpoint native scene lifecycle', () => {
  it.each([false, true])('retires the checkpoint when the actual scene manager destroys a game, sleeping=%s', (sleeping) => {
    const page = new EventTarget();
    for (let generation = 0; generation < 3; generation += 1) {
      const game = openCombinedGame({
        room: 'hall', from: 'bedroom',
        inventory: { slots: [APPLE, undefined, undefined, undefined], selected: 0 },
      });
      for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
      vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
      vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
      const write = vi.spyOn(game.device.localStorage, 'setItem');
      game.start();
      const scene = runtime.scenes.filter((candidate) => candidate instanceof TrainingScene).at(-1);
      assert(scene instanceof TrainingScene);
      const systems = systemsFor(scene);
      if (sleeping) {
        game.button('settings');
        systems.sleep();
        expect(game.current()).toBe('character-setup');
        expect(systems.isSleeping()).toBe(true);
      }
      const shutdown = vi.fn();
      scene.events.on('shutdown', shutdown);
      write.mockClear();
      page.dispatchEvent(new Event('pagehide'));
      expect(write).toHaveBeenCalledTimes(1);
      managerFor(scene).destroy();
      expect(shutdown).not.toHaveBeenCalled();
      write.mockClear();
      page.dispatchEvent(new Event('pagehide'));
      page.dispatchEvent(new Event('pagehide'));
      expect(write).not.toHaveBeenCalled();
    }
  });

  it('removes pending destroy cleanup on native shutdown and retains one live checkpoint after restart', () => {
    const game = openCombinedGame({ room: 'hall', from: 'bedroom' });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    const page = new EventTarget();
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
    const write = vi.spyOn(game.device.localStorage, 'setItem');
    for (let generation = 0; generation < 3; generation += 1) {
      game.start();
      const scene = runtime.scenes.filter((candidate) => candidate instanceof TrainingScene).at(-1);
      assert(scene instanceof TrainingScene);
      const systems = systemsFor(scene);
      expect(scene.events.listenerCount('destroy')).toBe(1);
      write.mockClear();
      page.dispatchEvent(new Event('pagehide'));
      expect(write).toHaveBeenCalledTimes(1);
      systems.shutdown();
      expect(scene.events.listenerCount('destroy')).toBe(0);
      write.mockClear();
      systems.shutdown();
      systems.destroy();
      page.dispatchEvent(new Event('pagehide'));
      expect(write).not.toHaveBeenCalled();
    }
  });
});
});

describe('inventory-table-use', () => {
const runtime = sceneRuntime;



const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: vi.fn() });
});
afterEach(() => { runtime.scene = undefined; vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function preparationFinishesDuringUse(): FakeGame {
  const frames = vi.spyOn(TrainingScene.prototype, 'update');
  const game = new FakeGame({
    room: 'mcdonalds', from: 'clubStreet',
    inventory: { slots: [APPLE, undefined, undefined, undefined], selected: 0 },
    order: { step: 'cooking', dishes: ['burger'], leftMs: 60_000 },
  });
  walkTo(game, 'table');
  const elapsed = frames.mock.calls.reduce((total, [, delta]) => total + delta, 0);
  assert(elapsed < 59_500);
  game.run(59_500 - elapsed);
  game.tapPushUp();
  game.run(500);
  return game;
}

describe('restaurant and inventory use exclusion', () => {
  it('accepts normal table eating after the inventory portion finishes without consuming the refused tray first', () => {
    const game = preparationFinishesDuringUse();
    use(game, 'table');
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    game.run(1_000);
    expect(isHandAt(game, 'table')).toBe(true);
    use(game, 'table');
    game.run(1_500);
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const restart = vi.spyOn(scene.scene, 'restart');
    goThrough(game, 'left', 'clubStreet');
    expect(restart.mock.calls.at(-1)?.[0]).toMatchObject({
      order: { step: 'none' }, inventory: { slots: [undefined, undefined, undefined, undefined], selected: 0 },
    });
  });

  it('keeps the inventory food action unavailable during table eating and restores it afterward', () => {
    const game = new FakeGame({
      room: 'mcdonalds', from: 'clubStreet',
      inventory: { slots: [APPLE, undefined, undefined, undefined], selected: 0 },
      order: { step: 'served', tray: ['burger'], eating: undefined },
    });
    use(game, 'table');
    game.run(400);
    expect(game.pushUpButton()).toBeUndefined();
    game.run(1_100);
    expect(game.pushUpButton()).toBeDefined();
    game.tapPushUp();
    game.run(1_500);
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const restart = vi.spyOn(scene.scene, 'restart');
    goThrough(game, 'left', 'clubStreet');
    expect(restart.mock.calls.at(-1)?.[0]).toMatchObject({
      order: { step: 'none' }, inventory: { slots: [undefined, undefined, undefined, undefined] },
    });
    expect(showNotice).not.toHaveBeenCalledWith('inventoryBusy');
  });

  it('refuses takeaway during inventory use without transferring the served portion', () => {
    const game = preparationFinishesDuringUse();
    const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === 'Take away');
    assert(label !== undefined);
    const { left, top, width, height } = boxOf(label);
    game.tap({ x: left + width / 2, y: top + height / 2 });
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const restart = vi.spyOn(scene.scene, 'restart');
    goThrough(game, 'left', 'clubStreet');
    expect(restart.mock.calls.at(-1)?.[0]).toMatchObject({
      order: { step: 'served', tray: ['burger'], eating: undefined },
      inventory: { slots: [undefined, undefined, undefined, undefined], selected: 0 },
    });
  });
});
});

describe('actual-integration', () => {
const CAKE = { item: 'cake', sourceId: 'kitchen.fridge.cake' } as unknown as NonNullable<Inventory['slots'][number]>;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const PASTA = { item: 'pasta', sourceId: 'kitchen.fridge.pasta' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const FULL: Inventory = { slots: [CAKE, PLATE, PASTA, MUG], selected: 0 };
type Game = ReturnType<typeof startActualGame>;
let network: ReturnType<typeof installActualSessions> | undefined;

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { network?.destroy(); network = undefined; vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function snapshot(game: Game, inventory: Inventory, elapsedMs?: number): void {
  expect(game.checkpoint()).toEqual({ slots: inventory.slots.map((entry) => entry ?? null), selected: inventory.selected,
    ...(elapsedMs === undefined ? {} : { using: { slot: inventory.selected, elapsedMs } }) });
}

function picture(game: Game, key: string, index = 0): void {
  const node = game.shown().filter((node) => node.kind === 'image' && node.key === key)[index];
  assert(node !== undefined, `the actual ${key} option exists`); game.tap({ x: node.x, y: node.y });
}

function editOutfit(game: Game, belt: Belt, colorIndex = 1): void {
  const white = game.shown().find((node) => node.key === BELT_WHITE.key); assert(white !== undefined);
  if (belt === 'none') {
    const none = game.shown().find((node) => node.kind === 'text' && node.text === 'Ø' && node.y === white.y);
    assert(none !== undefined); game.tap(none);
  } else picture(game, belt === 'white' ? BELT_WHITE.key : BELT_GREY_WHITE.key);
  picture(game, KIMONO.key, colorIndex);
}

function wornBelt(game: Game, belt: Belt, kimonoOn = true): void {
  expect(game.shown().some((node) => node.kind === 'image' && /^room-girl-gi(?:-moving-(?:front|side))?$/.test(node.key))).toBe(kimonoOn);
  const belts = [...game.pictures(`room-${WORN_BELT_WHITE.key}`), ...game.pictures(`room-${WORN_BELT_GREY_WHITE.key}`)];
  expect(belts).toHaveLength(belt === 'none' ? 0 : 1);
  if (belt !== 'none') {
    expect(belts[0]?.key).toBe(`room-${belt === 'white' ? WORN_BELT_WHITE.key : WORN_BELT_GREY_WHITE.key}`);
    const body = game.body();
    for (const key of ['x', 'y', 'displayWidth', 'displayHeight', 'angle', 'depth'] as const) expect(belts[0]?.[key]).toBeCloseTo(body[key], 6);
  }
}

function connect(game: Game, before: number) {
  const socket = socketForNewGame(before);
  expect(socket.frames()[0]?.payload.case).toBe('openGame');
  sessionFrame(socket, 900_000);
  expect(game.clock().worldTime().mode).toBe('shared');
  return socket;
}

function privateWire(socket: BufferedSocket): void {
  for (const bytes of socket.sent) {
    const text = new TextDecoder().decode(bytes);
    for (const entry of FULL.slots) if (entry?.sourceId !== undefined) expect(text).not.toContain(entry.sourceId);
    expect(text).not.toContain('gladius.inventory');
  }
  for (const frame of socket.frames()) if (frame.payload.case === 'here') {
    const character = frame.payload.value.character; assert(character !== undefined);
    expect(Object.keys(character).filter((key) => !['$typeName', 'x', 'pose', 'gender', 'age', 'kimono', 'pushUpMs', 'busy', 'belt'].includes(key))).toEqual([]);
  }
}

describe('actual inventory equipment and shared-state integration', () => {
  it('keeps a full inventory through actual wardrobe equipment belt color edits both settings and movement', () => {
    const game = startActualGame({ room: 'toilet', from: 'bedroom', inventory: FULL });
    snapshot(game, FULL);
    game.use('wardrobe'); game.use('kimono');
    wornBelt(game, 'white'); snapshot(game, FULL);
    for (const belt of ['grey-white', 'none', 'white'] as const) {
      game.button('settings'); editOutfit(game, belt); game.text('Done');
      expect(game.character()).toMatchObject({ belt, kimono: KIMONO_COLORS[1]?.key });
      wornBelt(game, belt); snapshot(game, FULL);
      const before = game.body().x; game.holdKey('ArrowLeft', 100); game.holdKey('ArrowRight', 200);
      expect(game.body().x).not.toBe(before); wornBelt(game, belt); snapshot(game, FULL);
      game.button('gameSettings'); game.run(1000); game.text('Back'); wornBelt(game, belt); snapshot(game, FULL);
    }
    game.use('kimono'); wornBelt(game, 'none', false); snapshot(game, FULL);
  });

  it('refuses invalid outfit settings without losing a partially used slot and resumes only that portion after valid edits', () => {
    const inventory: Inventory = { slots: [PLATE, CAKE, undefined, PASTA], selected: 1 };
    const game = startActualGame({ room: 'kitchen', from: 'hall', inventory, kimonoOn: true });
    snapshot(game, inventory); game.text('Eat'); game.run(400); snapshot(game, inventory, 400);
    game.button('settings'); game.field(0, '   '); editOutfit(game, 'grey-white'); game.text('Done');
    expect(game.current()).toBe('character-setup'); game.run(9000);
    expect(game.character()).toMatchObject({ belt: 'white' }); snapshot(game, inventory, 400);
    game.field(0, 'Nika'); game.text('Done'); wornBelt(game, 'grey-white'); snapshot(game, inventory, 400);
    game.button('gameSettings'); game.run(9000); game.text('Back');
    game.holdKey('ArrowLeft', 100); wornBelt(game, 'grey-white');
    game.run(979); snapshot(game, inventory, 1499); game.run(1);
    snapshot(game, { ...inventory, slots: [PLATE, undefined, undefined, PASTA] });
  });

  it('isolates two private inventories and their source ownership through actual membership signed clock corrections settings and reconnect', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const a = startActualGame({ room: 'kitchen', from: 'hall', kimonoOn: true, inventory: FULL,
      cooking: { dish: 'pie', startedMs: 480_000 }, order: { step: 'served', tray: ['burger', 'cola'], eating: undefined } });
    snapshot(a, FULL); const socketA = connect(a, 0);
    const other: Inventory = { slots: [MUG, undefined, PASTA, undefined], selected: 2 };
    const b = startActualGame({ room: 'bedroom', inventory: other }); snapshot(b, other); const socketB = connect(b, 1);
    expect(a.clock().totalMs()).toBe(b.clock().totalMs());
    expect(a.clock().rebaseMs()).toBeGreaterThan(0);
    a.use('fridge'); expect(a.pictures('room-cake').filter((node) => node.depth !== a.body().depth)).toHaveLength(0); snapshot(a, FULL);
    a.text('Eat'); a.run(400); snapshot(a, FULL, 400); snapshot(b, other);
    a.button('settings'); vi.advanceTimersByTime(1000); sessionFrame(socketA, 900_333, 2); sessionFrame(socketB, 900_333, 2);
    a.run(1000); snapshot(a, FULL, 400); expect(a.clock().totalMs()).toBeGreaterThan(900_000);
    a.text('Done'); a.button('gameSettings'); const before = a.clock().rebaseMs(); socketA.close();
    vi.advanceTimersByTime(1000); const reconnect = socketForNewGame(2);
    sessionFrame(reconnect, 480_000, 1, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(a.clock().rebaseMs()).toBeLessThan(before); expect(a.clock().rebaseMs()).toBeLessThan(0);
    socketA.receive({ payload: { case: 'session', value: { epoch: EPOCH, sequence: 999n, mode: 2, gameTimeMs: 9_000_000 } } });
    expect(a.clock().totalMs()).toBe(480_000); snapshot(a, FULL, 400); snapshot(b, other);
    a.text('Back'); a.run(1099); snapshot(a, FULL, 1499); a.run(1);
    snapshot(a, { ...FULL, slots: [undefined, PLATE, PASTA, MUG] }); snapshot(b, other);
    expect(a.pictures('room-cake')).toHaveLength(1); expect(a.pictures('room-pie')).toHaveLength(0);
    a.use('leftDoor'); a.run(1000);
    expect(a.transitions.at(-1)?.data).toMatchObject({ order: { step: 'served', tray: ['burger', 'cola'] }, cooking: { dish: 'pie' } });
    for (const socket of [socketA, socketB, reconnect]) {
      expect(socket.frames().some((frame) => frame.payload.case === 'here')).toBe(false); privateWire(socket);
    }
  });

  it('rejects malformed peer input and ignores additive private fields while publishing only the selected rendering appearance', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const inventory: Inventory = { slots: [PLATE, CAKE, PASTA, undefined], selected: 1 };
    const game = startActualGame({ room: 'varketiliStreet', from: 'varketili', inventory, kimonoOn: true });
    snapshot(game, inventory); const socket = connect(game, 0); game.run(20); game.text('Eat'); game.run(400); snapshot(game, inventory, 400);
    socket.receive({ payload: { case: 'players', value: { players: [{ id: 7n, character: { x: 0.5, pose: 1, gender: 2, age: 8, kimono: 'black', belt: 3 } }] } } });
    const session = network.sessions.get(game.clock()); assert(session !== undefined); expect(session.others()).toHaveLength(1);
    const validPeers = session.others();
    socket.receive({ payload: { case: 'players', value: { players: [{ id: 7n, character: { x: Number.NaN, pose: 99 as Pose, gender: 2, age: 8, kimono: 'black' } }] } } });
    expect(session.others(), 'invalid character records must not overwrite accepted peer state').toEqual(validPeers);
    const secret = new TextEncoder().encode('inventory=stolen;sourceId=kitchen.fridge.cake;selected=3;using=1499');
    // Well-formed ignored metadata tag 100: its payload must never become application or local inventory state.
    socket.receive({ payload: { case: 'players', value: { players: [{ id: 7n, character: { x: 0.5, pose: 1, gender: 2, age: 8, kimono: 'black', belt: 3 } }] } } }, Uint8Array.from([0xa2, 0x06, secret.length, ...secret]));
    socket.raw(Uint8Array.from([0]));
    snapshot(game, inventory, 400); expect(session.others()).toHaveLength(1);
    game.button('settings'); editOutfit(game, 'grey-white'); game.text('Done'); game.run(20); vi.advanceTimersByTime(100);
    expect(socket.frames().some((frame) => frame.payload.case === 'here')).toBe(false);
    expect(game.character()).toMatchObject({ belt: 'grey-white' });
    privateWire(socket);
    snapshot(game, inventory, 420); game.run(1080); snapshot(game, { ...inventory, slots: [PLATE, undefined, PASTA, undefined] });
  });

  it('keeps real restaurant preparation and remaining portions local across shared clock source changes and settings', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const inventory: Inventory = { slots: [CAKE, PLATE, undefined, undefined], selected: 0 };
    const game = startActualGame({ room: 'mcdonalds', from: 'clubStreet', inventory, kimonoOn: true,
      order: { step: 'cooking', dishes: ['burger', 'cola'], leftMs: 6000 } });
    snapshot(game, inventory); const socket = connect(game, 0); game.text('Eat'); game.run(400); snapshot(game, inventory, 400);
    game.button('gameSettings'); socket.close(); vi.advanceTimersByTime(1000); const next = socketForNewGame(1);
    sessionFrame(next, 480_000, 1, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'); game.run(9000); snapshot(game, inventory, 400);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0); game.text('Back'); game.run(1099); snapshot(game, inventory, 1499);
    game.run(1); snapshot(game, { ...inventory, slots: [undefined, PLATE, undefined, undefined] });
    game.run(4499); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0); game.run(1);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    game.use('table'); game.run(400); game.button('settings'); game.run(9000); game.text('Done');
    game.run(1099); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    game.run(1); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0); expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    game.use('leftDoor'); game.run(1000);
    expect(game.transitions.at(-1)?.data).toMatchObject({ order: { step: 'served', tray: ['cola'] }, inventory: { slots: [undefined, PLATE, undefined, undefined], selected: 0 } });
    privateWire(socket); privateWire(next);
  });
});
});

describe('combined', () => {
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const TWO: Inventory = { slots: [PLATE, APPLE, undefined, MUG], selected: 1 };

function start(data: Parameters<typeof openCombinedGame>[0]) {
  const game = openCombinedGame(data);
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.start();
  return game;
}

function bothSettings(game: ReturnType<typeof start>): void {
  for (const route of ['settings', 'gameSettings'] as const) {
    const time = game.clock().totalMs();
    game.button(route);
    expect(game.current()).toBe(route === 'settings' ? 'character-setup' : 'game-settings');
    if (route === 'settings') game.field(0, 'Edited Nika');
    game.run(9_000);
    expect(game.clock().totalMs()).toBe(time);
    game.text(route === 'settings' ? 'Done' : 'Back');
    expect(game.current()).toBe('training');
  }
}

function slotPoint(game: ReturnType<typeof start>, index: number) {
  openInventoryCard(game);
  const boxes = inventoryLayout(game.window.width, game.window.height);
  expect(boxes).toHaveLength(4);
  const box = boxes[index]; assert(box !== undefined);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function worldDistance(game: ReturnType<typeof start>): number {
  const door = game.pictures(CLUB_DOOR.key)[0]; assert(door !== undefined);
  const body = game.body();
  const scale = Math.min(game.window.width / 800, game.window.height / 600);
  return (body.x + (0.5 - body.originX) * body.displayWidth - door.x - (0.5 - door.originX) * door.displayWidth) / scale;
}

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('combined inventory integration', () => {
  it('retains nonzero selection partial use room position and stove through both actual settings routes', () => {
    const cooking = { dish: 'pie', startedMs: 480_000 } as const;
    const game = start({ room: 'kitchen', from: 'hall', inventory: TWO, cooking });
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, MUG], selected: 1 });
    game.eat(); game.run(400);
    const before = game.body().x;
    bothSettings(game);
    expect(game.room()).toBe('kitchen');
    expect(game.character()).toMatchObject({ name: 'Edited Nika' });
    expect(game.body().x).toBe(before);
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, MUG], selected: 1, using: { slot: 1, elapsedMs: 400 } });
    game.run(1099);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 1, elapsedMs: 1499 } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, null, MUG], selected: 1 });
    game.use('leftDoor'); game.run(1_000);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory: { slots: [PLATE, undefined, undefined, MUG], selected: 1 }, cooking });
    expect(game.lifecycle).toEqual(['sleep:training', 'wake:training', 'sleep:training', 'wake:training']);
  });

  it('keeps live belongings and elapsed use across both settings when every save refuses and releases held movement', () => {
    const game = start({ room: 'kitchen', from: 'hall', inventory: TWO });
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, MUG], selected: 1 });
    game.eat(); game.run(400);
    const before = game.body().x;
    game.refuseSaves(); game.key('ArrowLeft');
    bothSettings(game);
    expect(game.refusedWrites()).toBeGreaterThan(0);
    expect(game.character()).toMatchObject({ name: 'Edited Nika' });
    expect(console.warn).toHaveBeenCalled();
    game.run(1099);
    expect(game.body().x).toBe(before);
    expect(game.pictures('room-apple')).toHaveLength(1);
    game.run(1);
    expect(game.pictures('room-apple')).toHaveLength(0);
    game.use('leftDoor'); game.run(1_000);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory: { slots: [PLATE, undefined, undefined, MUG], selected: 1 } });
  });

  it('keeps lesson answers and the same possessions through both actual settings before restoring ordinary controls', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, undefined, undefined], selected: 1 };
    const game = start({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory });
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, null], selected: 1 });
    game.until(() => game.words().includes('Practice'));
    const before = worldDistance(game);
    game.text('Practice');
    game.until(() => game.words().some((text) => text.startsWith('Your turn!') && text.includes('0 / 3')));
    game.text('Frame');
    game.until(() => game.words().some((text) => text.startsWith('Your turn!') && text.includes('1 / 3')));
    bothSettings(game);
    game.run(2000);
    expect(game.words().some((text) => text.startsWith('Your turn!') && text.includes('1 / 3'))).toBe(true);
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, null], selected: 1 });
    expect(game.character()).toMatchObject({ name: 'Edited Nika' });
    game.text('Close'); game.run(20);
    expect(worldDistance(game)).toBeCloseTo(before, 5);
    expect(game.words()).toContain('Eat');
  });

  it('retains preparation partial table eating and leftover portions across both settings and a room visit', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, undefined, undefined], selected: 0 };
    const game = start({ room: 'mcdonalds', from: 'clubStreet', inventory });
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, null], selected: 0 });
    game.use('counter');
    const menu = menuLayout(game.window.width, game.window.height);
    for (const dish of ['burger', 'cola'] as const) {
      const box = menu.dishes[dish]; game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    }
    game.text('Order'); game.run(4000);
    game.button('gameSettings'); game.run(15_000); game.text('Back');
    game.run(5999); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0);
    game.run(1); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    game.use('table'); game.run(400);
    game.button('settings'); game.field(0, 'Edited Nika'); game.run(15_000); game.text('Done');
    game.run(1099); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    game.run(1); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    bothSettings(game);
    game.use('leftDoor'); game.run(1_000);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory, order: { step: 'served', tray: ['cola'], eating: undefined } });
  });

  it('keeps stove progress and a refused full ready dish through both settings even when storage refuses', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, MUG, { item: 'towel', sourceId: 'toilet.wardrobe.towel' }], selected: 0 };
    const game = start({ room: 'kitchen', from: 'hall', inventory });
    expect(game.checkpoint()).toMatchObject({ slots: [...inventory.slots], selected: 0 });
    game.use('stove'); const startedMs = game.clock().totalMs(); game.run(3100);
    game.refuseSaves();
    game.button('settings'); const paused = game.clock().totalMs(); game.run(15_000); expect(game.clock().totalMs()).toBe(paused); game.text('Done');
    expect(game.pictures('room-pie')).toHaveLength(0);
    game.run(3000);
    game.button('gameSettings'); game.run(15_000); game.text('Back');
    expect(game.pictures('room-pie')).toHaveLength(0);
    game.run(3000); expect(game.pictures('room-pie')).toHaveLength(1);
    game.use('pie'); expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.pictures('room-pie')).toHaveLength(1);
    game.use('leftDoor'); game.run(1_000);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory, cooking: { dish: 'pie', startedMs } });
    expect(game.refusedWrites()).toBeGreaterThan(0);
  });

  it('routes viewport slot selection and contextual food use after real gym scrolling and resize', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, undefined, undefined], selected: 0 };
    const game = start({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory });
    slotPoint(game, 0);
    game.until(() => game.words().includes('Practice'));
    game.holdKey('ArrowLeft', 20_000); const left = worldDistance(game);
    game.tap(slotPoint(game, 1));
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, null], selected: 1 });
    game.holdKey('ArrowRight', 20_000); const right = worldDistance(game);
    expect(right - left).toBeGreaterThan(800);
    game.tap(slotPoint(game, 0));
    expect(game.checkpoint()).toMatchObject({ selected: 0 });
    game.resize({ width: 390, height: 844 });
    game.tap(slotPoint(game, 1)); game.text('Eat');
    expect(game.controlsUsed.at(-1), 'the Eat label must route to its own action, not the lesson start').toBe('Eat');
    game.run(400);
    expect(game.checkpoint()).toMatchObject({ selected: 1, using: { slot: 1, elapsedMs: 400 } });
    game.run(1100);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, null, null], selected: 1 });
  });

  it('gates hidden inventory movement and queued answers during actual demonstrations and unfinished lesson moves', () => {
    const inventory: Inventory = { slots: [APPLE, PLATE, undefined, undefined], selected: 0 };
    const game = start({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory });
    const secondSlot = slotPoint(game, 1);
    game.until(() => game.words().includes('Practice'));
    const before = worldDistance(game);
    game.text('Practice'); game.run(20);
    const demonstrationX = game.body().x;
    game.key('ArrowRight'); game.key('Space'); game.tap(secondSlot); game.run(500);
    expect(game.body().x).toBe(demonstrationX);
    expect(game.words()).not.toContain('Eat');
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, PLATE, null, null], selected: 0 });
    game.key('ArrowRight', 'keyup'); game.key('Space', 'keyup');
    game.until(() => game.words().some((text) => text.startsWith('Your turn!') && text.includes('0 / 3')));
    game.text('Frame'); game.run(100); game.text('Hip escape');
    game.until(() => game.words().some((text) => text.startsWith('Your turn!') && text.includes('1 / 3')));
    game.run(2500);
    expect(game.words().some((text) => text.includes('1 / 3'))).toBe(true);
    game.text('Close'); game.run(20);
    expect(worldDistance(game)).toBeCloseTo(before, 5);
    game.tap(slotPoint(game, 1));
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, PLATE, null, null], selected: 1 });
  });

  it('routes contextual Eat to the selected portion instead of acquiring an independent nearby street source', () => {
    const game = start({ room: 'street', from: 'ground', kimonoOn: true, inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 } });
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, PLATE, null, null], selected: 0 });
    const source = game.pictures('room-apple').find((node) => node.depth !== game.body().depth);
    assert(source !== undefined, 'the independent street source exists before consuming the possession');
    for (let step = 0; step < 300 && Math.abs(game.body().x + (0.5 - game.body().originX) * game.body().displayWidth - source.x) > 20; step += 1) {
      const middle = game.body().x + (0.5 - game.body().originX) * game.body().displayWidth;
      game.holdKey(middle < source.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    game.text('Eat');
    expect(game.checkpoint(), 'Eat must start only the selected possession without acquiring the street source').toEqual({ slots: [APPLE, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 0 } });
    expect(game.controlsUsed.at(-1), 'the labeled food action must not invoke the world-source hand').toBe('Eat');
    game.run(1500);
    expect(game.checkpoint()).toEqual({ slots: [null, PLATE, null, null], selected: 0 });
    expect(game.pictures('room-apple').filter((node) => node.depth !== game.body().depth)).toHaveLength(1);
  });
});
});

describe('kitchen-food', () => {
const runtime = sceneRuntime;



const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PASTA = { item: 'pasta', sourceId: 'kitchen.fridge.pasta' } as const;
const CAKE_ENTRY = { item: 'cake', sourceId: 'kitchen.fridge.cake' } as const;

beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() }); });
afterEach(() => { runtime.scene = undefined; vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function openCakeSource(game: FakeGame): Point {
  use(game, 'fridge');
  const cakes = game.shown().filter((shown) => shown.kind === 'image' && shown.key === 'room-cake');
  expect(cakes, 'the real open fridge must offer one distinct cake source').toHaveLength(1);
  const cake = cakes[0];
  assert(cake !== undefined);
  expect(game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - cake.x, shown.y - cake.y) < 0.5), 'the nearby cake source must have its own hand').toBe(true);
  return { x: cake.x, y: cake.y };
}

function tapCake(game: FakeGame, point: Point): void {
  for (let step = 0; step < 100 && Math.abs(game.bodyMiddle().x - point.x) > 20; step += 1) {
    game.holdButton(game.bodyMiddle().x < point.x ? 'right' : 'left', 60, 20);
  }
  assert(Math.abs(game.bodyMiddle().x - point.x) <= 20, 'the player must reach the cake hand');
  game.tap(point);
  game.run(20);
}

function sourceVisible(game: FakeGame, point: Point): boolean {
  return game.shown().some((shown) => shown.kind === 'image' && shown.key === 'room-cake' && Math.hypot(shown.x - point.x, shown.y - point.y) < 0.5);
}

function selectSlot(game: FakeGame, slot: InventorySlot): void {
  const box = inventoryLayout(game.window.width, game.window.height)[slot];
  assert(box !== undefined);
  game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  game.run(20);
}

function leaveKitchen(game: FakeGame): object {
  const scene = runtime.scene;
  assert(scene instanceof TrainingScene);
  const restart = vi.spyOn(scene.scene, 'restart');
  goThrough(game, 'left', 'hall');
  const data = restart.mock.calls.at(-1)?.[0];
  assert(data !== undefined);
  return data;
}

describe('kitchen inventory food', () => {
  it('offers cake beside raw pasta with its own hand and four localized names', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall' });
    openCakeSource(game);
    expect(game.shown().filter((shown) => shown.kind === 'image' && shown.key === 'room-pasta')).toHaveLength(1);
    for (const [language, name] of [['ka', 'ნამცხვარი'], ['ru', 'Торт'], ['uk', 'Торт'], ['en', 'Cake']] as const) {
      expect(TEXTS[language]).toHaveProperty('inventory.items.cake', name);
    }
  });

  it('keeps possessions unchanged on cake taps with a closed fridge or from far away', () => {
    const inventory: Inventory = { slots: [PLATE, undefined, undefined, undefined], selected: 0 };
    for (const unavailable of ['closed', 'distant']) {
      const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory });
      const point = openCakeSource(game);
      if (unavailable === 'closed') use(game, 'fridge');
      else game.walk('right');
      game.tap(point); game.run(20);
      expect(leaveKitchen(game)).toMatchObject({ inventory, carried: 'plate' });
    }
  });

  it('takes returns and retakes one cake source without replacing another possession', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 0 } });
    const point = openCakeSource(game);
    tapCake(game, point);
    expect(sourceVisible(game, point)).toBe(false);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, CAKE_ENTRY, undefined, undefined], selected: 1 }, carried: 'cake' });
    goThrough(game, 'right', 'kitchen'); use(game, 'fridge');
    selectSlot(game, 0);
    tapCake(game, point);
    expect(sourceVisible(game, point)).toBe(true);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 0 }, carried: 'plate' });
    goThrough(game, 'right', 'kitchen'); use(game, 'fridge');
    tapCake(game, point);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, CAKE_ENTRY, undefined, undefined], selected: 1 }, carried: 'cake' });
  });

  it('refuses a fifth cake with inventoryFull while preserving its source and selected slots', () => {
    const inventory: Inventory = { slots: [PLATE, MUG, APPLE, PASTA], selected: 1 };
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory });
    const point = openCakeSource(game);
    tapCake(game, point);
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(sourceVisible(game, point)).toBe(true);
    expect(leaveKitchen(game)).toMatchObject({ inventory, carried: 'mug' });
  });

  it('refuses both cake pickup and source return with inventoryBusy during another portion use', () => {
    for (const owned of [false, true]) {
      const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 } });
      const point = openCakeSource(game);
      if (owned) { tapCake(game, point); selectSlot(game, 0); }
      expect(game.pushUpButton()).toBeDefined();
      game.tapPushUp(); game.run(400);
      vi.mocked(showNotice).mockClear();
      tapCake(game, point);
      expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
      expect(sourceVisible(game, point)).toBe(!owned);
      expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [undefined, PLATE, owned ? CAKE_ENTRY : undefined, undefined], selected: 0 } });
    }
  });

  it('consumes selected cake once without changing another possession or the pending stove', () => {
    const clock = new GameClock();
    const cooking = { dish: 'pie', startedMs: clock.totalMs() } as const;
    const game = new FakeGame({ room: 'kitchen', from: 'hall', cooking, inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 0 } }, { clock });
    const point = openCakeSource(game);
    tapCake(game, point);
    expect(game.pushUpButton()).toBeDefined();
    game.tapPushUp(); game.run(1500);
    expect(sourceVisible(game, point)).toBe(true);
    expect(game.pushUpButton()).toBeUndefined();
    game.tapPushUp(); game.run(1500);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 1 }, cooking });
  });

  it('keeps unfinished cake locked through repeated use selection and source-return taps', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: { slots: [PLATE, APPLE, undefined, undefined], selected: 0 } });
    const point = openCakeSource(game);
    tapCake(game, point);
    game.tapPushUp(); game.run(400);
    game.tapPushUp(); selectSlot(game, 1); tapCake(game, point);
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    game.run(1060);
    expect(sourceVisible(game, point)).toBe(true);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, APPLE, undefined, undefined], selected: 2 } });
  });

  it('cooks takes and eats real fridge pasta while retaining an owned cake', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'kitchen', from: 'hall' }, { clock });
    const point = openCakeSource(game);
    tapCake(game, point);
    use(game, 'pasta'); use(game, 'stove');
    jump(game, clock, 4 * MINUTE_MS);
    use(game, 'cookedPasta');
    game.tapPushUp(); game.run(1500);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [CAKE_ENTRY, undefined, undefined, undefined], selected: 1 }, cooking: undefined });
  });

  it('leaves ready pasta on its stove when full while preserving the owned cake', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: { slots: [PASTA, PLATE, MUG, undefined], selected: 0 } }, { clock });
    const point = openCakeSource(game);
    tapCake(game, point); selectSlot(game, 0); use(game, 'stove');
    use(game, 'apple');
    jump(game, clock, 4 * MINUTE_MS);
    use(game, 'cookedPasta');
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.shown().filter((shown) => shown.kind === 'image' && shown.key === 'room-cooked-pasta')).toHaveLength(1);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [APPLE, PLATE, MUG, CAKE_ENTRY], selected: 0 }, cooking: { dish: 'cookedPasta' } });
  });

  it('restores saved cake source ownership in the real fridge without creating a second portion', () => {
    const point = openCakeSource(new FakeGame({ room: 'kitchen', from: 'hall' }));
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ slots: [PLATE, null, CAKE_ENTRY, null], selected: 0 }), setItem: vi.fn() });
    const restored = loadInventory();
    expect(restored.slots[2]).toEqual(CAKE_ENTRY);
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: restored });
    use(game, 'fridge');
    expect(sourceVisible(game, point)).toBe(false);
    tapCake(game, point);
    expect(sourceVisible(game, point)).toBe(true);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 0 }, carried: 'plate' });
  });
});
});

describe('scene', () => {
const runtime = sceneRuntime;



const APPLE_ENTRY = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const TWO: Inventory = { slots: [APPLE_ENTRY, PLATE, undefined, undefined], selected: 1 };
const FULL: Inventory = { slots: [{ item: 'burger' }, { item: 'fries' }, { item: 'cola' }, { item: 'nuggets' }], selected: 2 };

function depart(game: FakeGame, end: End, to: RoomName): NonNullable<Parameters<TrainingScene['create']>[0]> {
  const scene = runtime.scenes.at(-1);
  assert(scene instanceof TrainingScene);
  const restart = vi.spyOn(scene.scene, 'restart');
  goThrough(game, end, to);
  const data = restart.mock.calls.at(-1)?.[0];
  assert(data !== undefined);
  return data;
}

function restaurant(inventory?: Inventory): FakeGame {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null });
  const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', inventory });
  const scene = runtime.scenes.at(-1);
  assert(scene instanceof TrainingScene);
  const rectangle = scene.add.rectangle.bind(scene.add);
  vi.spyOn(scene.add, 'rectangle').mockImplementation((...args) => {
    const result = rectangle(...args);
    result.setSize = result.setDisplaySize.bind(result);
    return result;
  });
  use(game, 'counter');
  const layout = menuLayout(game.window.width, game.window.height);
  for (const box of [layout.dishes.burger, layout.order]) {
    game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  return game;
}

function takeaway(game: FakeGame): void {
  walkTo(game, 'table');
  const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === 'Take away');
  assert(label !== undefined, 'a served table must offer the explicit Take away action');
  const { left, top, width, height } = boxOf(label);
  game.tap({ x: left + width / 2, y: top + height / 2 });
  game.run(20);
}

afterEach(() => { runtime.scenes.length = 0; vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('inventory scene integration', () => {
  it('takes a served restaurant portion through the actual action and eats it outside', () => {
    const game = restaurant();
    game.run(10_000);
    takeaway(game);
    expect(depart(game, 'left', 'clubStreet')).toMatchObject({ inventory: { slots: [{ item: 'burger' }, undefined, undefined, undefined], selected: 0 }, carried: 'burger' });
    expect(game.pushUpButton()).toBeDefined();
    game.tapPushUp(); game.run(1500);
    expect(game.pushUpButton()).toBeUndefined();
  });

  it('refuses takeaway into full slots and leaves the actual served portion available', () => {
    const game = restaurant(FULL);
    game.run(10_000);
    takeaway(game);
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.pictures(DISH_BURGER)).toHaveLength(1);
    expect(depart(game, 'left', 'clubStreet')).toMatchObject({ inventory: FULL, carried: 'cola' });
  });

  it('retains an uncollected served portion across a visit and consumes it only explicitly', () => {
    const game = restaurant();
    game.run(10_000);
    goThrough(game, 'left', 'clubStreet');
    use(game, 'restaurant'); game.run(1000);
    walkTo(game, 'table');
    expect(isHandAt(game, 'table'), 'the retained order must still be served').toBe(true);
    use(game, 'table'); game.run(1500);
    walkTo(game, 'counter');
    expect(isHandAt(game, 'counter'), 'one explicit meal must finish that one order').toBe(true);
  });

  it('finishes restaurant preparation outside without creating another portion on repeated visits', () => {
    const game = restaurant();
    game.run(400);
    goThrough(game, 'left', 'clubStreet');
    use(game, 'restaurant'); game.run(1000);
    walkTo(game, 'table');
    expect(isHandAt(game, 'table'), 'preparation must advance while the player travels').toBe(true);
    use(game, 'table'); game.run(1500);
    goThrough(game, 'left', 'clubStreet');
    use(game, 'restaurant'); game.run(1000);
    walkTo(game, 'table');
    expect(isHandAt(game, 'table'), 'the eaten portion must not reappear').toBe(false);
    walkTo(game, 'counter'); expect(isHandAt(game, 'counter')).toBe(true);
  });
  it('keeps furniture pickups and selected carry together across a real room transition', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall' });
    use(game, 'wallCabinet'); use(game, 'plate');
    use(game, 'baseCabinet'); use(game, 'mug');
    const next = depart(game, 'left', 'hall');
    expect(next.carried).toBe('mug');
    expect(next.inventory).toEqual({ slots: [PLATE, { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' }, undefined, undefined], selected: 1 });
  });

  it('refuses a fifth furniture pickup with inventoryFull and preserves the source and selection', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: FULL });
    use(game, 'wallCabinet');
    const source = game.pictures(PLATE_PICTURE).map(boxOf);
    use(game, 'plate');
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.pictures(PLATE_PICTURE).map(boxOf)).toEqual(source);
    expect(depart(game, 'left', 'hall')).toMatchObject({ inventory: FULL, carried: 'cola' });
  });

  it('returns an unselected owned source explicitly without losing the selected possession', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: TWO });
    use(game, 'fridge'); use(game, 'apple');
    expect(depart(game, 'left', 'hall')).toMatchObject({ inventory: { slots: [undefined, PLATE, undefined, undefined], selected: 1 }, carried: 'plate' });
    goThrough(game, 'right', 'kitchen');
    use(game, 'fridge'); use(game, 'apple');
    expect(depart(game, 'left', 'hall')).toMatchObject({ inventory: { slots: [APPLE_ENTRY, PLATE, undefined, undefined], selected: 0 }, carried: 'apple' });
  });

  it('does not return or replace other belongings when taking a new source after travel', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: TWO });
    goThrough(game, 'left', 'hall'); goThrough(game, 'right', 'kitchen');
    use(game, 'baseCabinet'); use(game, 'mug');
    expect(depart(game, 'left', 'hall').inventory).toEqual({ slots: [APPLE_ENTRY, PLATE, { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' }, undefined], selected: 2 });
  });

  it('cooks only selected raw pasta and retains the other possessions', () => {
    const inventory: Inventory = { slots: [PLATE, { item: 'pasta', sourceId: 'kitchen.fridge.pasta' }, APPLE_ENTRY, undefined], selected: 1 };
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory }, { clock: new GameClock() });
    use(game, 'stove');
    const next = depart(game, 'left', 'hall');
    expect(next.cooking?.dish).toBe('cookedPasta');
    expect(next.inventory?.slots).toEqual([PLATE, undefined, APPLE_ENTRY, undefined]);
  });

  it('does not cook unselected raw pasta or discard it when the hand selects a plate', () => {
    const inventory: Inventory = { slots: [PLATE, { item: 'pasta', sourceId: 'kitchen.fridge.pasta' }, undefined, undefined], selected: 0 };
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory }, { clock: new GameClock() });
    use(game, 'stove');
    const next = depart(game, 'left', 'hall');
    expect(next.cooking?.dish).toBe('pie');
    expect(next.inventory).toEqual(inventory);
    expect(next.carried).toBe('plate');
  });

  it('keeps worn clothing independent of inventory when the kimono is removed', () => {
    const game = new FakeGame({ room: 'toilet', from: 'bedroom', inventory: TWO, kimonoOn: true });
    use(game, 'wardrobe'); use(game, 'kimono');
    expect(depart(game, 'left', 'bedroom')).toMatchObject({ inventory: TWO, kimonoOn: false, carried: 'plate' });
  });

  it('does not count the kimono as a fifth item when a full inventory equips it', () => {
    const game = new FakeGame({ room: 'toilet', from: 'bedroom', inventory: FULL });
    use(game, 'wardrobe'); use(game, 'kimono');
    expect(depart(game, 'left', 'bedroom')).toMatchObject({ inventory: FULL, kimonoOn: true, carried: 'cola' });
  });

  it.each([
    { room: 'bedroom' as const, from: 'hall' as const, picture: COOKIES, holder: 'bedsideTable' as const, end: 'right' as const, to: 'hall' as const, item: 'cookies' },
    { room: 'street' as const, from: 'ground' as const, picture: APPLE, holder: undefined, end: 'left' as const, to: 'ground' as const, item: 'apple' },
  ])('takes the real nearby $room find through the shared path', ({ room, from, picture, holder, end, to, item }) => {
    const game = new FakeGame({ room, from });
    if (holder !== undefined) use(game, holder);
    const sources = game.pictures(picture);
    expect(sources, 'a real source must offer an item').toHaveLength(1);
    const source = sources[0];
    assert(source !== undefined);
    game.tap(approachDrawnSource(game, source)); game.run(20);
    const inventory = depart(game, end, to).inventory;
    expect(inventory?.slots[0]).toMatchObject({ item, sourceId: expect.any(String) });
    expect(inventory?.selected).toBe(0);
  });

  it.each([
    { room: 'bedroom' as const, from: 'hall' as const, picture: COOKIES, holder: 'bedsideTable' as const },
    { room: 'street' as const, from: 'ground' as const, picture: APPLE, holder: undefined },
  ])('refuses a full inventory at the real $room source without removing it', ({ room, from, picture, holder }) => {
    const game = new FakeGame({ room, from, inventory: FULL });
    if (holder !== undefined) use(game, holder);
    const source = game.pictures(picture)[0];
    assert(source !== undefined, 'the refused source must remain available');
    game.tap(approachDrawnSource(game, source)); game.run(20);
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.pictures(picture)).toContain(source);
  });
});
});

describe('action-state', () => {
const runtime = sceneRuntime;



beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() }); });
afterEach(() => { runtime.scene = undefined; vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('inventory action state regressions', () => {
  it('routes an independent contextual action while disabling its hidden slot callbacks', () => {
    const game = new FakeGame({ room: 'hall', from: 'bedroom' });
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const select = vi.fn();
    const action = vi.fn();
    const bar = addInventoryBar(scene, TEXTS.en, select);
    bar.show(emptyInventory(), { slotsVisible: false, action: { label: 'Use item', use: action } });
    const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === 'Use item');
    assert(label !== undefined);
    const { left, top, width, height } = boxOf(label);
    game.tap({ x: left + width / 2, y: top + height / 2 });
    expect(action).toHaveBeenCalledTimes(1);
    const slot = inventoryLayout(game.window.width, game.window.height)[0];
    assert(slot !== undefined);
    game.tap({ x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 });
    expect(select).not.toHaveBeenCalled();
    bar.show(emptyInventory(), { slotsVisible: false });
    game.tap({ x: left + width / 2, y: top + height / 2 });
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('refuses table eating while an inventory portion remains in use when preparation finishes', () => {
    const frames = vi.spyOn(TrainingScene.prototype, 'update');
    const game = new FakeGame({
      room: 'mcdonalds', from: 'clubStreet',
      inventory: { slots: [{ item: 'apple', sourceId: 'kitchen.fridge.apple' }, undefined, undefined, undefined], selected: 0 },
      order: { step: 'cooking', dishes: ['burger'], leftMs: 60_000 },
    });
    walkTo(game, 'table');
    const elapsed = frames.mock.calls.reduce((total, [, delta]) => total + delta, 0);
    assert(elapsed < 59_500);
    game.run(59_500 - elapsed);
    expect(game.pushUpButton()).toBeDefined();
    game.tapPushUp();
    game.run(500);
    use(game, 'table');
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const restart = vi.spyOn(scene.scene, 'restart');
    goThrough(game, 'left', 'clubStreet');
    expect(restart.mock.calls.at(-1)?.[0]).toMatchObject({ order: { step: 'served', tray: ['burger'], eating: undefined } });
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
  });
});
});

describe('saved-launch', () => {
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('saved inventory through actual initial Done', () => {
  it('restores a hole nonzero selection and partial food use without changing unrelated saves', () => {
    const page = new EventTarget();
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
    const createTraining = vi.spyOn(TrainingScene.prototype, 'create');
    const plate = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' };
    const cake = { item: 'cake', sourceId: 'kitchen.fridge.cake' };
    const mug = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' };
    const saved = { slots: [plate, null, cake, mug], selected: 2, using: { slot: 2, elapsedMs: 400 } };
    const character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, pet: 'none', kimono: 'white', homeStop: 'varketili' };
    const audio = JSON.stringify({ musicEnabled: false, sfxEnabled: true });
    const game = comeInWithSettings('en', {
      initialSetup: true,
      savedRecords: {
        'gladius.inventory': JSON.stringify(saved), 'gladius.character': JSON.stringify(character),
        'gladius.language': 'en', 'gladius.settings': audio,
      },
    });
    expect(game.current()).toBe('character-setup');
    expect(createTraining).not.toHaveBeenCalled();
    expect(game.starts).toEqual([]);
    expect(JSON.parse(game.storage.get('gladius.character') ?? 'null')).toEqual(character);
    expect(game.storage.get('gladius.character')).toBe(JSON.stringify(character));
    const unrelated = ['gladius.character', 'gladius.language', 'gladius.settings'].map((key) => [key, game.storage.get(key)] as const);
    const checkpoint = () => {
      page.dispatchEvent(new Event('pagehide'));
      return JSON.parse(game.storage.get('gladius.inventory') ?? 'null');
    };
    const unchanged = () => {
      for (const [key, value] of unrelated) expect(game.storage.get(key), `${key} stays byte-identical after Done and gameplay`).toBe(value);
      expect(game.storage.get('gladius.language')).toBe('en');
      expect(game.storage.get('gladius.settings')).toBe(audio);
    };

    game.words('Done');
    expect(game.current()).toBe('training');
    expect(game.room()).toBe('bedroom');
    expect(game.starts).toHaveLength(1);
    expect(game.starts[0]).toEqual({ key: 'training', data: { room: 'bedroom', inventory: {
      slots: [plate, undefined, cake, mug], selected: 2, using: { slot: 2, elapsedMs: 400 },
    } } });
    expect(createTraining).toHaveBeenCalledTimes(1);
    expect(createTraining.mock.calls[0]?.[0]).toBe(game.starts[0]?.data);
    expect(checkpoint()).toEqual(saved); unchanged();
    expect(game.pictures(CAKE)).toHaveLength(1);
    game.run(1099);
    expect(checkpoint()).toEqual({ ...saved, using: { slot: 2, elapsedMs: 1499 } }); unchanged();
    expect(game.pictures(CAKE)).toHaveLength(1);
    game.run(1);
    expect(checkpoint()).toEqual({ slots: [plate, null, null, mug], selected: 2 }); unchanged();
    expect(game.pictures(CAKE)).toHaveLength(0);
    expect(game.starts).toHaveLength(1);
  });
});
});

describe('free-hands', () => {
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const TOOTHBRUSH = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' } as const;
const waterBottle = (remainingSips: number) => ({
  item: 'waterBottle',
  sourceId: 'kitchen.fridge.waterBottle',
  remainingSips,
}) as const;

const notices: Notice[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });

beforeEach(() => {
  notices.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function tapSlot(game: ReturnType<typeof startGame>, index: 0 | 1 | 2 | 3): void {
  const slot = displayedSlots(game)[index];
  assert(slot !== undefined);
  game.tap({ x: slot.x, y: slot.y });
}

describe('selected-slot put-away and inventory lifecycle', () => {
  it('clears the carried item on a second tap of the selected occupied slot with all four slots full and preserves water sips', () => {
    const bottle = waterBottle(7);
    const inventory: Inventory = { slots: [APPLE, bottle, PLATE, MUG], selected: 2 };
    const game = startGame({ room: 'kitchen', from: 'hall', inventory });

    expect(game.pictures('room-plate')).toHaveLength(1);
    expect(game.words()).toContain(`${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.items.plate}`);

    tapSlot(game, 2);

    const saved = game.checkpoint();
    expect(saved).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    expect(game.pictures('room-plate')).toHaveLength(0);
    expect(game.words()).toContain(`${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.empty}`);
  });

  it('frees hands from boundary slots including a selected water bottle without spending sips or permitting a fifth pickup', () => {
    const bottle = waterBottle(5);
    const inventory: Inventory = { slots: [bottle, APPLE, PLATE, MUG], selected: 0 };
    const game = startGame({ room: 'bedroom', from: 'hall', inventory });

    tapSlot(game, 0);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG] });
    expect(game.words()).toContain(`${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.empty}`);

    tapSlot(game, 3);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG], selected: 3 });
    tapSlot(game, 3);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG] });

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG], selected: 1 });
    game.tap({ x: 10, y: 10 });
    game.run(20);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG], selected: 1 });

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG] });

    game.use('bedsideTable');
    game.use('bedsideCookies');
    expect(notices).toContain('inventoryFull');
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG] });
  });

  it('reselects an occupied slot from free hands and switches between occupied slots without altering entries', () => {
    const bottle = waterBottle(6);
    const inventory: Inventory = { slots: [APPLE, bottle, PLATE, MUG], selected: 2 };
    const game = startGame({ room: 'kitchen', from: 'hall', inventory });

    tapSlot(game, 2);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    expect(game.pictures('room-plate')).toHaveLength(0);

    tapSlot(game, 2);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG], selected: 2 });
    expect(game.pictures('room-plate')).toHaveLength(1);

    tapSlot(game, 0);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG], selected: 0 });
    expect(game.pictures('room-apple')).toHaveLength(1);
    expect(game.pictures('room-plate')).toHaveLength(0);
  });

  it('preserves empty-slot clearing and free-handed walking and jumping with a partial bag', () => {
    const inventory: Inventory = { slots: [APPLE, PLATE, undefined, undefined], selected: 0 };
    const game = startGame({ room: 'bedroom', from: 'hall', inventory });

    tapSlot(game, 2);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null] });
    expect(game.pictures('room-apple')).toHaveLength(0);

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 1 });
    expect(game.pictures('room-plate')).toHaveLength(1);

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null] });
    expect(game.pictures('room-plate')).toHaveLength(0);

    const startX = game.body().x;
    const groundY = game.body().y;
    game.holdKey('ArrowRight', 240);
    expect(game.body().x).toBeGreaterThan(startX);
    game.key('ArrowUp');
    game.run(120);
    expect(game.body().y).toBeLessThan(groundY);
    game.key('ArrowUp', 'keyup');
    expect(game.pictures('room-apple')).toHaveLength(0);
    expect(game.pictures('room-plate')).toHaveLength(0);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null] });
  });

  it('preserves gesture-produced free hands and partial water across both settings screens, room travel and device save reload', () => {
    const bottle = waterBottle(6);
    const inventory: Inventory = { slots: [APPLE, bottle, PLATE, MUG], selected: 1 };
    const game = startGame({ room: 'kitchen', from: 'hall', inventory });

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    expect(game.pictures('room-water-bottle')).toHaveLength(0);

    visitBothSettings(game);
    expect(game.room()).toBe('kitchen');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    expect(game.pictures('room-water-bottle')).toHaveLength(0);

    game.use('leftDoor');
    game.until(() => game.room() === 'hall');
    expect(game.transitions.at(-1)?.data).toMatchObject({
      room: 'hall',
      carried: undefined,
      inventory: { slots: [APPLE, bottle, PLATE, MUG] },
    });
    expect(game.transitions.at(-1)?.data?.inventory?.selected).toBeUndefined();

    const saved = game.checkpoint();
    expect(saved).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    const reloaded = loadInventory();
    expect(reloaded).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    expect(reloaded.selected).toBeUndefined();

    const fresh = startGame({ room: 'bedroom', inventory: reloaded });
    expect(fresh.words()).toContain(`${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.empty}`);
    expect(fresh.pictures('room-water-bottle')).toHaveLength(0);
    expect(fresh.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
  });

  it('retains live free hands and belongings across settings and travel when storage writes fail and avoids duplicating put-away sources', () => {
    const bottle = waterBottle(4);
    const inventory: Inventory = { slots: [APPLE, bottle, PLATE, MUG], selected: 0 };
    const game = startGame({ room: 'kitchen', from: 'hall', inventory });

    game.refuseSaves();
    tapSlot(game, 0);
    expect(game.refusedWrites()).toBeGreaterThan(0);
    expect(game.pictures('room-apple')).toHaveLength(0);
    expect(game.words()).toContain(`${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.empty}`);

    visitBothSettings(game);
    game.use('leftDoor');
    game.until(() => game.room() === 'hall');
    expect(game.transitions.at(-1)?.data).toMatchObject({
      room: 'hall',
      carried: undefined,
      inventory: { slots: [APPLE, bottle, PLATE, MUG] },
    });
    expect(game.transitions.at(-1)?.data?.inventory?.selected).toBeUndefined();

    const sourceGame = startGame({
      room: 'kitchen',
      from: 'hall',
      inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 },
    });
    tapSlot(sourceGame, 0);
    expect(sourceGame.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null] });
    sourceGame.use('fridge');
    sourceGame.use('apple');
    expect(sourceGame.checkpoint()).toEqual({ slots: [null, PLATE, null, null] });
  });

  it('refuses free-hands tap with inventoryBusy during unfinished drying and brushing and allows freeing hands once finished', () => {
    const cases = [
      { entry: TOWEL, kind: 'dry', action: TEXTS.en.inventory.dry, remainingMs: 1600 },
      { entry: TOOTHBRUSH, kind: 'brush', action: TEXTS.en.inventory.brush, remainingMs: 2600 },
    ] as const;

    for (const { entry, kind, action, remainingMs } of cases) {
      notices.length = 0;
      const game = startGame({
        room: 'toilet',
        from: 'bedroom',
        inventory: { slots: [entry, PLATE, MUG, waterBottle(6)], selected: 0 },
      });
      game.text(action);
      game.run(400);

      tapSlot(game, 0);
      expect(notices).toContain('inventoryBusy');
      expect(game.checkpoint()).toEqual({
        slots: [entry, PLATE, MUG, waterBottle(6)],
        selected: 0,
        using: { slot: 0, elapsedMs: 400, kind },
      });

      game.run(remainingMs);
      expect(game.checkpoint()).toEqual({
        slots: [entry, PLATE, MUG, waterBottle(6)],
        selected: 0,
      });

      tapSlot(game, 0);
      expect(game.checkpoint()).toEqual({
        slots: [entry, PLATE, MUG, waterBottle(6)],
      });
    }
  });

  it('refuses free-hands tap with inventoryBusy during unfinished food eating including across settings pause without losing progress', () => {
    const bottle = waterBottle(6);
    const game = startGame({
      room: 'kitchen',
      from: 'hall',
      inventory: { slots: [APPLE, PLATE, MUG, bottle], selected: 0 },
    });

    game.text(TEXTS.en.inventory.eat);
    game.run(400);
    tapSlot(game, 0);
    expect(notices).toContain('inventoryBusy');
    expect(game.checkpoint()).toEqual({
      slots: [APPLE, PLATE, MUG, bottle],
      selected: 0,
      using: { slot: 0, elapsedMs: 400 },
    });

    notices.length = 0;
    game.button('gameSettings');
    game.run(2_000);
    game.text('Back');
    tapSlot(game, 0);
    expect(notices).toContain('inventoryBusy');
    expect(game.checkpoint()).toEqual({
      slots: [APPLE, PLATE, MUG, bottle],
      selected: 0,
      using: { slot: 0, elapsedMs: 400 },
    });

    game.run(1_100);
    expect(game.checkpoint()).toEqual({
      slots: [null, PLATE, MUG, bottle],
      selected: 0,
    });

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [null, PLATE, MUG, bottle], selected: 1 });
    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [null, PLATE, MUG, bottle] });
  });
});
});

describe('inventory-hint', () => {
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 8 } as const;
const LANGUAGES: readonly Language[] = ['ka', 'ru', 'uk', 'en'];

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function extraInventoryTexts(game: ReturnType<typeof startGame>, excluded: readonly string[]): readonly Node[] {
  return game.shown(TRAINING_SCENE_KEY).filter((node) =>
    node.kind === 'text' && node.depth === 1 && node.text.trim().length > 0 && !excluded.includes(node.text),
  );
}

function topmostInteractiveAt(game: ReturnType<typeof startGame>, x: number, y: number): Node | undefined {
  return game.shown(TRAINING_SCENE_KEY).filter((node) => node.interactive && (node.kind === 'circle'
    ? Math.hypot(x - node.x, y - node.y) <= node.displayWidth / 2
    : x >= node.x - node.originX * node.displayWidth && x <= node.x + (1 - node.originX) * node.displayWidth
      && y >= node.y - node.originY * node.displayHeight && y <= node.y + (1 - node.originY) * node.displayHeight)).at(-1);
}

describe('localized free-hands hint and control separation', () => {
  it('shows a distinct localized non-interactive free-hands hint in all four languages when an occupied slot is selected and hides it when hands are free', () => {
    const hints = new Map<Language, string>();

    for (const language of LANGUAGES) {
      const inventory: Inventory = { slots: [PLATE, APPLE, MUG, BOTTLE], selected: 0 };
      const game = startGame({ room: 'bedroom', from: 'hall', inventory }, { language });
      const invTexts = TEXTS[language].inventory;
      const selectedCaption = `${invTexts.title} · ${invTexts.items.plate}`;
      const emptyCaption = `${invTexts.title} · ${invTexts.empty}`;

      expect(game.words(), `${language}: selected item caption remains intact`).toContain(selectedCaption);
      const visibleHints = extraInventoryTexts(game, [selectedCaption]);
      expect(visibleHints, `${language}: a visible free-hands hint must appear when an occupied slot is selected`).toHaveLength(1);
      const hint = visibleHints[0];
      assert(hint !== undefined);
      expect(hint.interactive, `${language}: hint must be non-interactive`).toBe(false);
      expect(hint.text.trim().length, `${language}: hint must be non-empty`).toBeGreaterThan(0);
      hints.set(language, hint.text.trim());

      const slot0 = displayedSlots(game)[0];
      assert(slot0 !== undefined);
      game.tap({ x: slot0.x, y: slot0.y });
      game.run(20);

      expect(game.words(), `${language}: empty caption shows after freeing hands`).toContain(emptyCaption);
      expect(extraInventoryTexts(game, [emptyCaption]), `${language}: hint hides when hands are free`).toHaveLength(0);
    }

    expect(new Set(hints.values()).size, 'all four languages must provide distinct localized hints').toBe(4);
  });

  it('hides the hint when slots are hidden and keeps hint, slots, contextual actions and movement controls non-overlapping and tappable across viewports', () => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 820, height: 1180 },
      { width: 1180, height: 820 },
      { width: 1920, height: 1080 },
    ] as const;

    const inventory: Inventory = { slots: [APPLE, PLATE, MUG, BOTTLE], selected: 0 };
    const game = startGame({ room: 'bedroom', from: 'hall', inventory });
    const selectedCaption = `${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.items.apple}`;
    let hintText = '';

    for (const size of viewports) {
      game.resize(size);
      game.run(20);
      closeInventoryCard(game);
      const eatLabel = game.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text === TEXTS.en.inventory.eat);
      assert(eatLabel !== undefined);
      const eatHit = game.shown(TRAINING_SCENE_KEY).find((node) =>
        node.kind === 'rectangle' && node.interactive && node.x === eatLabel.x && node.y === eatLabel.y,
      );
      assert(eatHit !== undefined);
      expect(topmostInteractiveAt(game, eatHit.x, eatHit.y), `${size.width}x${size.height}: Eat remains independently tappable`).toBe(eatHit);
      const eatRect = nodeRect(eatHit);

      openInventoryCard(game);
      const visibleHints = game.shown(TRAINING_SCENE_KEY).filter((node) => node.kind === 'text' && node.text.replace(/\s+/g, ' ').trim() === TEXTS.en.inventory.freeHandsHint);
      expect(visibleHints, `${size.width}x${size.height}: hint must be visible when apple is selected`).toHaveLength(1);
      const hint = visibleHints[0];
      assert(hint !== undefined);
      hintText = hint.text;
      expect(hint.interactive, `${size.width}x${size.height}: hint must not intercept pointers`).toBe(false);

      const hintRect = nodeRect(hint);
      expect(hint.x, `${size.width}x${size.height}: hint x inside viewport`).toBeGreaterThanOrEqual(0);
      expect(hint.x, `${size.width}x${size.height}: hint x inside viewport`).toBeLessThanOrEqual(size.width);
      expect(hintRect.top, `${size.width}x${size.height}: hint top inside viewport`).toBeGreaterThanOrEqual(0);
      expect(hintRect.bottom, `${size.width}x${size.height}: hint bottom inside viewport`).toBeLessThanOrEqual(size.height);

      const slots = displayedSlots(game);
      for (const [index, slot] of slots.entries()) {
        expect(boxesOverlap(hintRect, nodeRect(slot)), `${size.width}x${size.height}: hint must not cover slot ${index}`).toBe(false);
        expect(topmostInteractiveAt(game, slot.x, slot.y), `${size.width}x${size.height}: slot ${index} stays independently tappable`).toBe(slot);
      }

      expect(boxesOverlap(hintRect, eatRect), `${size.width}x${size.height}: hint must not cover Eat action`).toBe(false);

      for (const control of ['left', 'right', 'up'] as const) {
        const point = buttonLayout(size.width, size.height)[control];
        const button = game.shown(TRAINING_SCENE_KEY).find((node) =>
          node.kind === 'circle' && node.interactive && Math.abs(node.x - point.x) < 0.5 && Math.abs(node.y - point.y) < 0.5,
        );
        assert(button !== undefined);
        expect(boxesOverlap(hintRect, nodeRect(button)), `${size.width}x${size.height}: hint must not cover ${control} button`).toBe(false);
      }

      game.tap({ x: hintRect.centerX, y: hintRect.centerY });
      game.run(20);
      expect(game.checkpoint(), `${size.width}x${size.height}: tapping hint does not change selection or start eating`).toEqual({
        slots: [APPLE, PLATE, MUG, BOTTLE],
        selected: 0,
      });
    }

    const cafe = startGame(
      { room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true, inventory },
      { size: { width: 390, height: 844 } },
    );
    openInventoryCard(cafe);
    expect(cafe.words(), 'hint shows in school cafe when slots are visible and item is selected').toContain(hintText);
    closeInventoryCard(cafe);
    walkToX(cafe, independentTargetRect(390, 844, 'counter').centerX);
    cafe.text(TEXTS.en.school.takeSnack);
    cafe.run(20);
    expect(cafe.words(), 'hint hides when school snack menu hides the inventory slots').not.toContain(hintText);
    expect(inventoryButton(cafe), 'the school snack menu hides the inventory button').toBeUndefined();
  });
});
});

describe('school-labels', () => {
const notices: Notice[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });

beforeEach(() => { notices.length = 0; });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function expectUpperEdgeCaption(
  caption: Rect,
  target: Rect,
  allTargets: readonly Rect[],
  size: { readonly width: number; readonly height: number },
  label: string,
): void {
  expect(caption.height, `${label} at ${size.width}x${size.height}: minimum tap height`).toBeGreaterThanOrEqual(44);
  expect(caption.left, `${label} at ${size.width}x${size.height}: 8px left inset`).toBeGreaterThanOrEqual(8 - 0.5);
  expect(caption.right, `${label} at ${size.width}x${size.height}: 8px right inset`).toBeLessThanOrEqual(size.width - 8 + 0.5);
  expect(caption.top, `${label} at ${size.width}x${size.height}: inside top edge`).toBeGreaterThanOrEqual(0);
  expect(caption.bottom, `${label} at ${size.width}x${size.height}: inside bottom edge`).toBeLessThanOrEqual(size.height);
  expect(caption.bottom, `${label} at ${size.width}x${size.height}: caption bottom stays at or above target midpoint`).toBeLessThanOrEqual(target.centerY + 0.5);
  const ownDistance = Math.abs(caption.centerX - target.centerX);
  for (const other of allTargets) {
    if (other === target) continue;
    expect(ownDistance, `${label} at ${size.width}x${size.height}: horizontally closer to its own target`).toBeLessThan(Math.abs(caption.centerX - other.centerX));
  }
}

function expectSeparated(boxes: readonly { readonly name: string; readonly rect: Rect }[], context: string): void {
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const first = boxes[i];
      const second = boxes[j];
      if (first === undefined || second === undefined) continue;
      expect(boxGap(first.rect, second.rect), `${context}: ${first.name} and ${second.name} keep 8px gap`).toBeGreaterThanOrEqual(8 - 0.5);
    }
  }
}

describe('school target labels and interaction routing', () => {
  it('places hall and return door captions at the upper edge of their own doors and keeps them fixed while the character walks', () => {
    const viewports = [{ width: 1180, height: 820 }, { width: 820, height: 1180 }, { width: 1920, height: 1080 }] as const;
    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true });
    for (const size of viewports) {
      hall.resize(size);
      hall.run(20);
      const doors = renderedHallDoors(hall);
      const allDoors = [doors.classroomA, doors.classroomB, doors.cafe];
      const entries = [
        { name: 'classroomA', text: TEXTS.en.school.areas.classroomA, door: doors.classroomA },
        { name: 'classroomB', text: TEXTS.en.school.areas.classroomB, door: doors.classroomB },
        { name: 'cafe', text: TEXTS.en.school.areas.cafe, door: doors.cafe },
      ] as const;
      const rects = entries.map(({ name, text, door }) => {
        const target = captionTarget(hall, text);
        expectUpperEdgeCaption(target.hitRect, door, allDoors, size, `hall ${name}`);
        return { name, rect: target.hitRect };
      });
      expectSeparated(rects, `hall ${size.width}x${size.height}`);
    }

    hall.resize({ width: 1180, height: 820 });
    hall.run(20);
    const beforeWalk = (['classroomA', 'classroomB', 'cafe'] as const).map((id) => {
      const target = captionTarget(hall, TEXTS.en.school.areas[id]);
      return { id, x: target.hit.x, y: target.hit.y };
    });
    const startActorX = hall.body().x;
    hall.holdKey('ArrowRight', 500);
    hall.holdKey('ArrowLeft', 200);
    expect(hall.body().x).not.toBe(startActorX);
    const afterWalk = (['classroomA', 'classroomB', 'cafe'] as const).map((id) => {
      const target = captionTarget(hall, TEXTS.en.school.areas[id]);
      return { id, x: target.hit.x, y: target.hit.y };
    });
    expect(afterWalk).toEqual(beforeWalk);

    const classroom = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true });
    for (const size of viewports) {
      classroom.resize(size);
      classroom.run(20);
      const door = renderedReturnDoor(classroom);
      const teacher = renderedTeacher(classroom);
      const target = captionTarget(classroom, TEXTS.en.school.areas.hall);
      expectUpperEdgeCaption(target.hitRect, door, [door, teacher], size, 'classroomA hall door');
    }
  });

  it('keeps door captions at their doors upper edge through phone portrait and short landscape rotations including behind settings', () => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 568, height: 320 },
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ] as const;

    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true });
    for (const size of viewports) {
      hall.resize(size);
      hall.run(20);
      const doors = renderedHallDoors(hall);
      const allDoors = [doors.classroomA, doors.classroomB, doors.cafe];
      const rects = (['classroomA', 'classroomB', 'cafe'] as const).map((id) => {
        const target = captionTarget(hall, TEXTS.en.school.areas[id]);
        expectUpperEdgeCaption(target.hitRect, doors[id], allDoors, size, `hall ${id}`);
        return { name: id, rect: target.hitRect };
      });
      expectSeparated(rects, `hall ${size.width}x${size.height}`);
    }

    hall.resize({ width: 390, height: 844 });
    hall.run(20);
    hall.button('gameSettings');
    hall.resize({ width: 844, height: 390 });
    hall.text('Back');
    hall.run(20);
    const rotatedDoors = renderedHallDoors(hall);
    for (const id of ['classroomA', 'classroomB', 'cafe'] as const) {
      const target = captionTarget(hall, TEXTS.en.school.areas[id]);
      expectUpperEdgeCaption(target.hitRect, rotatedDoors[id], [rotatedDoors.classroomA, rotatedDoors.classroomB, rotatedDoors.cafe], { width: 844, height: 390 }, `hall rotated behind settings ${id}`);
    }

    const classroom = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true });
    for (const size of viewports) {
      classroom.resize(size);
      classroom.run(20);
      const door = renderedReturnDoor(classroom);
      const teacher = renderedTeacher(classroom);
      const target = captionTarget(classroom, TEXTS.en.school.areas.hall);
      expectUpperEdgeCaption(target.hitRect, door, [door, teacher], size, 'classroomA return door');
    }
  });

  it('attaches teacher, snack counter, seat and sink captions to their own targets upper half on desktop and tablet', () => {
    const viewports = [{ width: 1180, height: 820 }, { width: 820, height: 1180 }, { width: 1920, height: 1080 }] as const;

    const classroom = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true });
    for (const size of viewports) {
      classroom.resize(size);
      classroom.run(20);
      const door = renderedReturnDoor(classroom);
      const teacher = renderedTeacher(classroom);
      const caption = captionTarget(classroom, TEXTS.en.school.teacher);
      expectUpperEdgeCaption(caption.hitRect, teacher, [door, teacher], size, 'teacher');
    }

    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true });
    for (const size of viewports) {
      cafe.resize(size);
      cafe.run(20);
      const hallDoor = renderedReturnDoor(cafe);
      const counter = independentTargetRect(size.width, size.height, 'counter');
      const seat = independentTargetRect(size.width, size.height, 'seat');
      const sink = independentTargetRect(size.width, size.height, 'sink');
      const all = [hallDoor, counter, seat, sink];
      const entries = [
        { name: 'hall', text: TEXTS.en.school.areas.hall, target: hallDoor },
        { name: 'counter', text: TEXTS.en.school.takeSnack, target: counter },
        { name: 'seat', text: TEXTS.en.school.sit, target: seat },
        { name: 'sink', text: TEXTS.en.school.washHands, target: sink },
      ] as const;
      const rects = entries.map(({ name, text, target }) => {
        const caption = captionTarget(cafe, text);
        expectUpperEdgeCaption(caption.hitRect, target, all, size, `cafe ${name}`);
        return { name, rect: caption.hitRect };
      });
      expectSeparated(rects, `cafe ${size.width}x${size.height}`);
    }
  });

  it('keeps teacher and cafe captions attached to their own targets across phone rotations and seated Get up state', () => {
    const viewports = [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
      { width: 320, height: 568 },
      { width: 568, height: 320 },
    ] as const;

    const classroom = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true });
    for (const size of viewports) {
      classroom.resize(size);
      classroom.run(20);
      const door = renderedReturnDoor(classroom);
      const teacher = renderedTeacher(classroom);
      const caption = captionTarget(classroom, TEXTS.en.school.teacher);
      expectUpperEdgeCaption(caption.hitRect, teacher, [door, teacher], size, 'teacher rotated');
    }

    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true }, { size: { width: 390, height: 844 } });
    walkToX(cafe, independentTargetRect(390, 844, 'seat').centerX);
    cafe.text(TEXTS.en.school.sit);
    cafe.run(20);
    expect(cafe.words()).toContain(TEXTS.en.school.getUp);

    for (const size of viewports) {
      cafe.resize(size);
      cafe.run(20);
      const hallDoor = renderedReturnDoor(cafe);
      const counter = independentTargetRect(size.width, size.height, 'counter');
      const seat = independentTargetRect(size.width, size.height, 'seat');
      const sink = independentTargetRect(size.width, size.height, 'sink');
      const all = [hallDoor, counter, seat, sink];
      const entries = [
        { name: 'hall', text: TEXTS.en.school.areas.hall, target: hallDoor },
        { name: 'counter', text: TEXTS.en.school.takeSnack, target: counter },
        { name: 'seat', text: TEXTS.en.school.getUp, target: seat },
        { name: 'sink', text: TEXTS.en.school.washHands, target: sink },
      ] as const;
      const rects = entries.map(({ name, text, target }) => {
        const caption = captionTarget(cafe, text);
        expectUpperEdgeCaption(caption.hitRect, target, all, size, `cafe rotated ${name}`);
        return { name, rect: caption.hitRect };
      });
      expectSeparated(rects, `cafe rotated ${size.width}x${size.height}`);
    }

    cafe.button('gameSettings');
    cafe.resize({ width: 844, height: 390 });
    cafe.text('Back');
    cafe.run(20);
    const rotatedSeat = independentTargetRect(844, 390, 'seat');
    const rotatedGetUp = captionTarget(cafe, TEXTS.en.school.getUp);
    expectUpperEdgeCaption(
      rotatedGetUp.hitRect,
      rotatedSeat,
      [renderedReturnDoor(cafe), independentTargetRect(844, 390, 'counter'), rotatedSeat, independentTargetRect(844, 390, 'sink')],
      { width: 844, height: 390 },
      'cafe seat after hidden rotation',
    );
  });

  it('activates only the named target when tapping a moved upper-edge caption and preserves nearby hand and Space actions', () => {
    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true }, { size: { width: 568, height: 320 } });
    const hallDoors = renderedHallDoors(hall);
    walkToX(hall, hallDoors.classroomA.centerX);
    const doorA = captionTarget(hall, TEXTS.en.school.areas.classroomA);
    expect(doorA.hitRect.bottom).toBeLessThanOrEqual(hallDoors.classroomA.centerY + 0.5);
    hall.tap({ x: doorA.hitRect.left + 8, y: doorA.hitRect.top + 8 });
    hall.run(600);
    expect(hall.transitions.at(-1)?.data).toMatchObject({ room: 'school98', schoolArea: 'classroomA' });

    const returnDoor = renderedReturnDoor(hall);
    walkToX(hall, returnDoor.centerX);
    const hallCaption = captionTarget(hall, TEXTS.en.school.areas.hall);
    expect(hallCaption.hitRect.bottom).toBeLessThanOrEqual(returnDoor.centerY + 0.5);
    hall.tap({ x: hallCaption.hitRect.centerX, y: hallCaption.hitRect.centerY });
    hall.run(600);
    expect(hall.transitions.at(-1)?.data).toMatchObject({ room: 'school98', schoolArea: 'hall' });

    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true }, { size: { width: 568, height: 320 } });
    const seatBox = independentTargetRect(568, 320, 'seat');
    walkToX(cafe, seatBox.centerX);
    const sitCaption = captionTarget(cafe, TEXTS.en.school.sit);
    expect(sitCaption.hitRect.bottom).toBeLessThanOrEqual(seatBox.centerY + 0.5);
    cafe.tap({ x: sitCaption.hitRect.right - 8, y: sitCaption.hitRect.top + 8 });
    cafe.run(20);
    expect(cafe.words()).toContain(TEXTS.en.school.getUp);
    expect(cafe.words()).not.toContain(TEXTS.en.inventory.items.apple);
    cafe.key('Space');
    cafe.key('Space', 'keyup');
    cafe.run(20);
    expect(cafe.words()).toContain(TEXTS.en.school.sit);

    const counterBox = independentTargetRect(568, 320, 'counter');
    walkToX(cafe, counterBox.centerX);
    const snackCaption = captionTarget(cafe, TEXTS.en.school.takeSnack);
    expect(snackCaption.hitRect.bottom).toBeLessThanOrEqual(counterBox.centerY + 0.5);
    cafe.tap({ x: snackCaption.hitRect.left + 8, y: snackCaption.hitRect.bottom - 8 });
    cafe.run(20);
    expect(cafe.words()).toContain(TEXTS.en.inventory.items.apple);
    expect(cafe.words()).toContain(TEXTS.en.inventory.items.milk);
  });

  it('refuses distant and hidden-scene taps on moved upper-edge captions with comeCloser and ignores rapid duplicate door taps', () => {
    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true }, { size: { width: 568, height: 320 } });
    const doors = renderedHallDoors(hall);
    walkToX(hall, doors.classroomA.centerX);
    const cafeCaption = captionTarget(hall, TEXTS.en.school.areas.cafe);
    expect(cafeCaption.hitRect.bottom).toBeLessThanOrEqual(doors.cafe.centerY + 0.5);
    hall.tap({ x: cafeCaption.hitRect.centerX, y: cafeCaption.hitRect.centerY });
    hall.run(20);
    expect(notices).toContain('comeCloser');
    expect(hall.transitions).toHaveLength(0);

    notices.length = 0;
    walkToX(hall, doors.cafe.centerX);
    hall.button('gameSettings');
    hall.tap({ x: cafeCaption.hitRect.centerX, y: cafeCaption.hitRect.centerY });
    hall.run(20);
    expect(hall.transitions).toHaveLength(0);
    hall.text('Back');
    hall.run(20);

    const movedCafeCaption = captionTarget(hall, TEXTS.en.school.areas.cafe);
    hall.tap({ x: movedCafeCaption.hitRect.centerX, y: movedCafeCaption.hitRect.centerY });
    hall.tap({ x: movedCafeCaption.hitRect.centerX, y: movedCafeCaption.hitRect.centerY });
    hall.run(600);
    expect(hall.transitions).toHaveLength(1);
    expect(hall.transitions[0]?.data).toMatchObject({ room: 'school98', schoolArea: 'cafe' });

    notices.length = 0;
    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true }, { size: { width: 320, height: 568 } });
    walkToX(cafe, renderedReturnDoor(cafe).centerX);
    const sinkBox = independentTargetRect(320, 568, 'sink');
    const sinkCaption = captionTarget(cafe, TEXTS.en.school.washHands);
    expect(sinkCaption.hitRect.bottom).toBeLessThanOrEqual(sinkBox.centerY + 0.5);
    cafe.tap({ x: sinkCaption.hitRect.centerX, y: sinkCaption.hitRect.centerY });
    cafe.run(20);
    expect(notices).toContain('comeCloser');
  });
});
});

describe('layout-clearance', () => {
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 8 } as const;
const PHONE = { item: 'phone', sourceId: 'bedroom.bedsideTable.phone' } as const;
const LANGUAGES: readonly Language[] = ['ka', 'ru', 'uk', 'en'];
const notices: Notice[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });

beforeEach(() => { notices.length = 0; });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const wrapWidths = new WeakMap<object, number>();

function startObservedGame(
  data: Parameters<typeof startGame>[0],
  options?: Parameters<typeof startGame>[1],
): CombinedGame {
  const create = TrainingScene.prototype.create;
  const spy = vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, createData) {
    const addText = this.add.text.bind(this.add);
    this.add.text = (...args: Parameters<typeof addText>) => {
      const node = addText(...args);
      const originalWrap = node.setWordWrapWidth.bind(node);
      Object.assign(node, {
        setWordWrapWidth: (width: number, useAdvancedWrap?: boolean) => {
          const handlers: unknown = Reflect.get(node, 'handlers');
          if (typeof handlers === 'object' && handlers !== null) wrapWidths.set(handlers, width);
          return originalWrap(width, useAdvancedWrap);
        },
      });
      return node;
    };
    create.call(this, createData);
  });
  try {
    return startGame(data, options);
  } finally {
    spy.mockRestore();
  }
}

function wrappedTextRect(node: Node): Rect {
  const wrapWidth = wrapWidths.get(node.handlers);
  if (wrapWidth === undefined || wrapWidth <= 0) return nodeRect(node);
  const rawLines = node.text.split('\n');
  let totalLines = 0;
  let maxLineWidth = 0;
  for (const line of rawLines) {
    const lineWidth = line.length * node.fontSize * 0.6;
    const wrapped = Math.max(1, Math.ceil(lineWidth / wrapWidth));
    totalLines += wrapped;
    maxLineWidth = Math.max(maxLineWidth, Math.min(lineWidth, wrapWidth));
  }
  const width = maxLineWidth + 12;
  const height = totalLines * node.fontSize * 1.2 + 8;
  const left = node.x - node.originX * width;
  const top = node.y - node.originY * height;
  return { left, top, right: left + width, bottom: top + height, width, height, centerX: left + width / 2, centerY: top + height / 2 };
}

function overlaps(a: Rect, b: Rect): boolean {
  return boxGap(a, b) < 0;
}

function hintNode(game: CombinedGame, language: Language): Node {
  const node = game.shown(TRAINING_SCENE_KEY).find((candidate) =>
    candidate.kind === 'text' && candidate.text.replace(/\s+/g, ' ').trim() === TEXTS[language].inventory.freeHandsHint,
  );
  expect(node, `${language}: free-hands hint must be visible`).toBeDefined();
  assert(node !== undefined);
  return node;
}

function captionNode(game: CombinedGame, text: string): Node {
  const node = game.shown(TRAINING_SCENE_KEY).find((candidate) => candidate.kind === 'text' && candidate.text === text);
  expect(node, `caption "${text}" must be visible`).toBeDefined();
  assert(node !== undefined);
  return node;
}

function actionHitNode(game: CombinedGame, labelText: string): Node {
  const label = captionNode(game, labelText);
  const hit = game.shown(TRAINING_SCENE_KEY).filter((candidate) =>
    candidate.kind === 'rectangle' && candidate.interactive && Math.abs(candidate.x - label.x) <= 1 && Math.abs(candidate.y - label.y) <= 1,
  ).at(-1);
  expect(hit, `interactive action hit for "${labelText}" must exist`).toBeDefined();
  assert(hit !== undefined);
  return hit;
}

function schoolHandHitAt(game: CombinedGame, targetCenterX: number): Node {
  const hand = game.shown(TRAINING_SCENE_KEY).find((candidate) =>
    candidate.kind === 'rectangle'
    && candidate.interactive
    && candidate.depth === 2
    && Math.abs(candidate.displayWidth - 44) < 0.5
    && Math.abs(candidate.displayHeight - 44) < 0.5
    && Math.abs(candidate.x - targetCenterX) < 0.5,
  );
  expect(hand, `nearby school handHit at x=${targetCenterX} must be visible and interactive`).toBeDefined();
  assert(hand !== undefined);
  return hand;
}

function completeLessonZeroForReview(game: CombinedGame): void {
  game.clock().run(380 * 3_000);
  game.run(20);
  walkToX(game, renderedTeacher(game).centerX);
  game.text(TEXTS.en.school.teacher);
  game.run(20);
  game.text(TEXTS.en.bjj.moves.frame);
  game.run(20);
  game.text(TEXTS.en.school.continue);
  game.run(20);
  for (const move of ['Frame', 'Hip escape', 'Technical stand-up']) {
    game.until(() => {
      const label = game.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text === 'Frame');
      return label !== undefined && game.shown(TRAINING_SCENE_KEY).some((node) =>
        node.kind === 'rectangle' && node.interactive && node.x === label.x && Math.abs(node.y - label.y) < node.displayHeight / 2,
      );
    });
    game.text(move);
  }
  game.until(() => game.words().some((words) => /1\s*\/\s*5/.test(words)));
  walkToX(game, renderedTeacher(game).centerX);
  game.run(20);
}

describe('school and free-hands hint layout clearance regressions', () => {
  it('keeps free-hands hint left and right edges inside 320x568 and phone viewports across all four game languages', () => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 568, height: 320 },
      { width: 844, height: 390 },
    ] as const;

    for (const language of LANGUAGES) {
      const inventory: Inventory = { slots: [APPLE, PLATE, MUG, BOTTLE], selected: 0 };
      const game = startGame({ room: 'bedroom', from: 'hall', inventory }, { language });
      for (const size of viewports) {
        game.resize(size);
        game.run(20);
        openInventoryCard(game);
        const hint = hintNode(game, language);
        const rect = nodeRect(hint);
        expect(rect.left, `${language} at ${size.width}x${size.height}: hint left edge inside viewport`).toBeGreaterThanOrEqual(0);
        expect(rect.right, `${language} at ${size.width}x${size.height}: hint right edge inside viewport`).toBeLessThanOrEqual(size.width);
        expect(rect.top, `${language} at ${size.width}x${size.height}: hint top edge inside viewport`).toBeGreaterThanOrEqual(0);
        expect(rect.bottom, `${language} at ${size.width}x${size.height}: hint bottom edge inside viewport`).toBeLessThanOrEqual(size.height);
      }
    }
  });

  it('keeps free-hands hint, caption, slots, timetable, review and cafe seat separate across portrait and landscape phones in bedroom and school98', () => {
    const inventory: Inventory = { slots: [APPLE, PLATE, MUG, BOTTLE], selected: 0 };
    const selectedCaption = `${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.items.apple}`;

    const bedroom = startGame({ room: 'bedroom', from: 'hall', inventory });
    for (const size of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 568, height: 320 },
      { width: 640, height: 360 },
      { width: 844, height: 390 },
    ]) {
      bedroom.resize(size);
      bedroom.run(20);
      closeInventoryCard(bedroom);
      const eatRect = nodeRect(actionHitNode(bedroom, TEXTS.en.inventory.eat));
      openInventoryCard(bedroom);
      const hintRect = nodeRect(hintNode(bedroom, 'en'));
      const captionRect = nodeRect(captionNode(bedroom, selectedCaption));
      expect(overlaps(hintRect, captionRect), `bedroom ${size.width}x${size.height}: hint clears inventory caption`).toBe(false);
      expect(overlaps(hintRect, eatRect), `bedroom ${size.width}x${size.height}: hint clears Eat`).toBe(false);
      for (const slot of displayedSlots(bedroom)) {
        expect(overlaps(hintRect, nodeRect(slot)), `bedroom ${size.width}x${size.height}: hint clears inventory slot`).toBe(false);
      }
    }

    const hall = startObservedGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true, inventory });
    for (const size of [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 390, height: 844 }]) {
      hall.resize(size);
      hall.run(20);
      closeInventoryCard(hall);
      const eatRect = nodeRect(actionHitNode(hall, TEXTS.en.inventory.eat));
      openInventoryCard(hall);
      const hintRect = nodeRect(hintNode(hall, 'en'));
      const captionRect = nodeRect(captionNode(hall, selectedCaption));
      const board = hall.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text.startsWith(TEXTS.en.school.timetable));
      assert(board !== undefined);
      const boardRect = wrappedTextRect(board);
      expect(overlaps(hintRect, captionRect), `school hall ${size.width}x${size.height}: hint clears caption`).toBe(false);
      expect(overlaps(hintRect, boardRect), `school hall ${size.width}x${size.height}: hint clears timetable board`).toBe(false);
      expect(overlaps(eatRect, boardRect), `school hall ${size.width}x${size.height}: Eat clears timetable board`).toBe(false);
      for (const areaId of ['classroomA', 'classroomB', 'cafe'] as const) {
        const doorRect = captionTarget(hall, TEXTS.en.school.areas[areaId]).hitRect;
        expect(boxGap(eatRect, doorRect), `school hall ${size.width}x${size.height}: Eat keeps 8px gap from ${areaId}`).toBeGreaterThanOrEqual(8 - 0.5);
      }
    }

    const classroom = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true, inventory });
    completeLessonZeroForReview(classroom);
    for (const size of [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 390, height: 844 }]) {
      classroom.resize(size);
      classroom.run(20);
      closeInventoryCard(classroom);
      walkToX(classroom, renderedTeacher(classroom).centerX);
      const reviewRect = captionTarget(classroom, TEXTS.en.school.review).hitRect;
      const eatRect = nodeRect(actionHitNode(classroom, TEXTS.en.inventory.eat));
      openInventoryCard(classroom);
      const hintRect = nodeRect(hintNode(classroom, 'en'));
      expect(overlaps(hintRect, reviewRect), `classroom portrait ${size.width}x${size.height}: hint clears review button`).toBe(false);
      expect(boxGap(eatRect, reviewRect), `classroom portrait ${size.width}x${size.height}: Eat keeps 8px gap from review`).toBeGreaterThanOrEqual(8 - 0.5);
    }

    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true, inventory });
    for (const size of [{ width: 568, height: 320 }, { width: 640, height: 360 }, { width: 844, height: 390 }]) {
      cafe.resize(size);
      cafe.run(20);
      closeInventoryCard(cafe);
      const seatRect = captionTarget(cafe, TEXTS.en.school.sit).hitRect;
      const button = inventoryButton(cafe);
      if (button !== undefined) expect(overlaps(seatRect, nodeRect(button)), `cafe ${size.width}x${size.height}: seat caption clears the inventory button`).toBe(false);
      openInventoryCard(cafe);
      const hintRect = nodeRect(hintNode(cafe, 'en'));
      const captionRect = nodeRect(captionNode(cafe, selectedCaption));
      expect(overlaps(hintRect, captionRect), `cafe ${size.width}x${size.height}: hint clears caption`).toBe(false);
      if (button === undefined) {
        expect(overlaps(seatRect, hintRect), `cafe ${size.width}x${size.height}: seat caption clears hint`).toBe(false);
        expect(overlaps(seatRect, captionRect), `cafe ${size.width}x${size.height}: seat caption clears inventory caption`).toBe(false);
        for (const slot of displayedSlots(cafe)) {
          expect(overlaps(seatRect, nodeRect(slot)), `cafe ${size.width}x${size.height}: seat caption clears inventory slots`).toBe(false);
        }
      }
    }
  });

  it('keeps cafe nearby handHit clear of inventory slot 3 on landscape phones and activates both slot 3 put-away and nearby hands', () => {
    const viewports = [
      { width: 480, height: 320 },
      { width: 568, height: 320 },
      { width: 640, height: 360 },
      { width: 844, height: 390 },
    ] as const;

    for (const size of viewports) {
      const inventory: Inventory = { slots: [APPLE, PLATE, MUG, BOTTLE], selected: 3 };
      const game = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true, inventory }, { size });
      const seatBox = independentTargetRect(size.width, size.height, 'seat');
      walkToX(game, seatBox.centerX);

      const hand = schoolHandHitAt(game, seatBox.centerX);
      const handRect = nodeRect(hand);
      const sitRect = captionTarget(game, TEXTS.en.school.sit).hitRect;
      expect(overlaps(handRect, sitRect), `${size.width}x${size.height}: seat handHit clears Sit caption`).toBe(false);
      const button = inventoryButton(game);
      if (button !== undefined) expect(overlaps(handRect, nodeRect(button)), `${size.width}x${size.height}: seat handHit clears the inventory button`).toBe(false);
      const slots = displayedSlots(game);
      if (button === undefined) {
        const hintRect = nodeRect(hintNode(game, 'en'));
        expect(overlaps(handRect, hintRect), `${size.width}x${size.height}: seat handHit clears hint`).toBe(false);
        for (const [index, slot] of slots.entries()) {
          expect(overlaps(handRect, nodeRect(slot)), `${size.width}x${size.height}: seat handHit clears slot ${index}`).toBe(false);
        }
      }

      const slot3 = slots[3];
      assert(slot3 !== undefined);
      game.tap({ x: slot3.x, y: slot3.y });
      expect(game.checkpoint(), `${size.width}x${size.height}: tapping slot 3 frees hands instead of sitting`).toEqual({
        slots: [APPLE, PLATE, MUG, BOTTLE],
      });
      expect(game.words(), `${size.width}x${size.height}: slot 3 tap must not trigger Sit`).toContain(TEXTS.en.school.sit);

      game.tap({ x: hand.x, y: hand.y });
      game.run(20);
      expect(game.words(), `${size.width}x${size.height}: tapping nearby seat handHit sits down`).toContain(TEXTS.en.school.getUp);

      const seatedSlot3 = displayedSlots(game)[3];
      assert(seatedSlot3 !== undefined);
      game.tap({ x: seatedSlot3.x, y: seatedSlot3.y });
      expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, MUG, BOTTLE], selected: 3 });
      const seatedHand = schoolHandHitAt(game, seatBox.centerX);
      if (button === undefined) expect(overlaps(nodeRect(seatedHand), nodeRect(seatedSlot3)), `${size.width}x${size.height}: seated handHit clears slot 3`).toBe(false);
      const seatedSlot3Again = displayedSlots(game)[3];
      assert(seatedSlot3Again !== undefined);
      game.tap({ x: seatedSlot3Again.x, y: seatedSlot3Again.y });
      expect(game.checkpoint(), `${size.width}x${size.height}: second tap on slot 3 while seated frees hands`).toEqual({
        slots: [APPLE, PLATE, MUG, BOTTLE],
      });
      expect(game.words(), `${size.width}x${size.height}: freeing hands while seated does not stand up`).toContain(TEXTS.en.school.getUp);

      game.tap({ x: seatedHand.x, y: seatedHand.y });
      game.run(20);
      expect(game.words(), `${size.width}x${size.height}: tapping seated handHit gets up`).toContain(TEXTS.en.school.sit);
    }

    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true }, { size: { width: 568, height: 320 } });
    const doors = renderedHallDoors(hall);
    walkToX(hall, doors.classroomA.centerX);
    const doorHand = schoolHandHitAt(hall, doors.classroomA.centerX);
    const doorCaption = captionTarget(hall, TEXTS.en.school.areas.classroomA).hitRect;
    expect(overlaps(nodeRect(doorHand), doorCaption), 'hall classroomA handHit clears its own caption').toBe(false);
    hall.tap({ x: doorHand.x, y: doorHand.y });
    hall.run(600);
    expect(hall.transitions.at(-1)?.data).toMatchObject({ room: 'school98', schoolArea: 'classroomA' });
  });

  it('keeps landscape school Eat, door captions, timetable board, status banner and review button separated', () => {
    const inventory: Inventory = { slots: [APPLE, PLATE, MUG, BOTTLE], selected: 0 };

    for (const size of [
      { width: 480, height: 320 },
      { width: 568, height: 320 },
      { width: 640, height: 360 },
      { width: 844, height: 390 },
    ]) {
      const hall = startObservedGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true, inventory }, { size });
      const eatRect = nodeRect(actionHitNode(hall, TEXTS.en.inventory.eat));
      const board = hall.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text.startsWith(TEXTS.en.school.timetable));
      const status = hall.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text.includes(TEXTS.en.school.nextAt));
      assert(board !== undefined && status !== undefined);
      const boardRect = wrappedTextRect(board);
      const statusRect = wrappedTextRect(status);
      expect(overlaps(boardRect, statusRect), `hall ${size.width}x${size.height}: board clears status`).toBe(false);
      for (const areaId of ['classroomA', 'classroomB', 'cafe'] as const) {
        const doorRect = captionTarget(hall, TEXTS.en.school.areas[areaId]).hitRect;
        expect(boxGap(eatRect, doorRect), `hall ${size.width}x${size.height}: Eat keeps 8px gap from ${areaId}`).toBeGreaterThanOrEqual(8 - 0.5);
        expect(overlaps(boardRect, doorRect), `hall ${size.width}x${size.height}: board clears ${areaId} caption`).toBe(false);
      }

      hall.tap({ x: eatRect.centerX, y: eatRect.bottom - 4 });
      expect(hall.checkpoint(), `hall ${size.width}x${size.height}: lower Eat tap starts eating instead of hitting a door`).toMatchObject({
        using: { slot: 0, elapsedMs: 0 },
      });
      expect(hall.transitions).toHaveLength(0);
    }

    const classroom = startObservedGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true, inventory });
    completeLessonZeroForReview(classroom);
    for (const size of [{ width: 568, height: 320 }, { width: 640, height: 360 }, { width: 844, height: 390 }]) {
      classroom.resize(size);
      classroom.run(20);
      walkToX(classroom, renderedTeacher(classroom).centerX);
      const hallRect = captionTarget(classroom, TEXTS.en.school.areas.hall).hitRect;
      const reviewRect = captionTarget(classroom, TEXTS.en.school.review).hitRect;
      const status = classroom.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text.includes(TEXTS.en.school.nextAt));
      assert(status !== undefined);
      expect(overlaps(hallRect, wrappedTextRect(status)), `classroom ${size.width}x${size.height}: return door clears status`).toBe(false);
      expect(boxGap(hallRect, reviewRect), `classroom ${size.width}x${size.height}: return door keeps 8px gap from review`).toBeGreaterThanOrEqual(8 - 0.5);
    }

    const cafe = startObservedGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true, inventory });
    for (const size of [{ width: 568, height: 320 }, { width: 640, height: 360 }, { width: 844, height: 390 }]) {
      cafe.resize(size);
      cafe.run(20);
      const hallRect = captionTarget(cafe, TEXTS.en.school.areas.hall).hitRect;
      const status = cafe.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text.includes(TEXTS.en.school.nextAt));
      assert(status !== undefined);
      expect(overlaps(hallRect, wrappedTextRect(status)), `cafe ${size.width}x${size.height}: return door clears status`).toBe(false);
    }
  });

  it('keeps return door caption clear of top-left settings button and fits narrow English caption text inside its hit box', () => {
    const viewports = [
      { width: 1180, height: 820 },
      { width: 1024, height: 768 },
      { width: 820, height: 1180 },
      { width: 568, height: 320 },
      { width: 320, height: 568 },
    ] as const;

    for (const area of ['classroomA', 'cafe'] as const) {
      const game = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: area, kimonoOn: true });
      for (const size of viewports) {
        game.resize(size);
        game.run(20);
        const settingsNode = game.shown(TRAINING_SCENE_KEY).find((node) =>
          node.kind === 'circle' && node.interactive && node.x < size.width / 2 && node.y < size.height / 2,
        );
        assert(settingsNode !== undefined);
        const hallRect = captionTarget(game, TEXTS.en.school.areas.hall).hitRect;
        expect(boxGap(hallRect, nodeRect(settingsNode)), `${area} ${size.width}x${size.height}: return door clears settings button by 8px`).toBeGreaterThanOrEqual(8 - 0.5);
      }
    }

    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true }, { size: { width: 320, height: 568 } });
    for (const text of [TEXTS.en.school.areas.classroomA, TEXTS.en.school.areas.classroomB]) {
      const target = captionTarget(hall, text);
      expect(target.labelRect.width, `320x568 "${text}": label width fits inside hit box`).toBeLessThanOrEqual(target.hitRect.width);
      expect(target.labelRect.height, `320x568 "${text}": label height fits inside hit box`).toBeLessThanOrEqual(target.hitRect.height);
    }

    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true }, { size: { width: 320, height: 568 } });
    for (const text of [TEXTS.en.school.areas.hall, TEXTS.en.school.sit, TEXTS.en.school.washHands]) {
      const target = captionTarget(cafe, text);
      expect(target.labelRect.width, `320x568 "${text}": label width fits inside hit box`).toBeLessThanOrEqual(target.hitRect.width);
      expect(target.labelRect.height, `320x568 "${text}": label height fits inside hit box`).toBeLessThanOrEqual(target.hitRect.height);
    }
  });

  it('frees hands from a carried phone when closed, refuses while the phone viewer is open, and hides the hint while the Isani shop is open', () => {
    const trainInventory: Inventory = { slots: [APPLE, PLATE, PHONE, BOTTLE], selected: 2 };
    const train = startGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true, inventory: trainInventory });
    expect(train.words()).toContain(TEXTS.en.phone.use);
    expect(train.words()).toContain(TEXTS.en.inventory.freeHandsHint);

    train.text(TEXTS.en.phone.use);
    expect(train.words()).toContain(TEXTS.en.bjj.moves.frame);
    const openPhoneSlot = displayedSlots(train)[2];
    assert(openPhoneSlot !== undefined);
    train.tap({ x: openPhoneSlot.x, y: openPhoneSlot.y });
    expect(notices).toContain('closePhone');
    expect(train.checkpoint()).toEqual({ slots: [APPLE, PLATE, PHONE, BOTTLE], selected: 2 });

    train.text(TEXTS.en.bjj.close);
    const closedPhoneSlot = displayedSlots(train)[2];
    assert(closedPhoneSlot !== undefined);
    train.tap({ x: closedPhoneSlot.x, y: closedPhoneSlot.y });
    expect(train.checkpoint()).toEqual({ slots: [APPLE, PLATE, PHONE, BOTTLE] });
    expect(train.words()).not.toContain(TEXTS.en.phone.use);
    expect(train.words()).not.toContain(TEXTS.en.inventory.freeHandsHint);

    const reselectSlot = displayedSlots(train)[2];
    assert(reselectSlot !== undefined);
    train.tap({ x: reselectSlot.x, y: reselectSlot.y });
    expect(train.checkpoint()).toEqual({ slots: [APPLE, PLATE, PHONE, BOTTLE], selected: 2 });
    expect(train.words()).toContain(TEXTS.en.phone.use);
    expect(train.words()).toContain(TEXTS.en.inventory.freeHandsHint);

    const shopGame = startGame({
      room: 'isaniShopping',
      from: 'isaniSight',
      kimonoOn: true,
      inventory: { slots: [PLATE, APPLE, MUG, BOTTLE], selected: 0 },
    });
    expect(shopGame.words()).toContain(TEXTS.en.inventory.freeHandsHint);
    shopGame.use('shopCounter');
    expect(shopGame.words()).not.toContain(TEXTS.en.inventory.freeHandsHint);
    shopGame.text('×');
    expect(shopGame.words()).toContain(TEXTS.en.inventory.freeHandsHint);
  });
});
});

describe('inventory-input', () => {
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PASTA = { item: 'pasta', sourceId: 'kitchen.fridge.pasta' } as const;
const SOAP = { item: 'soap', sourceId: 'toilet.washCabinet.soap' } as const;

function start(data: Parameters<typeof openCombinedGame>[0]) {
  const game = openCombinedGame(data);
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.start();
  return game;
}

function approach(game: ReturnType<typeof start>, part: Parameters<typeof handPlace>[0]): void {
  const goal = handPlace(part, game.window.width, game.window.height).x;
  for (let step = 0; step < 200; step += 1) {
    const body = game.body();
    const middle = body.x + (0.5 - body.originX) * body.displayWidth;
    if (Math.abs(middle - goal) < 20) return;
    game.holdKey(middle < goal ? 'ArrowRight' : 'ArrowLeft', 40);
  }
  assert.fail(`the actual ${part} is reachable`);
}

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('inventory key and action routing', () => {
  it('selects available slots by number and numpad without consuming possessions', () => {
    const game = start({ room: 'kitchen', from: 'hall', inventory: { slots: [PLATE, APPLE, SOAP, undefined], selected: 0 } });
    for (const [code, selected] of [['Digit2', 1], ['Numpad3', 2], ['Digit1', 0], ['Digit4', undefined]] as const) {
      game.key(code); game.key(code, 'keyup');
      expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, SOAP, null], ...(selected === undefined ? {} : { selected }) });
    }
    for (const code of ['Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0']) {
      game.key(code); game.key(code, 'keyup');
      expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, SOAP, null] });
    }
  });

  it('explains a refused number selection while preserving an unfinished portion', () => {
    const inventory: Inventory = { slots: [APPLE, PLATE, undefined, undefined], selected: 0, using: { slot: 0, elapsedMs: 400 } };
    const game = start({ room: 'kitchen', from: 'hall', inventory });
    game.key('Digit2');
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 400 } });
  });

  it.each([
    { name: 'selected pasta', slots: [PLATE, PASTA, undefined, undefined], selected: 1 },
    { name: 'last slot in a full bag', slots: [PLATE, APPLE, SOAP, PASTA], selected: 3 },
  ] satisfies { name: string; slots: Inventory['slots']; selected: Inventory['selected'] }[])('cooks $name through its contextual action exactly once', ({ slots, selected }) => {
    const game = start({ room: 'kitchen', from: 'hall', inventory: { slots, selected } });
    approach(game, 'stove');
    expect(game.words()).toContain('Cook');
    const label = game.shown().find((node) => node.text === 'Cook');
    assert(label !== undefined);
    game.tap(label); game.tap(label);
    expect(game.checkpoint()).toEqual({ slots: slots.map((entry, index) => index === selected ? null : entry ?? null), selected });
    game.use('leftDoor'); game.run(1000);
    expect(game.transitions.at(-1)?.data?.cooking?.dish).toBe('cookedPasta');
  });

  it.each([
    { room: 'kitchen', from: 'hall', part: 'sink', slots: [SOAP, PLATE, undefined, undefined], selected: 0 },
    { room: 'toilet', from: 'bedroom', part: 'washbasin', slots: [PLATE, APPLE, PASTA, SOAP], selected: 3 },
  ] as const)('washes with the selected soap in $room without consuming any entry', ({ room, from, part, slots, selected }) => {
    const game = start({ room, from, inventory: { slots, selected } });
    approach(game, part);
    expect(game.words()).toContain('Wash hands');
    const label = game.shown().find((node) => node.text === 'Wash hands');
    assert(label !== undefined);
    const before = game.shown().filter((node) => node.kind === 'graphics');
    game.tap(label); game.tap(label); game.run(100);
    expect(game.shown().filter((node) => node.kind === 'graphics' && !before.includes(node))).toHaveLength(1);
    expect(game.checkpoint()).toEqual({ slots: slots.map((entry) => entry ?? null), selected });
    game.run(2000);
    expect(game.shown().filter((node) => node.kind === 'graphics' && !before.includes(node))).toEqual([]);
    expect(game.checkpoint()).toEqual({ slots: slots.map((entry) => entry ?? null), selected });
  });
});
});

describe('item-cues-and-keys', () => {
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const PASTA = { item: 'pasta', sourceId: 'kitchen.fridge.pasta' } as const;
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const SOAP = { item: 'soap', sourceId: 'toilet.washCabinet.soap' } as const;
const SHAMPOO = { item: 'shampoo', sourceId: 'toilet.washCabinet.shampoo' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;

const ACTION_LABELS = ['Eat', 'Cook', 'Wash hands', 'Dry', 'Brush teeth', 'Drink', 'Refill', 'Use phone', 'Use'] as const;

function start(data: Parameters<typeof openCombinedGame>[0], language: Language = 'en') {
  const game = openCombinedGame(data);
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.device.localStorage.setItem('gladius.language', language);
  game.start();
  return game;
}

function approach(game: ReturnType<typeof start>, part: Parameters<typeof handPlace>[0]): void {
  const goal = handPlace(part, game.window.width, game.window.height).x;
  for (let step = 0; step < 250; step += 1) {
    const body = game.body();
    const middle = body.x + (0.5 - body.originX) * body.displayWidth;
    if (Math.abs(middle - goal) < 20) return;
    game.holdKey(middle < goal ? 'ArrowRight' : 'ArrowLeft', 40);
  }
  assert.fail(`${part} is reachable`);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('Bug 1 open-storage item cues and nearest-target tie-breaking', () => {
  it.each(['ka', 'ru', 'uk', 'en'] as const)('taps displaced cues and switches Take/Return and Wear/Remove labels in %s', (language) => {
    const game = start({ room: 'toilet', from: 'bedroom' }, language);
    game.use('wardrobe');
    const cueWords = ITEM_CUE_TEXTS[language];
    const towelName = TEXTS[language].inventory.items.towel;
    const wearLabel = `${cueWords.wear} · ${cueWords.kimono}`;
    const removeLabel = `${cueWords.remove} · ${cueWords.kimono}`;
    const takeLabel = `${cueWords.take} · ${towelName}`;
    const returnLabel = `${cueWords.giveBack} · ${towelName}`;

    expect(game.words()).toContain(wearLabel);
    expect(game.words()).toContain(takeLabel);

    const towelCue = game.shown().find((node) => node.kind === 'text' && node.text === takeLabel);
    assert(towelCue !== undefined);
    const originalAnchor = handPlace('towel', game.window.width, game.window.height);
    expect(Math.hypot(towelCue.x - originalAnchor.x, towelCue.y - originalAnchor.y)).toBeGreaterThan(20);

    game.tap(towelCue);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, null, null, null], selected: 0 });
    expect(game.words()).toContain(returnLabel);

    const kimonoCue = game.shown().find((node) => node.kind === 'text' && node.text === wearLabel);
    assert(kimonoCue !== undefined);
    game.tap(kimonoCue);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, null, null, null], selected: 0 });
    expect(game.words()).toContain(removeLabel);

    game.text(returnLabel);
    expect(game.checkpoint()).toEqual({ selected: 0 });
    expect(game.words()).toContain(takeLabel);

    game.text(removeLabel);
    expect(game.words()).toContain(wearLabel);
  });

  it('prefers a displayed stored item over its open holder when Space resolves an exact tie', () => {
    const game = start({ room: 'toilet', from: 'bedroom' });
    game.use('wardrobe');
    expect(handPlace('kimono', game.window.width, game.window.height).x)
      .toBeCloseTo(handPlace('wardrobe', game.window.width, game.window.height).x, 5);
    expect(game.words()).toContain('Wear · Kimono');
    game.key('Space');
    expect(game.words()).toContain('Remove · Kimono');
    expect(game.words()).toContain('Take · Towel');
  });
});

describe('Bug 4 desktop slot labels and key guards', () => {
  it('shows slot numbers 1-4 below slots on fine-pointer touchscreen laptops and hides them on coarse-only devices', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: fine)' }));
    vi.stubGlobal('navigator', { maxTouchPoints: 10 });
    const desktop = start({ room: 'kitchen', from: 'hall' });
    const boxes = inventoryLayout(desktop.window.width, desktop.window.height);
    for (const [index, box] of boxes.entries()) {
      const label = desktop.shown().find((node) => node.kind === 'text' && node.text === String(index + 1));
      assert(label !== undefined, `slot ${index + 1} label is visible`);
      expect(label.x).toBeCloseTo(box.x + box.width / 2, 5);
      expect(label.y).toBeCloseTo(box.y + box.height + 2, 5);
    }

    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const touchOnly = start({ room: 'kitchen', from: 'hall' });
    for (const digit of ['1', '2', '3', '4']) {
      expect(touchOnly.shown().some((node) => node.kind === 'text' && node.text === digit)).toBe(false);
    }
  });

  it('maps digits 1-9 and 0 across row and numpad and enforces contentEditable, modifier, and repeat guards', () => {
    for (const [digit, expected] of [
      ['1', 'slot1'], ['2', 'slot2'], ['3', 'slot3'], ['4', 'slot4'], ['5', 'slot5'],
      ['6', 'slot6'], ['7', 'slot7'], ['8', 'slot8'], ['9', 'slot9'], ['0', 'slot10'],
    ] as const) {
      expect(gameKey({ code: `Digit${digit}` } as KeyboardEvent)).toBe(expected);
      expect(gameKey({ code: `Numpad${digit}` } as KeyboardEvent)).toBe(expected);
    }
    expect(isGameKeyPress({ altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'BODY', isContentEditable: false } } as unknown as KeyboardEvent)).toBe(true);
    for (const blocked of [
      { altKey: true, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' } },
      { altKey: false, ctrlKey: true, metaKey: false, target: { tagName: 'BODY' } },
      { altKey: false, ctrlKey: false, metaKey: true, target: { tagName: 'BODY' } },
      { altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'INPUT' } },
      { altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'TEXTAREA' } },
      { altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'DIV', isContentEditable: true } },
    ]) {
      expect(isGameKeyPress(blocked as unknown as KeyboardEvent)).toBe(false);
    }

    let keyboardEmitter: { emit: (event: string, payload: unknown) => void } | undefined;
    const createScene = TrainingScene.prototype.create;
    vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
      keyboardEmitter = this.input.keyboard as unknown as { emit: (event: string, payload: unknown) => void };
      return createScene.apply(this, args);
    });
    const game = start({ room: 'kitchen', from: 'hall', inventory: { slots: [PLATE, APPLE, undefined, undefined], selected: 0 } });
    assert(keyboardEmitter !== undefined);
    for (const ignored of [
      { code: 'Digit2', key: '2', type: 'keydown', repeat: true, altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault: () => undefined },
      { code: 'Digit2', key: '2', type: 'keydown', repeat: false, altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'DIV', isContentEditable: true }, preventDefault: () => undefined },
      { code: 'Digit2', key: '2', type: 'keydown', repeat: false, altKey: false, ctrlKey: true, metaKey: false, target: { tagName: 'BODY' }, preventDefault: () => undefined },
      { code: 'Digit2', key: '2', type: 'keydown', repeat: false, altKey: true, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault: () => undefined },
      { code: 'Digit2', key: '2', type: 'keydown', repeat: false, altKey: false, ctrlKey: false, metaKey: true, target: { tagName: 'BODY' }, preventDefault: () => undefined },
    ]) {
      keyboardEmitter.emit('keydown', ignored);
      expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, null, null], selected: 0 });
    }
    game.key('Digit2');
    expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, null, null], selected: 1 });
  });

  it('ignores slot keys during club hydration recovery and active school lessons when slots are hidden', () => {
    const bag: Inventory = { slots: [PLATE, APPLE, undefined, undefined], selected: 0 };
    const club = start({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory: bag, hydration: { phase: 'recovering', remainingMs: 2500, sips: 0 } });
    club.key('Digit2');
    expect(club.checkpoint()).toEqual({ slots: [PLATE, APPLE, null, null], selected: 0 });

    const school = start({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true, inventory: bag });
    school.clock().run(380_000 * 3);
    school.run(40);
    const hasQuestion = () => school.words().some((word) => word.includes(TEXTS.en.school.activities[0].question));
    for (let step = 0; step < 120 && !hasQuestion(); step += 1) {
      school.holdKey(step < 60 ? 'ArrowRight' : 'ArrowLeft', 40);
      school.key('Space');
    }
    expect(hasQuestion()).toBe(true);
    school.key('Digit2');
    expect(school.checkpoint()).toEqual({ slots: [PLATE, APPLE, null, null], selected: 0 });
  });
});

describe('AC7 inert items and stale-target action refusals', () => {
  it('offers no contextual action for plate, mug, or shampoo, and blocks towel actions while resting', () => {
    const kitchen = start({ room: 'kitchen', from: 'hall', inventory: { slots: [PLATE, MUG, SHAMPOO, TOWEL], selected: 0 } });
    approach(kitchen, 'stove');
    for (const slotKey of ['Digit1', 'Digit2', 'Digit3']) {
      kitchen.key(slotKey);
      for (const action of ACTION_LABELS) expect(kitchen.words()).not.toContain(action);
    }
    approach(kitchen, 'sink');
    for (const slotKey of ['Digit1', 'Digit2', 'Digit3']) {
      kitchen.key(slotKey);
      for (const action of ACTION_LABELS) expect(kitchen.words()).not.toContain(action);
    }
    kitchen.key('Digit4');
    expect(kitchen.words()).not.toContain('Wash hands');
    expect(kitchen.words()).not.toContain('Cook');
    expect(kitchen.words()).not.toContain('Use');
    kitchen.use('chair1');
    for (const action of ACTION_LABELS) expect(kitchen.words()).not.toContain(action);

    const toilet = start({ room: 'toilet', from: 'bedroom', inventory: { slots: [SHAMPOO, undefined, undefined, undefined], selected: 0 } });
    approach(toilet, 'washbasin');
    for (const action of ACTION_LABELS) expect(toilet.words()).not.toContain(action);
  });

  it('rechecks eligibility on stale Cook and Wash hands targets after moving away or switching slots', () => {
    const game = start({ room: 'kitchen', from: 'hall', inventory: { slots: [PASTA, PLATE, SOAP, undefined], selected: 0 } });
    approach(game, 'stove');
    const cookLabel = game.shown().find((node) => node.kind === 'text' && node.text === 'Cook');
    assert(cookLabel !== undefined);
    const actionHit = game.shown().find((node) => node.kind === 'rectangle' && node.x === cookLabel.x && node.y === cookLabel.y);
    assert(actionHit !== undefined);

    game.key('Digit2');
    expect(game.words()).not.toContain('Cook');
    actionHit.handlers.emit('pointerdown');
    expect(game.checkpoint()).toEqual({ slots: [PASTA, PLATE, SOAP, null], selected: 1 });

    game.key('Digit1');
    expect(game.words()).toContain('Cook');
    game.holdKey('ArrowLeft', 1400);
    expect(game.words()).not.toContain('Cook');
    actionHit.handlers.emit('pointerdown');
    expect(game.checkpoint()).toEqual({ slots: [PASTA, PLATE, SOAP, null], selected: 0 });
    game.use('leftDoor');
    game.run(1000);
    expect(game.transitions.at(-1)?.data?.cooking).toBeUndefined();

    const washGame = start({ room: 'kitchen', from: 'hall', inventory: { slots: [SOAP, PLATE, undefined, undefined], selected: 0 } });
    approach(washGame, 'sink');
    const washLabel = washGame.shown().find((node) => node.kind === 'text' && node.text === 'Wash hands');
    assert(washLabel !== undefined);
    const washHit = washGame.shown().find((node) => node.kind === 'rectangle' && node.x === washLabel.x && node.y === washLabel.y);
    assert(washHit !== undefined);
    washGame.holdKey('ArrowLeft', 1400);
    expect(washGame.words()).not.toContain('Wash hands');
    const beforeGraphics = washGame.shown().filter((node) => node.kind === 'graphics');
    washHit.handlers.emit('pointerdown');
    washGame.run(100);
    expect(washGame.shown().filter((node) => node.kind === 'graphics' && !beforeGraphics.includes(node))).toEqual([]);
  });
});
});

describe('phone-inventory', () => {
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const CARRYING: Inventory = { slots: [APPLE, PLATE, undefined, undefined], selected: 0 };
const FREE_HANDS: Inventory = { slots: [APPLE, PLATE, undefined, undefined] };
const PORTRAIT = { width: 390, height: 844 } as const;
const LANDSCAPE = { width: 844, height: 390 } as const;
const SMALL_PORTRAIT = { width: 320, height: 568 } as const;
const SMALL_LANDSCAPE = { width: 568, height: 320 } as const;
const TURNED_PHONES = [SMALL_PORTRAIT, SMALL_LANDSCAPE, PORTRAIT, LANDSCAPE] as const;
const PHONES = [...TURNED_PHONES, { width: 844, height: 280 }] as const;
const APPLE_RED = 0xd8423a;
const TITLE = `${TEXTS.en.inventory.title} · `;
const RECONNECT_EPOCH = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

type Size = { readonly width: number; readonly height: number };
type PhoneGame = Pick<CombinedGame, 'window' | 'shown' | 'tap' | 'run' | 'words'>;

const notices: Notice[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });
let network: ReturnType<typeof installActualSessions> | undefined;

beforeEach(() => { notices.length = 0; vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { network?.destroy(); network = undefined; vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function named({ width, height }: Size): string {
  return `${width}x${height}`;
}

function buttonPlaceOf(size: Size): ButtonPlace {
  const place = inventoryButtonPlace(size.width, size.height);
  expect(place, `${named(size)}: a phone window has an inventory button`).toBeDefined();
  assert(place !== undefined);
  return place;
}

function panelOf(size: Size): InventoryPanelLayout {
  const panel = inventoryPanelLayout(size.width, size.height);
  expect(panel, `${named(size)}: a phone window has an inventory card`).toBeDefined();
  assert(panel !== undefined);
  return panel;
}

function isInside(inner: Box, outer: Box): boolean {
  return inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5
    && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5;
}

function circleTouchesBox(circle: ButtonPlace, box: Box): boolean {
  const nearestX = Math.min(Math.max(circle.x, box.x), box.x + box.width);
  const nearestY = Math.min(Math.max(circle.y, box.y), box.y + box.height);
  return Math.hypot(circle.x - nearestX, circle.y - nearestY) < circle.radius;
}

function boxesTouch(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function circlesTouch(a: ButtonPlace, b: ButtonPlace): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) < a.radius + b.radius;
}

function asBox({ left, top, width, height }: Rect): Box {
  return { x: left, y: top, width, height };
}

function roomControls({ width, height }: Size): Readonly<Record<string, ButtonPlace>> {
  const buttons = buttonLayout(width, height);
  const action = pushUpButtonPlace(width, height);
  const combat = combatButtonPlaces(width, height, { jump: buttons.up, action, inventory: inventoryLayout(width, height) });
  return { left: buttons.left, right: buttons.right, jump: buttons.up, settings: buttons.settings, gameSettings: buttons.gameSettings, action, ...combat };
}

function phoneGame(inventory: Inventory, size: Size = PORTRAIT): CombinedGame {
  return startGame({ room: 'bedroom', from: 'hall', inventory }, { size });
}

function onlinePhoneGame(inventory: Inventory) {
  vi.useFakeTimers();
  network = installActualSessions({ managed: true });
  const game = startActualGame({ room: 'bedroom', from: 'hall', inventory });
  game.resize(PORTRAIT);
  game.run(20);
  return game;
}

function joinOnline(game: PhoneGame, before: number): BufferedSocket {
  const socket = socketForNewGame(before);
  sessionFrame(socket, 900_000);
  game.run(20);
  return socket;
}

function cardSlots(game: PhoneGame): readonly Node[] {
  return panelOf(game.window).slots.flatMap((box) => game.shown().filter((node) => node.kind === 'rectangle' && node.interactive
    && Math.abs(node.x - (box.x + box.width / 2)) < 0.5 && Math.abs(node.y - (box.y + box.height / 2)) < 0.5
    && Math.abs(node.displayWidth - box.width) < 0.5 && Math.abs(node.displayHeight - box.height) < 0.5).slice(-1));
}

function tapButton(game: PhoneGame): void {
  const place = buttonPlaceOf(game.window);
  game.tap({ x: place.x, y: place.y });
  game.run(20);
}

function tapBox(game: PhoneGame, box: Box | undefined): void {
  assert(box !== undefined);
  game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  game.run(20);
}

function captions(game: PhoneGame): readonly string[] {
  return game.words().filter((words) => words.startsWith(TITLE));
}

function shownText(game: PhoneGame, text: string): Node | undefined {
  return game.shown().find((node) => node.kind === 'text' && node.text.replace(/\s+/g, ' ').trim() === text);
}

function expectInCard(game: PhoneGame, node: Node | undefined, what: string): void {
  expect(node, `${what} shows`).toBeDefined();
  assert(node !== undefined);
  const { card } = panelOf(game.window);
  const { centerX, centerY } = nodeRect(node);
  expect(centerX >= card.x && centerX <= card.x + card.width && centerY >= card.y && centerY <= card.y + card.height, `${what} lies in the card`).toBe(true);
}

function actionHit(game: PhoneGame, text: string): Node {
  const label = shownText(game, text);
  expect(label, `the ${text} action shows`).toBeDefined();
  assert(label !== undefined);
  const hit = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === label.x && node.y === label.y);
  expect(hit, `the ${text} action takes taps`).toBeDefined();
  assert(hit !== undefined);
  return hit;
}

function expectBesideButton(game: PhoneGame, action: Node): void {
  const size = game.window;
  const at = named(size);
  const button = buttonPlaceOf(size);
  const rect = nodeRect(action);
  expect(isInside(asBox(rect), { x: 0, y: 0, ...size }), `${at}: the action lies inside the window`).toBe(true);
  const gap = boxGap(rect, { left: button.x - button.radius, top: button.y - button.radius, right: button.x + button.radius, bottom: button.y + button.radius,
    width: 2 * button.radius, height: 2 * button.radius, centerX: button.x, centerY: button.y });
  expect(gap, `${at}: the action stays clear of the inventory button`).toBeGreaterThanOrEqual(0);
  expect(gap, `${at}: the action sits beside the inventory button`).toBeLessThanOrEqual(24);
  for (const [name, control] of Object.entries(roomControls(size))) {
    expect(circleTouchesBox(control, asBox(rect)), `${at}: the action leaves the ${name} button free`).toBe(false);
  }
}

function buttonIconColors(game: FakeGame): readonly number[] {
  const place = buttonPlaceOf(game.window);
  return game.shown().filter((shown) => shown.kind === 'graphics' && Math.abs(shown.x - place.x) < 0.5 && Math.abs(shown.y - place.y) < 0.5)
    .flatMap((shown) => shown.colors);
}

describe('phone inventory button and card', () => {
  it('puts the inventory button right above the left movement button inside every phone window', () => {
    for (const size of PHONES) {
      const { width, height } = size;
      const at = named(size);
      const place = buttonPlaceOf(size);
      const left = buttonLayout(width, height).left;
      expect(place.radius, `${at}: a 44 px touch target`).toBeGreaterThanOrEqual(22);
      expect(place.x - place.radius, `${at}: inside the left edge`).toBeGreaterThanOrEqual(0);
      expect(place.y - place.radius, `${at}: below the clock strip`).toBeGreaterThanOrEqual(clockStripHeight(width, height));
      expect(Math.abs(place.x - left.x), `${at}: over the left movement button`).toBeLessThanOrEqual(left.radius);
      const gap = (left.y - left.radius) - (place.y + place.radius);
      expect(gap, `${at}: clear of the left movement button`).toBeGreaterThanOrEqual(0);
      expect(gap, `${at}: right above the left movement button`).toBeLessThanOrEqual(BUTTON_PITCH * roomScale(width, height));
    }
  });

  it('gives the inventory button and card only to windows whose shorter side is under 600 px', () => {
    for (const { width, height, phone } of [
      { width: 599, height: 1000, phone: true }, { width: 1000, height: 599, phone: true }, { width: 599, height: 599, phone: true },
      { width: 600, height: 1000, phone: false }, { width: 1000, height: 600, phone: false }, { width: 600, height: 600, phone: false },
    ]) {
      expect(inventoryButtonPlace(width, height) !== undefined, `${width}x${height}: the inventory button`).toBe(phone);
      expect(inventoryPanelLayout(width, height) !== undefined, `${width}x${height}: the inventory card`).toBe(phone);
    }
  });

  it('lays the card inside the window under the clock strip, clear of both settings buttons, with four slots in one row and the close mark inside', () => {
    for (const size of PHONES) {
      const { width, height } = size;
      const at = named(size);
      const { card, slots, close } = panelOf(size);
      expect(isInside(card, { x: 0, y: 0, width, height }), `${at}: the card lies inside the window`).toBe(true);
      expect(card.y, `${at}: the card starts below the clock and the reminder line`).toBeGreaterThanOrEqual(clockStripHeight(width, height));
      for (const name of ['settings', 'gameSettings'] as const) {
        expect(circleTouchesBox(buttonLayout(width, height)[name], card), `${at}: the card leaves the ${name} button free`).toBe(false);
      }
      expect(slots, `${at}: four slots`).toHaveLength(4);
      slots.forEach((slot, index) => {
        expect(isInside(slot, card), `${at}: slot ${index} lies in the card`).toBe(true);
        expect(slot.y, `${at}: slot ${index} in the row`).toBeCloseTo(slots[0]?.y ?? Number.NaN, 5);
        expect(Math.min(slot.width, slot.height), `${at}: slot ${index} is a 44 px touch target`).toBeGreaterThanOrEqual(44);
        const previous = slots[index - 1];
        if (previous !== undefined) expect(slot.x, `${at}: slot ${index} right of slot ${index - 1}`).toBeGreaterThanOrEqual(previous.x + previous.width);
        expect(boxesTouch(close, slot), `${at}: the close mark leaves slot ${index} free`).toBe(false);
      });
      expect(Math.min(close.width, close.height), `${at}: the close mark is a 44 px touch target`).toBeGreaterThanOrEqual(44);
      expect(isInside(close, card), `${at}: the close mark lies in the card`).toBe(true);
      expect(inventoryLayout(width, height), `${at}: slot taps land on the card slots`).toEqual(slots);
    }
  });

  it('keeps the button and the card clear of the movement, jump, action, attack, defense and settings buttons in every turned phone', () => {
    for (const size of TURNED_PHONES) {
      const at = named(size);
      const button = buttonPlaceOf(size);
      const { card } = panelOf(size);
      for (const [name, control] of Object.entries(roomControls(size))) {
        expect(circlesTouch(button, control), `${at}: the inventory button leaves the ${name} button free`).toBe(false);
        expect(circleTouchesBox(control, card), `${at}: the card leaves the ${name} button free`).toBe(false);
      }
      expect(card.y, `${at}: the card stays below the clock strip`).toBeGreaterThanOrEqual(clockStripHeight(size.width, size.height));
    }
  });

  it('hides the slots and the caption behind the round inventory button in portrait and landscape phone windows', () => {
    const game = phoneGame(CARRYING);
    for (const size of [PORTRAIT, LANDSCAPE]) {
      game.resize(size);
      game.run(20);
      buttonPlaceOf(size);
      expect(inventoryButton(game), `${named(size)}: the round inventory button shows`).toBeDefined();
      expect(cardSlots(game), `${named(size)}: no slots`).toHaveLength(0);
      expect(captions(game), `${named(size)}: no inventory caption`).toEqual([]);
      expect(game.words(), `${named(size)}: no free-hands hint`).not.toContain(TEXTS.en.inventory.freeHandsHint);
    }
  });

  it('opens a card with the title, the carried item, four slots and the free-hands hint on a tap of the button', () => {
    const game = phoneGame(CARRYING);
    tapButton(game);
    const slots = cardSlots(game);
    expect(slots, 'four slots in the card').toHaveLength(4);
    for (const slot of slots) expectInCard(game, slot, 'a slot');
    expectInCard(game, shownText(game, `${TITLE}${TEXTS.en.inventory.items.apple}`), 'the title with the carried apple');
    expectInCard(game, shownText(game, TEXTS.en.inventory.freeHandsHint), 'the free-hands hint');
  });

  it('opens the card with the empty caption and no hint when the hands are free', () => {
    const game = phoneGame(FREE_HANDS);
    tapButton(game);
    expect(cardSlots(game), 'four slots in the card').toHaveLength(4);
    expectInCard(game, shownText(game, `${TITLE}${TEXTS.en.inventory.empty}`), 'the empty caption');
    expect(game.words()).not.toContain(TEXTS.en.inventory.freeHandsHint);
  });

  // TECH-262 B2: the card gave its caption 164 px against the bar's 280 px, so a long translation shrank to an unreadable font
  it('keeps the long Russian water bottle caption of the card at the font of the bar caption in portrait and landscape phones', () => {
    const bottle = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 3 } as const;
    const ru = TEXTS.ru.inventory;
    const text = `${ru.title} · ${ru.items.waterBottle} · ${ru.remainingSips}: 3`;
    const game = startGame({ room: 'bedroom', from: 'hall', inventory: { slots: [bottle, undefined, undefined, undefined], selected: 0 } },
      { size: { width: 1180, height: 820 }, language: 'ru' });
    const bar = shownText(game, text);
    expect(bar, '1180x820: the bar caption shows').toBeDefined();
    assert(bar !== undefined);
    const barFont = bar.fontSize;
    for (const size of [PORTRAIT, LANDSCAPE]) {
      game.resize(size);
      game.run(20);
      tapButton(game);
      const caption = shownText(game, text);
      expectInCard(game, caption, `${named(size)}: the card caption`);
      assert(caption !== undefined);
      expect(caption.fontSize, `${named(size)}: the card caption font stays within one pixel step of the bar caption font`).toBeGreaterThan(barFont - 1);
      tapButton(game);
    }
  });

  it('selects a slot from the card, frees the hands on the selected slot, and closes the card each time', () => {
    const game = phoneGame(CARRYING);
    tapButton(game);
    tapBox(game, panelOf(game.window).slots[1]);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 1 });
    expect(cardSlots(game), 'a selection closes the card').toHaveLength(0);
    tapButton(game);
    tapBox(game, panelOf(game.window).slots[1]);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null] });
    expect(cardSlots(game), 'freeing the hands closes the card').toHaveLength(0);
  });

  it('keeps the card open with the busy notice when a slot tap comes during unfinished eating', () => {
    const game = phoneGame({ ...CARRYING, using: { slot: 0, elapsedMs: 200 } });
    tapButton(game);
    tapBox(game, panelOf(game.window).slots[1]);
    expect(notices).toContain('inventoryBusy');
    expect(cardSlots(game), 'a refused tap leaves the card open').toHaveLength(4);
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, PLATE, null, null], selected: 0, using: { slot: 0 } });
  });

  it('closes the card on a second tap of the button and on its close mark', () => {
    const game = phoneGame(CARRYING);
    tapButton(game);
    expect(cardSlots(game), 'the first tap opens the card').toHaveLength(4);
    tapButton(game);
    expect(cardSlots(game), 'the second tap closes the card').toHaveLength(0);
    tapButton(game);
    expect(cardSlots(game), 'the card opens again').toHaveLength(4);
    tapBox(game, panelOf(game.window).close);
    expect(cardSlots(game), 'the close mark closes the card').toHaveLength(0);
    expect(inventoryButton(game), 'the button stays').toBeDefined();
  });

  it('closes the card on an outside tap that neither walks, jumps nor uses a hand', () => {
    const game = phoneGame(CARRYING);
    const { width, height } = game.window;
    const buttons = buttonLayout(width, height);
    const door = handPlace('door', width, height);
    game.holdKey('ArrowRight', 600);
    expect(game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - door.x, node.y - door.y) < 1), 'the door hand near the character').toBe(true);
    const closedWords = game.words();
    const transitions = game.transitions.length;
    const start = { x: game.body().x, y: game.body().y };

    tapButton(game);
    game.tap(buttons.left);
    game.run(300);
    game.tap(buttons.left, 'pointerup');
    game.run(20);
    expect(cardSlots(game), 'the tap on the left arrow closes the card').toHaveLength(0);
    expect(game.body().x, 'the character does not walk').toBeCloseTo(start.x, 5);

    tapButton(game);
    game.tap(buttons.up);
    const heights: number[] = [];
    for (let frame = 0; frame < 15; frame += 1) {
      game.run(20);
      heights.push(game.body().y);
    }
    game.tap(buttons.up, 'pointerup');
    game.run(20);
    expect(cardSlots(game), 'the tap on jump closes the card').toHaveLength(0);
    expect(Math.min(...heights), 'the character does not jump').toBeCloseTo(start.y, 5);

    tapButton(game);
    expect(circleTouchesBox(door, panelOf(game.window).card), 'the door hand lies outside the card').toBe(false);
    game.tap(door);
    game.run(1500);
    expect(cardSlots(game), 'the tap on the door hand closes the card').toHaveLength(0);
    expect(game.room(), 'the door is not used').toBe('bedroom');
    expect(game.transitions, 'no room change starts').toHaveLength(transitions);
    expect(game.body().x, 'the character stays').toBeCloseTo(start.x, 5);
    expect(game.words()).toEqual(closedWords);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 0 });
  });

  it('draws the carried apple on the inventory button', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
    const game = new FakeGame({ room: 'bedroom', from: 'hall', inventory: CARRYING }, { size: PORTRAIT });
    expect(buttonIconColors(game), 'the apple picture on the button').toContain(APPLE_RED);
  });

  it('draws an empty bag instead of a slot item on the inventory button when the hands are free', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
    const game = new FakeGame({ room: 'bedroom', from: 'hall', inventory: FREE_HANDS }, { size: PORTRAIT });
    const colors = buttonIconColors(game);
    expect(colors, 'a picture on the button').not.toEqual([]);
    expect(colors, 'not the apple of slot 0').not.toContain(APPLE_RED);
  });

  it('keeps an open card open and inside the window when the phone turns', () => {
    const game = phoneGame(CARRYING);
    tapButton(game);
    for (const size of [LANDSCAPE, PORTRAIT]) {
      game.resize(size);
      game.run(20);
      const slots = cardSlots(game);
      expect(slots, `${named(size)}: the card stays open`).toHaveLength(4);
      for (const slot of slots) expect(isInside(asBox(nodeRect(slot)), { x: 0, y: 0, ...size }), `${named(size)}: the slot lies inside the window`).toBe(true);
      expectInCard(game, shownText(game, `${TITLE}${TEXTS.en.inventory.items.apple}`), `${named(size)}: the title`);
    }
  });

  it('keeps a closed card closed and moves the button when the small phone turns', () => {
    const game = phoneGame(CARRYING, SMALL_PORTRAIT);
    for (const size of [SMALL_LANDSCAPE, SMALL_PORTRAIT]) {
      game.resize(size);
      game.run(20);
      expect(inventoryButton(game), `${named(size)}: the button at its place`).toBeDefined();
      expect(cardSlots(game), `${named(size)}: the card stays closed`).toHaveLength(0);
      expect(captions(game), `${named(size)}: no inventory caption`).toEqual([]);
    }
  });

  it('shows Eat beside the closed button clear of the room buttons, eats from it, and hides it while the card is open', () => {
    const game = phoneGame(CARRYING);
    expectBesideButton(game, actionHit(game, TEXTS.en.inventory.eat));
    tapButton(game);
    expect(game.words(), 'the open card hides Eat').not.toContain(TEXTS.en.inventory.eat);
    tapButton(game);
    actionHit(game, TEXTS.en.inventory.eat);
    game.text(TEXTS.en.inventory.eat);
    game.run(400);
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, PLATE, null, null], selected: 0, using: { slot: 0 } });
  });

  it('keeps Eat inside the window, beside the button and clear of the room buttons in the smallest portrait and landscape phones', () => {
    for (const size of [SMALL_PORTRAIT, SMALL_LANDSCAPE]) {
      const game = phoneGame(CARRYING, size);
      expectBesideButton(game, actionHit(game, TEXTS.en.inventory.eat));
    }
  });

  it('hides the button while the shop catalogue is open and shows it again after', () => {
    const game = startGame({ room: 'isaniShopping', from: 'isaniSight', kimonoOn: true, inventory: CARRYING }, { size: PORTRAIT });
    buttonPlaceOf(game.window);
    expect(inventoryButton(game), 'the button before the catalogue').toBeDefined();
    game.use('shopCounter');
    expect(game.words(), 'the catalogue is open').toContain('×');
    expect(inventoryButton(game), 'the catalogue hides the button').toBeUndefined();
    game.text('×');
    expect(inventoryButton(game), 'the button after the catalogue').toBeDefined();
  });

  it('hides the button until the online game connects and closes an open card when the connection drops', () => {
    const game = onlinePhoneGame(CARRYING);
    buttonPlaceOf(game.window);
    expect(inventoryButton(game), 'not yet connected').toBeUndefined();
    const socket = joinOnline(game, 0);
    expect(inventoryButton(game), 'connected').toBeDefined();
    tapButton(game);
    expect(cardSlots(game), 'the card opens online').toHaveLength(4);
    socket.close();
    game.run(20);
    expect(inventoryButton(game), 'the lost connection hides the button').toBeUndefined();
    expect(cardSlots(game), 'the lost connection closes the card').toHaveLength(0);
    vi.advanceTimersByTime(1000);
    const reconnect = socketForNewGame(1);
    sessionFrame(reconnect, 901_000, 1, RECONNECT_EPOCH);
    game.run(20);
    expect(inventoryButton(game), 'the button after the reconnect').toBeDefined();
    expect(cardSlots(game), 'the card stays closed after the reconnect').toHaveLength(0);
  });

  it('selects by number key with the card closed and shows each key under its card slot on a desktop pointer', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: fine)' }));
    const game = phoneGame(CARRYING);
    buttonPlaceOf(game.window);
    expect(cardSlots(game), 'the card is closed').toHaveLength(0);
    game.key('Digit2');
    game.run(20);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 1 });
    tapButton(game);
    const { card, slots } = panelOf(game.window);
    slots.forEach((box, index) => {
      const key = game.shown().find((node) => node.kind === 'text' && node.text === String(index + 1) && Math.abs(node.x - (box.x + box.width / 2)) < 0.5);
      expect(key, `key ${index + 1} under its slot`).toBeDefined();
      assert(key !== undefined);
      const rect = nodeRect(key);
      expect(rect.top, `key ${index + 1} below its slot`).toBeGreaterThanOrEqual(box.y + box.height - 0.5);
      expect(rect.bottom, `key ${index + 1} inside the card`).toBeLessThanOrEqual(card.y + card.height + 0.5);
    });
  });

  it('keeps the always-visible bar at a 600 px shorter side and puts it behind the button just below', () => {
    const game = phoneGame(CARRYING, { width: 600, height: 900 });
    expect(inventoryButton(game), '600x900: no inventory button').toBeUndefined();
    expect(captions(game), '600x900: the caption of the bar').toEqual([`${TITLE}${TEXTS.en.inventory.items.apple}`]);
    const second = { x: 179 + 56 + 6, y: 820, width: 56, height: 56 };
    expect(inventoryLayout(600, 900)[1], '600x900: the slot places of today').toEqual(second);
    tapBox(game, second);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 1 });
    game.resize({ width: 599, height: 900 });
    game.run(20);
    expect(inventoryButton(game), '599x900: the button replaces the bar').toBeDefined();
    expect(captions(game), '599x900: no inventory caption').toEqual([]);
  });

  it('changes no inventory, selection or save when the card opens and closes', () => {
    const game = phoneGame(CARRYING);
    const saved = game.device.localStorage.getItem('gladius.inventory');
    const buttons = buttonLayout(game.window.width, game.window.height);
    tapButton(game);
    tapBox(game, panelOf(game.window).close);
    tapButton(game);
    game.tap(buttons.left);
    game.tap(buttons.left, 'pointerup');
    game.run(20);
    tapButton(game);
    tapButton(game);
    expect(cardSlots(game), 'the card ends closed').toHaveLength(0);
    expect(game.device.localStorage.getItem('gladius.inventory'), 'the save is the same').toBe(saved);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 0 });
  });

  it('sends the same slot selection online from a card slot', () => {
    const game = onlinePhoneGame(CARRYING);
    const socket = joinOnline(game, 0);
    tapButton(game);
    tapBox(game, panelOf(game.window).slots[1]);
    expect(socket.intents().map((intent) => intent.body)).toMatchObject([{ case: 'selectSlot', value: { slot: 1 } }]);
  });

  it('sends nothing to the server while the card opens and closes online', () => {
    const game = onlinePhoneGame(CARRYING);
    const socket = joinOnline(game, 0);
    const sent = socket.sent.length;
    tapButton(game);
    expect(cardSlots(game), 'the card opens online').toHaveLength(4);
    tapBox(game, panelOf(game.window).close);
    tapButton(game);
    tapButton(game);
    game.run(200);
    expect(socket.sent.length, 'no frame leaves for the card').toBe(sent);
  });
});
});
