import { describe, expect, it, vi } from 'vitest';

import { GameClock, MINUTE_MS as CLOCK_MINUTE_MS } from '../../game-clock';
import { type Station, trainRide, trainStations } from '../../metro';
import type { RoomName } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { FakeGame } from '../club-entrance/fake-game';
import { clockAtMinute, goThrough, goThroughTrainDoors, isHandAt, jump, jumpToMinute, LEG_MS, MINUTE_MS, walkTo, words } from './moves';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const { stations } = TEXTS.ka;

const FIRST_LINE: readonly Station[] = [
  'varketili',
  'samgori',
  'isani',
  'aragveli300',
  'avlabari',
  'libertySquare',
  'rustaveli',
  'marjanishvili',
  'stationSquare',
];
const SECOND_LINE: readonly Station[] = ['stationSquare', 'tsereteli', 'technicalUniversity'];

function expectSign(room: RoomName, from: RoomName, minute: number, expected: readonly string[]): void {
  const game = new FakeGame({ room, from }, { clock: clockAtMinute(minute) });
  for (const part of expected) {
    expect(words(game), `${room}, minute ${minute}: the sign`).toContain(part);
  }
  expect(words(game).match(/\d+:\d\d/g), `${room}, minute ${minute}: times on the sign`).toHaveLength(1);
}

describe('a train back', () => {
  it('goes the stations of its line in the other order, in the same time (TECH-129 stops AC8)', () => {
    for (const { train, line } of [
      { train: 'firstTrainBack', line: FIRST_LINE },
      { train: 'secondTrainBack', line: SECOND_LINE },
    ] as const) {
      expect(trainStations(train), train).toEqual([...line].reverse());
      const rideMs = 3 * (line.length - 1) * CLOCK_MINUTE_MS;
      expect(trainRide(rideMs - 1, train).arrived, `${train}: just before the end`).toBe(false);
      expect(trainRide(rideMs, train), `${train}: at the end`).toEqual({ station: line[0], next: undefined, arrived: true });
    }
  });

  it('takes the player from Technical University to Station Square and on to Varketili (TECH-129 stops AC8)', () => {
    const clock = clockAtMinute(6);
    const game = new FakeGame({ room: 'technicalUniversity', from: 'universityStreet' }, { clock });
    goThroughTrainDoors(game, 'secondTrainBack');
    jump(game, clock, 2 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'stationSquare2');
    goThrough(game, 'left', 'passage');
    goThrough(game, 'left', 'stationSquare');
    jumpToMinute(game, clock, 6);
    goThroughTrainDoors(game, 'firstTrainBack');
    jump(game, clock, 8 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'varketili');
  });

  it('lets the player off and on at a station on the way (TECH-129 stops AC8)', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'firstTrainBack', from: 'stationSquare' }, { clock });
    jump(game, clock, LEG_MS + MINUTE_MS);
    expect(words(game), 'the sign at the first stop').toContain(stations.marjanishvili);
    goThroughTrainDoors(game, 'marjanishvili');
    jumpToMinute(game, clock, 6);
    goThroughTrainDoors(game, 'firstTrainBack');
    jump(game, clock, LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'rustaveli');
  });

  it('stands at a platform five minutes after the full ten, and the train that goes on at the full ten (TECH-129 stops AC8)', () => {
    const start = clockAtMinute(1);
    const end = new FakeGame({ room: 'technicalUniversity', from: 'universityStreet' }, { clock: start });
    walkTo(end, 'trainDoor');
    expect(isHandAt(end, 'trainDoor'), 'the hand at the end of the line, minute 1').toBe(false);
    jumpToMinute(end, start, 6);
    expect(isHandAt(end, 'trainDoor'), 'the hand at the end of the line, minute 6').toBe(true);

    for (const { minute, train } of [
      { minute: 1, train: 'firstTrain' },
      { minute: 6, train: 'firstTrainBack' },
    ] as const) {
      goThroughTrainDoors(new FakeGame({ room: 'isani', from: 'isaniStreet' }, { clock: clockAtMinute(minute) }), train);
    }
  });

  it('is on the sign of a platform with its last station and its time, when it is the next one (TECH-129 stops AC8)', () => {
    expectSign('isani', 'isaniStreet', 1, [stations.isani, stations.stationSquare, '8:00']);
    expectSign('isani', 'isaniStreet', 4.5, [stations.isani, stations.varketili, '8:05']);
    expectSign('isani', 'isaniStreet', 6, [stations.isani, stations.varketili, '8:05']);
    expectSign('tsereteli', 'tsereteliStreet', 6, [stations.tsereteli, stations.stationSquare, '8:05']);
    expectSign('tsereteli', 'tsereteliStreet', 9, [stations.tsereteli, stations.technicalUniversity, '8:10']);
    expectSign('stationSquare', 'passage', 1, [stations.stationSquare, '8:05']);
    expectSign('technicalUniversity', 'universityStreet', 1, [stations.technicalUniversity, '8:05']);
  });
});
