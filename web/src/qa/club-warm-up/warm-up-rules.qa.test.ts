import { describe, expect, it, vi } from 'vitest';

import { TRAINER_HELLO, TRAINER_START } from '../../assets';
import { ADULT_AGE, type Character } from '../../character';
import { rollPlace } from '../../scenes/person-roll';
import { TEXTS } from '../../texts';
import { CLASSMATES, type WarmUpPerson, type WarmUpStage, warmUpAt } from '../../warm-up';
import { EVERYBODY, inWindow, PERSON_FRAME, roundsOf, START_TRAINING, turnBetween } from './warm-up-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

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
