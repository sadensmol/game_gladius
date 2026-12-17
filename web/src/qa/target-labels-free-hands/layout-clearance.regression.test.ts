import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Inventory } from '../../inventory';
import type { Language } from '../../language';
import { onNotice, type Notice } from '../../notices';
import { TRAINING_SCENE_KEY } from '../../scenes/scene-keys';
import { TrainingScene } from '../../scenes/training';
import { TEXTS } from '../../texts';
import type { Node } from '../inventory/combined-game';
import {
  boxGap,
  captionTarget,
  type CombinedGame,
  displayedSlots,
  independentTargetRect,
  nodeRect,
  type Rect,
  renderedHallDoors,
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

const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 8 } as const;
const PHONE = { item: 'phone', sourceId: 'bedroom.bedsideTable.phone' } as const;
const LANGUAGES: readonly Language[] = ['ka', 'ru', 'uk', 'en'];
const notices: Notice[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });

beforeEach(() => { notices.length = 0; });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const wrapWidths = new WeakMap<object, number>();

function startObservedGame(
  data: Parameters<typeof startGame>[0],
  options?: Parameters<typeof startGame>[1],
): CombinedGame {
  const create = TrainingScene.prototype.create;
  const spy = vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, createData) {
    const addText = this.add.text.bind(this.add);
    this.add.text = (...args: Parameters<typeof addText>) => {
      const node = addText(...args);
      const originalWrap = node.setWordWrapWidth.bind(node);
      Object.assign(node, {
        setWordWrapWidth: (width: number, useAdvancedWrap?: boolean) => {
          const handlers: unknown = Reflect.get(node, 'handlers');
          if (typeof handlers === 'object' && handlers !== null) wrapWidths.set(handlers, width);
          return originalWrap(width, useAdvancedWrap);
        },
      });
      return node;
    };
    create.call(this, createData);
  });
  try {
    return startGame(data, options);
  } finally {
    spy.mockRestore();
  }
}

function wrappedTextRect(node: Node): Rect {
  const wrapWidth = wrapWidths.get(node.handlers);
  if (wrapWidth === undefined || wrapWidth <= 0) return nodeRect(node);
  const rawLines = node.text.split('\n');
  let totalLines = 0;
  let maxLineWidth = 0;
  for (const line of rawLines) {
    const lineWidth = line.length * node.fontSize * 0.6;
    const wrapped = Math.max(1, Math.ceil(lineWidth / wrapWidth));
    totalLines += wrapped;
    maxLineWidth = Math.max(maxLineWidth, Math.min(lineWidth, wrapWidth));
  }
  const width = maxLineWidth + 12;
  const height = totalLines * node.fontSize * 1.2 + 8;
  const left = node.x - node.originX * width;
  const top = node.y - node.originY * height;
  return { left, top, right: left + width, bottom: top + height, width, height, centerX: left + width / 2, centerY: top + height / 2 };
}

function overlaps(a: Rect, b: Rect): boolean {
  return boxGap(a, b) < 0;
}

function hintNode(game: CombinedGame, language: Language): Node {
  const node = game.shown(TRAINING_SCENE_KEY).find((candidate) =>
    candidate.kind === 'text' && candidate.text === TEXTS[language].inventory.freeHandsHint,
  );
  expect(node, `${language}: free-hands hint must be visible`).toBeDefined();
  assert(node !== undefined);
  return node;
}

function captionNode(game: CombinedGame, text: string): Node {
  const node = game.shown(TRAINING_SCENE_KEY).find((candidate) => candidate.kind === 'text' && candidate.text === text);
  expect(node, `caption "${text}" must be visible`).toBeDefined();
  assert(node !== undefined);
  return node;
}

function actionHitNode(game: CombinedGame, labelText: string): Node {
  const label = captionNode(game, labelText);
  const hit = game.shown(TRAINING_SCENE_KEY).filter((candidate) =>
    candidate.kind === 'rectangle' && candidate.interactive && Math.abs(candidate.x - label.x) <= 1 && Math.abs(candidate.y - label.y) <= 1,
  ).at(-1);
  expect(hit, `interactive action hit for "${labelText}" must exist`).toBeDefined();
  assert(hit !== undefined);
  return hit;
}

function schoolHandHitAt(game: CombinedGame, targetCenterX: number): Node {
  const hand = game.shown(TRAINING_SCENE_KEY).find((candidate) =>
    candidate.kind === 'rectangle'
    && candidate.interactive
    && candidate.depth === 2
    && Math.abs(candidate.displayWidth - 44) < 0.5
    && Math.abs(candidate.displayHeight - 44) < 0.5
    && Math.abs(candidate.x - targetCenterX) < 0.5,
  );
  expect(hand, `nearby school handHit at x=${targetCenterX} must be visible and interactive`).toBeDefined();
  assert(hand !== undefined);
  return hand;
}

function completeLessonZeroForReview(game: CombinedGame): void {
  game.clock().run(380 * 3_000);
  game.run(20);
  walkToX(game, renderedTeacher(game).centerX);
  game.text(TEXTS.en.school.teacher);
  game.run(20);
  game.text(TEXTS.en.bjj.moves.frame);
  game.run(20);
  game.text(TEXTS.en.school.continue);
  game.run(20);
  for (const move of ['Frame', 'Hip escape', 'Technical stand-up']) {
    game.until(() => {
      const label = game.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text === 'Frame');
      return label !== undefined && game.shown(TRAINING_SCENE_KEY).some((node) =>
        node.kind === 'rectangle' && node.interactive && node.x === label.x && Math.abs(node.y - label.y) < node.displayHeight / 2,
      );
    });
    game.text(move);
  }
  game.until(() => game.words().some((words) => /1\s*\/\s*5/.test(words)));
  walkToX(game, renderedTeacher(game).centerX);
  game.run(20);
}

describe('school and free-hands hint layout clearance regressions', () => {
  it('keeps free-hands hint left and right edges inside 320x568 and phone viewports across all four game languages', () => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 568, height: 320 },
      { width: 844, height: 390 },
    ] as const;

    for (const language of LANGUAGES) {
      const inventory: Inventory = { slots: [APPLE, PLATE, MUG, BOTTLE], selected: 0 };
      const game = startGame({ room: 'bedroom', from: 'hall', inventory }, { language });
      for (const size of viewports) {
        game.resize(size);
        game.run(20);
        const hint = hintNode(game, language);
        const rect = nodeRect(hint);
        expect(rect.left, `${language} at ${size.width}x${size.height}: hint left edge inside viewport`).toBeGreaterThanOrEqual(0);
        expect(rect.right, `${language} at ${size.width}x${size.height}: hint right edge inside viewport`).toBeLessThanOrEqual(size.width);
        expect(rect.top, `${language} at ${size.width}x${size.height}: hint top edge inside viewport`).toBeGreaterThanOrEqual(0);
        expect(rect.bottom, `${language} at ${size.width}x${size.height}: hint bottom edge inside viewport`).toBeLessThanOrEqual(size.height);
      }
    }
  });

  it('keeps free-hands hint, caption, slots, timetable, review and cafe seat separate across portrait and landscape phones in bedroom and school98', () => {
    const inventory: Inventory = { slots: [APPLE, PLATE, MUG, BOTTLE], selected: 0 };
    const selectedCaption = `${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.items.apple}`;

    const bedroom = startGame({ room: 'bedroom', from: 'hall', inventory });
    for (const size of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 568, height: 320 },
      { width: 640, height: 360 },
      { width: 844, height: 390 },
    ]) {
      bedroom.resize(size);
      bedroom.run(20);
      const hintRect = nodeRect(hintNode(bedroom, 'en'));
      const captionRect = nodeRect(captionNode(bedroom, selectedCaption));
      const eatRect = nodeRect(actionHitNode(bedroom, TEXTS.en.inventory.eat));
      expect(overlaps(hintRect, captionRect), `bedroom ${size.width}x${size.height}: hint clears inventory caption`).toBe(false);
      expect(overlaps(hintRect, eatRect), `bedroom ${size.width}x${size.height}: hint clears Eat`).toBe(false);
      for (const slot of displayedSlots(bedroom)) {
        expect(overlaps(hintRect, nodeRect(slot)), `bedroom ${size.width}x${size.height}: hint clears inventory slot`).toBe(false);
      }
    }

    const hall = startObservedGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true, inventory });
    for (const size of [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 390, height: 844 }]) {
      hall.resize(size);
      hall.run(20);
      const hintRect = nodeRect(hintNode(hall, 'en'));
      const captionRect = nodeRect(captionNode(hall, selectedCaption));
      const eatRect = nodeRect(actionHitNode(hall, TEXTS.en.inventory.eat));
      const board = hall.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text.startsWith(TEXTS.en.school.timetable));
      assert(board !== undefined);
      const boardRect = wrappedTextRect(board);
      expect(overlaps(hintRect, captionRect), `school hall ${size.width}x${size.height}: hint clears caption`).toBe(false);
      expect(overlaps(hintRect, boardRect), `school hall ${size.width}x${size.height}: hint clears timetable board`).toBe(false);
      expect(overlaps(eatRect, boardRect), `school hall ${size.width}x${size.height}: Eat clears timetable board`).toBe(false);
      for (const areaId of ['classroomA', 'classroomB', 'cafe'] as const) {
        const doorRect = captionTarget(hall, TEXTS.en.school.areas[areaId]).hitRect;
        expect(boxGap(eatRect, doorRect), `school hall ${size.width}x${size.height}: Eat keeps 8px gap from ${areaId}`).toBeGreaterThanOrEqual(8 - 0.5);
      }
    }

    const classroom = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true, inventory });
    completeLessonZeroForReview(classroom);
    for (const size of [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 390, height: 844 }]) {
      classroom.resize(size);
      classroom.run(20);
      walkToX(classroom, renderedTeacher(classroom).centerX);
      const hintRect = nodeRect(hintNode(classroom, 'en'));
      const reviewRect = captionTarget(classroom, TEXTS.en.school.review).hitRect;
      const eatRect = nodeRect(actionHitNode(classroom, TEXTS.en.inventory.eat));
      expect(overlaps(hintRect, reviewRect), `classroom portrait ${size.width}x${size.height}: hint clears review button`).toBe(false);
      expect(boxGap(eatRect, reviewRect), `classroom portrait ${size.width}x${size.height}: Eat keeps 8px gap from review`).toBeGreaterThanOrEqual(8 - 0.5);
    }

    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true, inventory });
    for (const size of [{ width: 568, height: 320 }, { width: 640, height: 360 }, { width: 844, height: 390 }]) {
      cafe.resize(size);
      cafe.run(20);
      const hintRect = nodeRect(hintNode(cafe, 'en'));
      const captionRect = nodeRect(captionNode(cafe, selectedCaption));
      const seatRect = captionTarget(cafe, TEXTS.en.school.sit).hitRect;
      expect(overlaps(hintRect, captionRect), `cafe ${size.width}x${size.height}: hint clears caption`).toBe(false);
      expect(overlaps(seatRect, hintRect), `cafe ${size.width}x${size.height}: seat caption clears hint`).toBe(false);
      expect(overlaps(seatRect, captionRect), `cafe ${size.width}x${size.height}: seat caption clears inventory caption`).toBe(false);
      for (const slot of displayedSlots(cafe)) {
        expect(overlaps(seatRect, nodeRect(slot)), `cafe ${size.width}x${size.height}: seat caption clears inventory slots`).toBe(false);
      }
    }
  });

  it('keeps cafe nearby handHit clear of inventory slot 3 on landscape phones and activates both slot 3 put-away and nearby hands', () => {
    const viewports = [
      { width: 480, height: 320 },
      { width: 568, height: 320 },
      { width: 640, height: 360 },
      { width: 844, height: 390 },
    ] as const;

    for (const size of viewports) {
      const inventory: Inventory = { slots: [APPLE, PLATE, MUG, BOTTLE], selected: 3 };
      const game = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true, inventory }, { size });
      const seatBox = independentTargetRect(size.width, size.height, 'seat');
      walkToX(game, seatBox.centerX);

      const hand = schoolHandHitAt(game, seatBox.centerX);
      const handRect = nodeRect(hand);
      const sitRect = captionTarget(game, TEXTS.en.school.sit).hitRect;
      const hintRect = nodeRect(hintNode(game, 'en'));
      const slots = displayedSlots(game);
      expect(overlaps(handRect, sitRect), `${size.width}x${size.height}: seat handHit clears Sit caption`).toBe(false);
      expect(overlaps(handRect, hintRect), `${size.width}x${size.height}: seat handHit clears hint`).toBe(false);
      for (const [index, slot] of slots.entries()) {
        expect(overlaps(handRect, nodeRect(slot)), `${size.width}x${size.height}: seat handHit clears slot ${index}`).toBe(false);
      }

      const slot3 = slots[3];
      assert(slot3 !== undefined);
      game.tap({ x: slot3.x, y: slot3.y });
      expect(game.checkpoint(), `${size.width}x${size.height}: tapping slot 3 frees hands instead of sitting`).toEqual({
        slots: [APPLE, PLATE, MUG, BOTTLE],
      });
      expect(game.words(), `${size.width}x${size.height}: slot 3 tap must not trigger Sit`).toContain(TEXTS.en.school.sit);

      game.tap({ x: hand.x, y: hand.y });
      game.run(20);
      expect(game.words(), `${size.width}x${size.height}: tapping nearby seat handHit sits down`).toContain(TEXTS.en.school.getUp);

      const seatedSlot3 = displayedSlots(game)[3];
      assert(seatedSlot3 !== undefined);
      game.tap({ x: seatedSlot3.x, y: seatedSlot3.y });
      expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, MUG, BOTTLE], selected: 3 });
      const seatedHand = schoolHandHitAt(game, seatBox.centerX);
      expect(overlaps(nodeRect(seatedHand), nodeRect(seatedSlot3)), `${size.width}x${size.height}: seated handHit clears slot 3`).toBe(false);
      game.tap({ x: seatedSlot3.x, y: seatedSlot3.y });
      expect(game.checkpoint(), `${size.width}x${size.height}: second tap on slot 3 while seated frees hands`).toEqual({
        slots: [APPLE, PLATE, MUG, BOTTLE],
      });
      expect(game.words(), `${size.width}x${size.height}: freeing hands while seated does not stand up`).toContain(TEXTS.en.school.getUp);

      game.tap({ x: seatedHand.x, y: seatedHand.y });
      game.run(20);
      expect(game.words(), `${size.width}x${size.height}: tapping seated handHit gets up`).toContain(TEXTS.en.school.sit);
    }

    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true }, { size: { width: 568, height: 320 } });
    const doors = renderedHallDoors(hall);
    walkToX(hall, doors.classroomA.centerX);
    const doorHand = schoolHandHitAt(hall, doors.classroomA.centerX);
    const doorCaption = captionTarget(hall, TEXTS.en.school.areas.classroomA).hitRect;
    expect(overlaps(nodeRect(doorHand), doorCaption), 'hall classroomA handHit clears its own caption').toBe(false);
    hall.tap({ x: doorHand.x, y: doorHand.y });
    hall.run(600);
    expect(hall.transitions.at(-1)?.data).toMatchObject({ room: 'school98', schoolArea: 'classroomA' });
  });

  it('keeps landscape school Eat, door captions, timetable board, status banner and review button separated', () => {
    const inventory: Inventory = { slots: [APPLE, PLATE, MUG, BOTTLE], selected: 0 };

    for (const size of [
      { width: 480, height: 320 },
      { width: 568, height: 320 },
      { width: 640, height: 360 },
      { width: 844, height: 390 },
    ]) {
      const hall = startObservedGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true, inventory }, { size });
      const eatRect = nodeRect(actionHitNode(hall, TEXTS.en.inventory.eat));
      const board = hall.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text.startsWith(TEXTS.en.school.timetable));
      const status = hall.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text.includes(TEXTS.en.school.nextAt));
      assert(board !== undefined && status !== undefined);
      const boardRect = wrappedTextRect(board);
      const statusRect = wrappedTextRect(status);
      expect(overlaps(boardRect, statusRect), `hall ${size.width}x${size.height}: board clears status`).toBe(false);
      for (const areaId of ['classroomA', 'classroomB', 'cafe'] as const) {
        const doorRect = captionTarget(hall, TEXTS.en.school.areas[areaId]).hitRect;
        expect(boxGap(eatRect, doorRect), `hall ${size.width}x${size.height}: Eat keeps 8px gap from ${areaId}`).toBeGreaterThanOrEqual(8 - 0.5);
        expect(overlaps(boardRect, doorRect), `hall ${size.width}x${size.height}: board clears ${areaId} caption`).toBe(false);
      }

      hall.tap({ x: eatRect.centerX, y: eatRect.bottom - 4 });
      expect(hall.checkpoint(), `hall ${size.width}x${size.height}: lower Eat tap starts eating instead of hitting a door`).toMatchObject({
        using: { slot: 0, elapsedMs: 0 },
      });
      expect(hall.transitions).toHaveLength(0);
    }

    const classroom = startObservedGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true, inventory });
    completeLessonZeroForReview(classroom);
    for (const size of [{ width: 568, height: 320 }, { width: 640, height: 360 }, { width: 844, height: 390 }]) {
      classroom.resize(size);
      classroom.run(20);
      walkToX(classroom, renderedTeacher(classroom).centerX);
      const hallRect = captionTarget(classroom, TEXTS.en.school.areas.hall).hitRect;
      const reviewRect = captionTarget(classroom, TEXTS.en.school.review).hitRect;
      const status = classroom.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text.includes(TEXTS.en.school.nextAt));
      assert(status !== undefined);
      expect(overlaps(hallRect, wrappedTextRect(status)), `classroom ${size.width}x${size.height}: return door clears status`).toBe(false);
      expect(boxGap(hallRect, reviewRect), `classroom ${size.width}x${size.height}: return door keeps 8px gap from review`).toBeGreaterThanOrEqual(8 - 0.5);
    }

    const cafe = startObservedGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true, inventory });
    for (const size of [{ width: 568, height: 320 }, { width: 640, height: 360 }, { width: 844, height: 390 }]) {
      cafe.resize(size);
      cafe.run(20);
      const hallRect = captionTarget(cafe, TEXTS.en.school.areas.hall).hitRect;
      const status = cafe.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text.includes(TEXTS.en.school.nextAt));
      assert(status !== undefined);
      expect(overlaps(hallRect, wrappedTextRect(status)), `cafe ${size.width}x${size.height}: return door clears status`).toBe(false);
    }
  });

  it('keeps return door caption clear of top-left settings button and fits narrow English caption text inside its hit box', () => {
    const viewports = [
      { width: 1180, height: 820 },
      { width: 1024, height: 768 },
      { width: 820, height: 1180 },
      { width: 568, height: 320 },
      { width: 320, height: 568 },
    ] as const;

    for (const area of ['classroomA', 'cafe'] as const) {
      const game = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: area, kimonoOn: true });
      for (const size of viewports) {
        game.resize(size);
        game.run(20);
        const settingsNode = game.shown(TRAINING_SCENE_KEY).find((node) =>
          node.kind === 'circle' && node.interactive && node.x < size.width / 2 && node.y < size.height / 2,
        );
        assert(settingsNode !== undefined);
        const hallRect = captionTarget(game, TEXTS.en.school.areas.hall).hitRect;
        expect(boxGap(hallRect, nodeRect(settingsNode)), `${area} ${size.width}x${size.height}: return door clears settings button by 8px`).toBeGreaterThanOrEqual(8 - 0.5);
      }
    }

    const hall = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true }, { size: { width: 320, height: 568 } });
    for (const text of [TEXTS.en.school.areas.classroomA, TEXTS.en.school.areas.classroomB]) {
      const target = captionTarget(hall, text);
      expect(target.labelRect.width, `320x568 "${text}": label width fits inside hit box`).toBeLessThanOrEqual(target.hitRect.width);
      expect(target.labelRect.height, `320x568 "${text}": label height fits inside hit box`).toBeLessThanOrEqual(target.hitRect.height);
    }

    const cafe = startGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true }, { size: { width: 320, height: 568 } });
    for (const text of [TEXTS.en.school.areas.hall, TEXTS.en.school.sit, TEXTS.en.school.washHands]) {
      const target = captionTarget(cafe, text);
      expect(target.labelRect.width, `320x568 "${text}": label width fits inside hit box`).toBeLessThanOrEqual(target.hitRect.width);
      expect(target.labelRect.height, `320x568 "${text}": label height fits inside hit box`).toBeLessThanOrEqual(target.hitRect.height);
    }
  });

  it('frees hands from a carried phone when closed, refuses while the phone viewer is open, and hides the hint while the Isani shop is open', () => {
    const trainInventory: Inventory = { slots: [APPLE, PLATE, PHONE, BOTTLE], selected: 2 };
    const train = startGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true, inventory: trainInventory });
    expect(train.words()).toContain(TEXTS.en.phone.use);
    expect(train.words()).toContain(TEXTS.en.inventory.freeHandsHint);

    train.text(TEXTS.en.phone.use);
    expect(train.words()).toContain(TEXTS.en.bjj.moves.frame);
    const openPhoneSlot = displayedSlots(train)[2];
    assert(openPhoneSlot !== undefined);
    train.tap({ x: openPhoneSlot.x, y: openPhoneSlot.y });
    expect(notices).toContain('closePhone');
    expect(train.checkpoint()).toEqual({ slots: [APPLE, PLATE, PHONE, BOTTLE], selected: 2 });

    train.text(TEXTS.en.bjj.close);
    const closedPhoneSlot = displayedSlots(train)[2];
    assert(closedPhoneSlot !== undefined);
    train.tap({ x: closedPhoneSlot.x, y: closedPhoneSlot.y });
    expect(train.checkpoint()).toEqual({ slots: [APPLE, PLATE, PHONE, BOTTLE] });
    expect(train.words()).not.toContain(TEXTS.en.phone.use);
    expect(train.words()).not.toContain(TEXTS.en.inventory.freeHandsHint);

    const reselectSlot = displayedSlots(train)[2];
    assert(reselectSlot !== undefined);
    train.tap({ x: reselectSlot.x, y: reselectSlot.y });
    expect(train.checkpoint()).toEqual({ slots: [APPLE, PLATE, PHONE, BOTTLE], selected: 2 });
    expect(train.words()).toContain(TEXTS.en.phone.use);
    expect(train.words()).toContain(TEXTS.en.inventory.freeHandsHint);

    const shopGame = startGame({
      room: 'isaniShopping',
      from: 'isaniSight',
      kimonoOn: true,
      inventory: { slots: [PLATE, APPLE, MUG, BOTTLE], selected: 0 },
    });
    expect(shopGame.words()).toContain(TEXTS.en.inventory.freeHandsHint);
    shopGame.use('shopCounter');
    expect(shopGame.words()).not.toContain(TEXTS.en.inventory.freeHandsHint);
    shopGame.text('×');
    expect(shopGame.words()).toContain(TEXTS.en.inventory.freeHandsHint);
  });
});
