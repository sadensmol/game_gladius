import { describe, expect, it, vi } from 'vitest';
import { SIGHTS } from '../assets';
import { type Station } from '../metro';
import { FakeGame, clockAtMinute, expectPicture, goThrough, goThroughTrainDoors, jump, jumpToMinute, LEG_MS, MINUTE_MS } from '../test-support/fake-game';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe('home-way', () => {
const STOPS: readonly Station[] = [
  'varketili',
  'samgori',
  'isani',
  'aragveli300',
  'avlabari',
  'libertySquare',
  'rustaveli',
  'marjanishvili',
  'stationSquare',
  'tsereteli',
  'technicalUniversity',
];

describe('the street of the house', () => {
  it('leads down to the platform of the home stop, and its stairs lead up to the street, for each stop (TECH-129 home AC11)', () => {
    for (const homeStop of STOPS) {
      const game = new FakeGame({ room: 'street', from: 'ground' }, { player: { homeStop } });
      goThrough(game, 'right', homeStop);
      goThrough(game, 'left', 'street');
    }
  });

  it('is the start and the end of a ride to Technical University and back (TECH-129 home AC11)', () => {
    const clock = clockAtMinute(1);
    const game = new FakeGame({ room: 'street', from: 'ground' }, { clock, player: { homeStop: 'isani' } });
    goThrough(game, 'right', 'isani');
    goThroughTrainDoors(game, 'firstTrain');
    jump(game, clock, 6 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'stationSquare');
    goThrough(game, 'right', 'passage');
    goThrough(game, 'right', 'stationSquare2');
    jumpToMinute(game, clock, 1);
    goThroughTrainDoors(game, 'secondTrain');
    jump(game, clock, 2 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'technicalUniversity');

    jumpToMinute(game, clock, 6);
    goThroughTrainDoors(game, 'secondTrainBack');
    jump(game, clock, 2 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'stationSquare2');
    goThrough(game, 'left', 'passage');
    goThrough(game, 'left', 'stationSquare');
    jumpToMinute(game, clock, 6);
    goThroughTrainDoors(game, 'firstTrainBack');
    jump(game, clock, 6 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'isani');
    goThrough(game, 'left', 'street');
  });

  it('is not over another stop: there the stairs lead to the city, and at Technical University only to the club (TECH-129 home AC11)', () => {
    const varketili = new FakeGame({ room: 'varketili', from: 'firstTrainBack' }, { player: { homeStop: 'isani' } });
    goThrough(varketili, 'left', 'varketiliStreet');
    goThrough(varketili, 'right', 'varketiliSight');
    expectPicture(varketili, SIGHTS.varketili);

    const university = new FakeGame({ room: 'technicalUniversity', from: 'secondTrain' }, { player: { homeStop: 'isani' } });
    university.walk('left');
    expect(university.isHandShown('left'), 'a hand at the left end of Technical University').toBe(false);
    goThrough(university, 'right', 'universityStreet');

    const home = new FakeGame({ room: 'technicalUniversity', from: 'street' }, { player: { homeStop: 'technicalUniversity' } });
    goThrough(home, 'right', 'universityStreet');
  });

  it('rides the lift down from the player floor to ground floor 0 and back up to the corridor', () => {
    const game = new FakeGame({ room: 'corridor', from: 'kitchen', kimonoOn: true }, { player: { floor: 3 } });
    goThrough(game, 'right', 'lift');
    game.run(10_000, 200);
    expect(game.room).toBe('ground');
    goThrough(game, 'right', 'lift');
    game.run(10_000, 200);
    expect(game.room).toBe('corridor');
  });
});
});
