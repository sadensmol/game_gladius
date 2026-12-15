import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PLATE, WORN_BELT_GREY_WHITE, WORN_BELT_WHITE } from '../../assets';
import { handPlace } from '../../scenes/training';
import { FakeGame } from '../club-entrance/fake-game';
import { type MovementDrawing, recordMovementDrawing } from './movement-rendering-fixture';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const SIZE = { width: 1280, height: 720 };
const FRAME_MS = 20;
const CYCLE_MS = 2_000;

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function expectClothingOrder(drawing: MovementDrawing): void {
  const order = drawing.nodes.sort((a, b) => a.depth - b.depth).filter((node) => node.visible && node.alpha > 0);
  const body = order.find((node) => /^room-girl-moving-side$/.test(node.key)) ?? expect.fail('missing side-facing player');
  const clothes = order.find((node) => node.key === 'room-girl-gi-moving-side') ?? expect.fail('missing side-facing kimono');
  const belt = order.find((node) => [WORN_BELT_WHITE, WORN_BELT_GREY_WHITE].some(({ key }) => node.key === `room-${key}`)) ?? expect.fail('missing selected belt');
  const arms = order.filter((node) => node.kind === 'graphics' && node.x === body.x && node.y === body.y);
  const near = arms.filter((node) => drawing.circles.get(node)?.some(({ radius, color }) => radius === 13 && color === 0xe0b48a));
  const far = arms.filter((node) => drawing.circles.get(node)?.some(({ radius, color }) => radius === 13 && color === 0xc99b70));
  expect(near, 'identify the near hand by its actual skin-colored drawing, not graphics creation index').toHaveLength(1);
  expect(far, 'identify the shaded far hand separately from the interaction button').toHaveLength(1);
  expect(order.indexOf(far[0]!), 'far arm stays behind the torso').toBeLessThan(order.indexOf(body));
  expect(order.indexOf(body), 'kimono covers the torso').toBeLessThan(order.indexOf(clothes));
  expect(order.indexOf(clothes), 'belt covers the kimono waist').toBeLessThan(order.indexOf(belt));
  expect(order.indexOf(belt), 'the swinging near hand must occlude the waist belt, not wear belt paint').toBeLessThan(order.indexOf(near[0]!));
}

describe('actor-local belt and arm order (TECH-155)', () => {
  it('keeps the waist belt between the torso and near hand through both walking cycles', () => {
    const recordings = recordMovementDrawing();
    const game = new FakeGame({ room: 'hall', kimonoOn: true }, {
      size: SIZE, hasSounds: false, player: { gender: 'girl', age: 18, kimono: 'black', belt: 'white' },
    });
    const drawing = recordings.at(-1) ?? expect.fail('missing scene drawing');
    for (const direction of ['left', 'right'] as const) {
      for (let elapsed = 0; elapsed < CYCLE_MS; elapsed += FRAME_MS) {
        game.holdButton(direction, FRAME_MS, FRAME_MS);
        expectClothingOrder(drawing);
      }
      game.run(FRAME_MS, FRAME_MS);
    }
  });

  it('keeps a lazily dressed belt below the near hand when a carried plate already exists', () => {
    const recordings = recordMovementDrawing();
    const game = new FakeGame({ room: 'toilet', from: 'bedroom', carried: 'plate' }, {
      size: SIZE, hasSounds: false, player: { gender: 'girl', age: 18, kimono: 'black', belt: 'grey-white' },
    });
    expect(game.pictures(PLATE)).toHaveLength(1);
    expect(game.pictures(WORN_BELT_GREY_WHITE)).toHaveLength(0);
    game.walk('right');
    game.tap(handPlace('wardrobe', SIZE.width, SIZE.height));
    game.tap(handPlace('kimono', SIZE.width, SIZE.height));
    expect(game.pictures(WORN_BELT_GREY_WHITE), 'the ordinary wardrobe action equips the selected belt').toHaveLength(1);
    const drawing = recordings.at(-1) ?? expect.fail('missing scene drawing');
    for (const direction of ['left', 'right', 'left'] as const) {
      game.holdButton(direction, FRAME_MS, FRAME_MS);
      expectClothingOrder(drawing);
      game.resize({ width: 390, height: 844 });
      game.holdButton(direction, FRAME_MS, FRAME_MS);
      expectClothingOrder(drawing);
      game.resize(SIZE);
    }
  });
});
