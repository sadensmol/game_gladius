import { expect, vi } from 'vitest';

import { CharacterSetupScene } from '../../scenes/character-setup';

// at the size of the design column a tap lands at the column point it names
const WIDTH = 720;
const HEIGHT = 1280;
const FINGER = { id: 1, pointerId: 11, isDown: true };

type Handler = (...args: unknown[]) => void;
type Listener = { readonly event: string; readonly handler: Handler; readonly context: unknown };

type Node = {
  readonly kind: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
  scale: number;
  depth: number;
  alpha: number;
  fontSize: number;
  text: string;
  visible: boolean;
  interactive: boolean;
  parent: Node | undefined;
  children: Node[];
  listeners: Listener[];
};

// this device: the saved answers stay for the next screen
export type Device = { readonly language: string; readonly saved: Map<string, string> };

export function newDevice(language = 'ka', draft?: object): Device {
  const saved = new Map([['gladius.language', language]]);
  if (draft !== undefined) {
    saved.set('gladius.character', JSON.stringify(draft));
  }
  return { language, saved };
}

export function useDevice({ saved }: Device): void {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, String(value)),
    removeItem: (key: string) => saved.delete(key),
  });
  vi.stubGlobal('document', {
    createElement: () => ({ value: '', style: { cssText: '' }, addEventListener: () => undefined, blur: () => undefined, focus: () => undefined }),
  });
}

// the character setup screen as Phaser runs it: what is in a container moves, hides and lies over other things with it
export class FakeSetup {
  private roots: Node[] = [];
  private readonly handles = new Map<unknown, Node>();
  private readonly screenListeners: Listener[] = [];

  constructor(device: Device) {
    useDevice(device);
    const evented = { on: () => evented, once: () => evented, off: () => evented };
    const input = {
      on: (event: string, handler: Handler, context?: unknown) => this.screenListeners.push({ event, handler, context }) && input,
      once: () => input,
      off: () => input,
    };
    const box = (kind: string) => (x = 0, y = 0, width = 0, height = 0) => this.add(kind, { x, y, width, height });
    const scene = new CharacterSetupScene();
    Object.assign(scene, {
      add: {
        container: (x = 0, y = 0, children: readonly unknown[] = []) => {
          const handle = this.add('container', { x, y, originX: 0, originY: 0 });
          for (const child of children) {
            this.moveInto(handle, child);
          }
          return handle;
        },
        rectangle: box('rectangle'),
        zone: box('zone'),
        circle: (x = 0, y = 0, radius = 0) => this.add('circle', { x, y, width: 2 * radius, height: 2 * radius }),
        triangle: (x = 0, y = 0) => this.add('triangle', { x, y }),
        image: (x = 0, y = 0) => this.add('image', { x, y }),
        graphics: () => this.add('graphics', {}),
        text: (x = 0, y = 0, text: string | number = '', style?: { readonly fontSize?: string | number }) =>
          this.add('text', { x, y, originX: 0, originY: 0, text: String(text), fontSize: Number.parseFloat(String(style?.fontSize ?? 16)) }),
        dom: (x = 0, y = 0) => this.add('dom', { x, y }),
      },
      load: { svg: () => undefined, image: () => undefined },
      scale: { width: WIDTH, height: HEIGHT, ...evented },
      events: evented,
      input,
      tweens: { add: () => undefined, killTweensOf: () => undefined },
      registry: { set: () => undefined, get: () => undefined, has: () => false },
      scene: { start: () => undefined },
    });
    scene.preload();
    scene.create();
  }

  private nodeOf(handle: unknown): Node | undefined {
    return this.handles.get(handle);
  }

  private moveInto(container: unknown, child: unknown): void {
    const parent = this.nodeOf(container);
    const node = this.nodeOf(child);
    if (parent === undefined || node === undefined) {
      return;
    }
    this.takeOut(node);
    node.parent = parent;
    parent.children.push(node);
  }

  private takeOut(node: Node): void {
    if (node.parent === undefined) {
      this.roots = this.roots.filter((root) => root !== node);
    } else {
      node.parent.children = node.parent.children.filter((child) => child !== node);
    }
    node.parent = undefined;
  }

  private add(kind: string, own: Partial<Node>): object {
    const node: Node = {
      kind,
      x: 0,
      y: 0,
      originX: 0.5,
      originY: 0.5,
      width: 0,
      height: 0,
      scale: 1,
      depth: 0,
      alpha: 1,
      fontSize: 16,
      text: '',
      visible: true,
      interactive: false,
      parent: undefined,
      children: [],
      listeners: [],
      ...own,
    };
    this.roots.push(node);
    const set = (changes: Partial<Node>): object => Object.assign(node, changes) && self;
    const list = (items: unknown): readonly unknown[] => (Array.isArray(items) ? items : [items]);
    const methods: Readonly<Record<string, (...args: never[]) => object>> = {
      setPosition: (x = 0, y: number = x) => set({ x, y }),
      setX: (x: number) => set({ x }),
      setY: (y: number) => set({ y }),
      setOrigin: (originX = 0.5, originY: number = originX) => set({ originX, originY }),
      setDisplaySize: (width: number, height: number) => set({ width, height }),
      setSize: (width: number, height: number) => set({ width, height }),
      setScale: (scale: number) => set({ scale }),
      setDepth: (depth: number) => set({ depth }),
      setAlpha: (alpha = 1) => set({ alpha }),
      setVisible: (visible: boolean) => set({ visible }),
      setText: (text: string | number) => set({ text: String(text) }),
      setFontSize: (size: string | number) => set({ fontSize: Number.parseFloat(String(size)) }),
      setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }),
      removeInteractive: () => set({ interactive: false }),
      on: (event: string, handler: Handler, context?: unknown) => {
        node.listeners.push({ event, handler, context });
        return self;
      },
      add: (items: unknown) => {
        for (const item of list(items)) {
          this.moveInto(self, item);
        }
        return self;
      },
      destroy: () => {
        this.takeOut(node);
        return self;
      },
    };
    const self: object = new Proxy(node, {
      get: (target, property) => {
        const method = methods[String(property)];
        if (method !== undefined) {
          return method;
        }
        if (target.kind === 'text' && (property === 'width' || property === 'height')) {
          return property === 'width' ? 0.6 * target.fontSize * target.text.length : 1.2 * target.fontSize;
        }
        return property in target || property === 'then' ? Reflect.get(target, property) : () => self;
      },
    });
    this.handles.set(self, node);
    return self;
  }

  // what the player sees, back to front, where a container stands for what is in it
  private shown(): readonly Node[] {
    const inOrder = (node: Node): readonly Node[] => {
      if (!node.visible || node.alpha === 0) {
        return [];
      }
      return node.kind === 'container' ? node.children.flatMap(inOrder) : [node];
    };
    return [...this.roots].sort((a, b) => a.depth - b.depth).flatMap(inOrder);
  }

  private boxOf(node: Node): { readonly left: number; readonly top: number; readonly width: number; readonly height: number } {
    const isText = node.kind === 'text';
    let width = node.scale * (isText ? 0.6 * node.fontSize * node.text.length : node.width);
    let height = node.scale * (isText ? 1.2 * node.fontSize : node.height);
    let left = node.x - node.originX * width;
    let top = node.y - node.originY * height;
    for (let parent = node.parent; parent !== undefined; parent = parent.parent) {
      left = parent.x + parent.scale * left;
      top = parent.y + parent.scale * top;
      width *= parent.scale;
      height *= parent.scale;
    }
    return { left, top, width, height };
  }

  texts(): readonly string[] {
    return this.shown().flatMap(({ kind, text }) => (kind === 'text' && text !== '' ? [text.replace(/\s+/g, ' ')] : []));
  }

  // a tap on the middle of these words, which only the top object there takes
  tapText(text: string): void {
    const words = this.shown().filter((node) => node.kind === 'text' && node.text.replace(/\s+/g, ' ') === text).at(-1);
    expect(words, `the words "${text}"`).toBeDefined();
    if (words === undefined) {
      return;
    }
    const { left, top, width, height } = this.boxOf(words);
    const x = left + width / 2;
    const y = top + height / 2;
    const target = this.shown()
      .filter((node) => {
        const box = this.boxOf(node);
        return node.interactive && x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;
      })
      .at(-1);
    expect(target, `a button under "${text}"`).toBeDefined();
    for (const { event, handler, context } of [...(target?.listeners ?? []), ...this.screenListeners]) {
      if (event === 'pointerdown' || event === 'pointerup') {
        handler.call(context, FINGER, 0, 0, { stopPropagation: () => undefined });
      }
    }
  }
}
