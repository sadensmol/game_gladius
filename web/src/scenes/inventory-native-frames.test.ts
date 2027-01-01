import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type * as Phaser from 'phaser';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { emptyInventory } from '../inventory';
import { TEXTS } from '../texts';
import { addInventoryBar } from './inventory-bar';
import { startMcDonaldsVisit } from './mcdonalds';

const require = createRequire(import.meta.url);
const root = dirname(require.resolve('phaser/package.json'));
let Rectangle: typeof Phaser.GameObjects.Rectangle;
let Geometry: typeof Phaser.Geom.Rectangle;
let Scene: typeof Phaser.Scene;
let Camera: typeof Phaser.Cameras.Scene2D.Camera;
let renderCanvas: (renderer: { currentContext: object; blendModes: string[]; antialias: boolean }, shape: Phaser.GameObjects.Rectangle, camera: Phaser.Cameras.Scene2D.Camera) => void;

beforeAll(() => {
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('importScripts', () => undefined);
  Rectangle = require(join(root, 'src/gameobjects/shape/rectangle/Rectangle.js'));
  Geometry = require(join(root, 'src/geom/rectangle/Rectangle.js'));
  Scene = require(join(root, 'src/scene/Scene.js'));
  Camera = require(join(root, 'src/cameras/2d/Camera.js'));
  renderCanvas = require(join(root, 'src/gameobjects/shape/rectangle/RectangleCanvasRenderer.js'));
});
afterAll(() => { vi.unstubAllGlobals(); });

function unmeasured(): object {
  const node: object = new Proxy({ width: 0 }, { get: (target, key) => key in target ? Reflect.get(target, key) : () => node });
  return node;
}

function nativeScene(width: number, height: number) {
  const scene = new Scene('native-frames');
  const shapes: Phaser.GameObjects.Rectangle[] = [];
  const size = { width, height };
  Object.assign(scene.sys, {
    displayList: { queueDepthSort: () => undefined },
    input: {
      enable: (shape: Phaser.GameObjects.Rectangle) => {
        if (shape.input) shape.input.enabled = true;
        else Object.assign(shape, { input: { enabled: true, customHitArea: false, hitArea: new Geometry(0, 0, shape.width, shape.height) } });
      },
      disable: (shape: Phaser.GameObjects.Rectangle) => { if (shape.input) shape.input.enabled = false; },
    },
  });
  Object.assign(scene, {
    scale: size,
    add: {
      rectangle: (...args: [number, number, number, number, number?, number?]) => {
        const shape = new Rectangle(scene, ...args);
        shapes.push(shape);
        return shape;
      },
      text: unmeasured, graphics: unmeasured, image: unmeasured, circle: unmeasured,
    },
  });
  return { scene, shapes, size };
}

function strokeBounds(shape: Phaser.GameObjects.Rectangle) {
  let transform: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
  let path: [number, number, number, number] = [0, 0, 0, 0];
  let painted = { left: 0, right: 0, top: 0, bottom: 0 };
  const context = {
    lineWidth: 0,
    save: () => undefined, restore: () => undefined, fillRect: () => undefined, beginPath: () => undefined,
    setTransform: (...matrix: [number, number, number, number, number, number]) => { transform = matrix; },
    rect: (...rectangle: [number, number, number, number]) => { path = rectangle; },
    stroke: () => {
      const [a, b, c, d, e, f] = transform;
      const [x, y, width, height] = path;
      const half = context.lineWidth / 2;
      const corners = [[x - half, y - half], [x + width + half, y - half],
        [x + width + half, y + height + half], [x - half, y + height + half]] as const;
      const points = corners.map(([px, py]) => ({ x: a * px + c * py + e, y: b * px + d * py + f }));
      painted = { left: Math.min(...points.map((point) => point.x)), right: Math.max(...points.map((point) => point.x)),
        top: Math.min(...points.map((point) => point.y)), bottom: Math.max(...points.map((point) => point.y)) };
    },
  };
  renderCanvas({ currentContext: context, blendModes: ['source-over'], antialias: true }, shape, new Camera(0, 0, 1180, 1180));
  return painted;
}

describe('native inventory rectangle painting', () => {
  it.each([{ width: 390, height: 844, side: 44 }, { width: 1180, height: 820, side: 56 }])('keeps selected and ordinary slot strokes unscaled at $width pixels', ({ width, height, side }) => {
    const host = nativeScene(width, height);
    const bar = addInventoryBar(host.scene, TEXTS.en, vi.fn());
    bar.show({ ...emptyInventory(), selected: 0 }, { slotsVisible: true });
    let right = -Infinity;
    for (const [index, shape] of host.shapes.slice(0, 4).entries()) {
      const stroke = index === 0 ? 4 : 2;
      const painted = strokeBounds(shape);
      expect(painted.right - painted.left).toBeCloseTo(side + stroke, 6);
      expect(painted.bottom - painted.top).toBeCloseTo(side + stroke, 6);
      expect(painted.left).toBeGreaterThan(right);
      expect(shape.geom.width).toBe(side);
      expect(shape.geom.height).toBe(side);
      expect(shape.scaleX).toBe(1); expect(shape.scaleY).toBe(1);
      expect(shape.lineWidth).toBe(stroke); expect(shape.isStroked).toBe(true);
      expect(shape.input?.hitArea.width).toBe(side);
      right = painted.right;
    }
    Object.assign(host.size, { width: 820, height: 1180 });
    bar.show({ ...emptyInventory(), selected: 3 }, { slotsVisible: true });
    for (const [index, shape] of host.shapes.slice(0, 4).entries()) {
      const painted = strokeBounds(shape);
      expect(painted.right - painted.left).toBeCloseTo(index === 3 ? 60 : 58, 6);
      expect(shape.scaleX).toBe(1); expect(shape.scaleY).toBe(1);
      expect(shape.input?.hitArea.width).toBe(56);
    }
  });

  it('paints the independent contextual action with a two-pixel border and native hit geometry', () => {
    const host = nativeScene(390, 844);
    const bar = addInventoryBar(host.scene, TEXTS.en, vi.fn());
    bar.show(emptyInventory(), { slotsVisible: false, action: { label: 'Use item', use: vi.fn() } });
    const action = host.shapes[4];
    expect(action).toBeInstanceOf(Rectangle);
    if (action === undefined) throw new Error('the native action must exist');
    const painted = strokeBounds(action);
    expect(painted.right - painted.left).toBeCloseTo(162, 6);
    expect(painted.bottom - painted.top).toBeCloseTo(46, 6);
    expect(action.scaleX).toBe(1); expect(action.scaleY).toBe(1);
    expect(action.geom.width).toBe(160); expect(action.geom.height).toBe(44);
    expect(action.input?.hitArea.width).toBe(160);
    expect(action.visible).toBe(true); expect(action.isStroked).toBe(true);
  });

  it('resizes the actual takeaway rectangle without magnifying its stroke through rotation', () => {
    const host = nativeScene(390, 844);
    const visit = startMcDonaldsVisit(host.scene, TEXTS.en.mcdonalds, {
      state: { order: { step: 'served', tray: ['burger'], eating: undefined } }, accept: () => false, nearTable: () => true,
    });
    visit.layOut();
    const hit = host.shapes[0];
    expect(hit).toBeInstanceOf(Rectangle);
    if (hit === undefined) throw new Error('the native takeaway must exist');
    let painted = strokeBounds(hit);
    expect(painted.right - painted.left).toBeCloseTo(134, 6);
    expect(painted.bottom - painted.top).toBeCloseTo(46, 6);
    expect(hit.scaleX).toBe(1); expect(hit.scaleY).toBe(1);
    expect(hit.input?.hitArea.width).toBe(132);
    Object.assign(host.size, { width: 1180, height: 820 });
    visit.layOut();
    painted = strokeBounds(hit);
    expect(painted.right - painted.left).toBeCloseTo(182, 6);
    expect(painted.bottom - painted.top).toBeCloseTo(46, 6);
    expect(hit.scaleX).toBe(1); expect(hit.scaleY).toBe(1);
    expect(hit.geom.width).toBe(180); expect(hit.geom.height).toBe(44);
    expect(hit.input?.hitArea.width).toBe(180);
    expect(hit.visible).toBe(true); expect(hit.isStroked).toBe(true);
  });
});
