import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { openCombinedGame } from '../qa/inventory/combined-game';
import { inventoryLayout } from './inventory-bar';
import { handPlace } from './training';
import { approachSchool, startSchoolDrill, useSchool } from '../qa/school-loop/regression-controls';
import { TEXTS } from '../texts';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const CAKE = { item: 'cake', sourceId: 'kitchen.fridge.cake' } as const;

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('contextual inventory pointer targets', () => {
  it.each([
    { kind: 'dry', item: 'towel', sourceId: 'toilet.wardrobe.towel', action: 'Dry', remainingMs: 1600 },
    { kind: 'brush', item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush', action: 'Brush teeth', remainingMs: 2600 },
  ] as const)('retains $kind through settings and a door reached by the actual character center', ({ kind, item, sourceId, action, remainingMs }) => {
    const entry = { item, sourceId };
    const game = openCombinedGame({ room: 'toilet', from: 'bedroom', inventory: { slots: [entry, PLATE, undefined, undefined], selected: 0 } });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    const door = handPlace('leftDoor', game.window.width, game.window.height);
    for (let step = 0; step < 300; step += 1) {
      if (game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - door.x, node.y - door.y) < 1)) break;
      const actor = game.body();
      game.holdKey(actor.x + (0.5 - actor.originX) * actor.displayWidth < door.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    expect(game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - door.x, node.y - door.y) < 1)).toBe(true);
    game.text(action); game.run(400);
    for (const settings of ['settings', 'gameSettings'] as const) {
      game.button(settings); game.run(4000);
      expect(game.checkpoint()).toMatchObject({ using: { slot: 0, elapsedMs: 400, kind } });
      game.text(settings === 'settings' ? 'Done' : 'Back');
    }
    game.tap(door); game.until(() => game.room() === 'bedroom');
    expect(game.transitions.at(-1)?.data?.inventory).toEqual({ slots: [entry, PLATE, undefined, undefined], selected: 0, using: { slot: 0, elapsedMs: 400, kind } });
    game.run(remainingMs - 1);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 0, elapsedMs: remainingMs + 399, kind } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [entry, PLATE, null, null], selected: 0 });
  });

  it.each([
    { width: 390, height: 844, command: 'Practice' },
    { width: 320, height: 568, command: 'Practice' },
    { width: 390, height: 844, command: 'Next lesson' },
    { width: 320, height: 568, command: 'Next lesson' },
  ])('keeps school $command, its summary and Eat separate at $width by $height through rotation', ({ width, height, command }) => {
    const game = openCombinedGame({
      room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true,
      inventory: { slots: [APPLE, CAKE, PLATE, undefined], selected: 0 },
    });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    game.clock().run(380 * 3_000);
    game.run(20);
    if (command === 'Next lesson') {
      startSchoolDrill(game);
      for (const move of ['Frame', 'Hip escape', 'Technical stand-up']) {
        game.until(() => {
          const label = game.shown().find((node) => node.kind === 'text' && node.text === 'Frame');
          return label !== undefined && game.shown().some((node) => node.kind === 'rectangle' && node.interactive
            && node.x === label.x && Math.abs(node.y - label.y) < node.displayHeight / 2);
        });
        game.text(move);
      }
      game.until(() => game.words().some((words) => /1\s*\/\s*5/.test(words)));
      useSchool(game, 'hall');
      game.clock().run(50 * 3_000);
      useSchool(game, 'classroomB');
    }
    approachSchool(game, 'teacher');
    for (const size of [{ width, height }, { width: height, height: width }, { width, height }]) {
      game.resize(size);
      const eatLabel = game.shown().find((node) => node.kind === 'text' && node.text === 'Eat');
      const commandLabel = game.shown().find((node) => node.kind === 'text' && node.text === TEXTS.en.school.teacher);
      const summary = game.shown().find((node) => node.kind === 'text' && node.text.includes(TEXTS.en.school.nextAt) && node.text.includes('\n'));
      assert(eatLabel !== undefined && commandLabel !== undefined && summary !== undefined);
      const eat = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === eatLabel.x && node.y === eatLabel.y);
      const lesson = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === commandLabel.x && node.y === commandLabel.y);
      assert(eat !== undefined && lesson !== undefined);
      expect.soft(Math.abs(eat.x - lesson.x) >= (eat.displayWidth + lesson.displayWidth) / 2 + 8
        || Math.abs(eat.y - lesson.y) >= (eat.displayHeight + lesson.displayHeight) / 2 + 8,
      `${size.width}x${size.height}: full lesson and food targets keep an eight-pixel gap`).toBe(true);
      expect.soft(Math.abs(eat.x - summary.x) >= (eat.displayWidth + summary.displayWidth) / 2 + 8
        || Math.abs(eat.y - summary.y) >= (eat.displayHeight + summary.displayHeight) / 2 + 8,
      `${size.width}x${size.height}: actual school summary stays eight pixels clear`).toBe(true);
      expect.soft(eat.y - eat.displayHeight / 2).toBeGreaterThanOrEqual(0);
      expect.soft(eat.y + eat.displayHeight / 2).toBeLessThanOrEqual(size.height);
      expect(eat.displayHeight).toBeGreaterThanOrEqual(44);
      expect(lesson.displayHeight).toBeGreaterThanOrEqual(44);
    }
    game.text('Eat');
    expect(game.controlsUsed.at(-1), 'a real topmost pointer dispatch chooses Eat, not the school command').toBe('Eat');
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, CAKE, PLATE, null], selected: 0, using: { slot: 0, elapsedMs: 0 } });
    game.run(1500);
    const cakeSlot = inventoryLayout(width, height)[1];
    assert(cakeSlot !== undefined);
    const displayedCakeSlot = game.shown().find((node) => node.kind === 'rectangle' && node.interactive
      && node.x === cakeSlot.x + cakeSlot.width / 2 && node.displayWidth === cakeSlot.width && node.displayHeight === cakeSlot.height);
    assert(displayedCakeSlot !== undefined, 'select the actual school-projected second slot');
    game.tap(displayedCakeSlot);
    expect(game.words()).toContain('Eat');
    approachSchool(game, 'teacher');
    game.text(TEXTS.en.school.teacher);
    expect(game.controlsUsed.at(-1)).toBe(TEXTS.en.school.teacher);
    game.run(20);
    expect(game.words()).not.toContain('Eat');
    expect(game.checkpoint()).toEqual({ slots: [null, CAKE, PLATE, null], selected: 1 });
  });

  it('keeps Eat separate from Practice after rotation without disabling the Practice target', () => {
    const game = openCombinedGame({
      room: 'club', from: 'clubStreet', kimonoOn: true,
      inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 },
    });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    game.until(() => game.words().includes('Practice'));
    for (const size of [
      { width: 1180, height: 820 }, { width: 820, height: 1180 },
      { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 320, height: 568 },
    ]) {
      game.resize(size);
      const eatLabel = game.shown().find((node) => node.kind === 'text' && node.text === 'Eat');
      const practiceLabel = game.shown().find((node) => node.kind === 'text' && node.text === 'Practice');
      assert(eatLabel !== undefined && practiceLabel !== undefined);
      const eat = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === eatLabel.x && node.y === eatLabel.y);
      const practice = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === practiceLabel.x && node.y === practiceLabel.y);
      assert(eat !== undefined && practice !== undefined);
      expect(Math.abs(eat.y - practice.y), `${size.width}x${size.height}: complete targets remain separate`)
        .toBeGreaterThan((eat.displayHeight + practice.displayHeight) / 2);
      expect(eat.y - eat.displayHeight / 2).toBeGreaterThanOrEqual(0);
      expect(eat.y + eat.displayHeight / 2).toBeLessThanOrEqual(size.height);
    }
    game.text('Practice');
    expect(game.controlsUsed.at(-1)).toBe('Practice');
    game.run(20);
    expect(game.words()).not.toContain('Eat');
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, PLATE, null, null], selected: 0 });
  });

  it('draws Eat above world hands while leaving the independent source available after food use', () => {
    const game = openCombinedGame({
      room: 'street', from: 'ground', kimonoOn: true,
      inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 },
    });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    const source = game.pictures('room-apple').find((node) => node.depth !== game.body().depth);
    assert(source !== undefined);
    for (let step = 0; step < 300; step += 1) {
      const middle = game.body().x + (0.5 - game.body().originX) * game.body().displayWidth;
      if (Math.abs(middle - source.x) <= 20) break;
      game.holdKey(middle < source.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    const hand = game.shown().find((node) => node.kind === 'circle' && node.interactive && node.x === source.x && node.y === source.y);
    const label = game.shown().find((node) => node.kind === 'text' && node.text === 'Eat');
    assert(hand !== undefined && label !== undefined);
    const action = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === label.x && node.y === label.y);
    assert(action !== undefined);
    expect(action.depth).toBeGreaterThan(hand.depth);
    expect(label.depth).toBeGreaterThan(hand.depth);
    game.text('Eat');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 0 } });
    game.run(1500);
    const slot = inventoryLayout(game.window.width, game.window.height)[1];
    assert(slot !== undefined);
    game.tap({ x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 });
    game.tap({ x: source.x, y: source.y });
    expect(game.checkpoint()).toEqual({
      slots: [{ item: 'apple', sourceId: 'street.apple' }, PLATE, null, null], selected: 0,
    });
  });
});
