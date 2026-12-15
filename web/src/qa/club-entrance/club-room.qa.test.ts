import { afterEach, describe, expect, it, vi } from 'vitest';

import { TRAINER_HELLO, TRAINER_LATE } from '../../assets';
import type { Character, Gender } from '../../character';
import { pushUpButtonPlace } from '../../scenes/club';
import { buttonLayout } from '../../scenes/training';
import { clockAt } from './clock-at';
import { EVERY_WINDOW, FakeGame, IPAD_PORTRAIT, TOLERANCE, type WindowSize } from './fake-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const LANGUAGE_KEY = 'gladius.language';
const CODES = ['ka', 'ru', 'uk', 'en'] as const;
type Code = (typeof CODES)[number];

const HELLO: Readonly<Record<Code, string>> = {
  ka: 'გამარჯობა! მოდი ვარჯიშზე!',
  ru: 'Привет! Приходи на тренировку!',
  uk: 'Привіт! Приходь на тренування!',
  en: 'Hi! Come to training!',
};
const LATE: Readonly<Record<Code, Readonly<Record<Gender, string>>>> = {
  ka: { girl: 'დაიგვიანე! ასი აჯიმანია გააკეთე!', boy: 'დაიგვიანე! ასი აჯიმანია გააკეთე!' },
  ru: { girl: 'Ты опоздала! Отожмись сто раз!', boy: 'Ты опоздал! Отожмись сто раз!' },
  uk: { girl: 'Ти запізнилася! Віджмися сто разів!', boy: 'Ти запізнився! Віджмися сто разів!' },
  en: { girl: 'You are late! Do a hundred push-ups!', boy: 'You are late! Do a hundred push-ups!' },
};

// the trainer has said the phrase
const SPEECH_MS = 1_500;
// the last push-up has ended
const PUSH_UP_MS = 3_000;
const DOOR_TIME_MS = 1_000;
const KNOCK_TIME_MS = 3_000;
// between two fast taps
const TAP_MS = 20;

type Options = {
  readonly late?: boolean;
  readonly language?: Code;
  readonly player?: Partial<Character>;
  readonly size?: WindowSize;
  readonly hasSounds?: boolean;
};

// the player in the club at 11:00 of a Tuesday when late, else at 9:00
function inClub({ late = false, language = 'ka', player, size, hasSounds }: Options = {}): FakeGame {
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === LANGUAGE_KEY ? language : null), setItem: () => undefined });
  const clock = clockAt('tuesday', late ? 11 : 9);
  const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true, ...(late ? { late } : {}) }, { clock, player, size, hasSounds });
  game.run(SPEECH_MS);
  return game;
}

function pushUp(game: FakeGame, times: number): void {
  for (let tap = 0; tap < times; tap += 1) {
    game.tapPushUp();
    game.run(TAP_MS);
  }
}

// from 0, to the right
function turnOf({ angle }: { readonly angle: number }): number {
  return ((angle % 360) + 360) % 360;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the trainer', () => {
  it('says hello to a player in time, with no push-ups (TECH-131 AC6)', () => {
    const game = inClub();

    expect(game.texts(), 'texts').toContain(HELLO.ka);
    expect(game.sounds, 'sounds').toEqual([TRAINER_HELLO.ka.key]);
    expect(game.pushUpButton(), 'a push-up button').toBeUndefined();
    expect(game.counters(), 'counters').toEqual([]);
  });

  it('shows the words of both phrases when no sound was loaded (TECH-131 AC6)', () => {
    expect(inClub({ hasSounds: false }).texts(), 'in time').toContain(HELLO.ka);
    expect(inClub({ late: true, hasSounds: false }).texts(), 'late').toContain(LATE.ka.girl);
  });

  it('tells a late player to do push-ups, with a button and a counter (TECH-131 AC8)', () => {
    const game = inClub({ late: true });

    expect(game.texts(), 'texts').toContain(LATE.ka.girl);
    expect(game.texts(), 'texts').not.toContain(HELLO.ka);
    expect(game.sounds, 'sounds').toEqual([TRAINER_LATE.ka.girl.key]);
    expect(game.counters(), 'counters').toEqual(['0 / 100']);
    expect(game.pushUpButton(), 'the push-up button').toBeDefined();
  });

  it('tells it after the knock on the closed door (TECH-131 AC8)', () => {
    const game = new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock: clockAt('thursday', 12) });
    game.approach('left');
    game.tapHand('left');
    game.run(KNOCK_TIME_MS + SPEECH_MS);

    expect(game.texts(), 'texts').toContain(LATE.ka.girl);
    expect(game.sounds, 'sounds').toContain(TRAINER_LATE.ka.girl.key);
    expect(game.counters(), 'counters').toEqual(['0 / 100']);
  });

  it('speaks each language, to a girl and to a boy (TECH-131 AC12)', () => {
    for (const language of CODES) {
      for (const gender of ['girl', 'boy'] as const) {
        const label = `${language}, ${gender}`;
        const inTime = inClub({ language, player: { gender } });
        expect(inTime.texts(), `${label}, in time: texts`).toContain(HELLO[language]);
        expect(inTime.sounds, `${label}, in time: sounds`).toEqual([TRAINER_HELLO[language].key]);

        const late = inClub({ late: true, language, player: { gender } });
        expect(late.texts(), `${label}, late: texts`).toContain(LATE[language][gender]);
        expect(late.sounds, `${label}, late: sounds`).toEqual([TRAINER_LATE[language][gender].key]);
      }
    }
  });
});

describe('the push-up button', () => {
  it('is inside every window, apart from the other buttons (TECH-131 AC8)', () => {
    const game = inClub({ late: true, size: { width: 0, height: 0 } });
    for (const size of EVERY_WINDOW) {
      game.resize(size);
      const label = `in ${size.width}x${size.height}`;
      expect(game.pushUpButton(), `the button ${label}`).toBeDefined();
      const { x, y, radius } = pushUpButtonPlace(size.width, size.height);
      expect(radius, `its radius ${label}`).toBeGreaterThan(0);
      expect(x - radius >= 0 && x + radius <= size.width && y - radius >= 0 && y + radius <= size.height, `inside the window ${label}`).toBe(true);
      for (const [name, other] of Object.entries(buttonLayout(size.width, size.height))) {
        expect(Math.hypot(x - other.x, y - other.y), `from the button "${name}" ${label}`).toBeGreaterThanOrEqual(radius + other.radius);
      }
    }
  });

  it('counts each tap, and the character moves down and up on the floor (TECH-131 AC9)', () => {
    const game = inClub({ late: true });
    const standing = game.bodyMiddle();

    for (const counter of ['1 / 100', '2 / 100', '3 / 100']) {
      game.tapPushUp();
      const heights: number[] = [];
      for (let frame = 0; frame < 50; frame += 1) {
        game.run(TAP_MS);
        heights.push(game.bodyMiddle().y);
      }
      expect(game.counters(), 'the counter').toEqual([counter]);
      expect(Math.abs(turnOf(game.body()) - 90), `${counter}: degrees from lying with the head to the right`).toBeLessThanOrEqual(30);
      expect(heights.at(-1), `${counter}: lower than standing`).toBeGreaterThan(standing.y);
      expect(Math.max(...heights) - Math.min(...heights), `${counter}: down and up`).toBeGreaterThan(1);
    }
  });

  it('counts taps in one frame and one long press as single taps, and keeps the count in a turned window (TECH-131 AC9)', () => {
    const game = inClub({ late: true });
    for (let tap = 0; tap < 5; tap += 1) {
      game.tapPushUp();
    }
    game.run(TAP_MS);
    expect(game.counters(), 'after five taps in one frame').toEqual(['5 / 100']);

    game.holdPushUp(PUSH_UP_MS);
    expect(game.counters(), 'after a long press').toEqual(['6 / 100']);

    game.resize(IPAD_PORTRAIT);
    expect(game.counters(), 'in the turned window').toEqual(['6 / 100']);
    pushUp(game, 1);
    expect(game.counters(), 'after a tap in the turned window').toEqual(['7 / 100']);
  });

  it('is the only button that moves the character between push-ups (TECH-131 AC9)', () => {
    const game = inClub({ late: true });
    pushUp(game, 1);
    game.run(PUSH_UP_MS);
    const { x, y } = game.bodyMiddle();

    game.holdButton('left', 500);
    game.holdButton('up', 100);
    game.run(PUSH_UP_MS);

    expect(game.counters(), 'the counter').toEqual(['1 / 100']);
    expect(Math.hypot(game.bodyMiddle().x - x, game.bodyMiddle().y - y), 'the way of the character').toBeLessThanOrEqual(TOLERANCE);
  });
});

describe('a late player', () => {
  it('cannot leave before the push-ups: the hand on the door is crossed out (TECH-131 AC10)', () => {
    const game = inClub({ late: true });
    game.walk('right');
    expect(game.isHandShown('right'), 'the hand on the way out').toBe(true);
    expect(game.isHandCrossedOut('right'), 'the crossed-out hand').toBe(true);

    game.tapDoor('right');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened').toEqual([]);
  });

  it('cannot leave after 99 push-ups (TECH-131 AC10)', () => {
    const game = inClub({ late: true });
    game.walk('right');
    pushUp(game, 99);
    game.run(PUSH_UP_MS);
    expect(game.counters(), 'the counter').toEqual(['99 / 100']);

    game.tapDoor('right');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened').toEqual([]);
    expect(game.sounds, 'sounds').not.toContain(TRAINER_HELLO.ka.key);
  });

  it('hears hello after the hundredth push-up, stands up and can leave (TECH-131 AC11)', () => {
    const game = inClub({ late: true });
    pushUp(game, 100);
    game.run(PUSH_UP_MS);

    expect(game.texts(), 'texts').toContain(HELLO.ka);
    expect(game.texts(), 'texts').not.toContain(LATE.ka.girl);
    expect(game.sounds, 'sounds').toEqual([TRAINER_LATE.ka.girl.key, TRAINER_HELLO.ka.key]);
    expect(game.pushUpButton(), 'a push-up button').toBeUndefined();
    expect(game.counters(), 'counters').toEqual([]);
    expect(turnOf(game.body()), 'degrees from standing').toBe(0);

    game.walk('right');
    expect(game.isHandShown('right'), 'the hand on the way out').toBe(true);
    expect(game.isHandCrossedOut('right'), 'a crossed-out hand').toBe(false);
    game.tapHand('right');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened').toEqual(['clubStreet']);
  });

  it('does no more than a hundred, hears hello once, and starts from 0 after the next knock (TECH-131 AC11)', () => {
    const game = inClub({ late: true });
    const seen = new Set<string>();
    for (let tap = 0; tap < 130; tap += 1) {
      pushUp(game, 1);
      for (const counter of game.counters()) {
        seen.add(counter);
      }
    }
    game.run(PUSH_UP_MS);
    expect(seen.has('99 / 100'), 'the 99th push-up').toBe(true);
    expect(seen.size, 'counts up to 100').toBeLessThanOrEqual(100);
    expect(
      game.sounds.filter((key) => key === TRAINER_HELLO.ka.key),
      'hellos',
    ).toHaveLength(1);

    game.walk('right');
    game.tapHand('right');
    game.run(DOOR_TIME_MS);
    game.approach('left');
    game.tapHand('left');
    game.run(KNOCK_TIME_MS + SPEECH_MS);
    expect(game.counters(), 'after the next knock').toEqual(['0 / 100']);
  });
});
