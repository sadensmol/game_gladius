import { describe, expect, it, vi } from 'vitest';

import { GIRL_GI, MUG } from '../../assets';
import { GameClock, MINUTE_MS as CLOCK_MINUTE_MS } from '../../game-clock';
import { isTrainOpen, type TrainName, type WayStation } from '../../metro';
import { handPlace, type RoomName } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { FakeGame, IPAD_LANDSCAPE, ROOM_HEIGHT } from '../club-entrance/fake-game';
import { DOOR_TIME_MS, expectHand, expectPicture, isHandAt, jump, LEG_MS, MINUTE_MS, tapHand, words } from './moves';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

// from the middle of a hand to the middle of a character that it shows to, in the 800x600 room
const HAND_REACH = 75;
// half the train doors, a gap and half a character, with some space
const BESIDE_DOORS = 300;

type Ride = { readonly train: TrainName; readonly from: RoomName; readonly stops: readonly WayStation[] };

const RIDES: readonly Ride[] = [
  { train: 'firstTrain', from: 'varketili', stops: ['samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili'] },
  { train: 'secondTrain', from: 'stationSquare2', stops: ['tsereteli'] },
];

function inTrain({ train, from }: Ride): { readonly game: FakeGame; readonly clock: GameClock } {
  const clock = new GameClock();
  return { game: new FakeGame({ room: train, from, carried: 'mug', kimonoOn: true }, { clock }), clock };
}

describe('the doors of a train', () => {
  it('stand open for two minutes at each station, not at the first one, and for ever at the last (TECH-129 stops AC1)', () => {
    for (const { train, stops } of RIDES) {
      const lastStop = stops.length + 1;
      for (let minute = 0.5; minute < 3 * lastStop + 5; minute += 1) {
        const stop = Math.floor(minute / 3);
        const isOpen = stop >= lastStop || (stop > 0 && minute % 3 < 2);
        expect(isTrainOpen(minute * CLOCK_MINUTE_MS, train), `${train} after ${minute} minutes`).toBe(isOpen);
      }
    }
  });

  it('lead to the platform of the station on the sign, beside the train, with the same clothes and thing (TECH-129 stops AC3)', () => {
    for (const ride of RIDES) {
      ride.stops.forEach((station, index) => {
        const { game, clock } = inTrain(ride);
        jump(game, clock, (index + 1) * LEG_MS + MINUTE_MS);
        expect(words(game), `${ride.train}: the sign`).toContain(TEXTS.ka.stations[station]);
        expectHand(game, 'trainDoor');
        tapHand(game, 'trainDoor');
        game.run(DOOR_TIME_MS);

        expect(game.room, `${ride.train}: behind the doors`).toBe(station);
        expectPicture(game, MUG);
        expectPicture(game, GIRL_GI);
        const { width, height } = IPAD_LANDSCAPE;
        const away = Math.abs(game.bodyMiddle().x - handPlace('trainDoor', width, height).x) / (height / ROOM_HEIGHT);
        expect(away, `${station}: out of reach of the train doors`).toBeGreaterThan(HAND_REACH);
        expect(away, `${station}: beside the train doors`).toBeLessThan(BESIDE_DOORS);
      });
    }
  });

  it('let out a player who taps just before they close, and not one who taps after (TECH-129 stops AC3)', () => {
    for (const { seconds, opened } of [
      { seconds: 14.9, opened: ['samgori'] },
      { seconds: 15.1, opened: [] },
    ] as const) {
      const { game, clock } = inTrain({ train: 'firstTrain', from: 'varketili', stops: [] });
      jump(game, clock, seconds * 1_000);
      expect(isHandAt(game, 'trainDoor'), `the hand after ${seconds} s`).toBe(opened.length > 0);
      tapHand(game, 'trainDoor');
      jump(game, clock, MINUTE_MS);
      game.run(DOOR_TIME_MS);
      expect(game.opened, `places opened by a tap after ${seconds} s`).toEqual(opened);
    }
  });
});
