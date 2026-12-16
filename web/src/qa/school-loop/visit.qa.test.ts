import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { GAME_CLOCK_KEY } from '../../game-clock';
import { advanceItemUse, startItemUse } from '../../inventory';
import { onNotice, type Notice } from '../../notices';
import type { SchoolTime } from '../../school-day';
import { TEXTS } from '../../texts';
import { visitFixture } from './visit-fixture';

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
