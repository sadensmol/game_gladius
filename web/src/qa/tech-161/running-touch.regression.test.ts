import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { STREET_CORNER } from '../../assets';
import { roomScale } from '../../scenes/room-geometry';
import { FakeRunGame, stubEnglishStorage } from './run-game';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const SAMPLE_MS = 200;
const TOUCH_COOLDOWN_MS = 400;
const EXPECTED_RUN_RATIO = 1.75;
const RATIO_PRECISION = 1;

function streetWorldX(game: FakeRunGame): number {
  const corner = game.pictures(STREET_CORNER)[0];
  expect(corner, 'street corner anchor must be rendered').toBeDefined();
  const scale = roomScale(game.window.width, game.window.height);
  expect(scale).toBeGreaterThan(0);
  return (game.bodyMiddleX() - (corner?.x ?? 0)) / scale;
}

function measureTouchWalk(game: FakeRunGame, direction: 'left' | 'right', pointerId = 1): number {
  const before = streetWorldX(game);
  game.buttonDown(direction, pointerId);
  game.run(SAMPLE_MS);
  game.buttonUp(direction, pointerId);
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

describe('TECH-161 touch and pointer running regressions', () => {
  it('runs on a same-frame double-tap with zero gap between release and second press', () => {
    // Fails if gap > 0 rejects a same-frame touch double-tap (gap === 0).
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 2);
    game.run(100);
    game.buttonUp('right', 2);

    const beforeRun = streetWorldX(game);
    game.buttonDown('right', 3);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - beforeRun) / walk, 'same-frame gap === 0 double-tap runs').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );

    game.buttonUp('right', 3);
    const afterRelease = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'release stops same-frame double-tap run').toBe(afterRelease);
  });

  it('stops an active touch run and clears tap history on pointerupoutside', () => {
    // Fails if pointerupoutside leaves an active on-screen run stuck or armed.
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 2);
    game.run(100);
    game.buttonUp('right', 2);
    game.run(100);
    const beforeRun = streetWorldX(game);
    game.buttonDown('right', 3);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - beforeRun) / walk, 'touch run active before pointerupoutside').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );

    game.buttonUpOutside(3);
    const afterOutside = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'pointerupoutside stops active touch run immediately').toBe(afterOutside);

    const nextSingle = measureTouchWalk(game, 'right', 4);
    expect(nextSingle / walk, 'next single hold after pointerupoutside walks only').toBeCloseTo(1, RATIO_PRECISION);
  });

  it('rejects a canceled first tap so the following touch press only walks', () => {
    // Fails if pointer.wasCanceled on TOUCH_CANCEL still arms lastTap.
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 2);
    game.run(100);
    game.buttonCancel('right', 2);
    game.run(100);

    const beforePress = streetWorldX(game);
    game.buttonDown('right', 3);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 3);
    expect((streetWorldX(game) - beforePress) / walk, 'press after canceled first tap walks only').toBeCloseTo(
      1,
      RATIO_PRECISION,
    );
  });

  it('rejects overlapping multi-touch presses without triggering or arming a run', () => {
    // Fails if overlapping pointers trigger running or arm lastTap for the next press.
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 2);
    game.run(60);
    const overlapStart = streetWorldX(game);
    game.buttonDown('right', 3);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - overlapStart) / walk, 'overlapping second pointer on same button walks only').toBeCloseTo(
      1,
      RATIO_PRECISION,
    );

    game.buttonUp('right', 2);
    game.buttonUp('right', 3);
    game.run(100);

    const afterOverlapStart = streetWorldX(game);
    game.buttonDown('right', 4);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 4);
    expect((streetWorldX(game) - afterOverlapStart) / walk, 'press after overlapping release walks only').toBeCloseTo(
      1,
      RATIO_PRECISION,
    );
  });

  it('runs when desktop Ctrl is held with an on-screen direction hold and restores walking on Ctrl release', () => {
    // Fails if desktop Ctrl does not accelerate an on-screen direction button hold.
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    game.keyDown('ControlLeft');
    const runStart = streetWorldX(game);
    game.buttonDown('right', 2);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - runStart) / walk, 'Ctrl with on-screen right hold runs').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );

    game.keyUp('ControlLeft');
    const walkStart = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - walkStart) / walk, 'releasing Ctrl while holding on-screen direction restores walking').toBeCloseTo(
      1,
      RATIO_PRECISION,
    );

    game.buttonUp('right', 2);
    const stopX = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'releasing on-screen direction stops movement').toBe(stopX);
  });
});
