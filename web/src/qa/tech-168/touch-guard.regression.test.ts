import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { STREET_CORNER } from '../../assets';
import { roomScale } from '../../scenes/room-geometry';
import { streetBox } from '../../scenes/street-world';
import { FakeRunGame, type Shown, stubEnglishStorage, type SyntheticPointer } from '../tech-161/run-game';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const SAMPLE_MS = 100;
const TOUCH_COOLDOWN_MS = 400;
const EXPECTED_RUN_RATIO = 7;
const RATIO_PRECISION = 1;

function streetWorldX(game: FakeRunGame): number {
  const corner = game.pictures(STREET_CORNER)[0];
  expect(corner, 'street corner anchor must be rendered').toBeDefined();
  const scale = roomScale(game.window.width, game.window.height);
  expect(scale).toBeGreaterThan(0);
  return (game.bodyMiddleX() - (corner?.x ?? 0)) / scale + streetBox(game.room ?? 'samgoriStreet', 'door').x;
}

function directionCircle(game: FakeRunGame, direction: 'left' | 'right'): Shown {
  const point = game.buttonCenter(direction);
  const target = game
    .shown()
    .filter((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - point.x, shown.y - point.y) <= shown.displayWidth / 2)
    .at(-1);
  expect(target, `expected interactive ${direction} button circle`).toBeDefined();
  return target ?? expect.fail(`missing ${direction} button circle`);
}

function dispatchPointer(target: Shown, event: 'pointerdown' | 'pointerup' | 'pointerout', pointer: SyntheticPointer): void {
  const eventData = { stopPropagation: () => undefined };
  for (const { handler, context } of target.listeners.filter((listener) => listener.event === event)) {
    handler.call(context, pointer, 0, 0, eventData);
  }
}

function mousePointer(game: FakeRunGame, pointerId: number): SyntheticPointer {
  return {
    id: pointerId,
    pointerId,
    wasTouch: false,
    wasCanceled: false,
    downTime: game.nowMs,
    upTime: 0,
    time: game.nowMs,
    event: { timeStamp: game.nowMs },
  };
}

function mouseButtonDown(game: FakeRunGame, direction: 'left' | 'right', pointerId: number): SyntheticPointer {
  const pointer = mousePointer(game, pointerId);
  dispatchPointer(directionCircle(game, direction), 'pointerdown', pointer);
  return pointer;
}

function mouseButtonUp(game: FakeRunGame, direction: 'left' | 'right', pointer: SyntheticPointer): void {
  pointer.upTime = game.nowMs;
  pointer.time = game.nowMs;
  pointer.event = { timeStamp: game.nowMs };
  const target = directionCircle(game, direction);
  dispatchPointer(target, 'pointerup', pointer);
  dispatchPointer(target, 'pointerout', pointer);
}

function measureMouseWalk(game: FakeRunGame, direction: 'left' | 'right', pointerId: number): number {
  const before = streetWorldX(game);
  const pointer = mouseButtonDown(game, direction, pointerId);
  game.run(SAMPLE_MS);
  mouseButtonUp(game, direction, pointer);
  return Math.abs(streetWorldX(game) - before);
}

beforeEach(() => {
  vi.useFakeTimers();
  stubEnglishStorage();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TECH-168 non-touch pointer guard regressions', () => {
  it('keeps rapid non-touch (wasTouch: false) double-presses at 1x walking speed in both directions', () => {
    // Fails if non-touch mouse double-clicks arm or trigger touch double-tap running.
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureMouseWalk(game, 'right', 1);
    expect(walk, 'baseline non-touch walk').toBeGreaterThan(10);
    game.run(TOUCH_COOLDOWN_MS);

    for (const [index, direction] of (['right', 'left'] as const).entries()) {
      const first = mouseButtonDown(game, direction, 10 + index * 2);
      game.run(100);
      mouseButtonUp(game, direction, first);
      game.run(100);

      const beforeSecond = streetWorldX(game);
      const second = mouseButtonDown(game, direction, 11 + index * 2);
      game.run(SAMPLE_MS);
      mouseButtonUp(game, direction, second);

      expect(
        Math.abs(streetWorldX(game) - beforeSecond) / walk,
        `rapid non-touch double-press ${direction} stays at 1x walk`,
      ).toBeCloseTo(1, RATIO_PRECISION);
      game.run(TOUCH_COOLDOWN_MS);
    }
  });

  it('keeps a touch tap followed within 300ms by a non-touch (wasTouch: false) press at 1x walking speed', () => {
    // Fails if pointer.wasTouch === true is missing on the second-press check in training.ts.
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureMouseWalk(game, 'right', 1);
    expect(walk, 'baseline non-touch walk').toBeGreaterThan(10);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 2);
    game.run(100);
    game.buttonUp('right', 2);
    game.run(100);

    const beforeMouse = streetWorldX(game);
    const mouse = mouseButtonDown(game, 'right', 3);
    game.run(SAMPLE_MS);
    mouseButtonUp(game, 'right', mouse);
    expect((streetWorldX(game) - beforeMouse) / walk, 'non-touch second press after touch tap stays at 1x walk').toBeCloseTo(
      1,
      RATIO_PRECISION,
    );

    game.run(100);
    const beforeFollowUpTouch = streetWorldX(game);
    game.buttonDown('right', 4);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 4);
    expect((streetWorldX(game) - beforeFollowUpTouch) / walk, 'touch press after non-touch release stays at 1x walk').toBeCloseTo(
      1,
      RATIO_PRECISION,
    );
  });

  it('runs at 7x when desktop Ctrl is held with a non-touch (wasTouch: false) on-screen button hold and restores 1x on Ctrl release', () => {
    // Fails if the touch-only double-tap guard blocks desktop Ctrl with a non-touch on-screen button hold.
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureMouseWalk(game, 'right', 1);
    expect(walk, 'baseline non-touch walk').toBeGreaterThan(10);
    game.run(TOUCH_COOLDOWN_MS);

    game.keyDown('ControlLeft');
    const runStart = streetWorldX(game);
    const pointer = mouseButtonDown(game, 'right', 2);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - runStart) / walk, 'Ctrl with non-touch button hold runs at 7x').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );

    game.keyUp('ControlLeft');
    const walkStart = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - walkStart) / walk, 'releasing Ctrl while holding non-touch button restores 1x walk').toBeCloseTo(
      1,
      RATIO_PRECISION,
    );

    mouseButtonUp(game, 'right', pointer);
    const stoppedX = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'releasing non-touch button stops movement').toBe(stoppedX);
  });
});
