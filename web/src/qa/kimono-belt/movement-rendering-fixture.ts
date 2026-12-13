import { assert, vi } from 'vitest';

import { TrainingScene } from '../../scenes/training';
import type { Shown } from '../club-entrance/fake-game';

export type DrawnCircle = { readonly x: number; readonly y: number; readonly radius: number; readonly color: number };
export type MovementDrawing = {
  readonly nodes: Shown[];
  readonly circles: ReadonlyMap<Shown, readonly DrawnCircle[]>;
};

export function recordMovementDrawing(): MovementDrawing[] {
  const recordings: MovementDrawing[] = [];
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const nodes: Shown[] = [];
    const circles = new Map<Shown, DrawnCircle[]>();
    recordings.push({ nodes, circles });
    const move = (node: Shown, index: number): void => {
      const previous = nodes.indexOf(node);
      assert(previous >= 0, 'display-list operations must target a recorded object');
      nodes.splice(previous, 1);
      nodes.splice(index, 0, node);
    };
    const relative = (node: Shown, other: Shown, above: boolean): void => {
      if (node === other) return;
      assert(nodes.includes(other), 'the relative display-list target must exist');
      const previous = nodes.indexOf(node);
      assert(previous >= 0);
      nodes.splice(previous, 1);
      nodes.splice(nodes.indexOf(other) + Number(above), 0, node);
    };
    const children = {
      list: nodes,
      depthSort: () => { nodes.sort((a, b) => a.depth - b.depth); },
      queueDepthSort: () => undefined,
      bringToTop: (node: Shown) => { move(node, nodes.length - 1); return children; },
      sendToBack: (node: Shown) => { move(node, 0); return children; },
      moveAbove: (node: Shown, other: Shown) => { relative(node, other, true); return children; },
      moveBelow: (node: Shown, other: Shown) => { relative(node, other, false); return children; },
      moveTo: (node: Shown, index: number) => { move(node, index); return children; },
    };
    Object.assign(this, { children: new Proxy(children, {
      get: (target, key) => {
        assert(key in target, `unrecorded display-list operation: ${String(key)}`);
        return Reflect.get(target, key);
      },
    }) });
    const register = (node: Shown): void => {
      nodes.push(node);
      Object.assign(node, {
        displayList: children,
        setAbove: (other: Shown) => { relative(node, other, true); return node; },
        setBelow: (other: Shown) => { relative(node, other, false); return node; },
        setToTop: () => { move(node, nodes.length - 1); return node; },
        setToBack: () => { move(node, 0); return node; },
      });
    };
    const addImage = this.add.image.bind(this.add);
    this.add.image = (...params) => {
      const image = addImage(...params);
      register(image as unknown as Shown);
      return image;
    };
    const addGraphics = this.add.graphics.bind(this.add);
    this.add.graphics = (...params) => {
      const graphics = addGraphics(...params);
      const node = graphics as unknown as Shown;
      register(node);
      let color = 0;
      const clear = graphics.clear.bind(graphics);
      graphics.clear = () => { circles.set(node, []); clear(); return graphics; };
      const fillStyle = graphics.fillStyle.bind(graphics);
      graphics.fillStyle = (next, alpha) => { color = next; fillStyle(next, alpha); return graphics; };
      graphics.fillCircle = (x, y, radius) => {
        const drawn = circles.get(node) ?? [];
        drawn.push({ x, y, radius, color });
        circles.set(node, drawn);
        return graphics;
      };
      return graphics;
    };
    create.apply(this, args);
  });
  return recordings;
}
