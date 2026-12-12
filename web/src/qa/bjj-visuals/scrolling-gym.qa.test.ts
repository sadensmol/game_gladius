import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { CLUB_DOOR } from '../../assets';
import { boxOf, type Shown } from '../club-entrance/fake-game';
import { comeIn } from '../club-warm-up/warm-up-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const WALK_MS = 20_000;
const FRAME_MS = 40;

afterEach(() => { vi.unstubAllGlobals(); });

describe('enlarged club world', () => {
  it('walks beyond one viewport and returns to the projected exit hand', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'en', setItem: () => undefined });
    const game = comeIn({ size: DESKTOP, hasSounds: false });
    const player = game.body();
    for (let elapsed = 0; elapsed < 120_000 && !game.texts().includes('Practice'); elapsed += 100) game.run(100);
    expect(game.texts()).toContain('Practice');
    const door = game.pictures(CLUB_DOOR)[0];
    assert(door !== undefined);
    const scale = Math.min(DESKTOP.width / 800, DESKTOP.height / 600);

    game.holdButton('right', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    const atRight = (player.x + player.displayWidth / 2 - door.x - door.displayWidth / 2) / scale;
    game.holdButton('left', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    const atLeft = (player.x + player.displayWidth / 2 - door.x - door.displayWidth / 2) / scale;

    expect(atRight - atLeft, 'world travel must exceed one original viewport').toBeGreaterThan(DESKTOP.width / scale);
    expect(door.x, 'the right-end door must pan out of view when walking left').toBeGreaterThan(DESKTOP.width);
    game.holdButton('left', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    expect((player.x + player.displayWidth / 2 - door.x - door.displayWidth / 2) / scale).toBeCloseTo(atLeft, 5);
    game.holdButton('right', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    expect((player.x + player.displayWidth / 2 - door.x - door.displayWidth / 2) / scale).toBeCloseTo(atRight, 5);

    const box = boxOf(door);
    const hand = game.shown().find((shown) => shown.kind === 'circle' && shown.interactive
      && shown.x > box.left && shown.x < box.left + box.width && shown.y > box.top && shown.y < box.top + box.height);
    assert(hand !== undefined, 'the exit hand must sit on the actual projected door');
    game.tap({ x: hand.x, y: hand.y });
    for (let elapsed = 0; elapsed < 2_000 && game.room === 'club'; elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(game.room).toBe('clubStreet');
  });

  it('preserves the player-to-door world distance across unlike viewports and a zero-sized interruption', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'en', setItem: () => undefined });
    const game = comeIn({ size: DESKTOP, hasSounds: false });
    const player = game.body();
    for (let elapsed = 0; elapsed < 120_000 && !game.texts().includes('Practice'); elapsed += 100) game.run(100);
    expect(game.texts()).toContain('Practice');
    game.holdButton('left', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    const door = game.pictures(CLUB_DOOR)[0];
    assert(door !== undefined);
    const distance = (person: Shown, landmark: Shown, scale: number): number =>
      (person.x + person.displayWidth / 2 - landmark.x - landmark.displayWidth / 2) / scale;
    const before = distance(player, door, Math.min(DESKTOP.width / 800, DESKTOP.height / 600));

    game.resize(PHONE);
    game.run(FRAME_MS);
    expect(distance(player, door, Math.min(PHONE.width / 800, PHONE.height / 600)), 'rotation changes projection, not world position').toBeCloseTo(before, 5);
    expect(before, 'the left wall remains separated from the far exit by the enlarged world').toBeLessThan(-1600);
    game.resize({ width: 0, height: 0 });
    game.run(500);
    game.resize(DESKTOP);
    game.run(FRAME_MS);
    expect(distance(player, door, Math.min(DESKTOP.width / 800, DESKTOP.height / 600))).toBeCloseTo(before, 5);
    game.holdButton('right', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    expect(distance(player, door, Math.min(DESKTOP.width / 800, DESKTOP.height / 600))).toBeGreaterThan(-100);
  });
});
