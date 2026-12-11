import { describe, expect, it } from 'vitest';

import { KNOCK, TRAINER_HELLO, TRAINER_LATE, TRAINER_WELCOME } from '../../assets';
import { clubDoorState } from '../../club';
import type { ClockTime, Weekday } from '../../game-clock';
import { TEXTS } from '../../texts';
import { clockAt } from './clock-at';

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
