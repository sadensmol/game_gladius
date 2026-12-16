import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { onNotice, type Notice } from '../../notices';
import { schoolRoomBoxes } from '../../scenes/school-environment';
import { actionBounds, cafeGame, standAtSchoolObject } from './interaction-game';

vi.mock('phaser', () => ({ Scene: class {}, Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) } }));

const notices: Notice[] = [];
onNotice(notice => { if (notice !== undefined) notices.push(notice); });
const games: ReturnType<typeof cafeGame>[] = [];
beforeEach(() => { notices.length = 0; });
afterEach(() => { for (const game of games.splice(0)) game.stop(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('real cafe drawing and interaction boundaries', () => {
  it.each(['seat', 'sink'] as const)('dispatches the actual displayed %s hand center while retaining distance and hidden-scene guards', object => {
    const game = cafeGame(); games.push(game);
    game.text(object === 'seat' ? 'Sit' : 'Wash hands');
    expect(notices).toContain('comeCloser');
    expect(game.waterVisible()).toBe(false);
    expect(game.words()).not.toContain('Get up');
    standAtSchoolObject(game, object);
    const target = schoolRoomBoxes(320, 568)[object];
    const hand = game.hands().find(circle => Math.abs(circle.x - target.x - target.width / 2) < 0.1);
    expect(hand, 'the product must actually draw the nearby hand').toBeDefined();
    if (hand === undefined) return;
    game.button('gameSettings');
    expect(game.hands()).toEqual([]);
    game.tap(hand);
    game.text('Back');
    expect(game.waterVisible()).toBe(false);
    expect(game.words()).not.toContain('Get up');
    game.tap(hand);
    game.run(20);
    if (object === 'seat') expect(game.words(), `tap the drawn seat hand at ${hand.x},${hand.y}`).toContain('Get up');
    else expect(game.waterVisible(), `tap the drawn sink hand at ${hand.x},${hand.y}`).toBe(true);
  });

  it('keeps actual seat/sink targets at least eight pixels apart and dispatches the seat edge instead of the sink', () => {
    const game = cafeGame(); games.push(game);
    standAtSchoolObject(game, 'seat');
    const seat = actionBounds(game, 'Sit'), sink = actionBounds(game, 'Wash hands');
    for (const box of [seat, sink]) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    const gap = Math.max(sink.left - seat.left - seat.width, seat.left - sink.left - sink.width,
      sink.top - seat.top - seat.height, seat.top - sink.top - sink.height);
    expect.soft(gap, `real competing targets: ${JSON.stringify({ seat, sink })}`).toBeGreaterThanOrEqual(8);
    const seatEdge = { x: seat.left + seat.width - 8, y: seat.top + 10 };
    game.tap(seatEdge);
    game.run(20);
    expect(game.words(), `the reachable seat must receive its actual edge point ${JSON.stringify(seatEdge)}`).toContain('Get up');
  });

  it.each([
    { hidden: false, input: 'pointer' }, { hidden: false, input: 'Space' },
    { hidden: true, input: 'pointer' }, { hidden: true, input: 'Space' },
  ])('keeps occupied-seat Get up reachable after rotation hidden=$hidden with $input', ({ hidden, input }) => {
    const game = cafeGame(); games.push(game);
    standAtSchoolObject(game, 'seat');
    game.text('Sit');
    expect(game.words()).toContain('Get up');
    if (hidden) game.button('gameSettings');
    game.resize({ width: 568, height: 320 });
    if (hidden) { expect(game.hands()).toEqual([]); game.text('Back'); }
    game.run(20);
    const seat = schoolRoomBoxes(568, 320).seat;
    expect.soft(game.hands().some(hand => Math.abs(hand.x - seat.x - seat.width / 2) < 0.1), 'occupied-seat hand must follow the chair after rotation').toBe(true);
    if (input === 'pointer') game.text('Get up');
    else { game.key('Space'); game.key('Space', 'keyup'); }
    game.run(20);
    expect(game.words(), 'an occupied seat must allow Get up without requiring the old standing position to reach the reprojected chair').toContain('Sit');
  });
});
