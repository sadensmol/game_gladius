import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BjjSequence } from '../../bjj-training';
import { onNotice } from '../../notices';
import { SCHOOL_PLACE } from '../../school-day';
import { schoolDoorBox } from '../../scenes/school';
import { buttonLayout, handPlace } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { ControlledClock, englishDevice, SchoolGame } from './runtime';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Scene: class {},
}));

const SEQUENCES: readonly BjjSequence[] = [
  ['frame', 'hip-escape', 'technical-stand-up'],
  ['bridge', 'hip-escape', 'technical-stand-up'],
  ['frame', 'bridge', 'hip-switch'],
  ['hip-switch', 'frame', 'hip-escape'],
  ['bridge', 'hip-switch', 'technical-stand-up'],
];
const refusals: string[] = [];
onNotice((notice) => { if (notice !== undefined) refusals.push(TEXTS.en.notices[notice]); });

function inSchool(clock = new ControlledClock()): SchoolGame {
  return new SchoolGame({ room: 'school98', from: 'avlabariStreet', kimonoOn: true }, clock);
}

function count(game: SchoolGame, completed: number): boolean {
  return [...game.registry.values()].some((state: unknown) => state !== null && typeof state === 'object'
    && 'phase' in state && (state.phase === 'attending' || state.phase === 'complete')
    && 'completed' in state && state.completed === completed);
}

function finish(game: SchoolGame, sequence: BjjSequence, completed: number): void {
  for (const [index, move] of sequence.entries()) {
    game.until(() => game.canTap(/^Frame$/i));
    game.tap(new RegExp(`^${TEXTS.en.bjj.moves[move]}$`, 'i'));
    expect(count(game, completed), 'answer taps cannot credit a lesson before animation completion').toBe(true);
    if (index < 2) game.until(() => game.canTap(/^Frame$/i));
  }
  game.until(() => count(game, completed + 1));
}

beforeEach(() => { englishDevice(); refusals.length = 0; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('school gameplay integration', () => {
  it('enters from the visitor street and exits to the same street', () => {
    const game = new SchoolGame({ room: 'avlabariStreet', from: 'avlabari', kimonoOn: true, carried: 'mug' });
    const door = schoolDoorBox(game.scale.width, game.scale.height);
    expect(door.width, 'the school has a usable door aperture').toBeGreaterThan(0);
    game.use('school');
    expect(game.data.room).toBe('school98');
    game.use('leftDoor');
    expect(game.data).toMatchObject({ room: 'avlabariStreet', kimonoOn: true, carried: 'mug' });
  });

  it('refuses a distant visitor door tap with come closer instead of entering', () => {
    const game = new SchoolGame({ room: 'avlabariStreet', from: 'avlabari', kimonoOn: true });
    const door = schoolDoorBox(game.scale.width, game.scale.height);
    const x = door.x + door.width / 2;
    const button = buttonLayout(game.scale.width, game.scale.height)[x < game.scale.width / 2 ? 'right' : 'left'];
    game.tapPoint(button);
    game.tapPoint({ x, y: door.y + door.height * 0.8 });
    expect(refusals).toContain(TEXTS.en.notices.comeCloser);
    expect(game.opened).toEqual([]);
  });

  it('uses the same public school from an Avlabari home and returns home', () => {
    const game = new SchoolGame({ room: 'street', from: 'ground', kimonoOn: true }, undefined, { homeStop: 'avlabari' });
    game.use('school');
    expect(game.data.room).toBe('school98');
    expect(SCHOOL_PLACE).toEqual({ id: 'school98', type: 'school', access: 'public' });
    game.use('leftDoor');
    expect(game.data.room).toBe('street');
  });

  it('refuses a distant home-school tap and opens only once after repeated near taps', () => {
    const game = new SchoolGame({ room: 'street', from: 'ground', kimonoOn: true }, undefined, { homeStop: 'avlabari' });
    const door = schoolDoorBox(game.scale.width, game.scale.height);
    game.tapPoint({ x: door.x + door.width / 2, y: door.y + door.height * 0.8 });
    expect(refusals).toContain(TEXTS.en.notices.comeCloser);
    game.walkTo('school');
    for (let tap = 0; tap < 4; tap += 1) game.tapPoint(handPlace('school', game.scale.width, game.scale.height));
    game.run(1_000);
    expect(game.opened).toEqual(['school98']);
  });

  it('shows the arrival goal during ordinary home gameplay', () => {
    const game = new SchoolGame({ room: 'bedroom' });
    expect(game.texts()).toMatch(/School.*98/i);
    expect(game.texts()).toContain('14:20');
  });

  it('keeps the goal available during audio-free metro travel', () => {
    const game = new SchoolGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true });
    expect(game.texts()).toMatch(/School.*98/i);
    expect(game.texts()).toContain('14:20');
  });

  it('plays five real sequential lessons without audio and offers no sixth', () => {
    const game = inSchool();
    game.tap(/^Practice$/i);
    for (const [index, sequence] of SEQUENCES.entries()) {
      finish(game, sequence, index);
      if (index < 4) game.tap(/next/i);
    }
    expect(game.texts()).toMatch(/all five|five lessons complete/i);
    expect(game.canTap(/next/i)).toBe(false);
    expect(game.canTap(/^Practice$/i)).toBe(false);
  });

  it('refuses early practice with a 14:20 notice then opens at the boundary', () => {
    const clock = new ControlledClock();
    clock.snapshot = { totalMs: 859_999, elapsedMs: 379_999, mode: 'shared' };
    const game = inSchool(clock);
    game.tap(/^Practice$/i);
    expect(refusals.join('\n')).toContain('14:20');
    expect(count(game, 0)).toBe(true);
    clock.snapshot = { totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' };
    game.run(20);
    game.tap(/^Practice$/i);
    game.until(() => game.canTap(/^Frame$/i));
  });

  it('rejects wrong answers and rapid taps then credits only the final animation', () => {
    const game = inSchool();
    game.tap(/^Practice$/i);
    game.until(() => game.canTap(/^Frame$/i));
    game.tap(/^Bridge$/i);
    game.until(() => game.texts().includes(TEXTS.en.bjj.retry) && game.canTap(/^Frame$/i));
    expect(count(game, 0)).toBe(true);
    game.tap(/^Frame$/i);
    for (let tap = 0; tap < 8; tap += 1) game.tap(/^Frame$/i);
    game.until(() => game.canTap(/^Frame$/i) && /1\s*\/\s*3/.test(game.texts()));
    game.tap(/^Hip escape$/i);
    game.until(() => game.canTap(/^Frame$/i) && /2\s*\/\s*3/.test(game.texts()));
    game.tap(/^Technical stand-up$/i);
    expect(count(game, 0)).toBe(true);
    game.until(() => count(game, 1));
    game.run(5_000);
    expect(count(game, 1)).toBe(true);
    expect(game.canTap(/watch again/i)).toBe(false);
  });

  it('preserves daily credit and first arrival when leaving and returning', () => {
    const game = inSchool();
    game.tap(/^Practice$/i);
    finish(game, ['frame', 'hip-escape', 'technical-stand-up'], 0);
    game.use('leftDoor');
    expect(game.data.room).toBe('avlabariStreet');
    game.clock.snapshot = { totalMs: 900_000, elapsedMs: 420_000, mode: 'shared' };
    game.use('school');
    expect(count(game, 1)).toBe(true);
    expect(game.texts()).toMatch(/on time/i);
  });

  it('cancels unfinished credit at natural midnight and requires the new afternoon opening', () => {
    const clock = new ControlledClock();
    clock.snapshot = { totalMs: 1_439_999, elapsedMs: 959_999, mode: 'shared' };
    const game = inSchool(clock);
    game.tap(/^Practice$/i);
    game.until(() => game.canTap(/^Frame$/i));
    game.tap(/^Frame$/i);
    clock.snapshot = { totalMs: 1_440_000, elapsedMs: 960_000, mode: 'shared' };
    game.run(8_000);
    expect(count(game, 0)).toBe(true);
    game.tap(/^Practice$/i);
    expect(refusals.join('\n')).toContain('14:20');
  });

  it('pauses accepted answers for settings and resumes with completed lessons intact', () => {
    const game = inSchool();
    game.tap(/^Practice$/i);
    finish(game, ['frame', 'hip-escape', 'technical-stand-up'], 0);
    game.tap(/next/i);
    game.until(() => game.canTap(/^Frame$/i));
    game.tap(/^Bridge$/i);
    game.until(() => game.canTap(/^Frame$/i) && /1\s*\/\s*3/.test(game.texts()));
    game.tapPoint(buttonLayout(game.scale.width, game.scale.height).settings);
    expect(game.paused).toBe(true);
    game.run(10_000);
    game.resume({ age: 8, kimono: 'blue' });
    expect(game.texts()).toMatch(/1\s*\/\s*3/);
    expect(count(game, 1)).toBe(true);
    game.tap(/^Hip escape$/i);
    game.until(() => game.canTap(/^Frame$/i) && /2\s*\/\s*3/.test(game.texts()));
  });

  it('does not complete an in-flight answer while settings pauses the school', () => {
    const game = inSchool();
    game.tap(/^Practice$/i);
    game.until(() => game.canTap(/^Frame$/i));
    game.tap(/^Frame$/i);
    game.tapPoint(buttonLayout(game.scale.width, game.scale.height).settings);
    expect(game.paused).toBe(true);
    game.run(10_000);
    game.resume();
    expect(game.canTap(/^Frame$/i)).toBe(false);
    expect(count(game, 0)).toBe(true);
    game.until(() => game.canTap(/^Frame$/i) && /1\s*\/\s*3/.test(game.texts()));
  });

  it('uses authoritative arrival and eligibility instead of a stale local clock', () => {
    const clock = new ControlledClock();
    clock.legacy = 859_000;
    clock.snapshot = { totalMs: 861_000, elapsedMs: 379_000, mode: 'shared' };
    const game = inSchool(clock);
    expect(game.texts()).toMatch(/late/i);
    game.tap(/^Practice$/i);
    game.until(() => game.canTap(/^Frame$/i));
  });

  it('suspends answers on a backwards authoritative correction and resumes without losing them', () => {
    const game = inSchool();
    game.tap(/^Practice$/i);
    game.until(() => game.canTap(/^Frame$/i));
    game.tap(/^Frame$/i);
    game.until(() => game.canTap(/^Frame$/i) && /1\s*\/\s*3/.test(game.texts()));
    game.clock.snapshot = { totalMs: 859_000, elapsedMs: 380_000, mode: 'shared' };
    game.run(10_000);
    expect(game.canTap(/^Frame$/i)).toBe(false);
    expect(game.texts()).toMatch(/1\s*\/\s*3/);
    game.clock.snapshot = { totalMs: 860_000, elapsedMs: 381_000, mode: 'shared' };
    game.run(20);
    game.until(() => game.canTap(/^Frame$/i) && /1\s*\/\s*3/.test(game.texts()));
    expect(count(game, 0)).toBe(true);
  });

  it('keeps two school consumers read-only while completing replaying and pausing', () => {
    const clock = new ControlledClock();
    const other = inSchool(clock);
    const game = inSchool(clock);
    game.tap(/^Practice$/i);
    game.tap(/watch again/i);
    finish(game, ['frame', 'hip-escape', 'technical-stand-up'], 0);
    game.tap(/next/i);
    game.tapPoint(buttonLayout(game.scale.width, game.scale.height).settings);
    game.run(10_000);
    game.resume();
    game.tap(/^Close$/i);
    other.run(100);
    expect(count(other, 0)).toBe(true);
    expect(clock.snapshot).toEqual({ totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' });
    expect(clock.legacy).toBe(860_000);
    expect(clock.writes).toEqual([]);
  });

  it('keeps an early waiting school read-only for another consumer', () => {
    const clock = new ControlledClock();
    clock.snapshot = { totalMs: 859_000, elapsedMs: 379_000, mode: 'shared' };
    const other = inSchool(clock);
    const game = inSchool(clock);
    game.tap(/^Practice$/i);
    expect(refusals.join('\n')).toContain('14:20');
    game.run(10_000);
    other.run(100);
    expect(count(other, 0)).toBe(true);
    expect(clock.snapshot).toEqual({ totalMs: 859_000, elapsedMs: 379_000, mode: 'shared' });
    expect(clock.writes).toEqual([]);
  });

  it('keeps apartment and home-street locations private beside the public school boundary', () => {
    expect(SCHOOL_PLACE).toEqual({ id: 'school98', type: 'school', access: 'public' });
    const here = vi.fn();
    const meeting = { here, others: () => [], away: vi.fn(), giveFive: vi.fn(), takeFives: () => [] };
    for (const room of ['bedroom', 'hall', 'kitchen', 'toilet', 'corridor', 'lift', 'street'] as const) {
      const game = new SchoolGame({ room, from: 'corridor', kimonoOn: true }, undefined, { homeStop: 'avlabari' }, meeting);
      game.run(100);
    }
    expect(here.mock.calls).toEqual([]);
  });
});
