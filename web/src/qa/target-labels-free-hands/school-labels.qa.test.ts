import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { onNotice, type Notice } from '../../notices';
import { TEXTS } from '../../texts';
import {
  boxGap,
  captionTarget,
  independentTargetRect,
  type Rect,
  renderedHallDoors,
  renderedReturnDoor,
  renderedTeacher,
  startGame,
  walkToX,
} from './test-helpers';

vi.mock('phaser', () => ({
  Scene: class {},
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const notices: Notice[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });

beforeEach(() => { notices.length = 0; });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function expectUpperEdgeCaption(
  caption: Rect,
  target: Rect,
  allTargets: readonly Rect[],
  size: { readonly width: number; readonly height: number },
  label: string,
): void {
  expect(caption.height, `${label} at ${size.width}x${size.height}: minimum tap height`).toBeGreaterThanOrEqual(44);
  expect(caption.left, `${label} at ${size.width}x${size.height}: 8px left inset`).toBeGreaterThanOrEqual(8 - 0.5);
  expect(caption.right, `${label} at ${size.width}x${size.height}: 8px right inset`).toBeLessThanOrEqual(size.width - 8 + 0.5);
  expect(caption.top, `${label} at ${size.width}x${size.height}: inside top edge`).toBeGreaterThanOrEqual(0);
  expect(caption.bottom, `${label} at ${size.width}x${size.height}: inside bottom edge`).toBeLessThanOrEqual(size.height);
  expect(caption.bottom, `${label} at ${size.width}x${size.height}: caption bottom stays at or above target midpoint`).toBeLessThanOrEqual(target.centerY + 0.5);
  const ownDistance = Math.abs(caption.centerX - target.centerX);
  for (const other of allTargets) {
    if (other === target) continue;
    expect(ownDistance, `${label} at ${size.width}x${size.height}: horizontally closer to its own target`).toBeLessThan(Math.abs(caption.centerX - other.centerX));
  }
}

function expectSeparated(boxes: readonly { readonly name: string; readonly rect: Rect }[], context: string): void {
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const first = boxes[i];
      const second = boxes[j];
      if (first === undefined || second === undefined) continue;
      expect(boxGap(first.rect, second.rect), `${context}: ${first.name} and ${second.name} keep 8px gap`).toBeGreaterThanOrEqual(8 - 0.5);
    }
  }
}

describe('school target labels and interaction routing', () => {
  it('places hall and return door captions at the upper edge of their own doors and keeps them fixed while the character walks', () => {
    const viewports = [{ width: 1180, height: 820 }, { width: 820, height: 1180 }, { width: 1920, height: 1080 }] as const;
    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true });
    for (const size of viewports) {
      hall.resize(size);
      hall.run(20);
      const doors = renderedHallDoors(hall);
      const allDoors = [doors.classroomA, doors.classroomB, doors.cafe];
      const entries = [
        { name: 'classroomA', text: TEXTS.en.school.areas.classroomA, door: doors.classroomA },
        { name: 'classroomB', text: TEXTS.en.school.areas.classroomB, door: doors.classroomB },
        { name: 'cafe', text: TEXTS.en.school.areas.cafe, door: doors.cafe },
      ] as const;
      const rects = entries.map(({ name, text, door }) => {
        const target = captionTarget(hall, text);
        expectUpperEdgeCaption(target.hitRect, door, allDoors, size, `hall ${name}`);
        return { name, rect: target.hitRect };
      });
      expectSeparated(rects, `hall ${size.width}x${size.height}`);
    }

    hall.resize({ width: 1180, height: 820 });
    hall.run(20);
    const beforeWalk = (['classroomA', 'classroomB', 'cafe'] as const).map((id) => {
      const target = captionTarget(hall, TEXTS.en.school.areas[id]);
      return { id, x: target.hit.x, y: target.hit.y };
    });
    const startActorX = hall.body().x;
    hall.holdKey('ArrowRight', 500);
    hall.holdKey('ArrowLeft', 200);
    expect(hall.body().x).not.toBe(startActorX);
    const afterWalk = (['classroomA', 'classroomB', 'cafe'] as const).map((id) => {
      const target = captionTarget(hall, TEXTS.en.school.areas[id]);
      return { id, x: target.hit.x, y: target.hit.y };
    });
    expect(afterWalk).toEqual(beforeWalk);

    const classroom = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true });
    for (const size of viewports) {
      classroom.resize(size);
      classroom.run(20);
      const door = renderedReturnDoor(classroom);
      const teacher = renderedTeacher(classroom);
      const target = captionTarget(classroom, TEXTS.en.school.areas.hall);
      expectUpperEdgeCaption(target.hitRect, door, [door, teacher], size, 'classroomA hall door');
    }
  });

  it('keeps door captions at their doors upper edge through phone portrait and short landscape rotations including behind settings', () => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 568, height: 320 },
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ] as const;

    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true });
    for (const size of viewports) {
      hall.resize(size);
      hall.run(20);
      const doors = renderedHallDoors(hall);
      const allDoors = [doors.classroomA, doors.classroomB, doors.cafe];
      const rects = (['classroomA', 'classroomB', 'cafe'] as const).map((id) => {
        const target = captionTarget(hall, TEXTS.en.school.areas[id]);
        expectUpperEdgeCaption(target.hitRect, doors[id], allDoors, size, `hall ${id}`);
        return { name: id, rect: target.hitRect };
      });
      expectSeparated(rects, `hall ${size.width}x${size.height}`);
    }

    hall.resize({ width: 390, height: 844 });
    hall.run(20);
    hall.button('gameSettings');
    hall.resize({ width: 844, height: 390 });
    hall.text('Back');
    hall.run(20);
    const rotatedDoors = renderedHallDoors(hall);
    for (const id of ['classroomA', 'classroomB', 'cafe'] as const) {
      const target = captionTarget(hall, TEXTS.en.school.areas[id]);
      expectUpperEdgeCaption(target.hitRect, rotatedDoors[id], [rotatedDoors.classroomA, rotatedDoors.classroomB, rotatedDoors.cafe], { width: 844, height: 390 }, `hall rotated behind settings ${id}`);
    }

    const classroom = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true });
    for (const size of viewports) {
      classroom.resize(size);
      classroom.run(20);
      const door = renderedReturnDoor(classroom);
      const teacher = renderedTeacher(classroom);
      const target = captionTarget(classroom, TEXTS.en.school.areas.hall);
      expectUpperEdgeCaption(target.hitRect, door, [door, teacher], size, 'classroomA return door');
    }
  });

  it('attaches teacher, snack counter, seat and sink captions to their own targets upper half on desktop and tablet', () => {
    const viewports = [{ width: 1180, height: 820 }, { width: 820, height: 1180 }, { width: 1920, height: 1080 }] as const;

    const classroom = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true });
    for (const size of viewports) {
      classroom.resize(size);
      classroom.run(20);
      const door = renderedReturnDoor(classroom);
      const teacher = renderedTeacher(classroom);
      const caption = captionTarget(classroom, TEXTS.en.school.teacher);
      expectUpperEdgeCaption(caption.hitRect, teacher, [door, teacher], size, 'teacher');
    }

    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true });
    for (const size of viewports) {
      cafe.resize(size);
      cafe.run(20);
      const hallDoor = renderedReturnDoor(cafe);
      const counter = independentTargetRect(size.width, size.height, 'counter');
      const seat = independentTargetRect(size.width, size.height, 'seat');
      const sink = independentTargetRect(size.width, size.height, 'sink');
      const all = [hallDoor, counter, seat, sink];
      const entries = [
        { name: 'hall', text: TEXTS.en.school.areas.hall, target: hallDoor },
        { name: 'counter', text: TEXTS.en.school.takeSnack, target: counter },
        { name: 'seat', text: TEXTS.en.school.sit, target: seat },
        { name: 'sink', text: TEXTS.en.school.washHands, target: sink },
      ] as const;
      const rects = entries.map(({ name, text, target }) => {
        const caption = captionTarget(cafe, text);
        expectUpperEdgeCaption(caption.hitRect, target, all, size, `cafe ${name}`);
        return { name, rect: caption.hitRect };
      });
      expectSeparated(rects, `cafe ${size.width}x${size.height}`);
    }
  });

  it('keeps teacher and cafe captions attached to their own targets across phone rotations and seated Get up state', () => {
    const viewports = [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
      { width: 320, height: 568 },
      { width: 568, height: 320 },
    ] as const;

    const classroom = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true });
    for (const size of viewports) {
      classroom.resize(size);
      classroom.run(20);
      const door = renderedReturnDoor(classroom);
      const teacher = renderedTeacher(classroom);
      const caption = captionTarget(classroom, TEXTS.en.school.teacher);
      expectUpperEdgeCaption(caption.hitRect, teacher, [door, teacher], size, 'teacher rotated');
    }

    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true }, { size: { width: 390, height: 844 } });
    walkToX(cafe, independentTargetRect(390, 844, 'seat').centerX);
    cafe.text(TEXTS.en.school.sit);
    cafe.run(20);
    expect(cafe.words()).toContain(TEXTS.en.school.getUp);

    for (const size of viewports) {
      cafe.resize(size);
      cafe.run(20);
      const hallDoor = renderedReturnDoor(cafe);
      const counter = independentTargetRect(size.width, size.height, 'counter');
      const seat = independentTargetRect(size.width, size.height, 'seat');
      const sink = independentTargetRect(size.width, size.height, 'sink');
      const all = [hallDoor, counter, seat, sink];
      const entries = [
        { name: 'hall', text: TEXTS.en.school.areas.hall, target: hallDoor },
        { name: 'counter', text: TEXTS.en.school.takeSnack, target: counter },
        { name: 'seat', text: TEXTS.en.school.getUp, target: seat },
        { name: 'sink', text: TEXTS.en.school.washHands, target: sink },
      ] as const;
      const rects = entries.map(({ name, text, target }) => {
        const caption = captionTarget(cafe, text);
        expectUpperEdgeCaption(caption.hitRect, target, all, size, `cafe rotated ${name}`);
        return { name, rect: caption.hitRect };
      });
      expectSeparated(rects, `cafe rotated ${size.width}x${size.height}`);
    }

    cafe.button('gameSettings');
    cafe.resize({ width: 844, height: 390 });
    cafe.text('Back');
    cafe.run(20);
    const rotatedSeat = independentTargetRect(844, 390, 'seat');
    const rotatedGetUp = captionTarget(cafe, TEXTS.en.school.getUp);
    expectUpperEdgeCaption(
      rotatedGetUp.hitRect,
      rotatedSeat,
      [renderedReturnDoor(cafe), independentTargetRect(844, 390, 'counter'), rotatedSeat, independentTargetRect(844, 390, 'sink')],
      { width: 844, height: 390 },
      'cafe seat after hidden rotation',
    );
  });

  it('activates only the named target when tapping a moved upper-edge caption and preserves nearby hand and Space actions', () => {
    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true }, { size: { width: 568, height: 320 } });
    const hallDoors = renderedHallDoors(hall);
    walkToX(hall, hallDoors.classroomA.centerX);
    const doorA = captionTarget(hall, TEXTS.en.school.areas.classroomA);
    expect(doorA.hitRect.bottom).toBeLessThanOrEqual(hallDoors.classroomA.centerY + 0.5);
    hall.tap({ x: doorA.hitRect.left + 8, y: doorA.hitRect.top + 8 });
    hall.run(600);
    expect(hall.transitions.at(-1)?.data).toMatchObject({ room: 'school98', schoolArea: 'classroomA' });

    const returnDoor = renderedReturnDoor(hall);
    walkToX(hall, returnDoor.centerX);
    const hallCaption = captionTarget(hall, TEXTS.en.school.areas.hall);
    expect(hallCaption.hitRect.bottom).toBeLessThanOrEqual(returnDoor.centerY + 0.5);
    hall.tap({ x: hallCaption.hitRect.centerX, y: hallCaption.hitRect.centerY });
    hall.run(600);
    expect(hall.transitions.at(-1)?.data).toMatchObject({ room: 'school98', schoolArea: 'hall' });

    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true }, { size: { width: 568, height: 320 } });
    const seatBox = independentTargetRect(568, 320, 'seat');
    walkToX(cafe, seatBox.centerX);
    const sitCaption = captionTarget(cafe, TEXTS.en.school.sit);
    expect(sitCaption.hitRect.bottom).toBeLessThanOrEqual(seatBox.centerY + 0.5);
    cafe.tap({ x: sitCaption.hitRect.right - 8, y: sitCaption.hitRect.top + 8 });
    cafe.run(20);
    expect(cafe.words()).toContain(TEXTS.en.school.getUp);
    expect(cafe.words()).not.toContain(TEXTS.en.inventory.items.apple);
    cafe.key('Space');
    cafe.key('Space', 'keyup');
    cafe.run(20);
    expect(cafe.words()).toContain(TEXTS.en.school.sit);

    const counterBox = independentTargetRect(568, 320, 'counter');
    walkToX(cafe, counterBox.centerX);
    const snackCaption = captionTarget(cafe, TEXTS.en.school.takeSnack);
    expect(snackCaption.hitRect.bottom).toBeLessThanOrEqual(counterBox.centerY + 0.5);
    cafe.tap({ x: snackCaption.hitRect.left + 8, y: snackCaption.hitRect.bottom - 8 });
    cafe.run(20);
    expect(cafe.words()).toContain(TEXTS.en.inventory.items.apple);
    expect(cafe.words()).toContain(TEXTS.en.inventory.items.milk);
  });

  it('refuses distant and hidden-scene taps on moved upper-edge captions with comeCloser and ignores rapid duplicate door taps', () => {
    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true }, { size: { width: 568, height: 320 } });
    const doors = renderedHallDoors(hall);
    walkToX(hall, doors.classroomA.centerX);
    const cafeCaption = captionTarget(hall, TEXTS.en.school.areas.cafe);
    expect(cafeCaption.hitRect.bottom).toBeLessThanOrEqual(doors.cafe.centerY + 0.5);
    hall.tap({ x: cafeCaption.hitRect.centerX, y: cafeCaption.hitRect.centerY });
    hall.run(20);
    expect(notices).toContain('comeCloser');
    expect(hall.transitions).toHaveLength(0);

    notices.length = 0;
    walkToX(hall, doors.cafe.centerX);
    hall.button('gameSettings');
    hall.tap({ x: cafeCaption.hitRect.centerX, y: cafeCaption.hitRect.centerY });
    hall.run(20);
    expect(hall.transitions).toHaveLength(0);
    hall.text('Back');
    hall.run(20);

    const movedCafeCaption = captionTarget(hall, TEXTS.en.school.areas.cafe);
    hall.tap({ x: movedCafeCaption.hitRect.centerX, y: movedCafeCaption.hitRect.centerY });
    hall.tap({ x: movedCafeCaption.hitRect.centerX, y: movedCafeCaption.hitRect.centerY });
    hall.run(600);
    expect(hall.transitions).toHaveLength(1);
    expect(hall.transitions[0]?.data).toMatchObject({ room: 'school98', schoolArea: 'cafe' });

    notices.length = 0;
    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true }, { size: { width: 320, height: 568 } });
    walkToX(cafe, renderedReturnDoor(cafe).centerX);
    const sinkBox = independentTargetRect(320, 568, 'sink');
    const sinkCaption = captionTarget(cafe, TEXTS.en.school.washHands);
    expect(sinkCaption.hitRect.bottom).toBeLessThanOrEqual(sinkBox.centerY + 0.5);
    cafe.tap({ x: sinkCaption.hitRect.centerX, y: sinkCaption.hitRect.centerY });
    cafe.run(20);
    expect(notices).toContain('comeCloser');
  });
});
