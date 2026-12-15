import { afterEach, describe, expect, it, vi } from 'vitest';

import type { CityStation } from '../../metro';
import type { RoomName } from '../../scenes/training';
import { FakeGame } from '../club-entrance/fake-game';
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
      game.walk('right');
      game.tapDoor('left');
      game.run(DOOR_MS);
      expect(game.room, `${station}: distant left tap`).toBe(`${station}Sight`);
      game.walk('left');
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
      expect(game.bodyMiddle().x, `age ${age}: arrival at the left passage`).toBeLessThan(game.window.width / 2);
      expect(game.isHandShown('left')).toBe(false);
      game.run(DOOR_MS);
      expect(game.room).toBe('samgoriSight');
      goThrough(game, 'left', 'samgoriStreet');
      expect(game.bodyMiddle().x, `age ${age}: reverse arrival at the right passage`).toBeGreaterThan(game.window.width / 2);
      expect(game.isHandShown('right')).toBe(false);
      game.run(DOOR_MS);
      expect(game.opened).toEqual(['samgoriSight', 'samgoriStreet']);
    }
  });

  it('uses arrows and space to go right then left while the landmark right edge stays a street end', () => {
    const game = new FakeKeyboardGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    game.holdKey('ArrowRight', 10_000);
    game.tapKey('Space');
    for (let elapsed = 0; elapsed < DOOR_MS && game.room !== 'samgoriSight'; elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(game.room).toBe('samgoriSight');
    game.holdKey('ArrowRight', 10_000);
    game.tap(game.hand('door'));
    game.tapKey('Space');
    game.run(DOOR_MS);
    expect(game.room, 'right is a street end, not a same-direction return').toBe('samgoriSight');
    game.holdKey('ArrowLeft', 10_000);
    game.tapKey('Space');
    for (let elapsed = 0; elapsed < DOOR_MS && game.room !== 'samgoriStreet'; elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(game.room).toBe('samgoriStreet');
    game.holdKey('ArrowLeft', 10_000);
    game.tapKey('Space');
    for (let elapsed = 0; elapsed < DOOR_MS && game.room !== 'samgori'; elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(game.opened).toEqual(['samgoriSight', 'samgoriStreet', 'samgori']);
  });

  it('ignores text-field space then accepts one held-space return at the left passage', () => {
    const game = new FakeKeyboardGame({ room: 'samgoriSight', from: 'samgoriStreet' }, 8);
    game.holdKey('ArrowLeft', 10_000);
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
