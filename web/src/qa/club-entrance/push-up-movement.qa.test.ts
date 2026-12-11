import { describe, expect, it, vi } from 'vitest';

import {
  AGE_CHEEKS,
  AGE_LAUGH_LINES,
  AGE_SMILE,
  BOY,
  BOY_BEARD,
  BOY_MOVING_FRONT,
  BOY_MOVING_SIDE,
  BOY_STUBBLE,
  GIRL,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
} from '../../assets';
import type { Character, Gender } from '../../character';
import type { ButtonName } from '../../scenes/training';
import { clockAt } from './clock-at';
import { type End, EVERY_WINDOW, FakeGame, IPAD_LANDSCAPE, type Picture, type Point, type Shown, TOLERANCE, type WindowSize } from './fake-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const FRAME_MS = 20;
// longer than one push-up
const PUSH_UP_MS = 2_000;

// in the square frame in which a person is drawn
const FRAME = 400;
const SOLES_Y = 387;
const HEAD = { x: 200, y: 88, radius: 44 };
const HAND_RADIUS = 13;
const FOOT_WIDTH = 50;
// how far from the floor a hand or a toe may be
const FLOOR_TOLERANCE = 4;

const SIDES: Readonly<Record<Gender, Picture>> = { girl: GIRL_MOVING_SIDE, boy: BOY_MOVING_SIDE };
const STANDING: readonly Picture[] = [GIRL, GIRL_MOVING_FRONT, BOY, BOY_MOVING_FRONT];
const AGES = [3, 8, 30];
const ENDS: readonly End[] = ['left', 'right'];
const FACES: readonly { readonly gender: Gender; readonly age: number; readonly pictures: readonly Picture[] }[] = [
  { gender: 'girl', age: 3, pictures: [AGE_CHEEKS, AGE_SMILE] },
  { gender: 'boy', age: 8, pictures: [AGE_SMILE] },
  { gender: 'boy', age: 20, pictures: [BOY_STUBBLE] },
  { gender: 'boy', age: 50, pictures: [BOY_BEARD, AGE_LAUGH_LINES] },
  { gender: 'girl', age: 50, pictures: [AGE_LAUGH_LINES] },
];

type Options = { readonly player?: Partial<Character>; readonly size?: WindowSize };

function lateInClub({ player, size }: Options = {}): FakeGame {
  return new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true, late: true }, { clock: clockAt('tuesday', 11), player, size });
}

// each frame of a push-up, and some after it
function everyFrame(game: FakeGame, check: () => void): void {
  for (let passed = 0; passed < PUSH_UP_MS; passed += FRAME_MS) {
    game.run(FRAME_MS);
    check();
  }
}

// how often the character goes down, and whether it has stopped
function descents(game: FakeGame): { readonly count: number; readonly atRest: boolean } {
  const heights: number[] = [];
  everyFrame(game, () => heights.push(game.bodyMiddle().y));
  const middle = (Math.min(...heights) + Math.max(...heights)) / 2;
  const count = heights.filter((y, index) => y > middle && (heights[index - 1] ?? Number.POSITIVE_INFINITY) <= middle).length;
  const last = heights.slice(-20);
  return { count, atRest: Math.max(...last) - Math.min(...last) <= TOLERANCE };
}

// a point of the frame of a turned drawing, in the window
function inWindow({ x, y, angle }: Shown, scale: number, point: Point): Point {
  const turn = (angle * Math.PI) / 180;
  return {
    x: x + scale * (point.x * Math.cos(turn) - point.y * Math.sin(turn)),
    y: y + scale * (point.x * Math.sin(turn) + point.y * Math.cos(turn)),
  };
}

// the round tips of the hands and the tips of the toes, as the character is drawn now; a limb drawing has no picture
type Limbs = { readonly hands: () => readonly Point[]; readonly toes: () => readonly Point[] };

function watchLimbs(game: FakeGame): Limbs {
  const drawings = game
    .shown()
    .filter(({ kind }) => kind === 'graphics')
    .map((shown) => {
      const hands: Point[] = [];
      const toes: Point[] = [];
      const methods = shown as unknown as Record<string, (...args: number[]) => object>;
      const { clear, setDepth } = methods;
      if (clear === undefined || setDepth === undefined) {
        throw new Error('a drawing of the fake game has no clear or setDepth');
      }
      const self = setDepth(shown.depth);
      Object.assign(methods, {
        clear: () => {
          hands.length = 0;
          toes.length = 0;
          return clear();
        },
        fillCircle: (x: number, y: number, radius: number) => {
          if (radius === HAND_RADIUS) {
            hands.push({ x, y });
          }
          return self;
        },
        fillEllipse: (x: number, y: number, width: number) => {
          if (width === FOOT_WIDTH) {
            toes.push({ x: x + width / 2, y });
          }
          return self;
        },
      });
      return { shown, hands, toes };
    });
  const placed = (part: 'hands' | 'toes'): readonly Point[] =>
    drawings.flatMap((drawing) => drawing[part].map((point) => inWindow(drawing.shown, drawing.shown.displayWidth, point)));
  return { hands: () => placed('hands'), toes: () => placed('toes') };
}

function sideBody(game: FakeGame, gender: Gender, label: string): Shown {
  const [body] = game.pictures(SIDES[gender]);
  expect(body, `${label}: the side picture of the character`).toBeDefined();
  expect(
    STANDING.flatMap((picture) => game.pictures(picture)),
    `${label}: pictures of a standing character`,
  ).toEqual([]);
  return body as Shown;
}

// how far a picture of the face is from its place over the body, along the frame of the person
function faceShift(body: Shown, face: Shown): Point {
  const turn = (body.angle * Math.PI) / 180;
  const right = face.x - body.x;
  const down = face.y - body.y;
  const unit = body.displayWidth / FRAME;
  return { x: (right * Math.cos(turn) + down * Math.sin(turn)) / unit, y: (down * Math.cos(turn) - right * Math.sin(turn)) / unit };
}

function faceOf(game: FakeGame, picture: Picture, label: string): Shown {
  const [face] = game.pictures(picture);
  expect(face, `${label}: ${picture.key}`).toBeDefined();
  return face as Shown;
}

describe('the character in the push-ups', () => {
  it('goes down once for each tap and then stops (TECH-131 AC9)', () => {
    const game = lateInClub();
    for (let tap = 1; tap <= 3; tap += 1) {
      game.tapPushUp();
      expect(descents(game), `after tap ${tap}`).toEqual({ count: 1, atRest: true });
    }
    everyFrame(game, () => undefined);
    expect(descents(game).count, 'with no more taps').toBe(0);
  });

  it('stops after the last of many fast taps (TECH-131 AC9)', () => {
    const game = lateInClub();
    for (let tap = 0; tap < 20; tap += 1) {
      game.tapPushUp();
      game.run(FRAME_MS);
    }
    everyFrame(game, () => undefined);
    expect(descents(game), 'after the taps').toEqual({ count: 0, atRest: true });
  });

  it('stays on its place while an arrow is held, also during a push-up (TECH-131 AC9)', () => {
    const game = lateInClub();
    const { width } = IPAD_LANDSCAPE;
    // in the middle of the room nothing but the push-ups stops a walk
    for (let step = 0; step < 500 && game.bodyMiddle().x > 0.36 * width; step += 1) {
      game.holdButton('left', FRAME_MS);
    }
    expect(game.bodyMiddle().x, 'in the middle of the room').toBeGreaterThan(0.3 * width);
    game.tapPushUp();
    expect(descents(game).atRest, 'at rest').toBe(true);
    const place = game.bodyMiddle();

    for (const [button, ms] of [['left', 400], ['right', 400], ['up', 100]] satisfies [ButtonName, number][]) {
      for (const isMoving of [false, true]) {
        if (isMoving) {
          game.tapPushUp();
        }
        game.holdButton(button, ms);
        const { x, y } = game.bodyMiddle();
        if (!isMoving) {
          expect(Math.hypot(x - place.x, y - place.y), `the way while "${button}" is held`).toBeLessThanOrEqual(TOLERANCE);
        }
        game.run(PUSH_UP_MS);
        const rested = game.bodyMiddle();
        expect(Math.hypot(rested.x - place.x, rested.y - place.y), `the way after "${button}", in a push-up: ${isMoving}`).toBeLessThanOrEqual(TOLERANCE);
      }
    }
  });

  it('lies on its hands and toes on the floor, in the side picture, in every window and at every age (TECH-131 AC9)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of AGES) {
        const label = `age ${age} in ${size.width}x${size.height}`;
        const game = lateInClub({ player: { age }, size });
        const standing = game.body();
        const unit = standing.displayHeight / FRAME;
        const floor = standing.y + SOLES_Y * unit;
        const limbs = watchLimbs(game);
        game.tapPushUp();

        everyFrame(game, () => {
          sideBody(game, 'girl', label);
          const hands = limbs.hands();
          const toes = limbs.toes();
          expect([hands.length, toes.length], `${label}: hands and feet`).toEqual([2, 2]);
          for (const { y } of hands) {
            expect(Math.abs(y + HAND_RADIUS * unit - floor), `${label}: from a hand to the floor`).toBeLessThanOrEqual(FLOOR_TOLERANCE * unit);
          }
          for (const { y } of toes) {
            expect(Math.abs(y - floor), `${label}: from the toes to the floor`).toBeLessThanOrEqual(FLOOR_TOLERANCE * unit);
          }
        });
      }
    }
  });

  it('stays inside every window, wherever it stood before (TECH-131 AC9)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of AGES) {
        for (const end of ENDS) {
          const label = `age ${age} at the ${end} end in ${size.width}x${size.height}`;
          const game = lateInClub({ player: { age }, size });
          game.walk(end);
          const limbs = watchLimbs(game);
          game.tapPushUp();

          everyFrame(game, () => {
            const body = sideBody(game, 'girl', label);
            const unit = body.displayWidth / FRAME;
            const head = inWindow(body, unit, HEAD);
            const radius = HEAD.radius * unit;
            const points = [
              { x: head.x - radius, y: head.y - radius },
              { x: head.x + radius, y: head.y + radius },
              ...limbs.hands(),
              ...limbs.toes(),
            ];
            const outside = points.filter(({ x, y }) => x < -TOLERANCE || x > size.width + TOLERANCE || y < -TOLERANCE || y > size.height + TOLERANCE);
            expect(outside, `${label}: points of the body outside the window`).toEqual([]);
          });
        }
      }
    }
  });

  it('keeps its face on its head, as on a walk to the right (TECH-131 AC9)', () => {
    for (const { gender, age, pictures } of FACES) {
      const label = `${gender}, age ${age}`;
      const game = lateInClub({ player: { gender, age } });
      game.holdButton('right', 5 * FRAME_MS);
      const walking = sideBody(game, gender, `${label}, on a walk`);
      const places = new Map(pictures.map((picture) => [picture, faceShift(walking, faceOf(game, picture, label))]));
      game.run(FRAME_MS);
      game.tapPushUp();

      everyFrame(game, () => {
        const body = sideBody(game, gender, label);
        for (const [picture, { x, y }] of places) {
          const face = faceOf(game, picture, label);
          const lying = faceShift(body, face);
          expect(Math.hypot(lying.x - x, lying.y - y), `${label}: ${picture.key} from its place on the head`).toBeLessThanOrEqual(TOLERANCE);
          expect(face.angle, `${label}: the turn of ${picture.key}`).toBeCloseTo(body.angle, 3);
        }
      });
    }
  });
});
