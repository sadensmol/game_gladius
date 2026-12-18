import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BED_BLANKET, STREET_CORNER } from '../../assets';
import { menuLayout } from '../../scenes/mcdonalds-menu';
import { roomScale } from '../../scenes/room-geometry';
import { buttonLayout, handPlace } from '../../scenes/training';
import { FakeRunGame, FRAME_MS, stubEnglishStorage } from './run-game';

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

function measureWalk(game: FakeRunGame, direction: 'left' | 'right'): number {
  const key = direction === 'right' ? 'ArrowRight' : 'ArrowLeft';
  const before = streetWorldX(game);
  game.keyDown(key);
  game.run(SAMPLE_MS);
  game.keyUp(key);
  return Math.abs(streetWorldX(game) - before);
}

function measureTouchWalk(game: FakeRunGame, direction: 'left' | 'right', pointerId = 1): number {
  const before = streetWorldX(game);
  game.buttonDown(direction, pointerId);
  game.run(SAMPLE_MS);
  game.buttonUp(direction, pointerId);
  return Math.abs(streetWorldX(game) - before);
}

function doubleTapHoldTouch(
  game: FakeRunGame,
  direction: 'left' | 'right',
  firstHoldMs: number,
  gapMs: number,
  secondHoldMs: number,
  firstPointer = 1,
  secondPointer = 2,
): number {
  game.buttonDown(direction, firstPointer);
  game.run(firstHoldMs);
  game.buttonUp(direction, firstPointer);
  game.run(gapMs);
  const before = streetWorldX(game);
  game.buttonDown(direction, secondPointer);
  game.run(secondHoldMs);
  return Math.abs(streetWorldX(game) - before);
}

function walkToX(game: FakeRunGame, goalX: number): void {
  const key = goalX < game.bodyMiddleX() ? 'ArrowLeft' : 'ArrowRight';
  game.keyDown(key);
  for (let elapsed = 0; elapsed < 10_000 && (game.bodyMiddleX() < goalX) === (key === 'ArrowRight'); elapsed += FRAME_MS) {
    game.run(FRAME_MS);
  }
  game.keyUp(key);
  game.run(FRAME_MS);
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

describe('TECH-161 desktop running (AC1)', () => {
  it('AC1-happy runs faster than each character walk with Ctrl and restores walking or stops on release', () => {
    for (const player of [
      { gender: 'girl' as const, age: 30 },
      { gender: 'boy' as const, age: 8 },
    ]) {
      const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { player });
      const walkRight = measureWalk(game, 'right');
      expect(walkRight, `${player.gender} ${player.age}: baseline walk`).toBeGreaterThan(10);

      game.keyDown('ControlLeft');
      const runRightStart = streetWorldX(game);
      game.keyDown('ArrowRight');
      game.run(SAMPLE_MS);
      const runRight = streetWorldX(game) - runRightStart;
      expect(runRight / walkRight, `${player.gender} ${player.age}: Ctrl+Right ratio`).toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

      game.keyUp('ControlLeft');
      const restoredStart = streetWorldX(game);
      game.run(SAMPLE_MS);
      const restored = streetWorldX(game) - restoredStart;
      expect(restored / walkRight, `${player.gender} ${player.age}: releasing Ctrl restores walking`).toBeCloseTo(1, RATIO_PRECISION);

      game.keyUp('ArrowRight');
      const stoppedStart = streetWorldX(game);
      game.run(SAMPLE_MS);
      expect(streetWorldX(game), `${player.gender} ${player.age}: releasing direction stops`).toBe(stoppedStart);

      game.keyDown('ControlLeft');
      const runLeftStart = streetWorldX(game);
      game.keyDown('ArrowLeft');
      game.run(SAMPLE_MS);
      const runLeft = runLeftStart - streetWorldX(game);
      game.keyUp('ArrowLeft');
      game.keyUp('ControlLeft');
      expect(runLeft / walkRight, `${player.gender} ${player.age}: Ctrl+Left ratio`).toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    }
  });

  it('AC1-edge handles ControlRight mid-walk, opposing direction neutral, and inert Ctrl-alone or Alt/Meta', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walkRight = measureWalk(game, 'right');

    game.keyDown('ArrowRight');
    const midStart = streetWorldX(game);
    game.keyDown('ControlRight');
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - midStart) / walkRight, 'ControlRight added mid-walk runs').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

    const opposeStart = streetWorldX(game);
    game.keyDown('ArrowLeft');
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'opposing directions with Ctrl stay neutral').toBe(opposeStart);

    const resumeLeftStart = streetWorldX(game);
    game.keyUp('ArrowRight');
    game.run(SAMPLE_MS);
    expect((resumeLeftStart - streetWorldX(game)) / walkRight, 'remaining direction keeps running with Ctrl').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );
    game.keyUp('ArrowLeft');
    game.keyUp('ControlRight');

    const idleStart = streetWorldX(game);
    game.keyDown('ControlLeft');
    game.run(SAMPLE_MS);
    game.keyUp('ControlLeft');
    game.keyDown('AltLeft');
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    game.keyUp('ArrowRight');
    game.keyUp('AltLeft');
    game.keyDown('MetaLeft');
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    game.keyUp('ArrowRight');
    game.keyUp('MetaLeft');
    expect(streetWorldX(game), 'Ctrl alone and Alt/Meta do not move').toBe(idleStart);
  });
});

describe('TECH-161 touch running (AC2)', () => {
  it('AC2-happy runs on same-direction tap-release-second-hold until release while single holds walk', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walkRight = measureTouchWalk(game, 'right', 1);
    expect(walkRight).toBeGreaterThan(10);
    game.run(TOUCH_COOLDOWN_MS);

    const runRight = doubleTapHoldTouch(game, 'right', 100, 100, SAMPLE_MS, 2, 3);
    expect(runRight / walkRight, 'touch double-tap-hold right runs').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

    game.buttonUp('right', 3);
    const afterRelease = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'release stops touch run immediately').toBe(afterRelease);

    const nextSingle = measureTouchWalk(game, 'right', 4);
    expect(nextSingle / walkRight, 'subsequent single hold only walks').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    const runLeft = doubleTapHoldTouch(game, 'left', 100, 100, SAMPLE_MS, 5, 6);
    game.buttonUp('left', 6);
    expect(runLeft / walkRight, 'touch double-tap-hold left runs').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
  });

  it('AC2-edge enforces timing limits, opposite-direction rejection, duplicate-down guard, and cancel stop', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    const withinWindow = doubleTapHoldTouch(game, 'right', 280, 280, SAMPLE_MS, 2, 3);
    expect(withinWindow / walk, '280ms hold and 280ms gap still qualify to run').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.buttonCancel('right', 3);
    const afterCancel = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'pointer cancellation stops running with no drift').toBe(afterCancel);

    const longFirst = doubleTapHoldTouch(game, 'right', 320, 100, SAMPLE_MS, 4, 5);
    game.buttonUp('right', 5);
    expect(longFirst / walk, 'first hold > 300ms walks only').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    const expiredGap = doubleTapHoldTouch(game, 'right', 100, 320, SAMPLE_MS, 6, 7);
    game.buttonUp('right', 7);
    expect(expiredGap / walk, 'gap > 300ms walks only').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('left', 8);
    game.run(100);
    game.buttonUp('left', 8);
    game.run(100);
    const oppositeStart = streetWorldX(game);
    game.buttonDown('right', 9);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 9);
    expect(Math.abs(streetWorldX(game) - oppositeStart) / walk, 'opposite-direction tap walks only').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    const dupStart = streetWorldX(game);
    game.buttonDown('right', 10);
    game.buttonDown('right', 10);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 10);
    expect(Math.abs(streetWorldX(game) - dupStart) / walk, 'duplicate pointerdown without release walks only').toBeCloseTo(1, RATIO_PRECISION);
  });
});

describe('TECH-161 restrictions and cancellation (AC3)', () => {
  it('AC3-happy clears running on blur and both settings screens without a stuck run on return', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureWalk(game, 'right');

    game.keyDown('ControlLeft');
    game.keyDown('ArrowRight');
    const runStart = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - runStart) / walk, 'running before blur').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

    game.loseFocus();
    const afterBlur = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'stopped after blur').toBe(afterBlur);
    game.keyUp('ControlLeft');
    game.keyUp('ArrowRight');
    expect(measureWalk(game, 'right') / walk, 'plain arrow after blur walks').toBeCloseTo(1, RATIO_PRECISION);

    const touchRun = doubleTapHoldTouch(game, 'right', 100, 100, SAMPLE_MS, 2, 3);
    expect(touchRun / walk, 'running before character settings').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.visitSettings('character');
    const afterCharSettings = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'stopped on return from character settings').toBe(afterCharSettings);
    expect(measureTouchWalk(game, 'right', 4) / walk, 'single touch hold after character settings walks').toBeCloseTo(1, RATIO_PRECISION);

    game.keyDown('ControlLeft');
    game.keyDown('ArrowLeft');
    const beforeGameSettings = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect((beforeGameSettings - streetWorldX(game)) / walk, 'running before game settings').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.visitSettings('game', () => {
      game.keyUp('ControlLeft');
      game.keyUp('ArrowLeft');
    });
    const afterGameSettings = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'stopped on return from game settings').toBe(afterGameSettings);
    expect(measureWalk(game, 'left') / walk, 'plain arrow after game settings walks').toBeCloseTo(1, RATIO_PRECISION);
  });

  it('AC3-negative refuses running while resting, behind open menu, in text/contenteditable fields, and on Ctrl+Up/Space', () => {
    const bedroom = new FakeRunGame({ room: 'bedroom' });
    const baseStart = bedroom.bodyMiddleX();
    bedroom.keyDown('ArrowLeft');
    bedroom.run(SAMPLE_MS);
    bedroom.keyUp('ArrowLeft');
    const baseWalk = baseStart - bedroom.bodyMiddleX();
    expect(baseWalk, 'baseline walk left in bedroom').toBeGreaterThan(10);

    bedroom.keyDown('ControlLeft');
    const ctrlStart = bedroom.bodyMiddleX();
    bedroom.keyDown('ArrowLeft');
    bedroom.run(SAMPLE_MS);
    const ctrlRun = ctrlStart - bedroom.bodyMiddleX();
    bedroom.keyUp('ArrowLeft');
    bedroom.keyUp('ControlLeft');
    expect(ctrlRun / baseWalk, 'running works in bedroom before resting').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

    walkToX(bedroom, handPlace('bed', bedroom.window.width, bedroom.window.height).x);
    bedroom.tapKey('Space');
    bedroom.run(SAMPLE_MS);
    expect(bedroom.pictures(BED_BLANKET).length, 'lying in bed').toBeGreaterThan(0);
    const restingX = bedroom.bodyMiddleX();
    bedroom.keyDown('ControlLeft');
    bedroom.keyDown('ArrowLeft');
    bedroom.run(SAMPLE_MS);
    bedroom.keyUp('ArrowLeft');
    bedroom.keyUp('ControlLeft');
    expect(bedroom.bodyMiddleX(), 'Ctrl+Arrow cannot move while in bed').toBe(restingX);

    const mcd = new FakeRunGame({ room: 'mcdonalds', from: 'clubStreet' });
    walkToX(mcd, handPlace('counter', mcd.window.width, mcd.window.height).x);
    mcd.tapPoint(handPlace('counter', mcd.window.width, mcd.window.height));
    expect(mcd.texts().some(({ text }) => text === '×'), 'McDonald menu is open').toBe(true);
    const menuX = mcd.bodyMiddleX();
    mcd.keyDown('ControlLeft');
    mcd.keyDown('ArrowRight');
    mcd.run(SAMPLE_MS);
    expect(mcd.bodyMiddleX(), 'Ctrl+Arrow cannot move behind open menu').toBe(menuX);
    mcd.keyUp('ArrowRight');
    mcd.keyUp('ControlLeft');
    const close = menuLayout(mcd.window.width, mcd.window.height).close;
    mcd.tapPoint({ x: close.x + close.width / 2, y: close.y + close.height / 2 });
    expect(mcd.bodyMiddleX(), 'closing menu does not leave stuck movement').toBe(menuX);

    const hall = new FakeRunGame({ room: 'hall', from: 'bedroom' });
    walkToX(hall, handPlace('door', hall.window.width, hall.window.height).x);
    const atDoorX = hall.bodyMiddleX();
    const floorY = hall.bodyY();
    for (const field of [
      { tagName: 'INPUT', ctrlKey: true },
      { tagName: 'TEXTAREA', ctrlKey: true },
      { tagName: 'DIV', isContentEditable: true, ctrlKey: true },
    ]) {
      hall.keyDown('ArrowLeft', field);
      hall.run(SAMPLE_MS);
      hall.keyUp('ArrowLeft', field);
      expect(hall.bodyMiddleX(), `typing target ${JSON.stringify(field)} moves nothing`).toBe(atDoorX);
    }
    hall.tapKey('ArrowUp', { ctrlKey: true });
    let jumped = false;
    for (let elapsed = 0; elapsed < 800; elapsed += FRAME_MS) {
      hall.run(FRAME_MS);
      if (hall.bodyY() < floorY - 25) jumped = true;
    }
    expect(jumped, 'Ctrl+ArrowUp does not jump').toBe(false);
    hall.tapKey('Space', { ctrlKey: true });
    hall.run(1_000);
    expect(hall.opened, 'Ctrl+Space does not open nearby door').toEqual([]);
  });
});

describe('TECH-161 responsive world coordinates and rotation (AC10)', () => {
  it('AC10-happy preserves world position, fixed controls, and reachable hands across desktop/phone/tablet rotations', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureWalk(game, 'right');

    game.keyDown('ControlLeft');
    const startX = streetWorldX(game);
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - startX) / walk, 'running advances before rotation').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.keyUp('ArrowRight');
    game.keyUp('ControlLeft');

    const worldPos = streetWorldX(game);
    for (const size of [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ]) {
      game.resize(size);
      expect(streetWorldX(game), `${size.width}x${size.height}: world position invariant`).toBeCloseTo(worldPos, 1);
      const controls = buttonLayout(size.width, size.height);
      for (const [name, place] of Object.entries(controls)) {
        expect(place.radius, `${size.width}x${size.height} ${name} radius`).toBeGreaterThan(0);
        expect(place.x - place.radius, `${size.width}x${size.height} ${name} left in view`).toBeGreaterThanOrEqual(-0.5);
        expect(place.x + place.radius, `${size.width}x${size.height} ${name} right in view`).toBeLessThanOrEqual(size.width + 0.5);
        expect(place.y - place.radius, `${size.width}x${size.height} ${name} top in view`).toBeGreaterThanOrEqual(-0.5);
        expect(place.y + place.radius, `${size.width}x${size.height} ${name} bottom in view`).toBeLessThanOrEqual(size.height + 0.5);
      }
    }

    game.resize({ width: 390, height: 844 });
    game.keyDown('ArrowRight');
    for (let elapsed = 0; elapsed < 12_000 && game.interactiveHands().length === 0; elapsed += FRAME_MS) {
      game.run(FRAME_MS);
    }
    game.keyUp('ArrowRight');
    const hand = game.interactiveHands()[0];
    expect(hand, 'nearby portal hand stays reachable after phone rotation').toBeDefined();
    if (hand !== undefined) {
      game.tapPoint(hand);
      game.run(1_000);
      expect(game.room, 'tapping reachable hand opens next street').toBe('samgoriSight');
    }
  });

  it('AC10-edge survives zero-size suspension during a run and recovers clean world coordinates on restore', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureWalk(game, 'right');

    game.keyDown('ControlLeft');
    const startX = streetWorldX(game);
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - startX) / walk, 'running before zero-size suspension').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    const beforeZero = streetWorldX(game);

    game.resize({ width: 0, height: 0 });
    game.run(SAMPLE_MS);
    game.resize({ width: 390, height: 844 });
    game.keyUp('ArrowRight');
    game.keyUp('ControlLeft');

    const afterRestore = streetWorldX(game);
    expect(Number.isFinite(afterRestore), 'restored world coordinate is finite').toBe(true);
    expect(afterRestore, 'zero-size suspension preserves world position').toBeCloseTo(beforeZero, 1);

    const idleCheck = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'no drift after release and restore').toBe(idleCheck);
  });
});
