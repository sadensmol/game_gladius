import { describe, expect, it, vi } from 'vitest';

import { MINUTE_MS as CLOCK_MINUTE_MS } from '../../game-clock';
import { isTrainOpen, trainRide } from '../../metro';
import { TEXTS } from '../../texts';
import { FakeGame } from '../club-entrance/fake-game';
import { clockAtMinute, DOOR_TIME_MS, goThroughTrainDoors, isHandAt, jump, jumpToMinute, LEG_MS, MINUTE_MS, tapHand, walkTo, words } from './moves';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

describe('a ride from a station on the way', () => {
  it('goes to the rest of the stations in order, one in three minutes (TECH-129 stops AC6)', () => {
    const stations = ['libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare'] as const;
    stations.forEach((station, index) => {
      const next = stations[index + 1];
      const ms = (3 * index + 1) * CLOCK_MINUTE_MS;
      expect(trainRide(ms, 'firstTrain', 'libertySquare'), `${station}`).toEqual({ station, next, arrived: next === undefined });
      expect(isTrainOpen(ms, 'firstTrain', 'libertySquare'), `${station}: open doors`).toBe(index > 0);
    });
    expect(trainRide(4 * CLOCK_MINUTE_MS, 'secondTrain', 'tsereteli')).toEqual({ station: 'technicalUniversity', next: undefined, arrived: true });
  });

  it('starts in a train of the full ten minutes, and the player gets off at the next station (TECH-129 stops AC6)', () => {
    for (const { room, from, train, next } of [
      { room: 'avlabari', from: 'avlabariStreet', train: 'firstTrain', next: 'libertySquare' },
      { room: 'tsereteli', from: 'tsereteliStreet', train: 'secondTrain', next: 'technicalUniversity' },
    ] as const) {
      const clock = clockAtMinute(1);
      const game = new FakeGame({ room, from }, { clock });
      goThroughTrainDoors(game, train);
      jump(game, clock, LEG_MS + MINUTE_MS);
      expect(words(game), `${train} from ${room}: the sign`).toContain(TEXTS.ka.stations[next]);
      goThroughTrainDoors(game, next);
    }
  });

  it('starts only while a train stands there (TECH-129 stops AC6)', () => {
    const clock = clockAtMinute(8.5);
    const game = new FakeGame({ room: 'isani', from: 'isaniStreet' }, { clock });
    walkTo(game, 'trainDoor');
    expect(isHandAt(game, 'trainDoor'), 'the hand without a train').toBe(false);
    tapHand(game, 'trainDoor');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'places opened without a train').toEqual([]);

    jumpToMinute(game, clock, 0.5);
    goThroughTrainDoors(game, 'firstTrain');
  });
});
