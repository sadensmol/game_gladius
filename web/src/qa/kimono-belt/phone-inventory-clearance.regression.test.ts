import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { WORN_BELT_WHITE } from '../../assets';
import { emptyInventory } from '../../inventory';
import { buttonLayout } from '../../scenes/training';
import { type Box, boxOf, FakeGame, type Shown } from '../club-entrance/fake-game';
import { use } from '../metro-stops/moves';
import { recordPhoneInventory } from './phone-inventory-fixture';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const PHONE = { width: 390, height: 844 };
const DRESSED_X = 194.103;
const FRAME = 400;
// Independent artwork ink bounds; deriving these from HUD placement would hide this defect.
const FRONT_BELT = { left: 138.5, top: 220.5, width: 123, height: 63 };
const SIDE_BELT = { left: 151.5, top: 220.5, width: 99, height: 63 };
const STANDING_HANDS = [
  { left: 100, top: 260, width: 24, height: 24 },
  { left: 276, top: 260, width: 24, height: 24 },
];

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function intersects(a: Box, b: Box): boolean {
  return a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;
}

function project(body: Shown, ink: Box, flip: boolean): Box {
  return {
    left: body.x + ((flip ? FRAME - ink.left - ink.width : ink.left) / FRAME - body.originX) * body.displayWidth,
    top: body.y + (ink.top / FRAME - body.originY) * body.displayHeight,
    width: ink.width / FRAME * body.displayWidth,
    height: ink.height / FRAME * body.displayHeight,
  };
}

describe('phone inventory clears the worn belt (TECH-155 B1)', () => {
  it.each([
    { pose: 'front stop', leftMs: 500, rightMs: 0, x: 126.828, flip: false, side: false },
    { pose: 'left walk', leftMs: 180, rightMs: 0, x: 169.884, flip: true, side: true },
    { pose: 'right reversal', leftMs: 500, rightMs: 180, x: 151.047, flip: false, side: true },
  ])('keeps visible slots and caption off the belt and hands at $pose without merging touch targets', (sample) => {
    const recordings = recordPhoneInventory();
    const game = new FakeGame({ room: 'toilet', from: 'bedroom', inventory: emptyInventory() }, {
      size: PHONE, hasSounds: false, player: { gender: 'girl', age: 18, kimono: 'black', belt: 'white' },
    });
    use(game, 'wardrobe');
    use(game, 'kimono');
    expect(game.pictures(WORN_BELT_WHITE)).toHaveLength(1);
    for (let steps = 0; steps < 500 && Math.abs(game.body().x - DRESSED_X) > 0.15; steps += 1) {
      const distance = DRESSED_X - game.body().x;
      const ms = Math.abs(distance) > 3 ? 20 : 1;
      game.holdButton(distance < 0 ? 'left' : 'right', ms, ms);
    }
    game.run(40, 20);
    expect(game.body().x).toBeCloseTo(DRESSED_X, 0);
    game.holdButton('left', sample.leftMs, 20);
    if (!sample.side || sample.rightMs > 0) game.run(40, 20);
    if (sample.rightMs > 0) game.holdButton('right', sample.rightMs, 20);

    const body = game.body();
    const recording = recordings.at(-1) ?? expect.fail('the real room must create its drawing');
    expect(body.x, 'captured actor position, independent of inventory placement').toBeCloseTo(sample.x, 0);
    expect(body.displayWidth).toBeCloseTo(224.25, 3);
    expect(body.displayHeight).toBeCloseTo(224.25, 3);
    expect(body.angle).toBe(0);
    expect(body.key).toBe(sample.side ? 'room-girl-moving-side' : 'room-girl');
    expect(recording.flips.get(body.listeners)).toBe(sample.flip);
    const slots = recording.rectangles.filter(({ node, color, fillAlpha }) =>
      node.visible && node.alpha > 0 && node.interactive && color === 0xffffff && fillAlpha === 0.9);
    expect(slots, 'four visible usable empty slots must remain available').toHaveLength(4);
    const caption = game.shown().find((node) => node.kind === 'text' && node.text === 'Inventory · Empty');
    assert(caption !== undefined, 'the empty-inventory caption must remain visible');
    const regions = [{ name: 'belt ink', box: project(body, sample.side ? SIDE_BELT : FRONT_BELT, sample.flip) }];
    if (sample.side) {
      const hands = game.shown().filter((node) => node.kind === 'graphics' && node.x === body.x && node.y === body.y)
        .flatMap((node) => recording.circles.get(node.listeners) ?? [])
        .filter(({ radius, color }) => radius === 13 && color === 0xe0b48a);
      expect(hands, 'record the actual near hand, not the round interaction button').toHaveLength(1);
      const hand = hands[0] ?? expect.fail('missing physical near hand');
      regions.push({ name: 'near-hand ink', box: project(body, {
        left: hand.x - hand.radius, top: hand.y - hand.radius, width: 2 * hand.radius, height: 2 * hand.radius,
      }, false) });
    } else {
      for (const hand of STANDING_HANDS) regions.push({ name: 'standing-hand ink', box: project(body, hand, false) });
    }
    const paint = [...slots.map(({ node }, index) => ({ name: `slot ${index + 1}`, box: boxOf(node) })),
      { name: 'inventory caption', box: boxOf(caption) }];
    expect.soft(paint.flatMap((hud) => regions.filter((region) => intersects(hud.box, region.box))
      .map((region) => ({ hud: hud.name, actor: region.name, hudBox: hud.box, actorBox: region.box }))),
    `${sample.pose}: visible inventory paint must not cover independent belt/hand landmarks`).toEqual([]);

    const movement = (['left', 'right', 'up'] as const).map((name) => {
      const point = buttonLayout(PHONE.width, PHONE.height)[name];
      const node = game.shown().find((node) => node.kind === 'circle' && node.interactive && node.x === point.x && node.y === point.y);
      assert(node !== undefined, `the actual ${name} control remains usable`);
      return node;
    });
    const targets = [...slots.map(({ node }) => node), ...movement];
    for (const [index, node] of targets.entries()) {
      const box = boxOf(node);
      expect(box.width, 'minimum touch width').toBeGreaterThanOrEqual(44);
      expect(box.height, 'minimum touch height').toBeGreaterThanOrEqual(44);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.left + box.width).toBeLessThanOrEqual(PHONE.width);
      expect(box.top + box.height).toBeLessThanOrEqual(PHONE.height);
      expect(node.listeners.some(({ event }) => event === 'pointerdown'), 'the usable target retains its pointer handler').toBe(true);
      for (const other of targets.slice(index + 1)) expect(intersects(box, boxOf(other)), 'separate inventory and movement hit regions').toBe(false);
      const top = game.shown().filter((other) => other.interactive && (other.kind === 'circle'
        ? Math.hypot(node.x - other.x, node.y - other.y) <= other.displayWidth / 2
        : node.x >= other.x - other.originX * other.displayWidth && node.x <= other.x + (1 - other.originX) * other.displayWidth
          && node.y >= other.y - other.originY * other.displayHeight && node.y <= other.y + (1 - other.originY) * other.displayHeight)).at(-1);
      expect(top?.listeners, 'the intended control receives the center touch, not an overlapping object').toBe(node.listeners);
    }
  });
});
