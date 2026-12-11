import { expect, vi } from 'vitest';

import { CharacterSetupScene } from '../../scenes/character-setup';

type Handler = (...args: unknown[]) => unknown;
type Item = {
  readonly kind: 'rectangle' | 'image' | 'text' | 'other';
  readonly x: number;
  readonly y: number;
  // the key of a picture, or the words of a text
  readonly name: string;
  readonly pointerDown: Handler[];
};
type Field = { value: string; readonly type: (words: string) => void };

const NONE_MARK = 'Ø';

// any method these tests do not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function inputElement(): object {
  const handlers: Handler[] = [];
  const field = {
    value: '',
    style: { cssText: '' },
    addEventListener: (event: string, handler: Handler) => event === 'input' && handlers.push(handler),
    type: (words: string) => {
      field.value = words;
      for (const handler of handlers) {
        handler();
      }
    },
  };
  // the screen writes the type of the input, and the test types in it
  return new Proxy(field, { set: (target, property, value) => property === 'type' || Reflect.set(target, property, value) });
}

// the device of the test keeps nothing, so the screen opens as on a first launch
export function stubDevice(): void {
  vi.stubGlobal('document', { createElement: inputElement });
  vi.stubGlobal('localStorage', undefined);
}

export class FakeSetupScreen {
  // the keys of the screens opened after this one
  readonly started: string[] = [];
  readonly registry = new Map<string, unknown>();
  private readonly items: Item[] = [];
  private readonly fields: Field[] = [];
  private readonly shutdownHandlers: Handler[] = [];

  constructor() {
    const scene = new CharacterSetupScene();
    const draw = (kind: Item['kind'], x = 0, y = 0, name = ''): object => {
      const item: Item = { kind, x, y, name, pointerDown: [] };
      this.items.push(item);
      const self: object = withFallback({
        x,
        y,
        width: 0,
        height: 0,
        on: (event: string, handler: Handler) => event === 'pointerdown' && item.pointerDown.push(handler) && self,
      });
      return self;
    };
    const listen = (event: string, handler: Handler): unknown => event === 'shutdown' && this.shutdownHandlers.push(handler);
    Object.assign(scene, {
      add: withFallback({
        rectangle: (x: number, y: number) => draw('rectangle', x, y),
        image: (x: number, y: number, key: string) => draw('image', x, y, key),
        text: (x: number, y: number, words: string) => draw('text', x, y, words),
        circle: (x: number, y: number) => draw('other', x, y),
        container: (x: number, y: number) => draw('other', x, y),
        dom: (x: number, y: number, field: Field) => {
          this.fields.push(field);
          return draw('other', x, y);
        },
      }),
      load: withFallback({}),
      scale: withFallback({ width: 720, height: 1280 }),
      events: withFallback({ on: listen, once: listen }),
      input: withFallback({}),
      tweens: withFallback({}),
      registry: { set: (key: string, value: unknown) => this.registry.set(key, value), get: (key: string) => this.registry.get(key) },
      scene: withFallback({
        start: (key: string) => {
          this.started.push(key);
          for (const handler of this.shutdownHandlers) {
            handler();
          }
        },
      }),
    });
    scene.preload();
    scene.create();
  }

  private find(kind: Item['kind'], name: string, isThere: (item: Item) => boolean = () => true): Item {
    const found = this.items.find((item) => item.kind === kind && item.name === name && isThere(item));
    if (found === undefined) {
      throw new Error(`the screen does not show the ${kind} ${name}`);
    }
    return found;
  }

  // the box under a picture or a text takes the tap
  private tapAt({ x, y }: Item): void {
    const box = this.items.find((item) => item.kind === 'rectangle' && item.x === x && item.y === y && item.pointerDown.length > 0);
    expect(box, `a box that takes a tap at (${x}, ${y})`).toBeDefined();
    for (const handler of box?.pointerDown ?? []) {
      handler({ isDown: true }, 0, 0);
    }
  }

  tapPicture({ key }: { readonly key: string }): void {
    this.tapAt(this.find('image', key));
  }

  // the "no …" box in the line of the picture
  tapNoneBeside({ key }: { readonly key: string }): void {
    const { y } = this.find('image', key);
    this.tapAt(this.find('text', NONE_MARK, (item) => item.y === y));
  }

  tapText(words: string): void {
    this.tapAt(this.find('text', words));
  }

  typeName(words: string): void {
    this.fields[0]?.type(words);
  }

  typePetName(words: string): void {
    this.fields[1]?.type(words);
  }
}
