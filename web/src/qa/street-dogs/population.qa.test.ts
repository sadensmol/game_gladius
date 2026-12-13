import { afterEach, describe, expect, it, vi } from 'vitest';

import { PET_DOG_SITTING } from '../../assets';
import type { RoomName } from '../../scenes/training';
import { FakeGame } from '../club-entrance/fake-game';
import { goThrough } from '../metro-stops/moves';
import { BOY_PLAYER, FakeMeeting, meetIn, otherBodies } from '../together/fake-meeting';
import { ROSTERS, dogs, expectRoster } from './observations';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

afterEach(() => vi.restoreAllMocks());

describe('street dog populations', () => {
  for (const { station, ids } of ROSTERS) {
    it(`shows the named dogs on both ${station} city streets`, () => {
      const game = new FakeGame({ room: `${station}Street`, from: station });
      expectRoster(game, ids);
      goThrough(game, 'right', `${station}Sight`);
      expectRoster(game, ids);
      expect(game.texts().join(' ')).not.toMatch(/bukhanka|chernops|bellops|tatushka|Буханка|Чернопс|Беллопс|Татушка/i);
    });

    it(`uses ${station} home routing even when the chosen pet is a dog`, () => {
      const game = new FakeGame({ room: station, from: 'firstTrain', kimonoOn: true }, { player: { homeStop: station, pet: 'dog', petName: 'Home pet' } });
      goThrough(game, 'left', 'street');
      expectRoster(game, ids);
      expect(game.pictures(PET_DOG_SITTING), 'the household dog is not the street population').toHaveLength(0);
      goThrough(game, 'left', 'ground');
      expectRoster(game, []);
      goThrough(game, 'left', 'street');
      expectRoster(game, ids);
    });
  }

  it('keeps dogs local while a real online player joins and leaves', () => {
    const meeting = new FakeMeeting();
    meetIn(meeting);
    const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori' });
    expectRoster(game, ['bukhanka', 'chernops']);
    expect(otherBodies(game)).toHaveLength(0);
    meeting.players = [BOY_PLAYER];
    for (let step = 0; step < 10 && otherBodies(game).length !== 1; step += 1) game.run(20);
    expect(otherBodies(game)).toHaveLength(1);
    expectRoster(game, ['bukhanka', 'chernops']);
    expect(meeting.players).toEqual([BOY_PLAYER]);
    expect(meeting.sent.length).toBeGreaterThan(0);
    for (const { place, character } of meeting.sent) {
      expect(place).toBe('samgoriStreet');
      expect(character).toEqual({ x: expect.any(Number), pose: 'stand', gender: 'girl', age: 30, kimono: 'white', belt: 'white' });
    }
    meeting.players = [];
    game.run(20);
    expect(otherBodies(game)).toHaveLength(0);
    expectRoster(game, ['bukhanka', 'chernops']);
    expect(meeting.given).toEqual([]);
  });

  it('does not populate unrelated streets, platforms or indoor rooms from the home stop', () => {
    expectRoster(new FakeGame({ room: 'street' }, { player: { homeStop: 'samgori', pet: 'none' } }), ['bukhanka', 'chernops']);
    const emptyRooms: readonly RoomName[] = [
      'varketiliStreet', 'varketiliSight', 'isaniStreet', 'isaniSight',
      'universityStreet', 'clubStreet', 'samgori', 'aragveli300', 'libertySquare',
      'bedroom', 'hall', 'kitchen', 'ground', 'club', 'mcdonalds',
    ];
    for (const room of emptyRooms) {
      const game = new FakeGame({ room }, { player: { homeStop: 'samgori', pet: 'dog' } });
      expectRoster(game, []);
      game.run(200);
      expect(dogs(game), `${room}: no delayed street dogs`).toHaveLength(0);
      if (room === 'hall') expect(game.pictures(PET_DOG_SITTING)).toHaveLength(1);
    }
    expectRoster(new FakeGame({ room: 'street' }, { player: { homeStop: 'varketili' } }), []);
  });
});
