import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CityStation } from '../../metro';
import { type RoomName, TrainingScene } from '../../scenes/training';
import { FakeGame, portalBox, portalCenter, type Shown } from '../club-entrance/fake-game';
import { FakeKeyboardGame } from '../desktop-keys/fake-keyboard-game';
import { goThrough } from '../metro-stops/moves';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const STATIONS = [
  'varketili', 'samgori', 'isani', 'aragveli300', 'avlabari',
  'libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare', 'tsereteli',
] as const satisfies readonly CityStation[];
const DOOR_MS = 1_000;
const FRAME_MS = 20;

let images: { readonly key: string; readonly image: Pick<Shown, 'x' | 'y' | 'originX' | 'originY' | 'displayWidth' | 'displayHeight' | 'visible'> }[] = [];
let viewport = { width: 0, height: 0 };

beforeEach(() => {
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    images = [];
    viewport = { width: this.scale.width, height: this.scale.height };
    const image = this.add.image.bind(this.add);
    vi.spyOn(this.add, 'image').mockImplementation((...parameters) => {
      const drawing = image(...parameters);
      const key = parameters[2];
      if (typeof key === 'string') images.push({ key, image: drawing });
      return drawing;
    });
    create.apply(this, args);
  });
});

function approachByKey(game: FakeKeyboardGame, part: 'leftDoor' | 'door'): void {
  const aperture = () => portalBox(game.room, part, images.filter(({ image }) => image.visible).map(({ image, key }) => ({
    kind: 'image' as const, key, x: image.x, y: image.y, originX: image.originX, originY: image.originY,
    displayWidth: image.displayWidth, displayHeight: image.displayHeight,
  }))) ?? expect.fail(`${game.room}: the keyboard target must have a drawn aperture`);
  const direction = portalCenter(aperture()).x < game.middleX() ? 'ArrowLeft' : 'ArrowRight';
  game.keyDown(direction);
  for (let elapsed = 0; elapsed < 20_000 && Math.abs(game.middleX() - portalCenter(aperture()).x) > 20; elapsed += FRAME_MS) {
    game.run(FRAME_MS);
  }
  game.keyUp(direction);
  expect(Math.abs(game.middleX() - portalCenter(aperture()).x), 'arrows reach the current drawn aperture').toBeLessThanOrEqual(20);
}

afterEach(() => vi.restoreAllMocks());

describe('TECH-154 opposite-direction streets', () => {
  it('returns left through the same station after going right to each landmark', () => {
    for (const station of STATIONS) {
      const game = new FakeGame({ room: station, from: station === 'tsereteli' ? 'secondTrain' : 'firstTrain' }, {
        player: { homeStop: station === 'varketili' ? 'isani' : 'varketili' },
      });
      goThrough(game, 'left', `${station}Street`);
      goThrough(game, 'right', `${station}Sight`);
      goThrough(game, 'left', `${station}Street`);
      goThrough(game, 'left', station);
      expect(game.opened, station).toEqual([`${station}Street`, `${station}Sight`, `${station}Street`, station]);
    }
  });

  it('opens the left return exactly once after repeated near taps but not from afar', () => {
    for (const station of STATIONS) {
      const game = new FakeGame({ room: `${station}Sight`, from: `${station}Street` });
      game.retreat('left');
      game.tapDoor('left');
      game.run(DOOR_MS);
      expect(game.room, `${station}: distant left tap`).toBe(`${station}Sight`);
      game.approach('left');
      for (let tap = 0; tap < 3; tap += 1) {
        game.tapDoor('left');
        game.run(100);
      }
      for (let elapsed = 0; elapsed < DOOR_MS && game.room !== `${station}Street`; elapsed += FRAME_MS) game.run(FRAME_MS);
      expect(game.opened, `${station}: one intentional left return`).toEqual([`${station}Street`]);
      game.run(DOOR_MS);
      expect(game.room).toBe(`${station}Street`);
      expect(game.opened).toEqual([`${station}Street`]);
    }
  });

  it('arrives beside the matching passage without a return hand or automatic bounce for children and adults', () => {
    for (const age of [8, 30]) {
      const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori' }, { player: { age } });
      goThrough(game, 'right', 'samgoriSight');
      const leftPassage = game.doorAt('left');
      const actorLeft = game.bodyMiddle().x - 0.3 * game.body().displayWidth;
      expect(actorLeft, `age ${age}: arrival beside the left passage`).toBeGreaterThan(leftPassage.left + leftPassage.width);
      expect(actorLeft - leftPassage.left - leftPassage.width, 'arrival stays near its matching passage').toBeLessThan(leftPassage.width);
      expect(game.isHandShown('left')).toBe(false);
      game.run(DOOR_MS);
      expect(game.room).toBe('samgoriSight');
      goThrough(game, 'left', 'samgoriStreet');
      const rightPassage = game.doorAt('right');
      const actorRight = game.bodyMiddle().x + 0.3 * game.body().displayWidth;
      expect(actorRight, `age ${age}: reverse arrival beside the right passage`).toBeLessThan(rightPassage.left);
      expect(rightPassage.left - actorRight, 'reverse arrival stays near its matching passage').toBeLessThan(rightPassage.width);
      expect(game.isHandShown('right')).toBe(false);
      game.run(DOOR_MS);
      expect(game.opened).toEqual(['samgoriSight', 'samgoriStreet']);
    }
  });

  it('uses arrows and space to go right then left while the landmark right edge stays a street end', () => {
    const game = new FakeKeyboardGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    approachByKey(game, 'door');
    game.tapKey('Space');
    for (let elapsed = 0; elapsed < DOOR_MS && game.room !== 'samgoriSight'; elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(game.room).toBe('samgoriSight');
    game.holdKey('ArrowRight', 10_000);
    game.tap({ x: viewport.width - 1, y: viewport.height * 0.7 });
    game.tapKey('Space');
    game.run(DOOR_MS);
    expect(game.room, 'right is a street end, not a same-direction return').toBe('samgoriSight');
    approachByKey(game, 'leftDoor');
    game.tapKey('Space');
    for (let elapsed = 0; elapsed < DOOR_MS && game.room !== 'samgoriStreet'; elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(game.room).toBe('samgoriStreet');
    approachByKey(game, 'leftDoor');
    game.tapKey('Space');
    for (let elapsed = 0; elapsed < DOOR_MS && game.room !== 'samgori'; elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(game.opened).toEqual(['samgoriSight', 'samgoriStreet', 'samgori']);
  });

  it('ignores text-field space then accepts one held-space return at the left passage', () => {
    const game = new FakeKeyboardGame({ room: 'samgoriSight', from: 'samgoriStreet' }, 8);
    approachByKey(game, 'leftDoor');
    game.tapKey('Space', { tagName: 'INPUT' });
    game.run(DOOR_MS);
    expect(game.room, 'typing cannot activate the return').toBe('samgoriSight');
    game.keyDown('Space');
    for (let elapsed = 0; elapsed < DOOR_MS && game.room !== 'samgoriStreet'; elapsed += FRAME_MS) {
      game.repeatKey('Space');
      game.run(FRAME_MS);
    }
    expect(game.opened).toEqual(['samgoriStreet'] satisfies readonly RoomName[]);
    game.run(DOOR_MS);
    game.keyUp('Space');
    expect(game.opened).toEqual(['samgoriStreet']);
  });
});
