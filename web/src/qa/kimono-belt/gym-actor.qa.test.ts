import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { CLUB_DOOR, WORN_BELT_GREY_WHITE, WORN_BELT_WHITE } from '../../assets';
import type { Belt, Character } from '../../character';
import { TrainingScene } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { FakeGame, type Shown } from '../club-entrance/fake-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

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
