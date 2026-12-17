import { assert, expect, vi } from 'vitest';

import { BJJ_COACH, DOOR } from '../../assets';
import type { Language } from '../../language';
import { inventoryLayout } from '../../scenes/inventory-bar';
import { DOOR_BOX, FLOOR_BOX, ROOM_HEIGHT, ROOM_WIDTH } from '../../scenes/room-geometry';
import { TRAINING_SCENE_KEY } from '../../scenes/scene-keys';
import { openCombinedGame, type Node } from '../inventory/combined-game';

export type Rect = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly centerY: number;
};

export type SchoolTargetId = 'classroomA' | 'classroomB' | 'cafe' | 'hall' | 'teacher' | 'counter' | 'seat' | 'sink';

export type CombinedGame = ReturnType<typeof openCombinedGame>;

export function startGame(
  data: Parameters<typeof openCombinedGame>[0],
  options: { readonly size?: { readonly width: number; readonly height: number }; readonly language?: Language } = {},
): CombinedGame {
  const game = openCombinedGame(data);
  if (options.language !== undefined) {
    game.device.localStorage.setItem('gladius.language', options.language);
  }
  for (const [key, value] of Object.entries(game.device)) {
    vi.stubGlobal(key, value);
  }
  game.start();
  if (options.size !== undefined) {
    game.resize(options.size);
    game.run(20);
  }
  return game;
}

export function nodeRect(node: Node): Rect {
  const left = node.x - node.originX * node.displayWidth;
  const top = node.y - node.originY * node.displayHeight;
  const width = node.displayWidth;
  const height = node.displayHeight;
  return { left, top, right: left + width, bottom: top + height, width, height, centerX: left + width / 2, centerY: top + height / 2 };
}

export function boxGap(a: Rect, b: Rect): number {
  return Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
}

export function boxesOverlap(a: Rect, b: Rect): boolean {
  return boxGap(a, b) < 0;
}

export function captionTarget(game: CombinedGame, text: string): { readonly label: Node; readonly hit: Node; readonly labelRect: Rect; readonly hitRect: Rect } {
  const label = game.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text === text);
  expect(label, `caption text "${text}" must be visible`).toBeDefined();
  assert(label !== undefined);
  const hit = game.shown(TRAINING_SCENE_KEY).filter((node) =>
    node.kind === 'rectangle' && node.interactive && Math.abs(node.x - label.x) <= 1 && Math.abs(node.y - label.y) <= 1,
  ).at(-1);
  expect(hit, `interactive hit rectangle for "${text}" must match its label`).toBeDefined();
  assert(hit !== undefined);
  return { label, hit, labelRect: nodeRect(label), hitRect: nodeRect(hit) };
}

export function displayedSlots(game: CombinedGame): readonly Node[] {
  const expected = inventoryLayout(game.window.width, game.window.height);
  expect(expected).toHaveLength(4);
  return expected.map((box, index) => {
    const node = game.shown(TRAINING_SCENE_KEY).find((candidate) =>
      candidate.kind === 'rectangle'
      && candidate.interactive
      && Math.abs(candidate.x - (box.x + box.width / 2)) < 0.5
      && Math.abs(candidate.displayWidth - box.width) < 0.5
      && Math.abs(candidate.displayHeight - box.height) < 0.5,
    );
    expect(node, `inventory slot ${index} must be visible and interactive`).toBeDefined();
    assert(node !== undefined);
    return node;
  });
}

export function renderedHallDoors(game: CombinedGame): Readonly<Record<'classroomA' | 'classroomB' | 'cafe', Rect>> {
  const doors = game.pictures(DOOR.key).map(nodeRect).sort((a, b) => a.left - b.left);
  expect(doors, 'school hall must render its exit door and three interior doors').toHaveLength(4);
  const [, classroomA, classroomB, cafe] = doors;
  assert(classroomA !== undefined && classroomB !== undefined && cafe !== undefined);
  return { classroomA, classroomB, cafe };
}

export function renderedReturnDoor(game: CombinedGame): Rect {
  const door = game.pictures(DOOR.key)[0];
  expect(door, 'school room must render its left return door').toBeDefined();
  assert(door !== undefined);
  return nodeRect(door);
}

export function renderedTeacher(game: CombinedGame): Rect {
  const coach = game.pictures(BJJ_COACH.key)[0];
  expect(coach, 'school classroom must render its teacher image').toBeDefined();
  assert(coach !== undefined);
  return nodeRect(coach);
}

export function independentTargetRect(width: number, height: number, id: SchoolTargetId): Rect {
  const scale = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
  const leftOrigin = (width - ROOM_WIDTH * scale) / 2;
  const floor = (height * FLOOR_BOX.y) / ROOM_HEIGHT;
  const fromFloor = (x: number, up: number, w: number, h: number): Rect => {
    const left = leftOrigin + x * scale;
    const top = floor - up * scale;
    const rw = w * scale;
    const rh = h * scale;
    return { left, top, right: left + rw, bottom: top + rh, width: rw, height: rh, centerX: left + rw / 2, centerY: top + rh / 2 };
  };
  switch (id) {
    case 'hall': {
      const rightDoorLeft = width - scale * (ROOM_WIDTH - DOOR_BOX.x);
      const rw = scale * DOOR_BOX.width;
      const rh = scale * DOOR_BOX.height;
      const left = width - rightDoorLeft - rw;
      const top = floor - rh;
      return { left, top, right: left + rw, bottom: top + rh, width: rw, height: rh, centerX: left + rw / 2, centerY: top + rh / 2 };
    }
    case 'classroomA': return fromFloor(245, 220, 110, 220);
    case 'classroomB': return fromFloor(445, 220, 110, 220);
    case 'cafe': return fromFloor(645, 220, 110, 220);
    case 'teacher': return fromFloor(460, 210, 240, 240);
    case 'counter': return fromFloor(250, 100, 190, 140);
    case 'seat': return fromFloor(510, 15, 90, 150);
    case 'sink': return fromFloor(670, 100, 100, 140);
  }
}

export function walkToX(game: CombinedGame, targetX: number): void {
  const tolerance = Math.max(12, 60 * Math.min(game.window.width / ROOM_WIDTH, game.window.height / ROOM_HEIGHT));
  for (let step = 0; step < 500; step += 1) {
    const actor = game.body();
    const middle = actor.x + (0.5 - actor.originX) * actor.displayWidth;
    if (Math.abs(middle - targetX) <= tolerance) return;
    game.holdKey(middle < targetX ? 'ArrowRight' : 'ArrowLeft', Math.abs(middle - targetX) < 6 ? 5 : 40);
  }
  expect.fail(`player did not reach x=${targetX}`);
}

export function visitBothSettings(game: CombinedGame): void {
  for (const route of ['settings', 'gameSettings'] as const) {
    game.button(route);
    expect(game.current()).toBe(route === 'settings' ? 'character-setup' : 'game-settings');
    if (route === 'settings') game.field(0, 'Edited Nika');
    game.run(2_000);
    game.text(route === 'settings' ? 'Done' : 'Back');
    expect(game.current()).toBe(TRAINING_SCENE_KEY);
  }
}
