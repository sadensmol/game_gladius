import { afterEach, describe, expect, it, vi } from 'vitest';

import { TEXTS } from '../texts';
import { GameSettingsScene } from './game-settings';

vi.mock('phaser', () => ({ Scene: class {} }));

type Size = { readonly width: number; readonly height: number; readonly clockStrip: number };
type Drawn = {
  kind: 'rectangle' | 'text'; text: string; x: number; y: number; width: number; height: number;
  originX: number; originY: number; fontSize: number; stroke: number; interactive: boolean; visible: boolean; parent?: Group;
};
type Group = { x: number; y: number; scaleX: number; scaleY: number };
type Resize = (size: { width: number; height: number }) => void;
const PHONE: Size = { width: 320, height: 480, clockStrip: 30 };
const LANDSCAPE_PHONE: Size = { width: 844, height: 390, clockStrip: 32.75 };
const IPAD: Size = { width: 1180, height: 820, clockStrip: 50 };
const PORTRAIT_IPAD: Size = { width: 820, height: 1180, clockStrip: 45.875 };
const DESKTOP: Size = { width: 1920, height: 1080, clockStrip: 50 };
const WINDOWS = [PHONE, LANDSCAPE_PHONE, IPAD, PORTRAIT_IPAD, DESKTOP];

function fluent<T extends object>(target: T): T {
  const self: T = new Proxy(target, { get: (own, key) => key in own || key === 'then' ? Reflect.get(own, key) : () => self });
  return self;
}

function settingsAt(size: Size, language: keyof typeof TEXTS) {
  const scene = new GameSettingsScene();
  const nodes: Drawn[] = [];
  const resizing = new Set<Resize>();
  let shutdown: (() => void) | undefined;
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? language : null, setItem: () => undefined });
  const draw = (kind: Drawn['kind'], x: number, y: number, width: number, height: number, text = '', fontSize = 28) => {
    const node: Drawn = { kind, x, y, width, height, text, fontSize, originX: 0.5, originY: 0.5, stroke: 0, interactive: false, visible: true };
    nodes.push(node);
    const set = (changes: Partial<Drawn>): object => Object.assign(node, changes) && object;
    const words = (text: string, fontSize: number): object => set({ text, fontSize, width: [...text].length * fontSize * 0.62, height: fontSize * 1.25 });
    const object: object = fluent(Object.assign(node, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x: number, y: number) => set({ x, y }),
      setInteractive: () => set({ interactive: true }),
      setStrokeStyle: (stroke: number) => set({ stroke }),
      setFontSize: (fontSize: string | number) => words(node.text, Number.parseFloat(String(fontSize))),
      setText: (text: string) => words(text, node.fontSize),
      setVisible: (visible: boolean) => set({ visible }),
      destroy: () => set({ visible: false, interactive: false }),
    }));
    if (kind === 'text') words(text, fontSize);
    return object;
  };
  const scale = {
    width: size.width, height: size.height,
    on: (event: string, listener: Resize) => { if (event === 'resize') resizing.add(listener); },
    off: (event: string, listener: Resize) => { if (event === 'resize') resizing.delete(listener); },
  };
  Object.assign(scene, {
    scale, registry: { get: () => undefined }, scene: { wake: () => undefined, stop: () => undefined },
    events: { once: (event: string, listener: () => void) => { if (event === 'shutdown') shutdown = listener; } },
    add: {
      container: (x: number, y: number) => {
        const group: Group = { x, y, scaleX: 1, scaleY: 1 };
        const object: object = fluent(Object.assign(group, {
          add: (children: Drawn | readonly Drawn[]) => {
            for (const child of Array.isArray(children) ? children : [children]) child.parent = group;
            return object;
          },
          setPosition: (x: number, y: number) => Object.assign(group, { x, y }) && object,
          setScale: (scaleX: number, scaleY = scaleX) => Object.assign(group, { scaleX, scaleY }) && object,
        }));
        return object;
      },
      rectangle: (x: number, y: number, width: number, height: number) => draw('rectangle', x, y, width, height),
      text: (x: number, y: number, text: string, style?: { fontSize?: string }) => draw('text', x, y, 0, 0, text, Number.parseFloat(style?.fontSize ?? '28')),
    },
  });
  scene.create();
  return {
    nodes: () => nodes.filter(({ visible }) => visible),
    resize: (size: Size) => { Object.assign(scale, { width: size.width, height: size.height }); for (const listener of resizing) listener(size); },
    listeners: () => resizing.size,
    shutdown: () => shutdown?.(),
  };
}

function bounds(node: Drawn) {
  const parent = node.parent ?? expect.fail('settings content must belong to its transformed column');
  const left = parent.x + parent.scaleX * (node.x - node.originX * node.width - node.stroke / 2);
  const top = parent.y + parent.scaleY * (node.y - node.originY * node.height - node.stroke / 2);
  return {
    left, top,
    right: left + parent.scaleX * (node.width + node.stroke),
    bottom: top + parent.scaleY * (node.height + node.stroke),
  };
}

function expectContained(nodes: readonly Drawn[], size: Size): void {
  const controls = nodes.filter(({ interactive }) => interactive);
  expect(controls, 'two channel switches, Online players and Back').toHaveLength(4);
  for (const node of nodes) {
    const box = bounds(node);
    expect(Object.values(box).every(Number.isFinite), `${size.width}x${size.height}: finite ${node.text || node.kind} bounds`).toBe(true);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(size.width);
    expect(box.top, 'clear of the independently specified clock strip').toBeGreaterThanOrEqual(size.clockStrip);
    expect(box.bottom).toBeLessThanOrEqual(size.height);
    expect(box.right - box.left).toBeGreaterThan(0);
    expect(box.bottom - box.top).toBeGreaterThan(0);
  }
  for (const [index, control] of controls.entries()) {
    const first = bounds(control);
    for (const other of controls.slice(index + 1)) {
      const second = bounds(other);
      expect(first.right <= second.left || second.right <= first.left || first.bottom <= second.top || second.bottom <= first.top, 'controls do not overlap').toBe(true);
    }
  }
}

afterEach(() => vi.unstubAllGlobals());

describe('TECH-138 settings geometry contracts', () => {
  it('keeps translated settings inside phone iPad and desktop bounds below the clock', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      for (const size of WINDOWS) {
        const game = settingsAt(size, language);
        const texts = TEXTS[language];
        expect(game.nodes().filter(({ kind }) => kind === 'text').map(({ text }) => text)).toEqual([
          texts.gameSettings, texts.music, texts.on, texts.soundEffects, texts.on, texts.back, texts.online.title,
        ]);
        expectContained(game.nodes(), size);
        game.shutdown();
      }
    }
  });

  it('recomputes transformed bounds after phone rotation and iPad resize then removes its resize listener', () => {
    const game = settingsAt(DESKTOP, 'uk');
    expectContained(game.nodes(), DESKTOP);
    expect(game.listeners()).toBe(1);
    for (const size of [PHONE, LANDSCAPE_PHONE, PORTRAIT_IPAD, IPAD, DESKTOP]) {
      game.resize(size);
      expectContained(game.nodes(), size);
    }
    game.shutdown();
    expect(game.listeners()).toBe(0);
  });
});
