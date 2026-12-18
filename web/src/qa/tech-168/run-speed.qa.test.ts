import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BED_BLANKET, CLUB_DOOR, STREET_CORNER, STREET_DOG_BUKHANKA } from '../../assets';
import type { Gender } from '../../character';
import { GameClock, MINUTE_MS } from '../../game-clock';
import { type Inventory } from '../../inventory';
import { saveInventory } from '../../inventory-memory';
import { ITEM_SOURCES } from '../../item-sources';
import {
  AT_REST,
  heightAboveFloor,
  moveOn,
  PERSON_SIZE,
  personGait,
  personPose,
  RUN_SPEED_MULTIPLIER,
  runningGait,
  startJump,
} from '../../person-motion';
import { menuLayout } from '../../scenes/mcdonalds-menu';
import { PERSON_DRAWN_SHARE } from '../../scenes/person-place';
import { ROOM_WIDTH, roomScale } from '../../scenes/room-geometry';
import { STREET_WIDTH, streetBox } from '../../scenes/street-world';
import { handPlace } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { warmUpAt } from '../../warm-up';
import { boundsOf, FakeRunGame, FRAME_MS, type Shown, stubEnglishStorage } from '../tech-161/run-game';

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
const ADULT_WALK_SPEED = 240;
const ADULT_JUMP_HEIGHT = 120;
const JUMP_MS_PER_ROOT_HEIGHT = 60;
const WARM_UP_CIRCLE_LENGTH = 2 * 1_040;
const WARM_UP_RUN_SHARE = 1.5;

function streetWorldX(game: FakeRunGame): number {
  const corner = game.pictures(STREET_CORNER)[0];
  expect(corner, 'street corner anchor must be rendered').toBeDefined();
  const scale = roomScale(game.window.width, game.window.height);
  expect(scale).toBeGreaterThan(0);
  return (game.bodyMiddleX() - (corner?.x ?? 0)) / scale + streetBox(game.room ?? 'samgoriStreet', 'door').x;
}

function clubWorldX(game: FakeRunGame): number {
  const door = game.pictures(CLUB_DOOR)[0];
  expect(door, 'club door anchor must be rendered').toBeDefined();
  const scale = roomScale(game.window.width, game.window.height);
  expect(scale).toBeGreaterThan(0);
  return (game.bodyMiddleX() - (door?.x ?? 0)) / scale;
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
  if (gapMs > 0) game.run(gapMs);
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

function tapText(game: FakeRunGame, label: string): void {
  const item = game.texts().find((shown) => shown.text.trim() === label);
  expect(item, `expected visible button text "${label}"`).toBeDefined();
  if (item === undefined) return;
  const box = boundsOf(item);
  game.tapPoint({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  game.run(FRAME_MS);
}

function finishClubWarmUp(game: FakeRunGame): void {
  for (let elapsed = 0; elapsed < 120_000 && !game.texts().some(({ text }) => text.trim() === 'Practice'); elapsed += 200) {
    game.run(200, 200);
  }
  expect(game.texts().some(({ text }) => text.trim() === 'Practice'), 'club warm-up completed').toBe(true);
}

function handInside(hands: readonly Shown[], target: Shown): Shown | undefined {
  const box = boundsOf(target);
  return hands.find(
    (hand) => hand.x >= box.left && hand.x <= box.left + box.width && hand.y >= box.top && hand.y <= box.top + box.height,
  );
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

describe('TECH-168 desktop running speed (AC1)', () => {
  it('AC1-happy runs at 7x walking speed with Ctrl+Arrow and Ctrl+button in both directions, restores walking on Ctrl release, and stops on direction release', () => {
    for (const player of [
      { gender: 'girl' as const, age: 30 },
      { gender: 'boy' as const, age: 8 },
      { gender: 'girl' as const, age: 50 },
    ]) {
      const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { player });
      const walkRight = measureWalk(game, 'right');
      expect(walkRight, `${player.gender} ${player.age}: baseline walk`).toBeGreaterThan(5);

      game.keyDown('ControlLeft');
      const runRightStart = streetWorldX(game);
      game.keyDown('ArrowRight');
      game.run(SAMPLE_MS);
      const runRight = streetWorldX(game) - runRightStart;
      expect(runRight / walkRight, `${player.gender} ${player.age}: Ctrl+ArrowRight 7x ratio`).toBeCloseTo(
        EXPECTED_RUN_RATIO,
        RATIO_PRECISION,
      );

      game.keyUp('ControlLeft');
      const restoredStart = streetWorldX(game);
      game.run(SAMPLE_MS);
      const restored = streetWorldX(game) - restoredStart;
      expect(restored / walkRight, `${player.gender} ${player.age}: releasing Ctrl restores 1x walking`).toBeCloseTo(1, RATIO_PRECISION);

      game.keyUp('ArrowRight');
      const stoppedStart = streetWorldX(game);
      game.run(SAMPLE_MS);
      expect(streetWorldX(game), `${player.gender} ${player.age}: releasing ArrowRight stops`).toBe(stoppedStart);

      game.keyDown('ControlLeft');
      const runLeftStart = streetWorldX(game);
      game.keyDown('ArrowLeft');
      game.run(SAMPLE_MS);
      const runLeft = runLeftStart - streetWorldX(game);
      game.keyUp('ArrowLeft');
      game.keyUp('ControlLeft');
      expect(runLeft / walkRight, `${player.gender} ${player.age}: Ctrl+ArrowLeft 7x ratio`).toBeCloseTo(
        EXPECTED_RUN_RATIO,
        RATIO_PRECISION,
      );

      game.run(TOUCH_COOLDOWN_MS);
      game.keyDown('ControlLeft');
      const buttonRunStart = streetWorldX(game);
      game.buttonDown('right', 1);
      game.run(SAMPLE_MS);
      expect((streetWorldX(game) - buttonRunStart) / walkRight, `${player.gender} ${player.age}: Ctrl+button 7x ratio`).toBeCloseTo(
        EXPECTED_RUN_RATIO,
        RATIO_PRECISION,
      );

      game.keyUp('ControlLeft');
      const buttonRestoredStart = streetWorldX(game);
      game.run(SAMPLE_MS);
      expect((streetWorldX(game) - buttonRestoredStart) / walkRight, `${player.gender} ${player.age}: Ctrl release on button restores 1x`).toBeCloseTo(
        1,
        RATIO_PRECISION,
      );

      game.buttonUp('right', 1);
      const buttonStopX = streetWorldX(game);
      game.run(SAMPLE_MS);
      expect(streetWorldX(game), `${player.gender} ${player.age}: releasing on-screen button stops`).toBe(buttonStopX);
    }
  });

  it('AC1-edge accelerates mid-walk with ControlRight to 7x, stays neutral on opposing arrows, and ignores Ctrl-alone, Alt and Meta', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walkRight = measureWalk(game, 'right');

    game.keyDown('ArrowRight');
    const midStart = streetWorldX(game);
    game.keyDown('ControlRight');
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - midStart) / walkRight, 'ControlRight added mid-walk runs at 7x').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );

    const opposeStart = streetWorldX(game);
    game.keyDown('ArrowLeft');
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'opposing arrows with Ctrl stay neutral').toBe(opposeStart);

    const resumeLeftStart = streetWorldX(game);
    game.keyUp('ArrowRight');
    game.run(SAMPLE_MS);
    expect((resumeLeftStart - streetWorldX(game)) / walkRight, 'remaining ArrowLeft with Ctrl runs at 7x').toBeCloseTo(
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
    expect(streetWorldX(game), 'Ctrl alone and Alt/Meta move nothing').toBe(idleStart);
  });
});

describe('TECH-168 touch running speed (AC2)', () => {
  it('AC2-happy runs at 7x walking speed on same-direction double-tap-hold until release or cancel while single holds walk', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walkRight = measureTouchWalk(game, 'right', 1);
    expect(walkRight).toBeGreaterThan(10);
    game.run(TOUCH_COOLDOWN_MS);

    const runRight = doubleTapHoldTouch(game, 'right', 100, 100, SAMPLE_MS, 2, 3);
    expect(runRight / walkRight, 'touch double-tap-hold right runs at 7x').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

    game.buttonUp('right', 3);
    const afterRelease = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'touch release stops immediately').toBe(afterRelease);

    const nextSingle = measureTouchWalk(game, 'right', 4);
    expect(nextSingle / walkRight, 'subsequent single touch hold walks at 1x').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    const runLeft = doubleTapHoldTouch(game, 'left', 100, 100, SAMPLE_MS, 5, 6);
    expect(runLeft / walkRight, 'touch double-tap-hold left runs at 7x').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);

    game.buttonCancel('left', 6);
    const afterCancel = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'pointer cancel stops touch run with zero drift').toBe(afterCancel);
  });

  it('AC2-negative runs at 7x within 300ms limits and keeps disqualified touch gestures at 1x walking speed', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureTouchWalk(game, 'right', 1);
    game.run(TOUCH_COOLDOWN_MS);

    const withinLimit = doubleTapHoldTouch(game, 'right', 280, 280, SAMPLE_MS, 2, 3);
    expect(withinLimit / walk, '280ms hold and 280ms gap run at 7x').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.buttonUpOutside(3);
    const afterOutside = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'pointerupoutside stops active 7x touch run').toBe(afterOutside);
    game.run(TOUCH_COOLDOWN_MS);

    const zeroGap = doubleTapHoldTouch(game, 'left', 100, 0, SAMPLE_MS, 4, 5);
    game.buttonUp('left', 5);
    expect(zeroGap / walk, 'same-frame zero-gap double-tap runs at 7x').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    const longFirst = doubleTapHoldTouch(game, 'right', 320, 100, SAMPLE_MS, 6, 7);
    game.buttonUp('right', 7);
    expect(longFirst / walk, 'first hold > 300ms stays at 1x walk').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    const expiredGap = doubleTapHoldTouch(game, 'right', 100, 320, SAMPLE_MS, 8, 9);
    game.buttonUp('right', 9);
    expect(expiredGap / walk, 'gap > 300ms stays at 1x walk').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('left', 10);
    game.run(100);
    game.buttonUp('left', 10);
    game.run(100);
    const oppositeStart = streetWorldX(game);
    game.buttonDown('right', 11);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 11);
    expect(Math.abs(streetWorldX(game) - oppositeStart) / walk, 'opposite-direction tap stays at 1x walk').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    const dupStart = streetWorldX(game);
    game.buttonDown('right', 12);
    game.buttonDown('right', 12);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 12);
    expect(Math.abs(streetWorldX(game) - dupStart) / walk, 'duplicate pointerdown stays at 1x walk').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 13);
    game.run(100);
    game.buttonCancel('right', 13);
    game.run(100);
    const afterCancelTapStart = streetWorldX(game);
    game.buttonDown('right', 14);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 14);
    expect(Math.abs(streetWorldX(game) - afterCancelTapStart) / walk, 'canceled first tap stays at 1x walk').toBeCloseTo(1, RATIO_PRECISION);
    game.run(TOUCH_COOLDOWN_MS);

    game.buttonDown('right', 15);
    game.run(60);
    const overlapStart = streetWorldX(game);
    game.buttonDown('right', 16);
    game.run(SAMPLE_MS);
    game.buttonUp('right', 15);
    game.buttonUp('right', 16);
    expect(Math.abs(streetWorldX(game) - overlapStart) / walk, 'overlapping multi-touch stays at 1x walk').toBeCloseTo(1, RATIO_PRECISION);
  });
});

describe('TECH-168 stepping cadence and invariants (AC3)', () => {
  it('AC3-happy scales walkSpeed and stepping cadence by 7x while keeping baseline walk, jump height and jump duration unchanged', () => {
    expect(RUN_SPEED_MULTIPLIER, 'shared run multiplier is 7').toBe(EXPECTED_RUN_RATIO);

    const profiles: readonly {
      readonly gender: Gender;
      readonly age: number;
      readonly speedShare: number;
      readonly jumpShare: number;
    }[] = [
      { gender: 'girl', age: 30, speedShare: 1.15, jumpShare: 0.8 },
      { gender: 'boy', age: 30, speedShare: 1, jumpShare: 1 },
      { gender: 'boy', age: 8, speedShare: 2 / 3, jumpShare: 2 / 3 },
      { gender: 'boy', age: 3, speedShare: 0.5, jumpShare: 0.5 },
      { gender: 'girl', age: 50, speedShare: 1.15 * 0.25, jumpShare: 0.8 * 0.25 },
    ];

    for (const { gender, age, speedShare, jumpShare } of profiles) {
      const label = `${gender} ${age}`;
      const walk = personGait(gender, age);
      const run = runningGait(walk);
      const expectedWalkSpeed = ADULT_WALK_SPEED * speedShare;
      const expectedJumpHeight = ADULT_JUMP_HEIGHT * jumpShare;
      const expectedJumpMs = JUMP_MS_PER_ROOT_HEIGHT * Math.sqrt(expectedJumpHeight);

      expect(walk.walkSpeed, `${label}: baseline walkSpeed unchanged`).toBeCloseTo(expectedWalkSpeed, 6);
      expect(walk.jumpHeight, `${label}: baseline jumpHeight unchanged`).toBeCloseTo(expectedJumpHeight, 6);
      expect(walk.jumpMs, `${label}: baseline jumpMs unchanged`).toBeCloseTo(expectedJumpMs, 6);

      expect(run.walkSpeed, `${label}: running walkSpeed is 7x`).toBeCloseTo(expectedWalkSpeed * EXPECTED_RUN_RATIO, 6);
      expect(run.stepMs, `${label}: running stepMs is 1/7`).toBeCloseTo(walk.stepMs / EXPECTED_RUN_RATIO, 6);
      expect(run.jumpHeight, `${label}: running jumpHeight unchanged`).toBe(walk.jumpHeight);
      expect(run.jumpMs, `${label}: running jumpMs unchanged`).toBe(walk.jumpMs);
      expect(run.stepSwing, `${label}: running stepSwing unchanged`).toBe(walk.stepSwing);

      const walkStep = moveOn(AT_REST, { direction: 1, deltaMs: walk.stepMs * 0.35, gait: walk });
      const runStep = moveOn(AT_REST, { direction: 1, deltaMs: run.stepMs * 0.35, gait: run });
      expect(runStep.offset, `${label}: planted-foot distance per step unchanged at 7x`).toBeCloseTo(walkStep.offset, 6);
      const walkPose = personPose(walkStep, walk);
      const runPose = personPose(runStep, run);
      expect(runPose.turn, `${label}: running turn matches walk`).toBe(walkPose.turn);
      expect(runPose.moving, `${label}: running moving state matches walk`).toBe(walkPose.moving);
      expect(runPose.legs.left.upper, `${label}: left leg angle synced to 7x stepMs`).toBeCloseTo(walkPose.legs.left.upper, 6);
      expect(runPose.legs.right.upper, `${label}: right leg angle synced to 7x stepMs`).toBeCloseTo(walkPose.legs.right.upper, 6);
      expect(runPose.arms.left.upper, `${label}: left arm angle synced to 7x stepMs`).toBeCloseTo(walkPose.arms.left.upper, 6);
      expect(runPose.arms.right.upper, `${label}: right arm angle synced to 7x stepMs`).toBeCloseTo(walkPose.arms.right.upper, 6);
    }
  });

  it('AC3-edge preserves jump arc, warm-up duration, street NPC speed and game clock rate during 7x running', () => {
    for (const [gender, age] of [
      ['boy', 3],
      ['girl', 50],
    ] as const) {
      const walk = personGait(gender, age);
      const run = runningGait(walk);
      expect(run.walkSpeed / walk.walkSpeed, `${gender} ${age}: speed ratio is 7`).toBeCloseTo(EXPECTED_RUN_RATIO, 6);
      expect(walk.stepMs / run.stepMs, `${gender} ${age}: cadence ratio is 7`).toBeCloseTo(EXPECTED_RUN_RATIO, 6);

      const walkMid = moveOn(startJump(AT_REST), { direction: 0, deltaMs: walk.jumpMs / 2, gait: walk });
      const runMid = moveOn(startJump(AT_REST), { direction: 0, deltaMs: run.jumpMs / 2, gait: run });
      expect(heightAboveFloor(runMid, run), `${gender} ${age}: jump peak height unchanged`).toBeCloseTo(
        heightAboveFloor(walkMid, walk),
        6,
      );
      expect(moveOn(startJump(AT_REST), { direction: 1, deltaMs: walk.jumpMs, gait: run }).jumpedMs, `${gender} ${age}: jump lands at same jumpMs`).toBeUndefined();
    }

    const start = { player: { gender: 'boy' as const, age: 30 }, playerX: 600, doorX: 700 };
    let arrivingMs = 0;
    while (arrivingMs < 30_000 && warmUpAt(arrivingMs, start).stage === 'arriving') {
      arrivingMs += 50;
    }
    expect(warmUpAt(arrivingMs, start).stage, 'warm-up enters running stage').toBe('running');
    const slowestRunMs = (1_000 * WARM_UP_CIRCLE_LENGTH) / (WARM_UP_RUN_SHARE * personGait('girl', 7).walkSpeed);
    expect(warmUpAt(arrivingMs + slowestRunMs * 0.5, start).stage, 'warm-up running stage stays at 1.5x pace').toBe('running');
    expect(warmUpAt(arrivingMs + slowestRunMs + 100, start).stage, 'warm-up finishes running after 1.5x duration').toBe('liningUp');

    const walkingGame = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const runningGame = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walkStart = streetWorldX(walkingGame);
    const runStart = streetWorldX(runningGame);

    walkingGame.keyDown('ArrowRight');
    walkingGame.run(SAMPLE_MS);
    walkingGame.keyUp('ArrowRight');

    runningGame.keyDown('ControlLeft');
    runningGame.keyDown('ArrowRight');
    runningGame.run(SAMPLE_MS);
    runningGame.keyUp('ArrowRight');
    runningGame.keyUp('ControlLeft');

    expect((streetWorldX(runningGame) - runStart) / (streetWorldX(walkingGame) - walkStart), 'running player moves 7x faster than walking player').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );
    const walkDog = walkingGame.pictures(STREET_DOG_BUKHANKA)[0];
    const runDog = runningGame.pictures(STREET_DOG_BUKHANKA)[0];
    expect(walkDog, 'street dog rendered in walking game').toBeDefined();
    expect(runDog, 'street dog rendered in running game').toBeDefined();
    expect(runDog?.x, 'street NPC speed unaffected by 7x player run').toBeCloseTo(walkDog?.x ?? -1, 6);

    const clock = new GameClock();
    const beforeMs = clock.totalMs();
    clock.run(3_000);
    expect(clock.totalMs() - beforeMs, 'game clock stays 1 game minute per 3 real seconds').toBeCloseTo(MINUTE_MS, 6);
  });
});

describe('TECH-168 boundaries, camera follow, hands and cancellation (AC4)', () => {
  it('AC4-happy clamps 7x running inside bedroom, train, club and street bounds with camera follow and reachable hands', () => {
    const adultHalfDrawn = (PERSON_SIZE * PERSON_DRAWN_SHARE) / 2;

    const bedroom = new FakeRunGame({ room: 'bedroom' });
    const bedWalkStart = bedroom.bodyMiddleX();
    bedroom.keyDown('ArrowLeft');
    bedroom.run(SAMPLE_MS);
    bedroom.keyUp('ArrowLeft');
    const bedWalk = bedWalkStart - bedroom.bodyMiddleX();
    bedroom.keyDown('ControlLeft');
    const bedRunStart = bedroom.bodyMiddleX();
    bedroom.keyDown('ArrowLeft');
    bedroom.run(SAMPLE_MS);
    expect((bedRunStart - bedroom.bodyMiddleX()) / bedWalk, 'bedroom runs at 7x before clamping').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );
    bedroom.run(1_000);
    expect(bedroom.bodyMiddleX(), 'bedroom left clamp').toBeGreaterThanOrEqual(adultHalfDrawn - 1);
    bedroom.keyUp('ArrowLeft');
    bedroom.keyDown('ArrowRight');
    bedroom.run(1_000);
    expect(bedroom.bodyMiddleX(), 'bedroom right clamp').toBeLessThanOrEqual(ROOM_WIDTH - adultHalfDrawn + 1);
    bedroom.keyUp('ArrowRight');
    bedroom.keyUp('ControlLeft');

    const train = new FakeRunGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true });
    const trainWalkStart = train.bodyMiddleX();
    train.keyDown('ArrowRight');
    train.run(SAMPLE_MS);
    train.keyUp('ArrowRight');
    const trainWalk = train.bodyMiddleX() - trainWalkStart;
    train.keyDown('ControlLeft');
    const trainRunStart = train.bodyMiddleX();
    train.keyDown('ArrowRight');
    train.run(SAMPLE_MS);
    expect((train.bodyMiddleX() - trainRunStart) / trainWalk, 'train runs at 7x before clamping').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );
    train.run(1_000);
    expect(train.bodyMiddleX(), 'train right clamp').toBeLessThanOrEqual(ROOM_WIDTH - adultHalfDrawn + 1);
    train.keyUp('ArrowRight');
    train.keyDown('ArrowLeft');
    train.run(1_000);
    expect(train.bodyMiddleX(), 'train left clamp').toBeGreaterThanOrEqual(adultHalfDrawn - 1);
    train.keyUp('ArrowLeft');
    train.keyUp('ControlLeft');

    const club = new FakeRunGame({ room: 'club', from: 'clubStreet', kimonoOn: true });
    finishClubWarmUp(club);
    const clubWalkStart = clubWorldX(club);
    club.keyDown('ArrowLeft');
    club.run(SAMPLE_MS);
    club.keyUp('ArrowLeft');
    const clubWalk = clubWalkStart - clubWorldX(club);
    club.keyDown('ControlLeft');
    const clubRunStart = clubWorldX(club);
    club.keyDown('ArrowLeft');
    club.run(SAMPLE_MS);
    expect((clubRunStart - clubWorldX(club)) / clubWalk, 'club runs at 7x').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    club.run(2_500);
    const leftClubDoor = club.pictures(CLUB_DOOR)[0];
    expect(leftClubDoor?.x, 'club camera follows left run past right door').toBeGreaterThan(club.window.width);
    expect(club.bodyMiddleX(), 'club left clamp stays inside viewport').toBeGreaterThanOrEqual(adultHalfDrawn - 1);
    club.keyUp('ArrowLeft');
    club.keyDown('ArrowRight');
    club.run(2_500);
    club.keyUp('ArrowRight');
    club.keyUp('ControlLeft');
    expect(club.bodyMiddleX(), 'club right clamp stays inside viewport').toBeLessThanOrEqual(club.window.width - adultHalfDrawn + 1);
    const rightClubDoor = club.pictures(CLUB_DOOR)[0];
    expect(rightClubDoor, 'club exit door returns into view').toBeDefined();
    const clubExitHand = rightClubDoor === undefined ? undefined : handInside(club.interactiveHands(), rightClubDoor);
    expect(clubExitHand, 'club exit hand stays reachable after 7x run').toBeDefined();
    if (clubExitHand !== undefined) {
      club.tapPoint(clubExitHand);
      club.run(1_000);
      expect(club.room, 'club exit hand opens clubStreet').toBe('clubStreet');
    }

    const street = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    street.keyDown('ControlLeft');
    street.keyDown('ArrowLeft');
    street.run(3_000);
    street.keyUp('ArrowLeft');
    expect(streetWorldX(street), 'street left boundary clamped').toBeCloseTo(adultHalfDrawn, 0);
    const leftCornerX = street.pictures(STREET_CORNER)[0]?.x ?? -1;
    expect(leftCornerX, 'right street corner starts off-screen right at left clamp').toBeGreaterThan(street.window.width);
    expect(street.bodyMiddleX(), 'street left clamp stays inside viewport').toBeGreaterThanOrEqual(0);

    street.keyDown('ArrowRight');
    street.run(3_000);
    street.keyUp('ArrowRight');
    expect(streetWorldX(street), 'street right boundary clamped').toBeCloseTo(STREET_WIDTH - adultHalfDrawn, 0);
    const rightCornerX = street.pictures(STREET_CORNER)[0]?.x ?? street.window.width + 1;
    expect(rightCornerX, 'street camera follows right run bringing right corner into view').toBeLessThan(street.window.width);
    expect(rightCornerX, 'street camera shifted viewport right').toBeLessThan(leftCornerX);
    expect(street.bodyMiddleX(), 'street right clamp stays inside viewport').toBeLessThanOrEqual(street.window.width);

    street.keyDown('ArrowLeft');
    for (let elapsed = 0; elapsed < 2_000 && street.interactiveHands().length === 0; elapsed += FRAME_MS) {
      street.run(FRAME_MS);
    }
    street.keyUp('ArrowLeft');
    street.keyUp('ControlLeft');
    const portalHand = street.interactiveHands()[0];
    expect(portalHand, 'street interaction hand reachable while running at 7x').toBeDefined();
    if (portalHand !== undefined) {
      expect(portalHand.x).toBeGreaterThanOrEqual(0);
      expect(portalHand.x).toBeLessThanOrEqual(street.window.width);
      street.tapPoint(portalHand);
      street.run(1_000);
      expect(street.room, 'street hand navigates to samgoriSight').toBe('samgoriSight');
    }
  });

  it('AC4-negative cancels 7x running cleanly on blur, settings, resting, open menu, typing fields and metro phone viewer', () => {
    const game = new FakeRunGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const walk = measureWalk(game, 'right');

    game.keyDown('ControlLeft');
    const blurRunStart = streetWorldX(game);
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    expect((streetWorldX(game) - blurRunStart) / walk, 'running at 7x before blur').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.loseFocus();
    const afterBlur = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'blur stops active 7x run').toBe(afterBlur);
    game.keyUp('ControlLeft');
    game.keyUp('ArrowRight');
    expect(measureWalk(game, 'right') / walk, 'plain arrow after blur walks at 1x').toBeCloseTo(1, RATIO_PRECISION);

    game.run(TOUCH_COOLDOWN_MS);
    const touchRun = doubleTapHoldTouch(game, 'right', 100, 100, SAMPLE_MS, 2, 3);
    expect(touchRun / walk, 'touch running at 7x before character settings').toBeCloseTo(EXPECTED_RUN_RATIO, RATIO_PRECISION);
    game.visitSettings('character');
    const afterCharSettings = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'character settings clears active touch run').toBe(afterCharSettings);
    expect(measureTouchWalk(game, 'right', 4) / walk, 'single touch after character settings walks at 1x').toBeCloseTo(1, RATIO_PRECISION);

    game.keyDown('ControlLeft');
    const gameSettingsRunStart = streetWorldX(game);
    game.keyDown('ArrowLeft');
    game.run(SAMPLE_MS);
    expect((gameSettingsRunStart - streetWorldX(game)) / walk, 'desktop running at 7x before game settings').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );
    game.visitSettings('game', () => {
      game.keyUp('ControlLeft');
      game.keyUp('ArrowLeft');
    });
    const afterGameSettings = streetWorldX(game);
    game.run(SAMPLE_MS);
    expect(streetWorldX(game), 'game settings clears active desktop run').toBe(afterGameSettings);
    expect(measureWalk(game, 'left') / walk, 'plain arrow after game settings walks at 1x').toBeCloseTo(1, RATIO_PRECISION);

    const bedroom = new FakeRunGame({ room: 'bedroom' });
    walkToX(bedroom, handPlace('bed', bedroom.window.width, bedroom.window.height).x);
    bedroom.tapKey('Space');
    bedroom.run(SAMPLE_MS);
    expect(bedroom.pictures(BED_BLANKET).length, 'character resting in bed').toBeGreaterThan(0);
    const restingX = bedroom.bodyMiddleX();
    bedroom.keyDown('ControlLeft');
    bedroom.keyDown('ArrowLeft');
    bedroom.run(SAMPLE_MS);
    bedroom.keyUp('ArrowLeft');
    bedroom.keyUp('ControlLeft');
    expect(bedroom.bodyMiddleX(), 'cannot run while resting in bed').toBe(restingX);

    const mcd = new FakeRunGame({ room: 'mcdonalds', from: 'clubStreet' });
    walkToX(mcd, handPlace('counter', mcd.window.width, mcd.window.height).x);
    mcd.tapPoint(handPlace('counter', mcd.window.width, mcd.window.height));
    expect(mcd.texts().some(({ text }) => text === '×'), 'McDonald menu opened').toBe(true);
    const menuX = mcd.bodyMiddleX();
    mcd.keyDown('ControlLeft');
    mcd.keyDown('ArrowRight');
    mcd.run(SAMPLE_MS);
    expect(mcd.bodyMiddleX(), 'cannot run behind open menu').toBe(menuX);
    mcd.keyUp('ArrowRight');
    mcd.keyUp('ControlLeft');
    const close = menuLayout(mcd.window.width, mcd.window.height).close;
    mcd.tapPoint({ x: close.x + close.width / 2, y: close.y + close.height / 2 });
    expect(mcd.bodyMiddleX(), 'closing menu leaves no stuck run').toBe(menuX);

    const hall = new FakeRunGame({ room: 'hall', from: 'bedroom' });
    const hallX = hall.bodyMiddleX();
    for (const field of [
      { tagName: 'INPUT', ctrlKey: true },
      { tagName: 'TEXTAREA', ctrlKey: true },
      { tagName: 'DIV', isContentEditable: true, ctrlKey: true },
    ]) {
      hall.keyDown('ArrowLeft', field);
      hall.run(SAMPLE_MS);
      hall.keyUp('ArrowLeft', field);
      expect(hall.bodyMiddleX(), `typing target ${JSON.stringify(field)} moves nothing`).toBe(hallX);
    }

    const withPhone: Inventory = {
      slots: [{ item: 'phone', sourceId: ITEM_SOURCES.phone }, undefined, undefined, undefined],
      selected: 0,
    };
    saveInventory(withPhone);
    const train = new FakeRunGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true, inventory: withPhone });
    const trainWalkStart = train.bodyMiddleX();
    train.keyDown('ArrowRight');
    train.run(SAMPLE_MS);
    train.keyUp('ArrowRight');
    const trainWalk = train.bodyMiddleX() - trainWalkStart;
    train.keyDown('ControlLeft');
    const trainRunStart = train.bodyMiddleX();
    train.keyDown('ArrowRight');
    train.run(SAMPLE_MS);
    expect((train.bodyMiddleX() - trainRunStart) / trainWalk, 'running at 7x on train before phone viewer').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );

    tapText(train, TEXTS.en.phone.use);
    expect(train.texts().some(({ text }) => text.trim() === TEXTS.en.bjj.close), 'phone viewer opened').toBe(true);
    const phoneOpenX = train.bodyMiddleX();
    train.run(SAMPLE_MS);
    expect(train.bodyMiddleX(), 'opening phone viewer stops active 7x run').toBe(phoneOpenX);
    train.keyUp('ArrowRight');
    train.keyUp('ControlLeft');
    train.keyDown('ControlLeft');
    train.keyDown('ArrowLeft');
    train.run(SAMPLE_MS);
    expect(train.bodyMiddleX(), 'cannot run while phone viewer is open').toBe(phoneOpenX);
    train.keyUp('ArrowLeft');
    train.keyUp('ControlLeft');
    tapText(train, TEXTS.en.bjj.close);
    const phoneClosedX = train.bodyMiddleX();
    train.run(SAMPLE_MS);
    expect(train.bodyMiddleX(), 'closing phone viewer leaves no stuck run').toBe(phoneClosedX);
  });
});
