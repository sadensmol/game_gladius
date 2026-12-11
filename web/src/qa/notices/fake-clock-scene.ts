import { ClockScene } from '../../scenes/clock';

export type WindowSize = { readonly width: number; readonly height: number };
export type Edges = { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };

type Handler = (...args: unknown[]) => unknown;
type Padding = { readonly x?: number; readonly y?: number };
type TextStyle = {
  readonly fontSize?: string | number;
  readonly padding?: Padding;
  readonly wordWrap?: { readonly width?: number };
};

// a rendered line is taller than its font size, and the usual glyph of a sans-serif font is narrower
const LINE_HEIGHT = 1.2;
const GLYPH_WIDTH = 0.6;
const FRAME_MS = 100;

// any method these tests do not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// as in Phaser: the words wrap at the width without the padding, and a word that is wider stays whole
export class FakeText {
  x: number;
  y: number;
  text: string;
  fontSize: number;
  originX = 0;
  originY = 0;
  visible = true;
  alpha = 1;
  interactive = false;
  private padding: { x: number; y: number };
  private wrapWidth: number;

  constructor(x: number, y: number, text: string | readonly string[], style: TextStyle = {}) {
    this.x = x;
    this.y = y;
    this.text = [text].flat().join('\n');
    this.fontSize = Number.parseFloat(String(style.fontSize ?? 16));
    this.padding = { x: style.padding?.x ?? 0, y: style.padding?.y ?? 0 };
    this.wrapWidth = style.wordWrap?.width ?? 0;
  }

  private lines(): readonly string[] {
    const glyph = GLYPH_WIDTH * this.fontSize;
    return this.text.split('\n').flatMap((paragraph) => {
      const lines: string[] = [];
      for (const word of paragraph.split(' ')) {
        const last = lines.at(-1);
        const joined = last === undefined ? word : `${last} ${word}`;
        if (last !== undefined && (this.wrapWidth <= 0 || joined.length * glyph <= this.wrapWidth)) {
          lines[lines.length - 1] = joined;
        } else {
          lines.push(word);
        }
      }
      return lines;
    });
  }

  get width(): number {
    return Math.max(...this.lines().map((line) => line.length)) * GLYPH_WIDTH * this.fontSize + 2 * this.padding.x;
  }

  get height(): number {
    return this.lines().length * LINE_HEIGHT * this.fontSize + 2 * this.padding.y;
  }

  // a phrase can stand on several lines
  get words(): string {
    return this.text.replace(/\s+/g, ' ').trim();
  }

  get edges(): Edges {
    const left = this.x - this.originX * this.width;
    const top = this.y - this.originY * this.height;
    return { left, right: left + this.width, top, bottom: top + this.height };
  }

  handle(): object {
    const set = (changes: object): object => Object.assign(this, changes) && self;
    const shown = (): FakeText => this;
    const self: object = withFallback({
      get text(): string {
        return shown().text;
      },
      get width(): number {
        return shown().width;
      },
      get height(): number {
        return shown().height;
      },
      get visible(): boolean {
        return shown().visible;
      },
      setText: (text: string | readonly string[]) => set({ text: [text].flat().join('\n') }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setX: (x = 0) => set({ x }),
      setY: (y = 0) => set({ y }),
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setFontSize: (size: string | number) => set({ fontSize: Number.parseFloat(String(size)) }),
      setPadding: (padding: Padding | number, y?: number) =>
        set({ padding: typeof padding === 'number' ? { x: padding, y: y ?? padding } : { x: padding.x ?? 0, y: padding.y ?? 0 } }),
      setWordWrapWidth: (wrapWidth: number | null) => set({ wrapWidth: wrapWidth ?? 0 }),
      setVisible: (visible: boolean) => set({ visible }),
      setAlpha: (alpha = 1) => set({ alpha }),
      setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }),
      destroy: () => set({ visible: false, interactive: false }),
    });
    return self;
  }
}

// the layer over the screens of the game, while the intro screen is open
export class FakeClockScene {
  private readonly scene = new ClockScene();
  private readonly texts: FakeText[] = [];
  private readonly resizeHandlers: Handler[] = [];
  private readonly scale: { width: number; height: number };
  private nowMs = 0;

  constructor(size: WindowSize) {
    const registry = new Map<string, unknown>();
    this.scale = withFallback({
      ...size,
      on: (event: string, handler: Handler) => event === 'resize' && this.resizeHandlers.push(handler),
    });
    Object.assign(this.scene, {
      scale: this.scale,
      registry: { get: (key: string) => registry.get(key), set: (key: string, value: unknown) => registry.set(key, value) },
      events: withFallback({}),
      scene: withFallback({ isActive: () => false }),
      add: withFallback({
        text: (x: number, y: number, text: string | readonly string[], style?: TextStyle) => {
          const shown = new FakeText(x, y, text, style);
          this.texts.push(shown);
          return shown.handle();
        },
      }),
    });
    this.scene.create();
  }

  private shown(): readonly FakeText[] {
    return this.texts.filter(({ visible, alpha, words }) => visible && alpha > 0 && words !== '');
  }

  // the clock is the first text of its layer
  clock(): FakeText | undefined {
    return this.shown().find((text) => text === this.texts[0]);
  }

  plates(): readonly FakeText[] {
    return this.shown().filter((text) => text !== this.texts[0]);
  }

  plateWords(): readonly string[] {
    return this.plates().map(({ words }) => words);
  }

  run(ms: number): void {
    for (let passed = 0; passed < ms; passed += FRAME_MS) {
      this.nowMs += FRAME_MS;
      this.scene.update(this.nowMs, FRAME_MS);
    }
  }

  resize({ width, height }: WindowSize): void {
    Object.assign(this.scale, { width, height });
    for (const handler of this.resizeHandlers) {
      handler({ width, height });
    }
  }
}
