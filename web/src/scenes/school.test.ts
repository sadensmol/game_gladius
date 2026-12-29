import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { ControlledClock, englishDevice, SchoolGame, useSchool, approachSchool, startSchoolDrill, visitFixture, actionBounds, cafeGame, standAtSchoolObject } from '../test-support/school-harness';
import { clockPlace, clockStripHeight } from './clock-place';
import { SchoolGoalScene } from './school-goal';
import { SCHOOL_GOAL_SCENE_KEY, TRAINING_SCENE_KEY } from './scene-keys';
import { buttonLayout, TrainingScene } from './training';
import { type BjjSequence } from '../bjj-training';
import { onNotice, type Notice } from '../notices';
import { SCHOOL_PLACE, type SchoolTime } from '../school-day';
import { portalBox } from '../test-support/fake-game';
import { TEXTS } from '../texts';
import { comeInWithSettings } from '../test-support/scene-helpers';
import { GAME_CLOCK_KEY } from '../game-clock';
import { advanceItemUse, startItemUse } from '../inventory';
import { pushUpButtonPlace } from './club';
import { schoolRoomBoxes } from './school-environment';
import { roomScale } from './room-geometry';
import { BJJ_COACH } from '../assets';
import { openCombinedGame } from '../test-support/combined-game';
import { combatButtons } from '../test-support/combat-buttons';
import type * as Phaser from 'phaser';
import { LANGUAGES } from '../language';
import { startSchoolVisit } from './school';

const sceneRuntime = ({ scene: undefined as unknown, scenes: [] as object[] });
vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) { sceneRuntime.scene = this; sceneRuntime.scenes.push(this); } },
}));

describe('school-goal', () => {
const GOAL = 'School No. 98 · Arrive by 14:20';

function expectTopGoal(game: SchoolGame): void {
  const goal = game.shown().find(({ text }) => text === GOAL);
  assert(goal !== undefined, 'ordinary play must show the school arrival reminder');
  const { width, height } = game.scale;
  const clock = clockPlace(width, height);
  const top = goal.y - goal.originY * goal.displayHeight - 4;
  const bottom = goal.y + (1 - goal.originY) * goal.displayHeight + 4;
  expect(top, 'the school plate starts below the clock plate').toBeGreaterThanOrEqual(clock.y + 1.25 * clock.fontSize + 6);
  expect(bottom, 'both plates fit in the reserved top area').toBeLessThanOrEqual(clockStripHeight(width, height));
  expect(bottom, 'the school reminder stays at the top, not over room artwork').toBeLessThan(height / 5);
}

beforeEach(englishDevice);
afterEach(() => vi.unstubAllGlobals());

describe('school goal scene ownership', () => {
  it('renders the same noninteractive goal in every ordinary place through a real registered HUD', () => {
    for (const room of ['bedroom', 'corridor', 'varketili', 'firstTrain', 'avlabariStreet', 'school98'] as const) {
      const game = new SchoolGame({ room, kimonoOn: true });
      expect(game.scene.scene.get(SCHOOL_GOAL_SCENE_KEY)).toBeInstanceOf(SchoolGoalScene);
      expect(game.scene.scene.isActive(SCHOOL_GOAL_SCENE_KEY)).toBe(true);
      const goals = game.shown().filter(({ kind, text }) => kind === 'text' && text === GOAL);
      expect(goals, room).toHaveLength(1);
      expect(goals[0]?.interactive, room).toBe(false);
      expect(game.clock.writes, room).toEqual([]);
      expectTopGoal(game);
    }
  });

  it('retains one registration and replaces the owned display on repeated room journeys', () => {
    const wardrobe = new SchoolGame({ room: 'toilet' });
    wardrobe.use('wardrobe');
    wardrobe.use('schoolUniform');
    wardrobe.use('leftDoor');
    expect(wardrobe.data).toMatchObject({ outfit: 'schoolUniform', kimonoOn: false });
    const game = new SchoolGame({ room: 'avlabariStreet', from: 'avlabari', outfit: wardrobe.data.outfit, kimonoOn: false });
    const hud = game.scene.scene.get(SCHOOL_GOAL_SCENE_KEY);
    for (let visit = 0; visit < 3; visit += 1) {
      const previous = game.shown().find(({ text }) => text === GOAL);
      game.use('school');
      expect(game.data.room, 'real entry precedes old HUD shutdown').toBe('school98');
      expect(previous?.visible).toBe(false);
      expect(game.scene.scene.get(SCHOOL_GOAL_SCENE_KEY)).toBe(hud);
      expect(game.shown().filter(({ text }) => text === GOAL)).toHaveLength(1);
      game.use('leftDoor');
      expect(game.data.room, 'the return journey completed').toBe('avlabariStreet');
      expect(game.scene.scene.get(SCHOOL_GOAL_SCENE_KEY)).toBe(hud);
      expect(game.shown().filter(({ text }) => text === GOAL)).toHaveLength(1);
    }
    expect(game.clock.writes).toEqual([]);
  });

  it('follows lesson and settings visibility without changing the shared clock', () => {
    const clock = new ControlledClock();
    const game = new SchoolGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true }, clock);
    expect(game.texts()).toContain(GOAL);
    useSchool(game, 'teacher');
    game.run(20);
    expect(game.texts()).not.toContain(GOAL);
    game.tapPoint(buttonLayout(game.scale.width, game.scale.height).settings);
    game.run(100);
    expect(game.paused).toBe(true);
    expect(game.texts()).not.toContain(GOAL);
    game.resume();
    game.run(20);
    expect(game.texts()).not.toContain(GOAL);
    game.tap(/^Close$/i);
    game.run(20);
    expect(game.texts()).toContain(GOAL);
    expect(clock.snapshot).toEqual({ totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' });
    expect(clock.writes).toEqual([]);
  });

  it('resizes its own display and stops it when its room shuts down', () => {
    const game = new SchoolGame({ room: 'bedroom' });
    game.resize({ width: 820, height: 1180 });
    const portrait = game.shown().find(({ text }) => text === GOAL);
    expect(portrait?.x).toBe(410);
    expectTopGoal(game);
    game.resize({ width: 0, height: 0 });
    expect(game.texts()).not.toContain(GOAL);
    game.resize({ width: 1180, height: 820 });
    const landscape = game.shown().find(({ text }) => text === GOAL);
    expect(landscape?.x).toBe(590);
    expectTopGoal(game);
    game.scene.scene.stop(TRAINING_SCENE_KEY);
    expect(game.shown()).toEqual([]);
    expect(game.scene.scene.isActive(SCHOOL_GOAL_SCENE_KEY)).toBe(false);
    game.resize({ width: 820, height: 1180 });
    expect(game.shown()).toEqual([]);
    expect(game.clock.writes).toEqual([]);
  });
});
});

describe('school-flow', () => {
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
    const wardrobe = new SchoolGame({ room: 'toilet' });
    wardrobe.use('wardrobe');
    wardrobe.use('schoolUniform');
    wardrobe.use('leftDoor');
    expect(wardrobe.data).toMatchObject({ outfit: 'schoolUniform', kimonoOn: false });
    const game = new SchoolGame({ room: 'avlabariStreet', from: 'avlabari', outfit: wardrobe.data.outfit, kimonoOn: false, carried: 'mug' });
    const door = portalBox(game.data.room, 'school', game.shown())!;
    expect(door.width, 'the school has a usable door aperture').toBeGreaterThan(0);
    game.use('school');
    expect(game.data.room).toBe('school98');
    game.use('leftDoor');
    expect(game.data).toMatchObject({ room: 'avlabariStreet', outfit: 'schoolUniform', kimonoOn: false, carried: 'mug' });
  });

  it('refuses a distant visitor door tap with come closer instead of entering', () => {
    const wardrobe = new SchoolGame({ room: 'toilet' });
    wardrobe.use('wardrobe');
    wardrobe.use('schoolUniform');
    wardrobe.use('leftDoor');
    expect(wardrobe.data).toMatchObject({ outfit: 'schoolUniform', kimonoOn: false });
    const game = new SchoolGame({ room: 'avlabariStreet', from: 'avlabari', outfit: wardrobe.data.outfit, kimonoOn: false });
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
    const wardrobe = new SchoolGame({ room: 'toilet' });
    wardrobe.use('wardrobe');
    wardrobe.use('schoolUniform');
    wardrobe.use('leftDoor');
    expect(wardrobe.data).toMatchObject({ outfit: 'schoolUniform', kimonoOn: false });
    const game = new SchoolGame({ room: 'street', from: 'ground', outfit: wardrobe.data.outfit, kimonoOn: false }, undefined, { homeStop: 'avlabari' });
    game.use('school');
    expect(game.data.room).toBe('school98');
    expect(SCHOOL_PLACE).toEqual({ id: 'school98', type: 'school', access: 'public' });
    game.use('leftDoor');
    expect(game.data.room).toBe('street');
  });

  it('refuses a distant home-school tap and opens only once after repeated near taps', () => {
    const wardrobe = new SchoolGame({ room: 'toilet' });
    wardrobe.use('wardrobe');
    wardrobe.use('schoolUniform');
    wardrobe.use('leftDoor');
    expect(wardrobe.data).toMatchObject({ outfit: 'schoolUniform', kimonoOn: false });
    const game = new SchoolGame({ room: 'street', from: 'ground', outfit: wardrobe.data.outfit, kimonoOn: false }, undefined, { homeStop: 'avlabari' });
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
    const wardrobe = new SchoolGame({ room: 'toilet' });
    wardrobe.use('wardrobe');
    wardrobe.use('schoolUniform');
    wardrobe.use('leftDoor');
    expect(wardrobe.data).toMatchObject({ outfit: 'schoolUniform', kimonoOn: false });
    const game = new SchoolGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', outfit: wardrobe.data.outfit, kimonoOn: false });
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
});

describe('visit', () => {
const notices: Notice[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const MILK = { item: 'milk' } as const;
const APPLE = { item: 'apple' } as const;
const FULL = { slots: [PLATE, APPLE, MILK, { item: 'mug' }], selected: 1 } as const;

beforeEach(() => { notices.length = 0; });
const fixtures: ReturnType<typeof visitFixture>[] = [];
function open(options: Parameters<typeof visitFixture>[0] = {}, registry?: Map<string, unknown>, initialTime?: SchoolTime) {
  const fixture = visitFixture(options, registry, initialTime);
  fixtures.push(fixture);
  return fixture;
}
afterEach(() => { for (const fixture of fixtures.splice(0)) fixture.visit.destroy(); });

function question(fixture: ReturnType<typeof visitFixture>): void {
  fixture.visit.begin();
  expect(fixture.visit.active).toBe(true);
  expect(fixture.visit.state, 'a question must precede the movement demonstration').toEqual({ phase: 'idle' });
  expect(TEXTS.en.school.activities[0].question.trim().length).toBeGreaterThan(0);
  expect(fixture.words()).toContain(TEXTS.en.school.activities[0].question);
}

function finishFirst(fixture: ReturnType<typeof visitFixture>): void {
  question(fixture);
  fixture.click(TEXTS.en.bjj.moves.frame);
  fixture.click(TEXTS.en.school.continue);
  fixture.visit.passTime(5_400);
  for (const move of ['frame', 'hip-escape', 'technical-stand-up'] as const) {
    fixture.click(TEXTS.en.bjj.moves[move]);
    fixture.visit.passTime(1_500);
  }
}

describe('school visit contracts', () => {
  it('keeps first arrival through the new internal rooms', () => {
    const hall = open();
    const first = hall.registry.get('school-day');
    expect(first).toMatchObject({ phase: 'attending', arrival: 'onTime', completed: 0 });
    for (const area of ['classroomA', 'classroomB', 'cafe', 'hall'] as const) {
      const room = open({ area }, hall.registry);
      expect(room.visit.area).toBe(area);
      expect(room.registry.get('school-day')).toMatchObject({ phase: 'attending', arrival: 'onTime', completed: 0 });
      expect(room.visit.targets().length, 'each school room supplies its nearby interactions').toBeGreaterThan(0);
    }
  });

  it('does not replace an early first arrival with late internal entry', () => {
    const hall = open({}, undefined, { totalMs: 859_999, elapsedMs: 379_999, mode: 'shared' });
    hall.clock.snapshot = { totalMs: 1_110_001, elapsedMs: 630_001, mode: 'shared' };
    const cafe = open({ area: 'cafe' }, hall.registry);
    expect(cafe.visit.area).toBe('cafe');
    expect(cafe.registry.get('school-day')).toMatchObject({ phase: 'attending', arrival: 'onTime', completed: 0 });
    const late = open({ area: 'classroomB' }, new Map([[GAME_CLOCK_KEY, hall.clock]]));
    expect(late.visit.area).toBe('classroomB');
    expect(late.registry.get('school-day')).toMatchObject({ phase: 'attending', arrival: 'late', completed: 0 });
  });

  it('supplies separate nearby hall routes to both classrooms and the cafe', () => {
    const hall = open();
    const targets = hall.visit.targets();
    expect(targets.length).toBeGreaterThanOrEqual(3);
    expect(new Set(targets.map(({ id }) => id)).size).toBe(targets.length);
    for (const target of targets) {
      expect(target.box.width).toBeGreaterThan(0);
      expect(target.box.height).toBeGreaterThan(0);
    }
    const destinations = new Set<string>();
    for (let index = 0; index < targets.length; index += 1) {
      const candidate = open();
      const target = candidate.visit.targets()[index];
      expect(target).toBeDefined();
      target?.use();
      for (const [area] of candidate.areaChanges.mock.calls) destinations.add(String(area));
    }
    expect(destinations).toEqual(new Set(['classroomA', 'classroomB', 'cafe']));
  });

  it('refuses a stale nearby target after the player walks away', () => {
    let nearby = true;
    const hall = open({ near: () => nearby });
    const targets = hall.visit.targets();
    expect(targets.length).toBeGreaterThanOrEqual(3);
    nearby = false;
    for (const target of targets) target.use();
    expect(notices).toContain('comeCloser');
    expect(hall.areaChanges).not.toHaveBeenCalled();
    expect(hall.visit.targets()).toEqual([]);
  });

  it('starts a question in its released classroom without sound', () => {
    const room = open({ area: 'classroomA' });
    question(room);
    expect(room.visit.shown).toBe(true);
  });

  it('explains a wrong classroom and an early start without moving or changing time', () => {
    const wrong = open({ area: 'classroomB' });
    wrong.visit.begin();
    expect(wrong.visit.active).toBe(false);
    expect(TEXTS.en.school.wrongClassroom).toMatch(/[A-Za-z]/);
    expect(`${wrong.words()}\n${notices.map((notice) => TEXTS.en.notices[notice]).join('\n')}`).toContain(TEXTS.en.school.wrongClassroom);
    expect(wrong.areaChanges).not.toHaveBeenCalled();
    const early = open({ area: 'classroomA' });
    early.clock.snapshot = { totalMs: 859_999, elapsedMs: 379_999, mode: 'shared' };
    early.visit.begin();
    expect(notices).toContain('schoolWait');
    expect(early.visit.active).toBe(false);
    expect(early.clock.snapshot.totalMs).toBe(859_999);
    expect(early.areaChanges).not.toHaveBeenCalled();
  });

  it('restores free play immediately after early completion', () => {
    const room = open({ area: 'classroomA' });
    finishFirst(room);
    expect(room.registry.get('school-day')).toMatchObject({ completed: 1 });
    expect(room.visit.active).toBe(false);
    expect(room.visit.targets().length).toBeGreaterThan(0);
    expect(room.clock.snapshot.totalMs).toBe(860_000);
    const cafe = open({ area: 'cafe' }, room.registry);
    expect(cafe.visit.area).toBe('cafe');
    expect(cafe.registry.get('school-day')).toMatchObject({ completed: 1, arrival: 'onTime' });
  });

  it('keeps an unfinished question available through break and after the final timetable slot', () => {
    const room = open({ area: 'classroomA' });
    question(room);
    for (const totalMs of [900_000, 1_110_001]) {
      room.clock.snapshot = { totalMs, elapsedMs: totalMs - 480_000, mode: 'shared' };
      room.visit.passTime(100);
      expect(room.visit.active).toBe(true);
      expect(room.words()).toContain(TEXTS.en.school.activities[0].question);
      expect(room.registry.get('school-day')).toMatchObject({ completed: 0 });
    }
    room.click(TEXTS.en.bjj.moves.frame);
    room.click(TEXTS.en.school.continue);
    expect(room.visit.state).toEqual({ phase: 'demonstrating', elapsedMs: 0 });
  });

  it('serves each cafe food once as a source-less existing inventory portion', () => {
    for (const item of ['apple', 'milk'] as const) {
      const cafe = open({ area: 'cafe' });
      expect(cafe.visit.area).toBe('cafe');
      cafe.setInventory({ slots: [PLATE, undefined, undefined, undefined], selected: 0 });
      cafe.click(TEXTS.en.school.takeSnack);
      cafe.click(TEXTS.en.inventory.items[item]);
      expect(cafe.acquire).toHaveBeenCalledExactlyOnceWith({ item });
      expect(cafe.inventory()).toEqual({ slots: [PLATE, { item }, undefined, undefined], selected: 1 });
    }
  });

  it('explains full and busy cafe refusals without losing or replacing possessions', () => {
    for (const initial of [FULL, { ...FULL, using: { slot: 1, elapsedMs: 500 } }] as const) {
      const cafe = open({ area: 'cafe' });
      expect(cafe.visit.area).toBe('cafe');
      cafe.setInventory(FULL);
      cafe.click(TEXTS.en.school.takeSnack);
      cafe.setInventory(initial);
      cafe.click(TEXTS.en.inventory.items.apple);
      expect(notices).toContain('using' in initial ? 'inventoryBusy' : 'inventoryFull');
      expect(cafe.inventory()).toEqual(initial);
    }
  });

  it('allows seated food use and get-up without accelerating the calendar', () => {
    const cafe = open({ area: 'cafe' });
    expect(cafe.visit.area).toBe('cafe');
    cafe.setInventory({ slots: [APPLE, PLATE, undefined, undefined], selected: 0 });
    cafe.click(TEXTS.en.school.sit);
    expect(cafe.visit.seat).toBeDefined();
    expect(cafe.visit.active).toBe(false);
    cafe.setInventory(startItemUse(cafe.inventory()));
    cafe.setInventory(advanceItemUse(cafe.inventory(), 1_500));
    expect(cafe.inventory().slots).toEqual([undefined, PLATE, undefined, undefined]);
    cafe.click(TEXTS.en.school.getUp);
    expect(cafe.visit.seat).toBeUndefined();
    expect(cafe.clock.snapshot.totalMs).toBe(860_000);
    expect(cafe.clock.setPace).not.toHaveBeenCalled();
  });

  it('explains Get up before a seated cafe departure', () => {
    const cafe = open({ area: 'cafe' });
    expect(cafe.visit.area).toBe('cafe');
    cafe.click(TEXTS.en.school.sit);
    expect(cafe.visit.seat).toBeDefined();
    cafe.click(TEXTS.en.school.areas.hall);
    expect(notices).toContain('getUp');
    expect(cafe.areaChanges).not.toHaveBeenCalled();
    expect(cafe.visit.seat).toBeDefined();
  });

  it('retains question feedback across settings pause rotation and a source correction', () => {
    const room = open({ area: 'classroomA' });
    question(room);
    room.click(TEXTS.en.bjj.moves.bridge);
    const feedback = TEXTS.en.school.activities[0].feedback[1];
    expect(room.words()).toContain(feedback);
    room.visit.pause();
    room.clock.snapshot = { totalMs: 2_300_000, elapsedMs: 380_000, mode: 'shared' };
    Object.assign(room.scale, { width: 820, height: 1180 });
    room.visit.layOut();
    room.visit.passTime(10_000);
    room.visit.resume();
    expect(room.words()).toContain(feedback);
    expect(room.registry.get('school-day')).toMatchObject({ day: 1, completed: 0, arrival: 'onTime' });
    room.click(TEXTS.en.school.tryAgain);
    expect(room.words()).toContain(TEXTS.en.school.activities[0].question);
  });

  it('cancels unfinished work at natural midnight without granting stale credit', () => {
    const room = open({ area: 'classroomA' });
    question(room);
    room.click(TEXTS.en.bjj.moves.frame);
    room.click(TEXTS.en.school.continue);
    room.visit.passTime(5_400);
    for (const move of ['frame', 'hip-escape'] as const) {
      room.click(TEXTS.en.bjj.moves[move]);
      room.visit.passTime(1_500);
    }
    room.click(TEXTS.en.bjj.moves['technical-stand-up']);
    room.clock.snapshot = { totalMs: 1_439_999, elapsedMs: 959_999, mode: 'shared' };
    room.visit.passTime(0);
    room.clock.snapshot = { totalMs: 1_440_000, elapsedMs: 960_000, mode: 'shared' };
    room.visit.passTime(1_500);
    expect(room.registry.get('school-day')).toMatchObject({ day: 1, completed: 0, arrival: 'onTime' });
    expect(room.visit.active).toBe(false);
    room.visit.begin();
    expect(notices).toContain('schoolWait');
  });

  it('keeps question progress and cafe possessions local while two consumers share a calendar', () => {
    const room = open({ area: 'classroomA' });
    const other = open({ area: 'cafe' }, new Map([[GAME_CLOCK_KEY, room.clock]]));
    question(room);
    room.click(TEXTS.en.bjj.moves.frame);
    expect(other.visit.active).toBe(false);
    expect(other.inventory().slots).toEqual([undefined, undefined, undefined, undefined]);
    expect(other.registry.get('school-day')).toMatchObject({ completed: 0 });
    expect(room.clock.snapshot).toEqual({ totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' });
    for (const call of [room.clock.run, room.clock.setPace, room.clock.setPaused, room.clock.nap, room.clock.fallAsleep, room.clock.applySession]) {
      expect(call).not.toHaveBeenCalled();
    }
  });

  it('refuses a teacher start during unfinished food use without changing private items or shared time', () => {
    const room = open({ area: 'classroomA' });
    const other = open({ area: 'cafe' }, new Map([[GAME_CLOCK_KEY, room.clock]]));
    const eating = { slots: [APPLE, PLATE, undefined, undefined], selected: 0, using: { slot: 0, elapsedMs: 400 } } as const;
    room.setInventory(eating);
    room.visit.begin();
    expect(notices).toContain('inventoryBusy');
    expect(room.visit.active).toBe(false);
    expect(room.inventory()).toEqual(eating);
    expect(other.inventory().slots).toEqual([undefined, undefined, undefined, undefined]);
    expect(other.registry.get('school-day')).toMatchObject({ completed: 0 });
    expect(room.clock.snapshot).toEqual({ totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' });
    for (const call of [room.clock.run, room.clock.setPace, room.clock.setPaused, room.clock.nap, room.clock.fallAsleep, room.clock.applySession]) {
      expect(call).not.toHaveBeenCalled();
    }
  });
});
});

describe('cafe-food-clearance', () => {
const games: ReturnType<typeof cafeGame>[] = [];
afterEach(() => { for (const game of games.splice(0)) game.stop(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('cafe food and seat target clearance', () => {
  it.each([false, true])('keeps the actual food circle clear of the chair at 1024x768 seated=%s', seated => {
    const game = cafeGame(); games.push(game);
    standAtSchoolObject(game, 'counter');
    game.text('Take a snack'); game.text('Apple');
    game.until(() => game.words().includes('Eat'));
    game.resize({ width: 1024, height: 768 }); game.run(20);
    standAtSchoolObject(game, 'seat', 2);
    if (seated) game.text('Sit');
    const seat = actionBounds(game, seated ? 'Get up' : 'Sit');
    const place = pushUpButtonPlace(1024, 768);
    const food = game.shown().find(n => n.kind === 'circle' && n.interactive && n.x === place.x && n.y === place.y);
    expect(food, 'the actual alternate food control must be visible').toBeDefined();
    if (!food) return;
    const x = Math.max(seat.left, Math.min(food.x, seat.left + seat.width));
    const y = Math.max(seat.top, Math.min(food.y, seat.top + seat.height));
    expect.soft(Math.hypot(x - food.x, y - food.y) - food.displayWidth / 2,
      'the chair target must leave eight pixels before the actual food circle, not just its bounding-box corner').toBeGreaterThanOrEqual(8);
    const point = { x: food.x - food.displayWidth / 2 * 0.28, y: food.y - food.displayHeight / 2 * 0.83 };
    game.tap(point); game.run(20);
    expect(game.checkpoint(), 'a tap inside the visible food circle must start food use, not toggle the chair').toMatchObject({ using: { slot: 0 } });
  });
});
});

describe('cafe-interactions', () => {
const notices: Notice[] = [];
onNotice(notice => { if (notice !== undefined) notices.push(notice); });
const games: ReturnType<typeof cafeGame>[] = [];
beforeEach(() => { notices.length = 0; });
afterEach(() => { for (const game of games.splice(0)) game.stop(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('real cafe drawing and interaction boundaries', () => {
  it.each(['seat', 'sink'] as const)('dispatches the actual displayed %s hand center while retaining distance and hidden-scene guards', object => {
    const game = cafeGame(); games.push(game);
    game.text(object === 'seat' ? 'Sit' : 'Wash hands');
    expect(notices).toContain('comeCloser');
    expect(game.waterVisible()).toBe(false);
    expect(game.words()).not.toContain('Get up');
    standAtSchoolObject(game, object);
    const target = schoolRoomBoxes(320, 568)[object];
    const hand = game.hands().find(circle => Math.abs(circle.x - target.x - target.width / 2) < 0.1);
    expect(hand, 'the product must actually draw the nearby hand').toBeDefined();
    if (hand === undefined) return;
    game.button('gameSettings');
    expect(game.hands()).toEqual([]);
    game.tap(hand);
    game.text('Back');
    expect(game.waterVisible()).toBe(false);
    expect(game.words()).not.toContain('Get up');
    game.tap(hand);
    game.run(20);
    if (object === 'seat') expect(game.words(), `tap the drawn seat hand at ${hand.x},${hand.y}`).toContain('Get up');
    else expect(game.waterVisible(), `tap the drawn sink hand at ${hand.x},${hand.y}`).toBe(true);
  });

  it('keeps actual seat/sink targets at least eight pixels apart and dispatches the seat edge instead of the sink', () => {
    const game = cafeGame(); games.push(game);
    standAtSchoolObject(game, 'seat');
    const seat = actionBounds(game, 'Sit'), sink = actionBounds(game, 'Wash hands');
    for (const box of [seat, sink]) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    const gap = Math.max(sink.left - seat.left - seat.width, seat.left - sink.left - sink.width,
      sink.top - seat.top - seat.height, seat.top - sink.top - sink.height);
    expect.soft(gap, `real competing targets: ${JSON.stringify({ seat, sink })}`).toBeGreaterThanOrEqual(8);
    const seatEdge = { x: seat.left + seat.width - 8, y: seat.top + 10 };
    game.tap(seatEdge);
    game.run(20);
    expect(game.words(), `the reachable seat must receive its actual edge point ${JSON.stringify(seatEdge)}`).toContain('Get up');
  });

  it.each([
    { hidden: false, input: 'pointer' }, { hidden: false, input: 'Space' },
    { hidden: true, input: 'pointer' }, { hidden: true, input: 'Space' },
  ])('keeps occupied-seat Get up reachable after rotation hidden=$hidden with $input', ({ hidden, input }) => {
    const game = cafeGame(); games.push(game);
    standAtSchoolObject(game, 'seat');
    game.text('Sit');
    expect(game.words()).toContain('Get up');
    if (hidden) game.button('gameSettings');
    game.resize({ width: 568, height: 320 });
    if (hidden) { expect(game.hands()).toEqual([]); game.text('Back'); }
    game.run(20);
    const seat = schoolRoomBoxes(568, 320).seat;
    expect.soft(game.hands().some(hand => Math.abs(hand.x - seat.x - seat.width / 2) < 0.1), 'occupied-seat hand must follow the chair after rotation').toBe(true);
    if (input === 'pointer') game.text('Get up');
    else { game.key('Space'); game.key('Space', 'keyup'); }
    game.run(20);
    expect(game.words(), 'an occupied seat must allow Get up without requiring the old standing position to reach the reprojected chair').toContain('Sit');
  });
});
});

describe('review', () => {
it('keeps earned credit unchanged through a completed uncredited school revision', () => {
  const fixture = visitFixture({ area: 'classroomA' });
  try {
    for (const revision of [false, true]) {
      if (revision) fixture.click('Review'); else fixture.visit.begin();
      fixture.click('Frame');
      fixture.click('Continue');
      fixture.visit.passTime(5_400);
      for (const move of ['Frame', 'Hip escape', 'Technical stand-up']) {
        fixture.click(move);
        fixture.visit.passTime(1_500);
      }
      expect(fixture.registry.get('school-day')).toMatchObject({ completed: 1, arrival: 'onTime' });
      expect(fixture.visit.active).toBe(false);
    }
    fixture.visit.begin();
    expect(fixture.visit.active).toBe(false);
    expect(fixture.registry.get('school-day')).toMatchObject({ completed: 1 });
    expect(fixture.clock.snapshot).toEqual({ totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' });
  } finally { fixture.visit.destroy(); }
});
});

describe('school-food-hud', () => {
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const LANDSCAPE = { width: 480, height: 320 };

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('ordinary school food action and reminder clearance (TECH-150 B4)', () => {
  it.each(['before Practice', 'after Close'])('keeps the actual Eat target below the HUD %s', (checkpoint) => {
    const game = openCombinedGame({
      room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true,
      inventory: { slots: [APPLE, undefined, undefined, undefined], selected: 0 },
    });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    game.clock().run(380 * 3_000);
    game.run(20);
    if (checkpoint === 'after Close') {
      useSchool(game, 'teacher');
      game.until(() => game.words().includes('Close') && !game.words().includes('Eat'));
      game.text('Close');
      game.until(() => game.words().includes('Eat') && game.words().includes(TEXTS.en.school.teacher));
    }
    approachSchool(game, 'teacher');
    game.resize(LANDSCAPE);
    const nodes = game.shown();
    const eatLabel = nodes.find((node) => node.kind === 'text' && node.text === 'Eat');
    const practiceLabel = nodes.find((node) => node.kind === 'text' && node.text === TEXTS.en.school.teacher);
    const summary = nodes.find((node) => node.kind === 'text' && node.text.includes(TEXTS.en.school.nextAt) && node.text.includes('\n'));
    const goals = game.shown(SCHOOL_GOAL_SCENE_KEY).filter((node) => node.kind === 'text' && node.text === 'School No. 98 · Arrive by 14:20');
    expect(goals).toHaveLength(1);
    const goal = goals[0];
    assert(eatLabel !== undefined && practiceLabel !== undefined && summary !== undefined && goal !== undefined);
    const eat = nodes.find((node) => node.kind === 'rectangle' && node.interactive && node.x === eatLabel.x && node.y === eatLabel.y);
    const practice = nodes.find((node) => node.kind === 'rectangle' && node.interactive && node.x === practiceLabel.x && node.y === practiceLabel.y);
    assert(eat !== undefined && practice !== undefined);
    const top = eat.y - eat.originY * eat.displayHeight;
    expect(eat.displayHeight).toBeGreaterThanOrEqual(44);
    expect.soft(top, 'the complete Eat target stays below the reserved clock-and-school strip')
      .toBeGreaterThanOrEqual(clockStripHeight(LANDSCAPE.width, LANDSCAPE.height));
    expect.soft(top, 'the actual school reminder background and Eat target keep a gap')
      .toBeGreaterThanOrEqual(goal.y + (1 - goal.originY) * goal.displayHeight + 4 + 8);
    for (const obstacle of [summary, practice]) {
      expect(Math.abs(eat.x - obstacle.x) >= (eat.displayWidth + obstacle.displayWidth) / 2
        || Math.abs(eat.y - obstacle.y) >= (eat.displayHeight + obstacle.displayHeight) / 2,
      'Eat does not cover the actual summary or Practice target').toBe(true);
    }
    expect(game.checkpoint()).toEqual({ slots: [APPLE, null, null, null], selected: 0 });
  });
});
});

describe('school teacher figure', () => {
  const ADULT = { age: 45 } as const;
  const PLAYER_BODY = /^room-(girl|boy)(-moving-(front|side))?$/;
  const notices: Notice[] = [];
  onNotice((notice) => { if (notice !== undefined) notices.push(notice); });

  beforeEach(() => { englishDevice(); notices.length = 0; });
  afterEach(() => { vi.unstubAllGlobals(); });

  function classroom(area: 'classroomA' | 'classroomB', size: { readonly width: number; readonly height: number }): SchoolGame {
    const game = new SchoolGame({ room: 'school98', from: 'avlabariStreet', schoolArea: area, kimonoOn: true }, new ControlledClock(), ADULT);
    game.resize(size);
    game.run(100);
    return game;
  }

  function figures(game: SchoolGame) {
    const coach = game.shown().find(({ key }) => key === BJJ_COACH.key) ?? expect.fail('no teacher picture');
    const player = game.shown().find(({ kind, key }) => kind === 'image' && PLAYER_BODY.test(key)) ?? expect.fail('no player picture');
    return {
      coach: { top: coach.y - coach.originY * coach.displayHeight, height: coach.displayHeight },
      player: { top: player.y - player.originY * player.displayHeight, height: player.displayHeight },
    };
  }

  function expectAdultTeacher(area: 'classroomA' | 'classroomB', size: { readonly width: number; readonly height: number }): void {
    const { coach, player } = figures(classroom(area, size));
    expect(coach.height / player.height, 'teacher height against the adult player').toBeCloseTo(1, 1);
    expect(Math.abs(coach.height / player.height - 1), 'teacher height within 2 %').toBeLessThanOrEqual(0.02);
    expect(Math.abs(coach.top + coach.height - (player.top + player.height)), 'teacher feet on the player floor line').toBeLessThanOrEqual(0.05 * player.height);
  }

  function expectLessonFromTeacherLegs(size: { readonly width: number; readonly height: number }): void {
    const game = classroom('classroomA', size);
    approachSchool(game, 'teacher');
    const { player } = figures(game);
    const scale = roomScale(size.width, size.height);
    game.tapPoint({ x: (size.width - 800 * scale) / 2 + 580 * scale, y: player.top + 0.8 * player.height });
    game.run(600);
    expect(game.texts(), 'a tap on the drawn teacher opens its question').toContain(TEXTS.en.school.activities[0]?.question);
  }

  it('draws the classroom A teacher as tall as a 45-year-old player on the same floor line in a 1180 x 820 window', () => {
    expectAdultTeacher('classroomA', { width: 1180, height: 820 });
  });

  it('draws the classroom B teacher as tall as a 45-year-old player on the same floor line in a 390 x 844 window', () => {
    expectAdultTeacher('classroomB', { width: 390, height: 844 });
  });

  it('draws the classroom A teacher as tall as a 45-year-old player on the same floor line in a 820 x 1180 window', () => {
    expectAdultTeacher('classroomA', { width: 820, height: 1180 });
  });

  it('opens the first lesson with a tap on the legs of the drawn teacher in a 1180 x 820 window', () => {
    expectLessonFromTeacherLegs({ width: 1180, height: 820 });
  });

  it('opens the first lesson with a tap on the legs of the drawn teacher in a 820 x 1180 window', () => {
    expectLessonFromTeacherLegs({ width: 820, height: 1180 });
  });

  it('asks the player to come closer after a tap on the legs of the drawn teacher from across the classroom', () => {
    const { width, height } = { width: 1180, height: 820 };
    const game = classroom('classroomA', { width, height });
    const { player } = figures(game);
    const scale = roomScale(width, height);
    game.tapPoint({ x: (width - 800 * scale) / 2 + 580 * scale, y: player.top + 0.8 * player.height });
    game.run(600);
    expect(notices, 'a distant tap on the drawn teacher').toContain('comeCloser');
    expect(game.texts(), 'no question opens from afar').not.toContain(TEXTS.en.school.activities[0]?.question);
  });
});

describe('school hands beside the fight buttons', () => {
  const HAND_SIDE = 44;

  beforeEach(() => { englishDevice(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  // fails when the hand of a school target lies under the fixed attack or defense button (TECH-194 AC7)
  it.each([
    { area: 'classroomA', object: 'teacher', width: 390, height: 844 },
    { area: 'classroomB', object: 'teacher', width: 820, height: 1180 },
    { area: 'cafe', object: 'seat', width: 1180, height: 820 },
    { area: 'cafe', object: 'seat', width: 1024, height: 768 },
  ] as const)('keeps the $object hand in $area clear of attack and defense in a $width x $height window', ({ area, object, width, height }) => {
    const game = new SchoolGame({ room: 'school98', from: 'avlabariStreet', schoolArea: area, outfit: 'schoolUniform', kimonoOn: false }, new ControlledClock());
    game.resize({ width, height });
    game.run(100);
    approachSchool(game, object);
    game.run(100);
    const pair = combatButtons(width, height);
    expect(pair, 'attack and defense have a place').toHaveLength(2);
    expect(pair.filter((disc) => !game.shown().some(({ kind, visible, interactive, x, y }) =>
      kind === 'circle' && visible && interactive && Math.hypot(x - disc.x, y - disc.y) < 0.5)), 'attack and defense show').toEqual([]);
    const hands = game.shown().filter(({ kind, visible, interactive, depth, displayWidth, displayHeight }) =>
      kind === 'rectangle' && visible && interactive && depth === 2 && displayWidth === HAND_SIDE && displayHeight === HAND_SIDE);
    expect(hands.length, `the ${object} hand shows`).toBeGreaterThan(0);
    const covered = hands.flatMap((hand) => pair.filter((disc) => {
      const nearestX = Math.max(hand.x - HAND_SIDE / 2, Math.min(disc.x, hand.x + HAND_SIDE / 2));
      const nearestY = Math.max(hand.y - HAND_SIDE / 2, Math.min(disc.y, hand.y + HAND_SIDE / 2));
      return Math.hypot(disc.x - nearestX, disc.y - nearestY) < disc.radius;
    }).map((disc) => `hand at (${Math.round(hand.x)}, ${Math.round(hand.y)}) under the button at (${Math.round(disc.x)}, ${Math.round(disc.y)})`));
    expect(covered, 'school hands under the pair').toEqual([]);
  });
});

describe('school hall texts at every reference window', () => {
  const WINDOWS = [[390, 844], [844, 390], [750, 331], [820, 1180], [1180, 820]] as const;
  type Words = { text: string; fontSize: number; wrap: number; padX: number; padY: number; visible: boolean };

  // a text as Phaser lays it out: whole words per line within the wrap width, a longer word alone on its line, padding around
  function size(words: Words): { width: number; height: number } {
    const lines: string[] = [];
    for (const word of words.text.split(/\s+/).filter((part) => part !== '')) {
      const last = lines.at(-1);
      if (last !== undefined && (last.length + 1 + word.length) * 0.6 * words.fontSize <= words.wrap) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    const width = Math.max(0, ...lines.map((line) => line.length * 0.6 * words.fontSize));
    return { width: width + 2 * words.padX, height: lines.length * 1.2 * words.fontSize + 2 * words.padY };
  }

  function openHall(language: (typeof LANGUAGES)[number], width: number, height: number) {
    const texts: Words[] = [];
    const scale = { width, height };
    const registry = new Map<string, unknown>([[GAME_CLOCK_KEY, {
      worldTime: () => ({ totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' }), totalMs: () => 480_000,
      run: () => undefined, setPace: () => undefined, setPaused: () => undefined, nap: () => undefined, fallAsleep: () => undefined, applySession: () => undefined,
    }]]);
    const chained = (target: object, own: Record<string, unknown> = {}): object => {
      const self: object = new Proxy(Object.assign(target, own), {
        get: (object, key) => key in object || key === 'then' ? Reflect.get(object, key) : () => self,
      });
      return self;
    };
    const text = (_x: number, _y: number, words: string, style?: { fontSize?: string | number; padding?: { x?: number; y?: number } }): object => {
      const shown: Words = { text: String(words), fontSize: Number.parseFloat(String(style?.fontSize ?? 16)), wrap: Infinity,
        padX: style?.padding?.x ?? 0, padY: style?.padding?.y ?? 0, visible: true };
      texts.push(shown);
      const self: object = chained({}, {
        setText: (value: string | number) => { shown.text = String(value); return self; },
        setFontSize: (value: string | number) => { shown.fontSize = Number.parseFloat(String(value)); return self; },
        setWordWrapWidth: (value: number) => { shown.wrap = value; return self; },
        setVisible: (value: boolean) => { shown.visible = value; return self; },
        destroy: () => { shown.visible = false; return self; },
      });
      for (const [key, pick] of [['width', 'width'], ['displayWidth', 'width'], ['height', 'height'], ['displayHeight', 'height']] as const) {
        Object.defineProperty(self, key, { get: () => size(shown)[pick] });
      }
      return self;
    };
    const shape = (): object => chained({ displayWidth: 1, displayHeight: 1, width: 1, height: 1, visible: true });
    const scene = { scale, registry, add: { text, rectangle: shape, image: shape, graphics: shape, circle: shape } } as unknown as Phaser.Scene;
    const visit = startSchoolVisit(scene, {
      language, player: () => ({ gender: 'girl', name: 'Test pupil', age: 30, belt: 'white', floor: 3, kimono: 'black', pet: 'none', homeStop: 'varketili' }),
      onStart: () => undefined, near: () => true, acquire: () => true, itemBusy: () => false, onAreaChange: () => undefined,
    });
    visit.layOut();
    return { visit, shown: () => texts.filter((words) => words.visible && words.text.trim() !== '') };
  }

  it('keeps the timetable and every hall door label at 12 px or more at every reference window in every language', () => {
    for (const [width, height] of WINDOWS) {
      for (const language of LANGUAGES) {
        const hall = openHall(language, width, height);
        const shown = hall.shown();
        const school = TEXTS[language].school;
        expect(shown.filter(({ text }) => text.startsWith(school.timetable)), `timetable in ${language} at ${width}x${height}`).toHaveLength(1);
        for (const area of ['classroomA', 'classroomB', 'cafe'] as const) {
          expect(shown.filter(({ text }) => text === school.areas[area]), `${area} label in ${language} at ${width}x${height}`).toHaveLength(1);
        }
        for (const words of shown) {
          expect(words.fontSize, `"${words.text}" in ${language} at ${width}x${height}`).toBeGreaterThanOrEqual(12);
        }
        hall.visit.destroy();
      }
    }
  });
});
