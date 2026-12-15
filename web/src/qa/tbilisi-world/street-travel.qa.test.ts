import { afterEach, describe, expect, it, vi } from 'vitest';

import { MUG } from '../../assets';
import type { Station } from '../../metro';
import { onNotice, type Notice } from '../../notices';
import { roomScale } from '../../scenes/room-geometry';
import { FakeGame } from '../club-entrance/fake-game';
import { clockAt } from '../club-entrance/clock-at';
import { approach, portal, portalHand, travel } from './observations';

vi.mock('phaser', () => ({ Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } }, Scene: class {} }));
afterEach(() => vi.restoreAllMocks());

const STOPS: readonly Station[] = ['varketili', 'samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare', 'tsereteli', 'technicalUniversity'];
const notices: Notice[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });

describe('travel through actual scrolling street portals', () => {
  it('round-trips every home stop and city sight and keeps the reversed club route and restaurant', () => {
    for (const homeStop of STOPS) {
      const game = new FakeGame({ room: 'street', from: 'ground', kimonoOn: true, carried: 'mug' }, { size: { width: 800, height: 600 }, player: { homeStop } });
      const entrance = portal(game, 'door', homeStop);
      const initial = entrance.x;
      game.holdButton('right', 12_000, 100);
      expect(entrance.x, `${homeStop}: the metro remains a real world portal after scrolling`).toBeLessThan(initial - 400);
      travel(game, 'door', homeStop, homeStop);
      travel(game, 'leftDoor', 'street', homeStop);
      expect(game.pictures(MUG)).toHaveLength(1);
      travel(game, 'leftDoor', 'ground', homeStop);
      travel(game, 'leftDoor', 'street', homeStop);
      if (homeStop !== 'technicalUniversity') {
        const city = new FakeGame({ room: `${homeStop}Street`, from: homeStop, kimonoOn: true }, { size: { width: 800, height: 600 }, player: { homeStop: homeStop === 'varketili' ? 'isani' : 'varketili' } });
        travel(city, 'door', `${homeStop}Sight`);
        travel(city, 'leftDoor', `${homeStop}Street`);
        travel(city, 'leftDoor', homeStop);
      }
    }
    const club = new FakeGame({ room: 'universityStreet', from: 'technicalUniversity', kimonoOn: true, carried: 'mug' }, { clock: clockAt('tuesday', 9), size: { width: 800, height: 600 } });
    travel(club, 'door', 'clubStreet');
    travel(club, 'restaurant', 'mcdonalds');
    travel(club, 'leftDoor', 'clubStreet');
    travel(club, 'leftDoor', 'club');
    club.run(180_000, 100);
    travel(club, 'door', 'clubStreet');
    travel(club, 'door', 'universityStreet');
    travel(club, 'leftDoor', 'technicalUniversity');
    expect(club.pictures(MUG)).toHaveLength(1);
  });

  it('refuses a visible distant entrance after scrolling and accepts repeated nearby taps only once', () => {
    notices.length = 0;
    const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { size: { width: 800, height: 600 } });
    const entrance = portal(game, 'leftDoor');
    const initial = entrance.x;
    game.holdButton('right', 4_000, 50);
    expect(entrance.x).toBeLessThan(initial - 400);
    approach(game, 'leftDoor');
    game.holdButton('right', 450, 50);
    const target = portal(game, 'leftDoor');
    game.tap({ x: target.x + target.displayWidth / 2, y: target.y + target.displayHeight * 0.8 });
    game.run(1_000, 50);
    expect(notices, 'the refusal is explicit, not a missing transition').toContain('comeCloser');
    expect(game.room).toBe('samgoriStreet');
    const hand = approach(game, 'leftDoor');
    for (let tap = 0; tap < 3; tap += 1) game.tap(hand);
    game.run(1_000, 50);
    expect(game.opened).toEqual(['samgori']);
  });

  it('returns from school beside the matching doorway on both scrolled Avlabari streets with the carried item', () => {
    for (const room of ['street', 'avlabariStreet'] as const) {
      const game = new FakeGame({ room, from: room === 'street' ? 'ground' : 'avlabari', kimonoOn: true, carried: 'mug' }, { size: { width: 800, height: 600 }, player: { homeStop: room === 'street' ? 'avlabari' : 'varketili' } });
      const school = portal(game, 'school', 'avlabari');
      const initial = school.x;
      game.holdButton('right', 12_000, 100);
      expect(school.x, `${room}: school belongs to the scrolling world`).toBeLessThan(initial - 400);
      travel(game, 'school', 'school98', 'avlabari');
      travel(game, 'leftDoor', room);
      const returned = portal(game, 'school', 'avlabari');
      expect(Math.abs(game.bodyMiddle().x - returned.x), 'arrival is beside this facade, not the viewport end').toBeLessThan(returned.displayWidth + game.body().displayWidth);
      expect(portalHand(game, returned), 'arrival clears the doorway reach').toBeUndefined();
      expect(game.pictures(MUG)).toHaveLength(1);
    }
  });

  it('preserves the school return world position across rotation and refuses immediate reentry from beside the door', () => {
    notices.length = 0;
    const game = new FakeGame({ room: 'avlabariStreet', from: 'avlabari', kimonoOn: true }, { size: { width: 800, height: 600 } });
    const school = portal(game, 'school');
    const initial = school.x;
    game.holdButton('right', 12_000, 100);
    expect(school.x).toBeLessThan(initial - 400);
    travel(game, 'school', 'school98');
    travel(game, 'leftDoor', 'avlabariStreet');
    const before = game.bodyMiddle().x - portal(game, 'school').x;
    game.resize({ width: 390, height: 844 });
    game.run(20);
    const returned = portal(game, 'school');
    expect((game.bodyMiddle().x - returned.x) / roomScale(390, 844)).toBeCloseTo(before, 2);
    game.tap({ x: returned.x + returned.displayWidth / 2, y: returned.y + returned.displayHeight * 0.8 });
    game.run(1_000, 50);
    expect(notices).toContain('comeCloser');
    expect(game.room).toBe('avlabariStreet');
  });
});
