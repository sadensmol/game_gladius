import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BjjSequence } from '../../bjj-training';
import { onNotice } from '../../notices';
import { SCHOOL_PLACE } from '../../school-day';
import { portalBox } from '../club-entrance/fake-game';
import { buttonLayout, TrainingScene } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { comeInWithSettings } from '../club-warm-up/warm-up-game';
import { ControlledClock, englishDevice, SchoolGame } from './runtime';
import { approachSchool, startSchoolDrill, useSchool } from '../school-loop/regression-controls';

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
  return new SchoolGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true }, clock);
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
    const door = portalBox(game.data.room, 'school', game.shown())!;
    expect(door.width, 'the school has a usable door aperture').toBeGreaterThan(0);
    game.use('school');
    expect(game.data.room).toBe('school98');
    game.use('leftDoor');
    expect(game.data).toMatchObject({ room: 'avlabariStreet', kimonoOn: true, carried: 'mug' });
  });

  it('refuses a distant visitor door tap with come closer instead of entering', () => {
    const game = new SchoolGame({ room: 'avlabariStreet', from: 'avlabari', kimonoOn: true });
    game.retreat('school');
    const door = portalBox(game.data.room, 'school', game.shown())!;
    const x = door.left + door.width / 2;
    const button = buttonLayout(game.scale.width, game.scale.height)[x < game.scale.width / 2 ? 'right' : 'left'];
    game.tapPoint(button);
    game.tapPoint({ x, y: door.top + door.height * 0.8 });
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
    game.retreat('school');
    const door = portalBox(game.data.room, 'school', game.shown(), 'avlabari')!;
    game.tapPoint({ x: door.left + door.width / 2, y: door.top + door.height * 0.8 });
    expect(refusals).toContain(TEXTS.en.notices.comeCloser);
    game.walkTo('school');
    for (let tap = 0; tap < 4; tap += 1) game.tapPoint(game.handAt('school'));
    game.run(1_000);
    expect(game.opened).toEqual(['school98']);
    expect(game.data.room).toBe('school98');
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
    startSchoolDrill(game);
    for (const [index, sequence] of SEQUENCES.entries()) {
      finish(game, sequence, index);
      if (index < 4) {
        useSchool(game, 'hall');
        game.clock.snapshot = { totalMs: 910_000 + index * 50_000, elapsedMs: 430_000 + index * 50_000, mode: 'shared' };
        useSchool(game, index % 2 === 0 ? 'classroomB' : 'classroomA');
        startSchoolDrill(game, index + 1);
      }
    }
    expect(game.texts()).toMatch(/all five|five lessons complete/i);
    expect(game.canTap(/next/i)).toBe(false);
    expect(game.canTap(/^Practice$/i)).toBe(false);
    approachSchool(game, 'teacher');
    game.tap(new RegExp(`^${TEXTS.en.school.teacher}$`));
    game.run(2_000);
    expect(count(game, 5), 'post-five teacher activation cannot grant a sixth credit').toBe(true);
    expect(game.texts(), 'post-five teacher activation cannot open another question').not.toMatch(new RegExp(TEXTS.en.school.activities.map(activity => activity.question.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')));
    expect(game.canTap(/^Close$/i), 'the completed teacher must not engage another question or drill').toBe(false);
    for (const words of Object.values(TEXTS.en.bjj.moves)) {
      expect(game.canTap(new RegExp(`^${words}$`)), 'the completed teacher must not enable movement answers').toBe(false);
    }
  });

  it('refuses early practice with a 14:20 notice then opens at the boundary', () => {
    const clock = new ControlledClock();
    clock.snapshot = { totalMs: 859_999, elapsedMs: 379_999, mode: 'shared' };
    const game = inSchool(clock);
    useSchool(game, 'teacher');
    expect(refusals.join('\n')).toContain('14:20');
    expect(count(game, 0)).toBe(true);
    clock.snapshot = { totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' };
    game.run(20);
    startSchoolDrill(game);
    game.until(() => game.canTap(/^Frame$/i));
  });

  it('rejects wrong answers and rapid taps then credits only the final animation', () => {
    const game = inSchool();
    startSchoolDrill(game);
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
    startSchoolDrill(game);
    finish(game, ['frame', 'hip-escape', 'technical-stand-up'], 0);
    useSchool(game, 'hall');
    game.use('leftDoor');
    expect(game.data.room).toBe('avlabariStreet');
    game.clock.snapshot = { totalMs: 900_000, elapsedMs: 420_000, mode: 'shared' };
    game.use('school');
    expect(game.data.room).toBe('school98');
    expect(count(game, 1)).toBe(true);
    expect(game.texts()).toMatch(/on time/i);
  });

  it('cancels unfinished credit at natural midnight and requires the new afternoon opening', () => {
    const clock = new ControlledClock();
    clock.snapshot = { totalMs: 1_439_999, elapsedMs: 959_999, mode: 'shared' };
    const game = inSchool(clock);
    startSchoolDrill(game);
    game.until(() => game.canTap(/^Frame$/i));
    game.tap(/^Frame$/i);
    clock.snapshot = { totalMs: 1_440_000, elapsedMs: 960_000, mode: 'shared' };
    game.run(8_000);
    expect(count(game, 0)).toBe(true);
    useSchool(game, 'teacher');
    expect(refusals.join('\n')).toContain('14:20');
  });

  it('pauses accepted answers for settings and resumes with completed lessons intact', () => {
    const game = inSchool();
    startSchoolDrill(game);
    finish(game, ['frame', 'hip-escape', 'technical-stand-up'], 0);
    useSchool(game, 'hall');
    game.clock.snapshot = { totalMs: 910_000, elapsedMs: 430_000, mode: 'shared' };
    useSchool(game, 'classroomB');
    startSchoolDrill(game, 1);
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

    // Exercise both real settings screens too, retaining completed school credit and the visitor exit.
    let registry: TrainingScene['registry'] | undefined;
    const create = TrainingScene.prototype.create;
    const observe = vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, data) {
      registry = this.registry;
      create.call(this, data);
    });
    let real: ReturnType<typeof comeInWithSettings>;
    try {
      real = comeInWithSettings('en', {
        roomData: { room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', carried: 'mug' },
        player: { homeStop: 'avlabari' }, allowTravel: true,
      });
    } finally { observe.mockRestore(); }
    real.clock.run(320 * 3_000);
    real.run(40);
    const ready = (words: string): boolean => {
      const label = real.shown().find((node) => node.kind === 'text' && node.text === words);
      return label !== undefined && real.shown().some((node) => node.kind === 'rectangle' && node.interactive
        && Math.abs(label.x - node.x) <= node.displayWidth / 2 && Math.abs(label.y - node.y) <= node.displayHeight / 2);
    };
    const untilReal = (reached: () => boolean): void => {
      for (let ms = 0; ms < 15_000 && !reached(); ms += 40) real.run(40);
      expect(reached(), real.texts().join(' | ')).toBe(true);
    };
    startSchoolDrill(real);
    for (const words of ['Frame', 'Hip escape', 'Technical stand-up']) {
      untilReal(() => ready('Frame'));
      real.words(words);
    }
    untilReal(() => /1\s*\/\s*5/.test(real.texts().join('\n')) && ready(TEXTS.en.school.teacher));
    expect(real.texts().join('\n')).toMatch(/1\s*\/\s*5/);
    useSchool(real, 'hall');
    real.clock.run(50 * 3_000);
    useSchool(real, 'classroomB');
    startSchoolDrill(real, 1);
    untilReal(() => ready('Frame'));
    real.words('Bridge');
    untilReal(() => ready('Frame') && /1\s*\/\s*3/.test(real.texts().join('\n')));
    const roomTransitions = real.transitions.length;
    for (const entry of ['gameSettings', 'settings'] as const) {
      const time = real.clock.totalMs();
      real.button(entry);
      real.run(10_000);
      expect(real.clock.totalMs()).toBe(time);
      if (entry === 'settings') {
        real.words(TEXTS.en.stations.avlabari, 'pointerup');
        real.words(TEXTS.en.stations.samgori, 'pointerup');
      }
      real.words(entry === 'settings' ? 'Done' : 'Back');
      expect(real.room()).toBe('school98');
      expect(real.texts().join('\n')).toMatch(/Lesson 2\s*\/\s*5/);
      expect(registry?.get('school-day')).toMatchObject({ completed: 1 });
      expect(real.texts().join('\n')).toMatch(/1\s*\/\s*3/);
      expect(ready('Hip escape')).toBe(true);
    }
    expect(real.transitions.slice(roomTransitions).filter((event) => event.startsWith('restart:'))).toEqual([]);
    real.words('Close');
    real.run(40);
    expect(real.texts().join('\n')).toMatch(/1\s*\/\s*5/);
    useSchool(real, 'hall');
    real.useHand('leftDoor');
    for (let ms = 0; ms < 1_000 && real.room() === 'school98'; ms += 40) real.run(40);
    expect(real.room(), 'the completed door animation uses the original visitor exit despite home-stop edits').toBe('avlabariStreet');
  });

  it('does not complete an in-flight answer while settings pauses the school', () => {
    const game = inSchool();
    startSchoolDrill(game);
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
    startSchoolDrill(game);
    game.until(() => game.canTap(/^Frame$/i));
  });

  it('suspends answers on a backwards authoritative correction and resumes without losing them', () => {
    const game = inSchool();
    startSchoolDrill(game);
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
    startSchoolDrill(game);
    game.tap(/watch again/i);
    finish(game, ['frame', 'hip-escape', 'technical-stand-up'], 0);
    useSchool(game, 'hall');
    clock.snapshot = { totalMs: 910_000, elapsedMs: 430_000, mode: 'shared' };
    useSchool(game, 'classroomB');
    startSchoolDrill(game, 1);
    game.tapPoint(buttonLayout(game.scale.width, game.scale.height).settings);
    game.run(10_000);
    game.resume();
    game.tap(/^Close$/i);
    other.run(100);
    expect(count(other, 0)).toBe(true);
    expect(clock.snapshot).toEqual({ totalMs: 910_000, elapsedMs: 430_000, mode: 'shared' });
    expect(clock.legacy).toBe(860_000);
    expect(clock.writes).toEqual([]);
  });

  it('keeps an early waiting school read-only for another consumer', () => {
    const clock = new ControlledClock();
    clock.snapshot = { totalMs: 859_000, elapsedMs: 379_000, mode: 'shared' };
    const other = inSchool(clock);
    const game = inSchool(clock);
    useSchool(game, 'teacher');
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
    for (const room of ['bedroom', 'hall', 'kitchen', 'toilet'] as const) {
      const game = new SchoolGame({ room, from: 'corridor', kimonoOn: true }, undefined, { homeStop: 'avlabari' }, meeting);
      game.run(100);
    }
    expect(here.mock.calls).toEqual([]);
    for (const [room, place] of [
      ['corridor', 'corridor-avlabari-3'], ['lift', 'lift-avlabari'], ['street', 'avlabariStreet'],
    ] as const) {
      here.mockClear();
      const game = new SchoolGame({ room, from: 'corridor', kimonoOn: true }, undefined, { homeStop: 'avlabari' }, meeting);
      game.run(100);
      expect(here.mock.calls.at(-1)?.[0], `${room}: the public place beside the private apartment`).toBe(place);
    }
  });
});
