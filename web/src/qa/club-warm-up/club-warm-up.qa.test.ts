import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  BOY_GI,
  BOY_GI_MOVING_FRONT,
  BOY_GI_MOVING_SIDE,
  GIRL_GI,
  GIRL_GI_MOVING_FRONT,
  GIRL_GI_MOVING_SIDE,
  TRAINER_HELLO,
  TRAINER_START,
} from '../../assets';
import { CHARACTER_SETUP_SCENE_KEY } from '../../scenes/scene-keys';
import { TEXTS } from '../../texts';
import { type ButtonName, buttonLayout } from '../../scenes/training';
import { EVERY_WINDOW, type FakeGame, FLOOR_TOP, IPAD_LANDSCAPE, IPAD_PORTRAIT, type Point, ROOM_HEIGHT, type Shown, TOLERANCE } from '../club-entrance/fake-game';
import { comeIn, comeInWithSettings, EVERYBODY, HELLO_KA, inWindow, isTrainingStarted, people, roundsOf, runWarmUp, START_TRAINING, turnBetween } from './warm-up-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CODES = ['ka', 'ru', 'uk', 'en'] as const;
const KIMONOS = [GIRL_GI, GIRL_GI_MOVING_FRONT, GIRL_GI_MOVING_SIDE, BOY_GI, BOY_GI_MOVING_FRONT, BOY_GI_MOVING_SIDE];
const FRAME_MS = 20;
const DOOR_TIME_MS = 1_000;
const PUSH_UP_MS = 3_000;

// in the frame of a person: the head, and the trunk
const HEAD = { x: 200, y: 88, radius: 44 };
const TRUNK: readonly Point[] = [
  { x: 150, y: 154 },
  { x: 250, y: 154 },
  { x: 150, y: 262 },
  { x: 250, y: 262 },
];
const SOLES: Point = { x: 200, y: 387 };

type Sample = { readonly soles: Point; readonly angle: number };

// every person through the whole warm-up, from the moment it is seen
function watchEverybody(game: FakeGame): readonly (readonly Sample[])[] {
  const paths = new Map<Shown, Sample[]>();
  runWarmUp(game, () => {
    for (const person of people(game)) {
      const path = paths.get(person) ?? [];
      paths.set(person, path);
      path.push({ soles: inWindow(person, SOLES), angle: person.angle });
    }
  });
  return [...paths.values()];
}

function pushUp(game: FakeGame, times: number): void {
  for (let tap = 0; tap < times; tap += 1) {
    game.tapPushUp();
    game.run(FRAME_MS);
  }
}

function playerOf(game: Pick<FakeGame, 'pictures'>): Shown {
  const [player] = people(game);
  expect(player, 'the character of the player').toBeDefined();
  return player as Shown;
}

function middleX(person: Shown): number {
  return inWindow(person, { x: 200, y: 200 }).x;
}

// the parts of the people that are not in the window, also without a place at all
function outside(game: FakeGame): readonly string[] {
  const { width, height } = game.window;
  const isInside = ({ x, y }: Point): boolean => x >= -TOLERANCE && x <= width + TOLERANCE && y >= -TOLERANCE && y <= height + TOLERANCE;
  return people(game).flatMap((person) => {
    const head = inWindow(person, HEAD);
    const radius = (HEAD.radius * person.displayWidth) / 400;
    const points = [
      { x: head.x - radius, y: head.y - radius },
      { x: head.x + radius, y: head.y + radius },
      ...TRUNK.map((point) => inWindow(person, point)),
      ...(person.angle === 0 ? [inWindow(person, SOLES)] : []),
    ];
    return points.filter((point) => !isInside(point)).map(({ x, y }) => `${person.key} at ${x}, ${y} in ${width}x${height}`);
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the other people in the club', () => {
  it('come in after the hello one by one at the door, in kimonos, onto the mats (TECH-136 AC2)', () => {
    const game = comeIn();
    const { width, height } = game.window;
    const here = new Set(people(game));
    const comeInAt: number[] = [];
    const wentLeft = new Map<Shown, number>();
    const perFrame: number[] = [];
    const offMats: string[] = [];
    runWarmUp(game, () => {
      const arrived = people(game).filter((person) => !here.has(person));
      perFrame.push(arrived.length);
      for (const person of arrived) {
        here.add(person);
        comeInAt.push(middleX(person));
        wentLeft.set(person, middleX(person));
      }
      for (const person of people(game)) {
        if (person.angle === 0 && inWindow(person, SOLES).y < (height * FLOOR_TOP) / ROOM_HEIGHT) {
          offMats.push(person.key);
        }
      }
    });

    expect(here.size, 'people in the club').toBe(EVERYBODY);
    expect(Math.max(...perFrame), 'people who come in at one moment').toBe(1);
    expect(Math.min(...comeInAt), 'where they come in').toBeGreaterThan(width / 2);
    expect(offMats, 'people off the mats').toEqual([]);
    for (const [person, x] of wentLeft) {
      expect(middleX(person), 'from the door onto the mats').toBeLessThan(x - 20);
    }
    expect(KIMONOS.flatMap((picture) => game.pictures(picture)), 'kimonos').toHaveLength(EVERYBODY);
  });

  it('run in a circle and roll there and back, with the player (TECH-136 AC3, AC4, AC5)', () => {
    const paths = watchEverybody(comeIn());
    expect(paths, 'people').toHaveLength(EVERYBODY);
    for (const [index, path] of paths.entries()) {
      const firstRoll = path.findIndex(({ angle }) => angle !== 0);
      expect(firstRoll, `person ${index}: rolls`).toBeGreaterThan(0);
      expect(Math.abs(roundsOf(path.slice(0, firstRoll).map(({ soles }) => soles))), `person ${index}: rounds`).toBeGreaterThan(1.5);

      const turns = path.map(({ angle }, at) => Math.round((1_000 * turnBetween(path[at - 1]?.angle ?? angle, angle, 360)) / 360) / 1_000);
      const forward = turns.filter((turn) => turn > 0).reduce((sum, turn) => sum + turn, 0);
      const back = turns.filter((turn) => turn < 0).reduce((sum, turn) => sum + turn, 0);
      expect([Math.round(forward), Math.round(back)], `person ${index}: turns forward and back`).toEqual([2, -2]);
      const firstForward = turns.findIndex((turn) => turn > 0);
      const firstBack = turns.findIndex((turn) => turn < 0);
      const lastForward = turns.map((turn) => turn > 0).lastIndexOf(true);
      expect(firstBack, `person ${index}: back after forward`).toBeGreaterThan(lastForward);
      const start = path[firstForward]?.soles.x ?? Number.NaN;
      const turned = path[firstBack - 1]?.soles.x ?? Number.NaN;
      const end = path.at(-1)?.soles.x ?? Number.NaN;
      expect(turned, `person ${index}: to the right`).toBeGreaterThan(start + 50);
      expect(end, `person ${index}: back to the left`).toBeLessThan(turned - 50);
    }
  });

  it('come only after the hundred push-ups of a late player (TECH-136 AC8)', () => {
    const game = comeIn({ late: true });
    game.run(10_000);
    pushUp(game, 99);
    game.run(PUSH_UP_MS);
    expect(people(game), 'people before the last push-up').toHaveLength(1);

    pushUp(game, 1);
    runWarmUp(game);
    expect(people(game), 'people after the last push-up').toHaveLength(EVERYBODY);
    expect(game.texts(), 'texts').toContain(START_TRAINING.ka);
  });

  it('come once also when the late player taps on past the hundredth push-up (TECH-136 AC8)', () => {
    const game = comeIn({ late: true });
    let most = 1;
    pushUp(game, 130);
    runWarmUp(game, () => {
      most = Math.max(most, people(game).length);
    });
    expect(most, 'most people at one time').toBe(EVERYBODY);
    expect(
      game.sounds.filter((key) => key === TRAINER_HELLO.ka.key),
      'hellos',
    ).toHaveLength(1);
  });

  it('come again on the next visit (TECH-136 AC11)', () => {
    const game = comeIn();
    runWarmUp(game);
    expect(people(game), 'people on the first visit').toHaveLength(EVERYBODY);

    game.walk('right');
    game.tapHand('right');
    game.run(DOOR_TIME_MS);
    expect(game.room, 'behind the way out').toBe('clubStreet');
    expect(people(game), 'people on the street').toHaveLength(1);
    game.approach('left');
    game.tapHand('left');
    for (let frame = 0; frame < 100 && game.room !== 'club'; frame += 1) {
      game.run(FRAME_MS);
    }
    expect(game.room, 'the second club entry completed').toBe('club');
    expect(people(game).length, 'people at the start of the second visit').toBeLessThan(EVERYBODY);
    expect(game.texts(), 'texts at the start of the second visit').not.toContain(START_TRAINING.ka);

    runWarmUp(game);
    expect(people(game), 'people on the second visit').toHaveLength(EVERYBODY);
    expect(
      game.sounds.filter((key) => key === TRAINER_START.ka.key),
      'starts of a training',
    ).toHaveLength(2);
  });
});

describe('the start of the training', () => {
  it('is said once in each language, and the people stay (TECH-136 AC6)', () => {
    for (const language of CODES) {
      vi.stubGlobal('localStorage', { getItem: (key: string) => (key === 'gladius.language' ? language : null), setItem: () => undefined });
      const game = comeIn();
      runWarmUp(game);
      game.run(3_000);
      expect(game.texts(), `${language}: texts`).toContain(START_TRAINING[language]);
      expect(game.sounds, `${language}: sounds`).toEqual([TRAINER_HELLO[language].key, TRAINER_START[language].key]);
      expect(people(game), `${language}: people`).toHaveLength(EVERYBODY);
    }
  });

  it('shows also when no sound was loaded (TECH-136 AC6)', () => {
    const game = comeIn({ hasSounds: false });
    runWarmUp(game);
    expect(game.texts(), 'texts').toContain(START_TRAINING.ka);
  });
});

describe('the player in the warm-up', () => {
  it('cannot walk or jump before the training starts, and then can; the settings button works (TECH-136 AC7)', () => {
    const quiet = comeInWithSettings();
    const busy = comeInWithSettings();
    const quietPlayer = playerOf(quiet);
    const busyPlayer = playerOf(busy);
    const buttons: readonly ButtonName[] = ['left', 'up', 'right', 'up'];
    for (let hold = 0; hold < 400 && !isTrainingStarted(quiet); hold += 1) {
      busy.holdButton(buttons[hold % buttons.length] ?? 'left', 300);
      quiet.run(300);
      if (!isTrainingStarted(quiet)) {
        const way = Math.hypot(busyPlayer.x - quietPlayer.x, busyPlayer.y - quietPlayer.y);
        expect(way, `the way by the buttons, ${hold * 300} ms after the hello`).toBeLessThanOrEqual(TOLERANCE);
      }
      if (hold === 5) {
        const before = { x: busyPlayer.x, y: busyPlayer.y, time: busy.clock.totalMs() };
        busy.tap(buttonLayout(busy.window.width, busy.window.height).settings);
        expect(busy.current(), 'the actual character editor').toBe(CHARACTER_SETUP_SCENE_KEY);
        busy.run(3_000);
        expect({ x: busyPlayer.x, y: busyPlayer.y, time: busy.clock.totalMs() }, 'paused in settings').toEqual(before);
        busy.words(TEXTS.ka.ready);
        expect(busy.current(), 'back in the same training scene').toBe('training');
      }
    }
    expect(isTrainingStarted(busy), 'the start of the training').toBe(true);
    expect(busy.transitions, 'the settings button').toContain(`launch:${CHARACTER_SETUP_SCENE_KEY}`);
    expect(busy.launches, 'in-game return mode').toEqual([{ key: CHARACTER_SETUP_SCENE_KEY, data: { resumeTraining: true } }]);

    busy.run(1_000);
    const before = middleX(busyPlayer);
    busy.holdButton('right', 400);
    const right = middleX(busyPlayer);
    busy.holdButton('left', 400);
    expect(right, 'after the right arrow').toBeGreaterThan(before + 20);
    expect(middleX(busyPlayer), 'after the left arrow').toBeLessThan(right - 20);
    busy.run(FRAME_MS);
    const floor = busyPlayer.y;
    busy.holdButton('up', 200);
    expect(busyPlayer.y, 'in a jump').toBeLessThan(floor - 20);
  });

  it('cannot leave before the training starts: the hand on the door is crossed out (TECH-136 AC7)', () => {
    // a child, who stands right at the door
    const game = comeIn({ late: true, player: { age: 8 } });
    game.walk('right');
    pushUp(game, 100);
    for (let frame = 0; frame < 200 && !game.texts().includes(HELLO_KA); frame += 1) {
      game.run(FRAME_MS);
    }
    expect(game.texts(), 'texts').toContain(HELLO_KA);
    expect(game.isHandShown('right'), 'the hand on the door').toBe(true);
    expect(game.isHandCrossedOut('right'), 'the crossed-out hand').toBe(true);
    game.tapDoor('right');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened in the warm-up').toEqual([]);

    runWarmUp(game);
    game.walk('right');
    expect(game.isHandCrossedOut('right'), 'the crossed-out hand after the warm-up').toBe(false);
    game.tapHand('right');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened after the warm-up').toEqual(['clubStreet']);
  });
});

describe('everybody in the warm-up', () => {
  function expectInside(game: FakeGame, label: string, onFrame: () => void = () => undefined): void {
    const found = new Set<string>();
    let most = 0;
    runWarmUp(
      game,
      () => {
        onFrame();
        most = Math.max(most, people(game).length);
        for (const place of outside(game)) {
          found.add(place);
        }
      },
      100,
    );
    expect(most, `${label}: people`).toBe(EVERYBODY);
    expect([...found].slice(0, 3), `${label}: outside the window`).toEqual([]);
  }

  it('stays inside every window (TECH-136 AC10)', () => {
    for (const size of EVERY_WINDOW) {
      expectInside(comeIn({ size }), `${size.width}x${size.height}`);
    }
  });

  it('stays inside while the iPad turns every 4 seconds, for a player of 3 and of 50 (TECH-136 AC10)', () => {
    for (const age of [3, 50]) {
      const game = comeIn({ player: { age } });
      let frames = 0;
      expectInside(game, `age ${age}`, () => {
        frames += 1;
        if (frames % 40 === 0) {
          game.resize(frames % 80 === 0 ? IPAD_LANDSCAPE : IPAD_PORTRAIT);
          game.run(FRAME_MS);
        }
      });
    }
  });

  it('comes into a window that had no size at the hello (TECH-136 AC10)', () => {
    const game = comeIn({ size: { width: 0, height: 0 } });
    game.run(3_000);
    game.resize(IPAD_PORTRAIT);
    expectInside(game, 'after the window got its size');
  });
});
