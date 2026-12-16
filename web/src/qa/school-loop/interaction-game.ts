import type * as Phaser from 'phaser';
import { assert, expect, vi } from 'vitest';

import { schoolRoomBoxes, type SchoolObject } from '../../scenes/school-environment';
import { TRAINING_SCENE_KEY } from '../../scenes/scene-keys';
import { TrainingScene } from '../../scenes/training';
import { openCombinedGame } from '../inventory/combined-game';

export function cafeGame() {
  const drawings: { readonly node: Phaser.GameObjects.Graphics; circles: { readonly x: number; readonly y: number; readonly radius: number }[] }[] = [];
  let scene: TrainingScene | undefined;
  const create = TrainingScene.prototype.create;
  const observe = vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, data) {
    scene = this;
    const graphics = this.add.graphics.bind(this.add);
    this.add.graphics = (options) => {
      const node = graphics(options), drawing = { node, circles: [] as { x: number; y: number; radius: number }[] };
      const fillCircle = node.fillCircle.bind(node), clear = node.clear.bind(node);
      Object.assign(node, {
        fillCircle: (x: number, y: number, radius: number) => { drawing.circles.push({ x, y, radius }); return fillCircle(x, y, radius); },
        clear: () => { drawing.circles = []; return clear(); },
      });
      drawings.push(drawing);
      return node;
    };
    create.call(this, data);
  });
  const game = openCombinedGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true });
  for (const [name, value] of Object.entries(game.device)) vi.stubGlobal(name, value);
  try { game.start(); } finally { observe.mockRestore(); }
  game.resize({ width: 320, height: 568 });
  game.run(20);
  return {
    ...game,
    hands: () => game.current() !== TRAINING_SCENE_KEY ? [] : drawings.filter(({ node }) => node.visible && node.depth === 2)
      .flatMap(({ node, circles }) => circles.map(circle => ({ ...circle, x: node.x + circle.x, y: node.y + circle.y }))),
    waterVisible: () => drawings.some(({ node }) => node.visible && node.depth === 0.5),
    stop: () => { scene?.scene.stop(TRAINING_SCENE_KEY); },
  };
}

export function standAtSchoolObject(game: ReturnType<typeof cafeGame>, object: SchoolObject, precision = 0.1): void {
  const box = schoolRoomBoxes(game.window.width, game.window.height)[object];
  const margin = game.body().displayWidth * 0.3;
  const wanted = Math.max(margin, Math.min(game.window.width - margin, box.x + box.width / 2));
  for (let step = 0; step < 800; step += 1) {
    const body = game.body(), middle = body.x + (0.5 - body.originX) * body.displayWidth;
    if (Math.abs(middle - wanted) <= precision) return;
    game.holdKey(middle < wanted ? 'ArrowRight' : 'ArrowLeft', Math.abs(middle - wanted) < 3 ? 1 : 20);
  }
  expect.fail(`the real player must reach the school ${object} center`);
}

export function actionBounds(game: ReturnType<typeof cafeGame>, words: string) {
  const label = game.shown().find(node => node.kind === 'text' && node.text === words);
  assert(label !== undefined, `the real ${words} label exists`);
  const hit = game.shown().filter(node => node.kind === 'rectangle' && node.interactive && node.x === label.x && node.y === label.y).at(-1);
  assert(hit !== undefined, `the real ${words} pointer target exists`);
  return { left: hit.x - hit.originX * hit.displayWidth, top: hit.y - hit.originY * hit.displayHeight,
    width: hit.displayWidth, height: hit.displayHeight };
}
