import { describe, expect, it, vi } from 'vitest';
import { TRAINER_HELLO, TRAINER_START, KNOCK, TRAINER_LATE, TRAINER_WELCOME } from './assets';
import { ADULT_AGE, type Character } from './character';
import { rollPlace } from './scenes/person-roll';
import { TEXTS } from './texts';
import { CLASSMATES, type WarmUpPerson, type WarmUpStage, warmUpAt } from './warm-up';
import { EVERYBODY, inWindow, PERSON_FRAME, roundsOf, START_TRAINING, turnBetween } from './test-support/scene-helpers';
import { clubDoorState } from './club';
import { type ClockTime, type Weekday } from './game-clock';
import { clockAt } from './test-support/native-hud';
import { advanceBjjPractice, BJJ_CHOICES, BJJ_SEQUENCE, type BjjMove, type BjjPractice, chooseBjjMove, startBjjPractice } from './bjj-training';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe('warm-up-rules', () => {
const STEP_MS = 20;
const LONGEST_WARM_UP_MS = 120_000;
const CODES = ['ka', 'ru', 'uk', 'en'] as const;

type Player = Pick<Character, 'gender' | 'age'>;

const GROWN_UP: Player = { gender: 'girl', age: 30 };

// the player's character and then the other people
type Moment = { readonly stage: WarmUpStage; readonly everybody: readonly (WarmUpPerson | undefined)[] };

function momentsOf(player: Player): readonly Moment[] {
  const moments: Moment[] = [];
  for (let ms = 0; ms <= LONGEST_WARM_UP_MS && moments.at(-1)?.stage !== 'over'; ms += STEP_MS) {
    const warmUp = warmUpAt(ms, { player, playerX: 560, doorX: 600 });
    moments.push({ stage: warmUp.stage, everybody: [warmUp.player, ...warmUp.classmates] });
  }
  return moments;
}

// of each person, in the order of everybody
function pathsIn(stage: WarmUpStage, player = GROWN_UP): readonly (readonly WarmUpPerson[])[] {
  const moments = momentsOf(player).filter((moment) => moment.stage === stage);
  expect(moments.length, `moments of the stage "${stage}"`).toBeGreaterThan(0);
  return Array.from({ length: EVERYBODY }, (_, index) => {
    const path = moments.flatMap(({ everybody }) => everybody[index] ?? []);
    expect(path, `person ${index} in the stage "${stage}"`).toHaveLength(moments.length);
    return path;
  });
}

function steps(path: readonly WarmUpPerson[]): readonly (readonly [WarmUpPerson, WarmUpPerson])[] {
  return path.slice(1).map((person, index) => [path[index] ?? person, person]);
}

// while the person moves, in units of the room per second
function speedOf(path: readonly WarmUpPerson[]): number {
  const lengths = steps(path)
    .map(([from, to]) => Math.hypot(to.x - from.x, to.floorLine - from.floorLine))
    .filter((length) => length > 0);
  return (1_000 * lengths.reduce((sum, length) => sum + length, 0)) / (STEP_MS * lengths.length);
}

function turnsOf(path: readonly WarmUpPerson[]): number {
  return steps(path).reduce((sum, [from, to]) => sum + (from.roll === undefined || to.roll === undefined ? 0 : turnBetween(from.roll, to.roll, 1)), 0);
}

function wayToRight(path: readonly WarmUpPerson[]): number {
  return (path.at(-1)?.x ?? 0) - (path[0]?.x ?? 0);
}

describe('the other people', () => {
  it('are four in kimonos, a grown-up and a child of each gender (TECH-136 AC2)', () => {
    const kinds = CLASSMATES.map(({ gender, age }) => `${gender}, ${age < ADULT_AGE ? 'child' : 'grown-up'}`);
    expect(kinds.sort(), 'people').toEqual(['boy, child', 'boy, grown-up', 'girl, child', 'girl, grown-up']);
    expect(
      CLASSMATES.filter(({ kimono }) => kimono === 'none'),
      'people without a kimono',
    ).toEqual([]);
  });
});

describe('the run', () => {
  it('is two rounds in a circle for each person, all the same way, when all are there (TECH-136 AC3)', () => {
    const rounds = pathsIn('running').map((path) => roundsOf(path.map(({ x, floorLine }) => ({ x, y: floorLine }))));
    const way = Math.sign(rounds[0] ?? 0);
    for (const [index, count] of rounds.entries()) {
      expect(way * count, `rounds of person ${index}`).toBeGreaterThan(1.7);
      expect(way * count, `rounds of person ${index}`).toBeLessThan(2.6);
    }
  });

  it('is faster for a grown-up than for a child of the same gender, and so are the rolls (TECH-136 AC9)', () => {
    for (const stage of ['running', 'rolling', 'rollingBack'] as const) {
      const speeds = pathsIn(stage)
        .slice(1)
        .map((path, index) => ({ ...CLASSMATES[index], speed: speedOf(path) }));
      for (const gender of ['girl', 'boy'] as const) {
        const [child, grownUp] = speeds.filter((person) => person.gender === gender).sort((a, b) => (a.age ?? 0) - (b.age ?? 0));
        expect(grownUp?.speed, `${stage}: a ${gender}, grown up`).toBeGreaterThan(child?.speed ?? Number.NaN);
      }
    }
  });

  it('goes by the age of the player too, from the youngest to the oldest (TECH-136 AC9)', () => {
    for (const stage of ['running', 'rolling', 'rollingBack'] as const) {
      const speedAt = (age: number): number => speedOf(pathsIn(stage, { ...GROWN_UP, age })[0] ?? []);
      expect(speedAt(30), `${stage}: at 30 and at 8`).toBeGreaterThan(speedAt(8));
      expect(speedAt(8), `${stage}: at 8 and at 3`).toBeGreaterThan(speedAt(3));
      expect(speedAt(30), `${stage}: at 30 and at 50`).toBeGreaterThan(speedAt(50));
    }
  });
});

describe('the rolls', () => {
  it('are two forward for each person, to the right (TECH-136 AC4)', () => {
    for (const [index, path] of pathsIn('rolling').entries()) {
      expect(Math.abs(turnsOf(path) - 2), `person ${index}: turns from 2`).toBeLessThanOrEqual(0.2);
      expect(wayToRight(path), `person ${index}: the way to the right`).toBeGreaterThan(50);
    }
  });

  it('are then two back for each person, to the left (TECH-136 AC5)', () => {
    for (const [index, path] of pathsIn('rollingBack').entries()) {
      expect(Math.abs(turnsOf(path) + 2), `person ${index}: turns from -2`).toBeLessThanOrEqual(0.2);
      expect(wayToRight(path), `person ${index}: the way to the right`).toBeLessThan(-50);
    }
    const stages = momentsOf(GROWN_UP).map(({ stage }) => stage);
    expect(stages.indexOf('rollingBack'), 'after the forward rolls').toBeGreaterThan(stages.lastIndexOf('rolling'));
  });

  it('turn a person head over heels on the floor (TECH-136 AC4)', () => {
    const size = 460;
    const floorY = 580;
    const unit = size / PERSON_FRAME;
    const placeAt = (turns: number): ReturnType<typeof rollPlace> => rollPlace({ turns, size, middleX: 400, floorY });
    for (const [turns, angle] of [
      [0.25, 90],
      [0.5, 180],
      [-0.25, -90],
    ] as const) {
      expect(turnBetween(angle, placeAt(turns).angle, 360), `degrees from ${angle} after ${turns} turns`).toBeCloseTo(0, 1);
    }
    // the head of a person in its frame
    const headBottom = (turns: number): number => inWindow({ ...placeAt(turns), displayWidth: size }, { x: 200, y: 88 }).y + 44 * unit;
    for (let turns = -2; turns <= 2; turns += 0.05) {
      expect(headBottom(turns), `the head after ${turns} turns, above the floor`).toBeLessThanOrEqual(floorY + 0.05 * size);
    }
    expect(headBottom(0.5), 'the head upside down, at the floor').toBeGreaterThan(floorY - 0.15 * size);
  });
});

describe('the phrase "Let\'s start the training!"', () => {
  // the WAV that the URL serves: the data of its "data" chunk
  async function samplesOf({ key, url }: (typeof TRAINER_START)['ka']): Promise<Int16Array> {
    expect(url, `${key}: a WAV of the game sounds`).toMatch(/^\/src\/assets\/sounds\/.+\.wav$/);
    const { default: dataUrl }: { readonly default: string } = await import(/* @vite-ignore */ `${url}?inline`);
    const text = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
    expect([text.slice(0, 4), text.slice(8, 12)], `${key}: the header`).toEqual(['RIFF', 'WAVE']);
    // 16-bit mono PCM
    expect([text.charCodeAt(20), text.charCodeAt(22), text.charCodeAt(34)], `${key}: the format`).toEqual([1, 1, 16]);
    const start = text.indexOf('data', 36) + 8;
    const bytes = Uint8Array.from(text.slice(start, start + 2 * Math.floor((text.length - start) / 2)), (char) => char.charCodeAt(0));
    return new Int16Array(bytes.buffer);
  }

  it('is written in four languages (TECH-136 AC6)', () => {
    for (const code of CODES) {
      expect(TEXTS[code].trainerStart, code).toBe(START_TRAINING[code]);
    }
  });

  it('is recorded in four languages, each recording heard and its own (TECH-136 AC6)', async () => {
    const recordings = await Promise.all(CODES.map((code) => samplesOf(TRAINER_START[code])));
    for (const [index, samples] of recordings.entries()) {
      // of 22050 in a second
      expect(samples.length, `recording ${index}: length`).toBeGreaterThan(10_000);
      expect(
        samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0),
        `recording ${index}: its loudest moment`,
      ).toBeGreaterThan(3_000);
    }
    const urls = CODES.flatMap((code) => [TRAINER_START[code].url, TRAINER_HELLO[code].url]);
    const keys = CODES.flatMap((code) => [TRAINER_START[code].key, TRAINER_HELLO[code].key]);
    expect([new Set(urls).size, new Set(keys).size], 'different recordings and keys').toEqual([8, 8]);
  });
});
});

describe('club-rules', () => {
const TRAININGS: readonly { readonly weekday: Weekday; readonly start: ClockTime; readonly minuteBefore: ClockTime }[] = [
  { weekday: 'tuesday', start: { hour: 10, minute: 0 }, minuteBefore: { hour: 9, minute: 59 } },
  { weekday: 'thursday', start: { hour: 10, minute: 0 }, minuteBefore: { hour: 9, minute: 59 } },
  { weekday: 'saturday', start: { hour: 17, minute: 0 }, minuteBefore: { hour: 16, minute: 59 } },
];

const MIDDAY_IN_THE_WEEK = {
  monday: 'barred',
  tuesday: 'closed',
  wednesday: 'barred',
  thursday: 'closed',
  friday: 'barred',
  saturday: 'open',
  sunday: 'barred',
} as const;

const HELLO = {
  ka: 'გამარჯობა! მოდი ვარჯიშზე!',
  ru: 'Привет! Приходи на тренировку!',
  uk: 'Привіт! Приходь на тренування!',
  en: 'Hi! Come to training!',
};
const LATE = {
  ka: { girl: 'დაიგვიანე! ასი აჯიმანია გააკეთე!', boy: 'დაიგვიანე! ასი აჯიმანია გააკეთე!' },
  ru: { girl: 'Ты опоздала! Отожмись сто раз!', boy: 'Ты опоздал! Отожмись сто раз!' },
  uk: { girl: 'Ти запізнилася! Віджмися сто разів!', boy: 'Ти запізнився! Віджмися сто разів!' },
  en: { girl: 'You are late! Do a hundred push-ups!', boy: 'You are late! Do a hundred push-ups!' },
};
const CODES = ['ka', 'ru', 'uk', 'en'] as const;

const BASE64_MARK = ';base64,';
const PCM = 1;
const MONO = 1;
const BITS = 16;
// of 32768
const HEARD_PEAK = 3_000;

type Sound = { readonly key: string; readonly url: string };
type Wav = { readonly data: string; readonly ms: number; readonly peak: number };

async function wavOf({ key, url }: Sound): Promise<Wav> {
  expect(url, `${key}: a WAV of the game sounds`).toMatch(/^\/src\/assets\/sounds\/.+\.wav$/);
  const { default: dataUrl }: { readonly default: string } = await import(/* @vite-ignore */ `${url}?inline`);
  const data = dataUrl.slice(dataUrl.indexOf(BASE64_MARK) + BASE64_MARK.length);
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const tag = (offset: number): string => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  expect([tag(0), tag(8)], `${key}: the header`).toEqual(['RIFF', 'WAVE']);
  let bytesPerSecond = 0;
  for (let offset = 12; offset + 8 <= bytes.length; ) {
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (tag(offset) === 'fmt ') {
      expect([view.getUint16(body, true), view.getUint16(body + 2, true), view.getUint16(body + 14, true)], `${key}: 16-bit mono PCM`).toEqual([
        PCM,
        MONO,
        BITS,
      ]);
      bytesPerSecond = view.getUint32(body + 8, true);
    }
    if (tag(offset) === 'data') {
      const end = Math.min(body + size, bytes.length);
      let peak = 0;
      for (let at = body; at + 1 < end; at += 2) {
        peak = Math.max(peak, Math.abs(view.getInt16(at, true)));
      }
      return { data, ms: ((end - body) * 1_000) / bytesPerSecond, peak };
    }
    offset = body + size + (size % 2);
  }
  throw new Error(`${key}: the WAV has no data`);
}

describe('the club door by the clock', () => {
  it('is open in the morning of each training day (TECH-131 AC1)', () => {
    for (const { weekday } of TRAININGS) {
      expect(clubDoorState(clockAt(weekday, 8)), weekday).toBe('open');
    }
  });

  it('is open from midnight up to the last minute before the start (TECH-131 AC1)', () => {
    for (const { weekday, minuteBefore } of TRAININGS) {
      expect(clubDoorState(clockAt(weekday, 0)), `${weekday} at midnight`).toBe('open');
      expect(clubDoorState(clockAt(weekday, minuteBefore.hour, minuteBefore.minute)), `${weekday} a minute before the start`).toBe('open');
    }
  });

  it('is closed from the start to the last minute of the day (TECH-131 AC2)', () => {
    for (const { weekday, start } of TRAININGS) {
      expect(clubDoorState(clockAt(weekday, start.hour, start.minute)), `${weekday} at the start`).toBe('closed');
      expect(clubDoorState(clockAt(weekday, start.hour + 1)), `${weekday} an hour later`).toBe('closed');
      expect(clubDoorState(clockAt(weekday, 23, 59)), `${weekday} before midnight`).toBe('closed');
    }
  });

  it('cannot be entered on the other days and without a clock (TECH-131 AC3)', () => {
    for (const [weekday, state] of Object.entries(MIDDAY_IN_THE_WEEK) as [Weekday, string][]) {
      expect(clubDoorState(clockAt(weekday, 12)), `${weekday} at 12:00`).toBe(state);
    }
    expect(clubDoorState(clockAt('wednesday', 0)), 'the midnight after a training day').toBe('barred');
    expect(clubDoorState(undefined), 'without a clock').toBe('barred');
  });
});

describe('the phrases of the trainer', () => {
  it('are written in four languages (TECH-131 AC12)', () => {
    for (const code of CODES) {
      expect(TEXTS[code].trainerHello, `${code}: hello`).toBe(HELLO[code]);
      expect(TEXTS[code].trainerLate, `${code}: late`).toEqual(LATE[code]);
    }
  });

  it('are recorded in four languages, each recording heard and a file of its own (TECH-131 AC12)', async () => {
    const late = new Set(CODES.flatMap((code) => [TRAINER_LATE[code].girl, TRAINER_LATE[code].boy]));
    const own = [...CODES.map((code) => TRAINER_HELLO[code]), ...late];
    const recordings = await Promise.all([...own, ...CODES.map((code) => TRAINER_WELCOME[code])].map(wavOf));

    recordings.forEach(({ ms, peak }, index) => {
      expect(ms, `recording ${index}: milliseconds`).toBeGreaterThan(500);
      expect(peak, `recording ${index}: its loudest moment`).toBeGreaterThan(HEARD_PEAK);
    });
    expect(new Set(recordings.map(({ data }) => data)).size, 'different recordings').toBe(recordings.length);
    expect(TRAINER_LATE.ru.girl.url, 'a late girl in Russian').not.toBe(TRAINER_LATE.ru.boy.url);
    expect(TRAINER_LATE.uk.girl.url, 'a late girl in Ukrainian').not.toBe(TRAINER_LATE.uk.boy.url);
  });
});

describe('the knock', () => {
  it('is a sound that is heard (TECH-131 AC7)', async () => {
    const { ms, peak } = await wavOf(KNOCK);
    expect(ms, 'milliseconds').toBeGreaterThan(100);
    expect(peak, 'its loudest moment').toBeGreaterThan(HEARD_PEAK);
  });
});
});

describe('bjj-rules', () => {
describe('BJJ practice rules', () => {
  it('defines five distinct solo moves and the three-move lesson', () => {
    expect(BJJ_CHOICES).toEqual(['frame', 'hip-escape', 'technical-stand-up', 'bridge', 'hip-switch']);
    expect(new Set(BJJ_CHOICES).size).toBe(5);
    expect(BJJ_SEQUENCE).toEqual(['frame', 'hip-escape', 'technical-stand-up']);
  });

  it('starts a demonstration and accepts answers only after three full slots', () => {
    let practice = startBjjPractice();
    expect(practice).toEqual({ phase: 'demonstrating', elapsedMs: 0 });
    practice = advanceBjjPractice(practice, 1_800);
    expect(practice).toEqual({ phase: 'demonstrating', elapsedMs: 1_800 });
    practice = advanceBjjPractice(practice, 1_800);
    expect(practice).toEqual({ phase: 'demonstrating', elapsedMs: 3_600 });
    practice = advanceBjjPractice(practice, 1_799);
    expect(practice).toEqual({ phase: 'demonstrating', elapsedMs: 5_399 });
    expect(advanceBjjPractice(practice, 1)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'ready' });
  });

  it('clamps negative demonstration time and handles a long frame without answers', () => {
    expect(advanceBjjPractice({ phase: 'demonstrating', elapsedMs: 1_800 }, -500)).toEqual({ phase: 'demonstrating', elapsedMs: 1_800 });
    expect(advanceBjjPractice({ phase: 'demonstrating', elapsedMs: 0 }, 60_000)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'ready' });
  });

  it('completes only after the three ordered player movements finish', () => {
    let practice: BjjPractice = { phase: 'choosing', correctCount: 0, feedback: 'ready' };
    const answers = ['frame', 'hip-escape', 'technical-stand-up'] as const;
    for (const [index, move] of answers.entries()) {
      practice = chooseBjjMove(practice, move);
      expect(practice).toEqual({ phase: 'moving', move, elapsedMs: 0, correctCount: index + 1 });
      practice = advanceBjjPractice(practice, 1_499);
      expect(practice).toEqual({ phase: 'moving', move, elapsedMs: 1_499, correctCount: index + 1 });
      practice = advanceBjjPractice(practice, 1);
      expect(practice).toEqual(index === 2 ? { phase: 'complete' } : { phase: 'choosing', correctCount: index + 1, feedback: 'ready' });
    }
  });

  it('resets a partial answer after a wrong-order move or either distractor', () => {
    const wrongMoves: readonly BjjMove[] = ['frame', 'technical-stand-up', 'bridge', 'hip-switch'];
    for (const move of wrongMoves) {
      let practice = chooseBjjMove({ phase: 'choosing', correctCount: 1, feedback: 'ready' }, move);
      expect(practice, move).toEqual({ phase: 'moving', move, elapsedMs: 0, correctCount: 0 });
      practice = advanceBjjPractice(practice, 1_500);
      expect(practice, move).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'retry' });
      expect(chooseBjjMove(practice, 'frame'), move).toEqual({ phase: 'moving', move: 'frame', elapsedMs: 0, correctCount: 1 });
    }
  });

  it('gives retry feedback even when the first answer is wrong', () => {
    const practice = chooseBjjMove({ phase: 'choosing', correctCount: 0, feedback: 'ready' }, 'hip-escape');
    expect(practice).toEqual({ phase: 'moving', move: 'hip-escape', elapsedMs: 0, correctCount: 0 });
    expect(advanceBjjPractice(practice, 1_500)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'retry' });
  });

  it('refuses answers throughout the demonstration without changing its position', () => {
    const practice: BjjPractice = { phase: 'demonstrating', elapsedMs: 5_399 };
    for (const move of ['frame', 'hip-escape', 'technical-stand-up', 'bridge', 'hip-switch'] as const) {
      expect(chooseBjjMove(practice, move)).toEqual({ phase: 'demonstrating', elapsedMs: 5_399 });
    }
    expect(advanceBjjPractice(practice, 1)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'ready' });
  });

  it('refuses rapid answers while a player movement is unfinished', () => {
    let practice: BjjPractice = { phase: 'moving', move: 'frame', elapsedMs: 700, correctCount: 1 };
    for (const move of ['hip-escape', 'technical-stand-up', 'bridge'] as const) {
      practice = chooseBjjMove(practice, move);
      expect(practice).toEqual({ phase: 'moving', move: 'frame', elapsedMs: 700, correctCount: 1 });
    }
    expect(advanceBjjPractice(practice, 800)).toEqual({ phase: 'choosing', correctCount: 1, feedback: 'ready' });
  });

  it('starts the same demonstration from zero after a partial attempt', () => {
    const attempt = advanceBjjPractice(chooseBjjMove({ phase: 'choosing', correctCount: 0, feedback: 'ready' }, 'frame'), 1_500);
    expect(attempt).toEqual({ phase: 'choosing', correctCount: 1, feedback: 'ready' });
    const replay = startBjjPractice();
    expect(replay).toEqual({ phase: 'demonstrating', elapsedMs: 0 });
    expect(BJJ_SEQUENCE).toEqual(['frame', 'hip-escape', 'technical-stand-up']);
    expect(advanceBjjPractice(replay, 5_400)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'ready' });
  });

  it('restarts from zero when replay interrupts an incorrect movement', () => {
    const attempt = chooseBjjMove({ phase: 'choosing', correctCount: 2, feedback: 'ready' }, 'bridge');
    expect(attempt).toEqual({ phase: 'moving', move: 'bridge', elapsedMs: 0, correctCount: 0 });
    const replay = startBjjPractice();
    expect(replay).toEqual({ phase: 'demonstrating', elapsedMs: 0 });
    expect(chooseBjjMove(replay, 'frame')).toEqual({ phase: 'demonstrating', elapsedMs: 0 });
    expect(advanceBjjPractice(replay, 5_400)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'ready' });
  });
});
});
