import { expect } from 'vitest';

import { HEART } from '../../assets';
import { CHARACTER_REGISTRY_KEY, type Character, type Pet } from '../../character';
import { buttonLayout, TrainingScene } from '../../scenes/training';
import { nativeHud } from '../school98/native-hud';

type Handler = (...args: unknown[]) => void;
type Listener = { event: string; handler: Handler; context?: unknown; once: boolean };
type Texture = { url: string; width: number; height: number };
export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
export type Node = {
  kind: string; key: string; x: number; y: number; originX: number; originY: number;
  displayWidth: number; displayHeight: number; visible: boolean; interactive: boolean;
  alpha: number; depth: number; flipX: boolean; angle: number; text: string;
  listeners: Listener[];
};

class Events {
  private listeners: Listener[] = [];
  on(event: string, handler: Handler, context?: unknown): this {
    this.listeners.push({ event, handler, context, once: false });
    return this;
  }
  once(event: string, handler: Handler, context?: unknown): this {
    this.listeners.push({ event, handler, context, once: true });
    return this;
  }
  off(event: string, handler: Handler): this {
    this.listeners = this.listeners.filter((listener) => listener.event !== event || listener.handler !== handler);
    return this;
  }
  emit(event: string, ...args: unknown[]): void {
    const called = this.listeners.filter((listener) => listener.event === event);
    this.listeners = this.listeners.filter((listener) => !listener.once || !called.includes(listener));
    for (const { handler, context } of called) handler.apply(context, args);
  }
}

function fluent<T extends object>(target: T): T {
  const proxy: T = new Proxy(target, {
    get: (own, key) => key in own || key === 'then' ? Reflect.get(own, key) : () => proxy,
  });
  return proxy;
}

export function bounds(node: Node) {
  return {
    left: node.x - node.originX * node.displayWidth,
    top: node.y - node.originY * node.displayHeight,
    width: node.displayWidth,
    height: node.displayHeight,
  };
}

export class HallGame {
  private readonly scene = new TrainingScene();
  private readonly events = new Events();
  private readonly keyboard = new Events();
  private readonly textures = new Map<string, Texture>();
  private readonly nodes: Node[] = [];
  private readonly resizeEvents = new Events();
  private readonly registry = new Map<string, unknown>();
  readonly size: Size;
  readonly launches: string[] = [];
  private now = 0;
  private active = true;
  private readonly updateHud: () => void;
  readonly player: Character;

  constructor(pet: Pet = 'cat', size: Size = { width: 800, height: 600 }) {
    this.size = { ...size };
    this.player = { gender: 'girl', age: 30, name: 'Nika', belt: 'white', kimono: 'blue', floor: 3, pet, petName: 'Home pet' };
    this.registry.set(CHARACTER_REGISTRY_KEY, this.player);
    Object.assign(this.scene, {
      scale: fluent(Object.assign(this.size, {
        on: this.resizeEvents.on.bind(this.resizeEvents), off: this.resizeEvents.off.bind(this.resizeEvents),
      })),
      events: this.events,
      game: { events: new Events() }, input: { keyboard: this.keyboard },
      registry: { get: (key: string) => this.registry.get(key), has: (key: string) => this.registry.has(key) },
      load: fluent({ svg: (key: string, url: string, size?: Size) => {
        if (!this.textures.has(key)) this.textures.set(key, { url, width: size?.width ?? 1, height: size?.height ?? 1 });
      } }),
      cache: { audio: { exists: () => false } }, sound: fluent({}), tweens: fluent({}),
      add: fluent({
        image: (x: number, y: number, key: string) => {
          const texture = this.textures.get(key);
          expect(texture, `preloaded image ${key}`).toBeDefined();
          return this.draw({ kind: 'image', x, y, key, displayWidth: texture?.width, displayHeight: texture?.height });
        },
        circle: (x = 0, y = 0, radius = 1) => this.draw({ kind: 'circle', x, y, displayWidth: radius * 2, displayHeight: radius * 2 }),
        rectangle: (x = 0, y = 0, width = 1, height = 1) => this.draw({ kind: 'rectangle', x, y, displayWidth: width, displayHeight: height }),
        triangle: () => this.draw({ kind: 'triangle' }), graphics: () => this.draw({ kind: 'graphics' }),
        text: (x: number, y: number, text: string) => this.draw({ kind: 'text', x, y, text }),
      }),
      scene: fluent({
        sleep: () => { this.active = false; this.events.emit('sleep'); },
        launch: (key: string) => this.launches.push(key),
      }),
    });
    const hud = nativeHud(this.scene);
    Object.assign(this.scene, { scene: hud.plugin });
    this.updateHud = hud.update;
    this.scene.init({ room: 'hall' });
    this.scene.preload();
    this.scene.create({ room: 'hall' });
  }

  private draw(own: Partial<Node>): object {
    const node: Node = {
      kind: '', key: '', x: 0, y: 0, originX: 0.5, originY: 0.5,
      displayWidth: 1, displayHeight: 1, visible: true, interactive: false,
      alpha: 1, depth: 0, flipX: false, angle: 0, text: '', listeners: [], ...own,
    };
    this.nodes.push(node);
    const width = node.displayWidth;
    const height = node.displayHeight;
    const set = (changes: Partial<Node>): object => Object.assign(node, changes) && object;
    const object: object = fluent(Object.assign(node, {
      setPosition: (x: number, y: number) => set({ x, y }), setX: (x: number) => set({ x }), setY: (y: number) => set({ y }),
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: x * width, displayHeight: y * height }),
      setVisible: (visible: boolean) => set({ visible }), setAlpha: (alpha: number) => set({ alpha }),
      setDepth: (depth: number) => set({ depth }), setFlipX: (flipX: boolean) => set({ flipX }),
      setAngle: (angle: number) => set({ angle }), setRotation: (radians: number) => set({ angle: radians * 180 / Math.PI }),
      setInteractive: () => set({ interactive: true }), disableInteractive: () => set({ interactive: false }),
      setTexture: (key: string) => {
        expect(this.textures.has(key), `preloaded replacement ${key}`).toBe(true);
        const old = this.textures.get(node.key);
        const next = this.textures.get(key);
        return set({ key, displayWidth: node.displayWidth * (next?.width ?? 1) / (old?.width ?? 1), displayHeight: node.displayHeight * (next?.height ?? 1) / (old?.height ?? 1) });
      },
      setText: (text: string) => set({ text }),
      destroy: () => set({ visible: false, interactive: false }),
      on: (event: string, handler: Handler, context?: unknown) => {
        node.listeners.push({ event, handler, context, once: false });
        return object;
      },
    }));
    Object.defineProperties(node, {
      width: { get: () => node.kind === 'text' ? node.text.length * 10 : node.displayWidth },
      height: { get: () => node.displayHeight },
    });
    return object;
  }

  shown(): Node[] {
    return this.nodes.filter(({ visible, alpha }) => visible && alpha > 0).sort((a, b) => a.depth - b.depth);
  }

  pets(): Node[] {
    return this.shown().filter(({ kind, key }) => kind === 'image' && /pet-(cat|dog|rabbit)/.test(key));
  }

  pet(): Node {
    const pets = this.pets();
    expect(pets, 'one selected household pet body').toHaveLength(1);
    return pets[0] ?? expect.fail('missing household pet');
  }

  hearts(): Node[] {
    return this.shown().filter(({ key }) => key === HEART.key);
  }

  petHand(): Node | undefined {
    const box = bounds(this.pet());
    return this.shown().find((node) => node.kind === 'circle' && node.interactive &&
      node.x >= box.left && node.x <= box.left + box.width && node.y >= box.top && node.y <= box.top + box.height);
  }

  run(ms: number, frameMs = 20): void {
    for (let elapsed = 0; elapsed < ms;) {
      const delta = Math.min(frameMs, ms - elapsed);
      elapsed += delta; this.now += delta;
      if (this.active) this.scene.update(this.now, delta);
      this.updateHud();
    }
  }

  tap(point: Point): void {
    const node = this.shown().filter((node) => node.interactive && Math.hypot(node.x - point.x, node.y - point.y) <= node.displayWidth / 2).at(-1);
    for (const event of ['pointerdown', 'pointerup']) {
      for (const { handler, context } of node?.listeners.filter((listener) => listener.event === event) ?? []) {
        handler.call(context, { id: 1, pointerId: 11 }, 0, 0, { stopPropagation: () => undefined });
      }
    }
  }

  key(code: string, tagName?: string): void {
    for (const type of ['keydown', 'keyup']) this.keyboard.emit(type, {
      type, code, key: code === 'Space' ? ' ' : code, repeat: false,
      altKey: false, ctrlKey: false, metaKey: false, target: tagName === undefined ? null : { tagName },
    });
  }

  approach(): void {
    for (let frame = 0; frame < 500; frame += 1) {
      const body = this.shown().find(({ key }) => /^room-girl(-moving-(front|side))?$/.test(key)) ?? expect.fail('missing player');
      const middle = body.x + (0.5 - body.originX) * body.displayWidth;
      const pet = bounds(this.pet());
      const destination = pet.left + pet.width / 2;
      if (Math.abs(middle - destination) <= 8 && this.petHand() !== undefined) return;
      const code = middle < destination ? 'ArrowRight' : 'ArrowLeft';
      this.keyboard.emit('keydown', { type: 'keydown', code, key: code, repeat: false, target: null });
      this.run(20);
      this.keyboard.emit('keyup', { type: 'keyup', code, key: code, target: null });
    }
    expect.fail('player never reached the live pet');
  }

  settings(name: 'settings' | 'gameSettings'): void {
    this.tap(buttonLayout(this.size.width, this.size.height)[name]);
    expect(this.active, `sleep through ${name}`).toBe(false);
  }

  wake(edit: Partial<Character> = {}): void {
    const current = this.registry.get(CHARACTER_REGISTRY_KEY);
    expect(current).toBeDefined();
    this.registry.set(CHARACTER_REGISTRY_KEY, { ...this.player, ...edit });
    this.active = true;
    this.events.emit('wake');
  }

  resize(size: Size): void {
    Object.assign(this.size, size);
    this.resizeEvents.emit('resize', size);
  }
}
