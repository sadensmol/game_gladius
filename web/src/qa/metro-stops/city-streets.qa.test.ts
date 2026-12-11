import { describe, expect, it, vi } from 'vitest';

import { SIGHTS } from '../../assets';
import { WAY_STATIONS } from '../../metro';
import type { RoomName } from '../../scenes/training';
import { type End, FakeGame } from '../club-entrance/fake-game';
import { expectDoorOnlyInFront, expectPicture, goThrough } from './moves';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

type DoorCase = { readonly room: RoomName; readonly from: RoomName; readonly end: End; readonly to: RoomName };

function expectEachOnlyInFront(doors: readonly DoorCase[]): void {
  for (const { room, from, end, to } of doors) {
    expectDoorOnlyInFront(new FakeGame({ room, from }), end, to);
  }
}

describe('the city over a station on the way', () => {
  it('has two streets, the second one with its sight, and the way back to the platform (TECH-129 stops AC4)', () => {
    for (const station of WAY_STATIONS) {
      const game = new FakeGame({ room: station, from: station === 'tsereteli' ? 'secondTrain' : 'firstTrain' });
      goThrough(game, 'left', `${station}Street`);
      goThrough(game, 'right', `${station}Sight`);
      expectPicture(game, SIGHTS[station]);
      goThrough(game, 'right', `${station}Street`);
      goThrough(game, 'left', station);
    }
  });

  it('opens its stairs and its corner only in front of them, and once (TECH-129 stops AC4)', () => {
    expectEachOnlyInFront([
      { room: 'samgori', from: 'firstTrain', end: 'left', to: 'samgoriStreet' },
      { room: 'samgoriStreet', from: 'samgori', end: 'right', to: 'samgoriSight' },
      { room: 'samgoriSight', from: 'samgoriStreet', end: 'right', to: 'samgoriStreet' },
      { room: 'samgoriStreet', from: 'samgoriSight', end: 'left', to: 'samgori' },
    ]);
  });
});

describe('the city over Station Square', () => {
  it('is up the stairs of the first platform, and the passage is there after the way back (TECH-129 stops AC5)', () => {
    const game = new FakeGame({ room: 'stationSquare', from: 'firstTrain' });
    goThrough(game, 'left', 'stationSquareStreet');
    goThrough(game, 'right', 'stationSquareSight');
    expectPicture(game, SIGHTS.stationSquare);
    goThrough(game, 'right', 'stationSquareStreet');
    goThrough(game, 'left', 'stationSquare');
    goThrough(game, 'right', 'passage');
    expect(game.opened, 'places on the way').toHaveLength(5);
  });

  it('opens only in front of its stairs, and once (TECH-129 stops AC5)', () => {
    expectEachOnlyInFront([
      { room: 'stationSquare', from: 'passage', end: 'left', to: 'stationSquareStreet' },
      { room: 'stationSquareStreet', from: 'stationSquareSight', end: 'left', to: 'stationSquare' },
    ]);
  });
});
