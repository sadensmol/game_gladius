import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type Notice, showNotice } from '../../notices';
import { menuLayout } from '../../scenes/mcdonalds-menu';
import type { Box } from '../../scenes/room-geometry';
import { type ButtonName, buttonLayout, handPlace } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { type End, FakeGame, TOLERANCE } from '../club-entrance/fake-game';
import { clearLog, noticeNow, shownNotices } from './notice-log';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

type HandName = Parameters<typeof handPlace>[0];

const FRAME_MS = 20;
// longer than a door takes to open, also after a knock
const DOOR_TIME_MS = 3_000;
const STEP_MS = 100;
const MAX_STEPS = 400;
// longer than the ride of the first train
const RIDE_MS = 90_000;
const MOVES: readonly ButtonName[] = ['left', 'right', 'up'];

function handOf(game: FakeGame, part: HandName): { readonly x: number; readonly y: number } {
  return handPlace(part, game.window.width, game.window.height);
}

function isHandShown(game: FakeGame, part: HandName): boolean {
  const { x, y } = handOf(game, part);
  return game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
}

// until the hand of the thing shows
function walkToHand(game: FakeGame, end: End, part: HandName): void {
  for (let step = 0; step < MAX_STEPS && !isHandShown(game, part); step += 1) {
    game.holdButton(end, STEP_MS);
  }
  expect(isHandShown(game, part), `the hand on ${part}`).toBe(true);
}

// below the hand
function tapDoorPicture(game: FakeGame, end: End): void {
  const { left, top, width, height } = game.doorAt(end);
  game.tap({ x: left + width / 2, y: top + 0.95 * height });
}

function expectOnly(notice: Notice, label: string): void {
  expect([...new Set(shownNotices())], label).toEqual([notice]);
}

function expectRefused(game: FakeGame, notice: Notice, taps: Readonly<Record<string, () => void>>): void {
  for (const [label, tap] of Object.entries(taps)) {
    clearLog();
    tap();
    game.run(DOOR_TIME_MS, STEP_MS);
    expectOnly(notice, label);
    expect(game.opened, `${label}: rooms opened`).toEqual([]);
  }
}

function pressMove(game: FakeGame, name: ButtonName): void {
  game.holdButton(name, 2 * FRAME_MS);
}

// a fake rectangle keeps no size, so the test finds it by its middle
function tapMenu(game: FakeGame, { x, y, width, height }: Box): void {
  const target = game
    .shown()
    .filter(({ kind, interactive }) => kind === 'rectangle' && interactive)
    .filter((shown) => Math.hypot(shown.x - x - width / 2, shown.y - y - height / 2) <= TOLERANCE)
    .at(-1);
  expect(target, 'a box of the menu').toBeDefined();
  for (const { handler } of target?.listeners.filter(({ event }) => event === 'pointerdown') ?? []) {
    handler();
  }
}

function kitchen(kimonoOn: boolean): FakeGame {
  const game = new FakeGame({ room: 'kitchen', from: 'hall', kimonoOn });
  game.walk('right');
  return game;
}

function clubStreet(...when: Parameters<typeof clockAt>): FakeGame {
  const game = new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock: clockAt(...when) });
  game.walk('left');
  return game;
}

function lateInClub(): FakeGame {
  return new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true, late: true }, { clock: clockAt('tuesday', 11) });
}

function menuAtCounter(): FakeGame {
  const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true });
  walkToHand(game, 'right', 'counter');
  game.tap(handOf(game, 'counter'));
  return game;
}

beforeEach(clearLog);

describe('the notification of a room', () => {
  it('goes away with the room (TECH-134 AC3)', () => {
    const game = kitchen(true);
    game.tapHand('right');
    showNotice('comeCloser');
    expect(noticeNow(), 'while the door opens').toBe('comeCloser');

    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened').toEqual(['corridor']);
    expect(noticeNow(), 'in the next room').toBeUndefined();
  });

  it('goes away when the settings button opens the character screen (TECH-134 AC3)', () => {
    const game = kitchen(true);
    showNotice('comeCloser');
    expect(noticeNow(), 'in the room').toBe('comeCloser');

    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    // the fake game opens no other screen, so the test ends this one
    const leaving: readonly (() => void)[] = Reflect.get(game, 'shutdownListeners');
    for (const handler of leaving) {
      handler();
    }
    expect(noticeNow(), 'on the character screen').toBeUndefined();
  });

  it('names the kimono at the closed door out of the flat (TECH-134 AC4)', () => {
    const game = kitchen(false);
    expectRefused(game, 'putOnKimono', { 'the hand': () => game.tapHand('right') });
  });

  it('names the kimono after a tap on the door itself (TECH-134 AC4)', () => {
    const game = kitchen(false);
    expectRefused(game, 'putOnKimono', { 'the door': () => tapDoorPicture(game, 'right') });
  });

  it('says at the club that there is no training (TECH-134 AC5)', () => {
    const game = clubStreet('wednesday', 9);
    expectRefused(game, 'noTraining', { 'the hand': () => game.tapHand('left'), 'the door': () => tapDoorPicture(game, 'left') });
    expect(game.sounds, 'knocks').toEqual([]);
  });

  it('says it from the first minute after a training day (TECH-134 AC5)', () => {
    const game = clubStreet('friday', 0);
    expectRefused(game, 'noTraining', { 'the hand': () => game.tapHand('left') });
  });

  it('names the push-ups at the door out of the club (TECH-134 AC6)', () => {
    const game = lateInClub();
    game.walk('right');
    expectRefused(game, 'doPushUps', { 'the hand': () => game.tapHand('right'), 'the door': () => tapDoorPicture(game, 'right') });
  });

  it('names the push-ups at the arrows and the jump button only from the first push-up on (TECH-134 AC6)', () => {
    const game = lateInClub();
    for (const name of MOVES) {
      pressMove(game, name);
    }
    expect(shownNotices(), 'before the first push-up').toEqual([]);

    game.run(DOOR_TIME_MS);
    game.tapPushUp();
    game.run(FRAME_MS);
    for (const name of MOVES) {
      clearLog();
      pressMove(game, name);
      expectOnly('doPushUps', name);
    }
  });

  it('tells a lying character to get up (TECH-134 AC7)', () => {
    const game = new FakeGame({ room: 'bedroom' });
    walkToHand(game, 'left', 'bed');
    game.tap(handOf(game, 'bed'));
    for (const name of MOVES) {
      clearLog();
      pressMove(game, name);
      expectOnly('getUp', name);
    }
    expectRefused(game, 'getUp', { 'the door': () => tapDoorPicture(game, 'right') });
  });

  it('tells a sitting character to get up, and not after it got up (TECH-134 AC7)', () => {
    const game = new FakeGame({ room: 'hall', from: 'bedroom' });
    walkToHand(game, 'right', 'sofa');
    game.tap(handOf(game, 'sofa'));
    expectRefused(game, 'getUp', { 'the right door': () => tapDoorPicture(game, 'right'), 'the jump button': () => pressMove(game, 'up') });

    game.tap(handOf(game, 'sofa'));
    clearLog();
    pressMove(game, 'up');
    expect(shownNotices(), 'after it got up').toEqual([]);
  });

  it('calls the character closer to a door (TECH-134 AC8)', () => {
    const game = new FakeGame({ room: 'hall', from: 'bedroom' });
    expectRefused(game, 'comeCloser', { 'the far door': () => tapDoorPicture(game, 'right') });
  });

  it('says that the train still moves, until its doors open (TECH-134 AC8)', () => {
    const clock = clockAt('tuesday', 9);
    const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true }, { clock });
    const tapDoors = (): void => game.tap(handOf(game, 'trainDoor'));
    expectRefused(game, 'trainMoving', { 'the closed doors': tapDoors });

    clearLog();
    clock.run(RIDE_MS);
    game.run(FRAME_MS);
    tapDoors();
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'after the ride').toEqual(['stationSquare']);
    expect(shownNotices(), 'after the ride').toEqual([]);
  });

  it('asks for a dish at an order without one (TECH-134 AC9)', () => {
    const game = menuAtCounter();
    const { order } = menuLayout(game.window.width, game.window.height);
    tapMenu(game, order);
    expectOnly('chooseDish', 'an empty order');
  });

  it('asks for a dish again after the only one is put back, and not for a full order (TECH-134 AC9, AC13)', () => {
    const game = menuAtCounter();
    const { order, dishes } = menuLayout(game.window.width, game.window.height);
    tapMenu(game, dishes.cola);
    tapMenu(game, dishes.cola);
    tapMenu(game, order);
    expectOnly('chooseDish', 'the dish put back');

    clearLog();
    tapMenu(game, dishes.cola);
    tapMenu(game, order);
    game.run(FRAME_MS);
    expect(shownNotices(), 'an order with a dish').toEqual([]);
    expect(
      game.texts().some((words) => words.endsWith('· 10')),
      'the dish is being cooked',
    ).toBe(true);
  });

  it('shows for nothing that is allowed, only for the refused door (TECH-134 AC13)', () => {
    const free = kitchen(true);
    for (const name of MOVES) {
      pressMove(free, name);
    }
    free.walk('right');
    free.tapHand('right');
    free.run(STEP_MS);
    free.tapHand('right');
    free.run(DOOR_TIME_MS);
    expect(free.opened, 'rooms opened in the kimono').toEqual(['corridor']);

    const barred = kitchen(false);
    barred.tap(buttonLayout(barred.window.width, barred.window.height).up);
    expect(shownNotices(), 'before the refused tap').toEqual([]);
    barred.tapHand('right');
    expectOnly('putOnKimono', 'the refused tap');
  });
});
