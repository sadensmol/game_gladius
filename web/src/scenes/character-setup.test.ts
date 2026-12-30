import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AGE_CHEEKS,
  AGE_HEADBAND,
  AGE_LAUGH_LINES,
  AGE_SMILE,
  BOY,
  BOY_BEARD,
  BOY_GI,
  BOY_HAIR,
  BOY_NO_GI,
  BOY_STUBBLE,
  GIRL,
  GIRL_BRAIDS,
  GIRL_BUN,
  GIRL_GI,
  GIRL_HAIR,
  GIRL_NO_GI,
  GIRL_PONYTAIL,
  WORN_BELT_GREY_WHITE,
  WORN_BELT_WHITE,
} from '../assets';
import {
  ADULT_AGE,
  AGE_MAX,
  AGE_MIN,
  type CharacterDraft,
  CHARACTER_REGISTRY_KEY,
  FLOORS,
  HOME_STOPS,
  KIMONO_COLORS,
  NAME_MAX_LENGTH,
} from '../character';
import { loadCharacterDraft } from '../character-memory';
import { type Language, LANGUAGES } from '../language';
import { TEXTS } from '../texts';
import { clearLog, noticeNow, shownNotices } from '../test-support/native-hud';
import { stubStorage } from '../test-support/storage';
import { characterSetupLayout, CharacterSetupScene, type SetupPart } from './character-setup';
import { clockStripHeight } from './clock-place';
import type { Box } from './room-geometry';
import { TRAINING_SCENE_KEY } from './scene-keys';
import { windowOrientation } from './window-orientation';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) {} },
}));

type Handler = (...args: unknown[]) => void;
type FakeField = {
  type: string;
  maxLength: number;
  value: string;
  autocomplete: string;
  style: { cssText: string };
  blurred: number;
  listeners: Record<string, Handler[]>;
  addEventListener: (event: string, fn: Handler) => void;
  blur: () => void;
  typeText: (text: string) => void;
};
type Node = {
  kind: 'container' | 'rectangle' | 'circle' | 'image' | 'text' | 'dom';
  key: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  fontSize: number;
  originX: number;
  originY: number;
  alpha: number;
  tint: number | undefined;
  visible: boolean;
  destroyed: boolean;
  strokeWidth: number;
  parent: Node | undefined;
  children: Node[];
  listeners: { event: string; fn: Handler }[];
  field?: FakeField;
};

function openSetup(opts: {
  language?: Language;
  draft?: CharacterDraft;
  resumeTraining?: boolean;
  width?: number;
  height?: number;
} = {}) {
  clearLog();
  const storage = stubStorage({
    ...(opts.language ? { 'gladius.language': opts.language } : {}),
    ...(opts.draft ? { 'gladius.character': JSON.stringify(opts.draft) } : {}),
  });
  const fields: FakeField[] = [];
  vi.stubGlobal('document', {
    createElement: () => {
      const field: FakeField = {
        type: '', maxLength: 0, value: '', autocomplete: '', style: { cssText: '' }, blurred: 0, listeners: {},
        addEventListener: (event, fn) => { (field.listeners[event] ??= []).push(fn); },
        blur: () => { field.blurred += 1; },
        typeText: (text: string) => {
          field.value = text;
          for (const fn of field.listeners.input ?? []) fn();
        },
      };
      fields.push(field);
      return field;
    },
  });

  const nodes: Node[] = [];
  const handles = new Map<unknown, Node>();
  const loaded: string[] = [];
  const registry = new Map<string, unknown>();
  const starts: { key: string; data: unknown }[] = [];
  const wakes: string[] = [];
  let stops = 0;
  let cameraBg: string | undefined;
  const scaleListeners: Handler[] = [];
  const shutdownListeners: Handler[] = [];
  const inputListeners: Handler[] = [];
  const tweens: { targets: Record<string, number>; heightShare: number; onUpdate?: () => void }[] = [];
  let killedTweens = 0;

  const makeNode = (init: Partial<Node> & Pick<Node, 'kind'>) => {
    const node: Node = {
      key: '', text: '', x: 0, y: 0, width: 0, height: 0, scale: 1, fontSize: 16,
      originX: init.kind === 'text' ? 0 : 0.5, originY: init.kind === 'text' ? 0 : 0.5, alpha: 1, tint: undefined,
      visible: true, destroyed: false, strokeWidth: 0, parent: undefined, children: [], listeners: [],
      ...init,
    };
    nodes.push(node);
    const api: Record<string, unknown> = {
      get x() { return node.x; },
      get y() { return node.y; },
      get width() { return node.kind === 'text' ? [...node.text].length * 0.6 * node.fontSize : node.width; },
      add: (child: unknown) => {
        const list = Array.isArray(child) ? child : [child];
        for (const item of list) {
          const target = handles.get(item);
          if (target) {
            target.parent = node;
            node.children.push(target);
          }
        }
        return handle;
      },
      setPosition: (x: number, y: number) => { node.x = x; node.y = y; return handle; },
      setScale: (s: number) => { node.scale = s; return handle; },
      setDisplaySize: (w: number, h: number) => { node.width = w; node.height = h; return handle; },
      setSize: (w: number, h: number) => { node.width = w; node.height = h; return handle; },
      setOrigin: (ox = 0.5, oy = ox) => { node.originX = ox; node.originY = oy; return handle; },
      setAlpha: (a: number) => { node.alpha = a; return handle; },
      setTint: (t: number) => { node.tint = t; return handle; },
      setVisible: (v: boolean) => { node.visible = v; return handle; },
      setStrokeStyle: (w: number) => { node.strokeWidth = w; return handle; },
      setText: (t: string) => { node.text = t; return handle; },
      setFontSize: (size: string | number) => { node.fontSize = Number.parseFloat(String(size)); return handle; },
      setInteractive: () => handle,
      on: (event: string, fn: Handler) => { node.listeners.push({ event, fn }); return handle; },
      destroy: () => {
        node.destroyed = true;
        for (const child of node.children) child.destroyed = true;
      },
    };
    const handle: object = new Proxy(api, { get: (own, key) => (key in own || key === 'then' ? Reflect.get(own, key) : () => handle) });
    handles.set(handle, node);
    return handle;
  };

  const windowSize = { width: opts.width ?? 720, height: opts.height ?? 1280 };
  const scene = new CharacterSetupScene();
  Object.assign(scene, {
    cameras: { main: { setBackgroundColor: (c: string) => { cameraBg = c; } } },
    load: { svg: (key: string) => loaded.push(key) },
    add: {
      container: (x = 0, y = 0) => makeNode({ kind: 'container', x, y }),
      rectangle: (x: number, y: number, width: number, height: number) => makeNode({ kind: 'rectangle', x, y, width, height }),
      circle: (x: number, y: number, r: number) => makeNode({ kind: 'circle', x, y, width: r * 2, height: r * 2 }),
      image: (x: number, y: number, key: string) => makeNode({ kind: 'image', x, y, key }),
      text: (x: number, y: number, text: string, style?: { fontSize?: string }) =>
        makeNode({ kind: 'text', x, y, text, fontSize: Number.parseFloat(style?.fontSize ?? '16') }),
      dom: (x: number, y: number, field: FakeField) => makeNode({ kind: 'dom', x, y, field }),
      graphics: () => {
        const drawing: object = new Proxy({}, { get: () => () => drawing });
        return drawing;
      },
    },
    tweens: {
      killTweensOf: () => { killedTweens += 1; },
      add: (cfg: { targets: Record<string, number>; heightShare: number; onActive?: (t: { update: (n: number) => void }) => void; onUpdate?: () => void }) => {
        tweens.push(cfg);
        cfg.onActive?.({ update: () => { cfg.targets.heightShare = cfg.heightShare; cfg.onUpdate?.(); } });
      },
    },
    scale: Object.assign(windowSize, {
      on: (_e: string, fn: Handler) => { scaleListeners.push(fn); },
      off: (_e: string, fn: Handler) => {
        const idx = scaleListeners.indexOf(fn);
        if (idx >= 0) scaleListeners.splice(idx, 1);
      },
    }),
    events: { once: (_e: string, fn: Handler) => { shutdownListeners.push(fn); } },
    input: { on: (_e: string, fn: Handler) => { inputListeners.push(fn); } },
    registry: { set: (k: string, v: unknown) => registry.set(k, v) },
    scene: {
      start: (key: string, data?: unknown) => starts.push({ key, data }),
      wake: (key: string) => wakes.push(key),
      stop: () => { stops += 1; },
    },
  });

  scene.preload();
  scene.create(opts.resumeTraining === undefined ? undefined : { resumeTraining: opts.resumeTraining });

  const isVisible = (n: Node): boolean => !n.destroyed && n.visible && (n.parent === undefined || isVisible(n.parent));
  const tapAt = (x: number, y: number, event: 'pointerdown' | 'pointerup' = 'pointerdown', extraArgs: unknown[] = []) => {
    const hit = [...nodes].reverse().find((n) =>
      n.kind === 'rectangle' && isVisible(n) && n.listeners.some((l) => l.event === event) &&
      Math.abs(n.x - x) <= n.width / 2 && Math.abs(n.y - y) <= n.height / 2,
    );
    expect(hit, `tappable rect at (${x}, ${y}) for ${event}`).toBeDefined();
    for (const l of hit!.listeners.filter((item) => item.event === event)) l.fn(...extraArgs);
  };
  const visibleImagesAt = (x: number) =>
    nodes.filter((n) => n.kind === 'image' && isVisible(n) && Math.abs(n.x - x) < 1);
  const domNodes = () => nodes.filter((n) => n.kind === 'dom');
  const worldScale = (n: Node): number => n.scale * (n.parent === undefined ? 1 : worldScale(n.parent));
  const worldPoint = (n: Node): { x: number; y: number } => {
    if (n.parent === undefined) return { x: n.x, y: n.y };
    const origin = worldPoint(n.parent);
    const scale = worldScale(n.parent);
    return { x: origin.x + scale * n.x, y: origin.y + scale * n.y };
  };
  const worldBox = (n: Node): Box => {
    const { x, y } = worldPoint(n);
    const scale = worldScale(n);
    const width = scale * (n.kind === 'text' ? [...n.text].length * 0.6 * n.fontSize : n.width);
    const height = scale * (n.kind === 'text' ? 1.2 * n.fontSize : n.height);
    return { x: x - n.originX * width, y: y - n.originY * height, width, height };
  };
  const shownPx = (n: Node): number => {
    if (n.kind !== 'dom') return n.fontSize * worldScale(n);
    const css = /font-size:\s*([\d.]+)px/.exec(n.field?.style.cssText ?? '');
    return Number.parseFloat(css?.[1] ?? '0') * worldScale(n);
  };
  const tapWorld = (x: number, y: number, event: 'pointerdown' | 'pointerup' = 'pointerdown') => {
    const hit = [...nodes].reverse().find((n) => {
      if (n.kind !== 'rectangle' || !isVisible(n) || !n.listeners.some((l) => l.event === event)) return false;
      const box = worldBox(n);
      return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
    });
    expect(hit, `tappable rect at window (${x}, ${y}) for ${event}`).toBeDefined();
    for (const l of hit!.listeners.filter((item) => item.event === event)) l.fn();
  };

  return {
    storage, nodes, loaded, fields, registry, starts, wakes, tweens, scaleListeners,
    cameraBg: () => cameraBg,
    stops: () => stops,
    killedTweens: () => killedTweens,
    nameField: () => fields[0]!,
    petNameField: () => fields[1]!,
    nameDom: () => domNodes()[0]!,
    petNameDom: () => domNodes()[1]!,
    visibleTexts: () => nodes.filter((n) => n.kind === 'text' && isVisible(n)).map((n) => n.text),
    visibleNodes: () => nodes.filter(isVisible),
    worldBox,
    worldPoint,
    shownPx,
    tapWorld,
    girlLayers: () => visibleImagesAt(190),
    boyLayers: () => visibleImagesAt(530),
    readyAlpha: () => nodes.find((n) => n.kind === 'rectangle' && n.x === 560 && n.y === 1190)!.alpha,
    tapAt,
    tapCanvas: () => { for (const fn of inputListeners) fn(); },
    pickAge: (age: number, mode: 'down' | 'drag' | 'hover' = 'down') => {
      const localX = ((age - AGE_MIN) / (AGE_MAX - AGE_MIN)) * 270;
      const track = nodes.find((n) => n.kind === 'rectangle' && n.x === 545 && n.y === 400)!;
      if (mode === 'down') {
        for (const l of track.listeners.filter((item) => item.event === 'pointerdown')) l.fn({ isDown: true }, localX);
      } else {
        for (const l of track.listeners.filter((item) => item.event === 'pointermove')) l.fn({ isDown: mode === 'drag' }, localX);
      }
    },
    resize: (width: number, height: number) => {
      Object.assign(windowSize, { width, height });
      for (const fn of [...scaleListeners]) fn({ width, height });
    },
    shutdown: () => { for (const fn of shutdownListeners.splice(0)) fn(); },
  };
}

describe('CharacterSetupScene', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('preloads all 25 character assets, applies first-launch defaults to both figures immediately, and saves edits', () => {
    const setup = openSetup({ language: 'en' });
    expect(setup.loaded).toHaveLength(25);
    expect(setup.readyAlpha()).toBeCloseTo(0.35);
    expect(setup.nameField().maxLength).toBe(NAME_MAX_LENGTH);
    expect(setup.petNameDom().visible).toBe(false);
    expect(setup.visibleTexts()).toContain(TEXTS.en.stations.varketili);

    const girlKeys = setup.girlLayers().map((n) => n.key);
    const boyKeys = setup.boyLayers().map((n) => n.key);
    expect(girlKeys).toEqual(expect.arrayContaining([GIRL_GI.key, WORN_BELT_WHITE.key, GIRL_BRAIDS.key, AGE_SMILE.key]));
    expect(boyKeys).toEqual(expect.arrayContaining([BOY_GI.key, WORN_BELT_WHITE.key, AGE_SMILE.key]));
    expect(setup.girlLayers().find((n) => n.key === GIRL_GI.key)?.tint).toBe(KIMONO_COLORS.find((c) => c.key === 'black')?.hex);
    expect(setup.tweens).toHaveLength(0);
  });

  it('updates both preview figures live across belt, kimono, no-kimono notice, floor, and age slider drags', () => {
    const setup = openSetup({ language: 'en' });
    setup.tapAt(400, 620); // grey-white belt
    expect(setup.boyLayers().map((n) => n.key)).toContain(WORN_BELT_GREY_WHITE.key);

    setup.tapAt(527, 900); // no kimono -> shows noKimono notice and rash guard
    expect(noticeNow()).toBe('noKimono');
    expect(setup.girlLayers().map((n) => n.key)).toContain(GIRL_NO_GI.key);
    expect(setup.boyLayers().map((n) => n.key)).toContain(BOY_NO_GI.key);

    setup.tapAt(527 + 54, 900); // white kimono clears notice
    expect(noticeNow()).toBeUndefined();
    expect(setup.girlLayers().map((n) => n.key)).toContain(GIRL_GI.key);

    setup.pickAge(4, 'down');
    expect(setup.girlLayers().map((n) => n.key)).toEqual(expect.arrayContaining([GIRL_BRAIDS.key, AGE_CHEEKS.key, AGE_SMILE.key]));
    expect(setup.tweens.length).toBeGreaterThan(0);

    setup.pickAge(15, 'hover'); // pointer not down -> ignored
    expect(loadCharacterDraft().age).toBe(4);

    setup.pickAge(22, 'drag');
    expect(setup.girlLayers().map((n) => n.key)).toContain(GIRL_PONYTAIL.key);
    expect(setup.boyLayers().map((n) => n.key)).toContain(BOY_STUBBLE.key);
    expect(setup.killedTweens()).toBeGreaterThan(0);

    setup.pickAge(47, 'drag');
    expect(setup.girlLayers().map((n) => n.key)).toEqual(expect.arrayContaining([GIRL_BUN.key, AGE_LAUGH_LINES.key]));
    expect(setup.boyLayers().map((n) => n.key)).toEqual(expect.arrayContaining([BOY_BEARD.key, AGE_LAUGH_LINES.key]));

    setup.pickAge(15, 'down');
    expect(setup.girlLayers().map((n) => n.key)).toContain(AGE_HEADBAND.key);

    for (const floor of FLOORS) {
      setup.tapAt(615, 776 - (floor - 1) * 56);
      expect(loadCharacterDraft().floor).toBe(floor);
    }
  });

  it('reports missing answers on Ready tap, toggles pet name input, blurs keyboard on canvas tap, and starts training once complete', () => {
    const setup = openSetup({ language: 'en' });
    setup.tapAt(560, 1190);
    expect(noticeNow()).toBe('missingGender');

    setup.tapAt(190, 150); // girl
    setup.tapAt(560, 1190);
    expect(noticeNow()).toBe('missingName');

    setup.nameField().typeText('Maya');
    setup.tapAt(560, 1190);
    expect(noticeNow()).toBe('missingPet');

    setup.tapAt(90, 950); // cat -> reveals pet name input
    expect(setup.petNameDom().visible).toBe(true);
    setup.tapAt(560, 1190);
    expect(noticeNow()).toBe('missingPetName');

    setup.petNameField().typeText('Milo');
    expect(setup.readyAlpha()).toBe(1);

    setup.tapAt(430, 950); // no pet -> hides and clears pet name input
    expect(setup.petNameDom().visible).toBe(false);
    expect(setup.petNameField().value).toBe('');
    expect(setup.readyAlpha()).toBe(1);

    setup.tapCanvas();
    expect(setup.nameField().blurred).toBe(1);
    expect(setup.petNameField().blurred).toBe(1);

    setup.tapAt(560, 1190);
    expect(setup.registry.get(CHARACTER_REGISTRY_KEY)).toMatchObject({ gender: 'girl', name: 'Maya', pet: 'none' });
    expect(setup.starts).toEqual([{ key: TRAINING_SCENE_KEY, data: { room: 'bedroom', inventory: expect.any(Object) } }]);
  });

  it('opens and cancels or selects home stops while temporarily hiding DOM inputs, and wakes training in resumeTraining mode', () => {
    const setup = openSetup({
      language: 'en',
      resumeTraining: true,
      draft: { gender: 'boy', name: 'Luka', age: 12, belt: 'white', floor: 2, pet: 'dog', petName: 'Rex', kimono: 'blue', homeStop: 'samgori' },
    });
    expect(setup.cameraBg()).toBe('#ffffff');
    expect(setup.visibleTexts()).toContain(TEXTS.en.stations.samgori);

    // open stop list and cancel by tapping sheet outside buttons
    setup.tapAt(260, 765, 'pointerup');
    expect(setup.nameDom().visible).toBe(false);
    expect(setup.petNameDom().visible).toBe(false);
    setup.tapAt(10, 10, 'pointerup');
    expect(setup.nameDom().visible).toBe(true);
    expect(setup.petNameDom().visible).toBe(true);
    expect(loadCharacterDraft().homeStop).toBe('samgori');

    // open stop list and pick a new home stop
    setup.tapAt(260, 765, 'pointerup');
    const avlabariIndex = HOME_STOPS.indexOf('avlabari');
    setup.tapAt(360, 180 + avlabariIndex * 96, 'pointerup');
    expect(loadCharacterDraft().homeStop).toBe('avlabari');
    expect(setup.visibleTexts()).toContain(TEXTS.en.stations.avlabari);
    expect(setup.nameDom().visible).toBe(true);

    // Ready wakes running training scene instead of restarting bedroom
    setup.tapAt(560, 1190);
    expect(setup.wakes).toEqual([TRAINING_SCENE_KEY]);
    expect(setup.stops()).toBe(1);
    expect(setup.starts).toEqual([]);
  });

  it.each(LANGUAGES)('renders all setup questions in %s and cleans up listeners and notices on resize and shutdown', (language) => {
    const setup = openSetup({ language });
    const texts = setup.visibleTexts();
    expect(texts).toContain(TEXTS[language].nameQuestion);
    expect(texts).toContain(TEXTS[language].ready);
    expect(texts).toContain(TEXTS[language].homeStopQuestion);

    setup.tapAt(527, 900); // trigger noKimono notice
    expect(shownNotices()).toContain('noKimono');
    setup.resize(1280, 720);
    setup.shutdown();
    expect(setup.scaleListeners).toHaveLength(0);
    expect(noticeNow()).toBeUndefined();
  });
});

const LANDSCAPE_PHONES = [{ width: 844, height: 390 }, { width: 750, height: 331 }] as const;
const PORTRAIT_WINDOWS = [{ width: 390, height: 844 }, { width: 720, height: 1280 }, { width: 820, height: 1180 }] as const;
const MIN_TEXT_PX = 12;
const PICTURES: readonly SetupPart[] = ['girl', 'boy'];
const COMPLETE_DRAFT: CharacterDraft = {
  gender: 'girl', name: 'Maya', age: 12, belt: 'white', floor: 2, pet: 'cat', petName: 'Milo', kimono: 'blue', homeStop: 'samgori',
};

const right = (box: Box): number => box.x + box.width;
const bottom = (box: Box): number => box.y + box.height;
const overlaps = (a: Box, b: Box): boolean =>
  a.x < right(b) - 0.01 && b.x < right(a) - 0.01 && a.y < bottom(b) - 0.01 && b.y < bottom(a) - 0.01;
const holds = (outer: Box, point: { x: number; y: number }): boolean =>
  point.x >= outer.x && point.x <= right(outer) && point.y >= outer.y && point.y <= bottom(outer);

function expectInsideWindow(box: Box, width: number, height: number, what: string): void {
  expect(box.x, `${what} left at ${width}x${height}`).toBeGreaterThanOrEqual(-0.01);
  expect(right(box), `${what} right at ${width}x${height}`).toBeLessThanOrEqual(width + 0.01);
  expect(box.y, `${what} below the clock at ${width}x${height}`).toBeGreaterThanOrEqual(clockStripHeight(width, height) - 0.01);
  expect(bottom(box), `${what} bottom at ${width}x${height}`).toBeLessThanOrEqual(height + 0.01);
}

// today's portrait column of the owner's drawing: 720x1280 units, scaled to the usable height and centred
function portraitBox(width: number, height: number, unit: Box): Box {
  const strip = clockStripHeight(width, height);
  const scale = Math.min(width / 720, (height - strip) / 1280, 1.5);
  const left = (width - 720 * scale) / 2;
  const top = strip + (height - strip - 1280 * scale) / 2;
  return { x: left + scale * unit.x, y: top + scale * unit.y, width: scale * unit.width, height: scale * unit.height };
}

function expectBox(actual: Box, expected: Box, what: string): void {
  for (const side of ['x', 'y', 'width', 'height'] as const) {
    expect(actual[side], `${what} ${side}`).toBeCloseTo(expected[side], 1);
  }
}

describe('character setup layout per window orientation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('puts the pictures in their own column beside the questions in a landscape phone window', () => {
    for (const { width, height } of LANDSCAPE_PHONES) {
      const layout = characterSetupLayout(width, height);
      expect(layout.orientation, `${width}x${height}`).toBe('landscape');
      const parts = Object.entries(layout.parts) as [SetupPart, Box][];
      for (const [part, box] of parts) {
        expect(box.width > 0 && box.height > 0, `${part} has a size at ${width}x${height}`).toBe(true);
      }
      const picturesRight = Math.max(...PICTURES.map((part) => right(layout.parts[part])));
      for (const [part, box] of parts.filter(([part]) => !PICTURES.includes(part))) {
        expect(box.x, `${part} stands right of the pictures at ${width}x${height}`).toBeGreaterThanOrEqual(picturesRight - 0.01);
      }
    }
  });

  it('keeps every landscape setup control inside the card content and the window, below the clock, without overlaps', () => {
    for (const { width, height } of LANDSCAPE_PHONES) {
      const layout = characterSetupLayout(width, height);
      expect(layout.content.width > 0 && layout.content.height > 0, `content has a size at ${width}x${height}`).toBe(true);
      expectInsideWindow(layout.content, width, height, 'content');
      const parts = Object.entries(layout.parts) as [SetupPart, Box][];
      for (const [part, box] of parts) {
        expect(box.width > 0 && box.height > 0, `${part} has a size at ${width}x${height}`).toBe(true);
        expect(box.x >= layout.content.x - 0.01 && right(box) <= right(layout.content) + 0.01
          && box.y >= layout.content.y - 0.01 && bottom(box) <= bottom(layout.content) + 0.01, `${part} inside the content at ${width}x${height}`).toBe(true);
        expectInsideWindow(box, width, height, part);
      }
      for (const [index, [part, box]] of parts.entries()) {
        for (const [other, otherBox] of parts.slice(index + 1)) {
          expect(overlaps(box, otherBox), `${part} and ${other} overlap at ${width}x${height}`).toBe(false);
        }
      }
    }
  });

  it('shows every setup text at 12 px or more inside a landscape phone window in every language', () => {
    for (const { width, height } of LANDSCAPE_PHONES) {
      for (const language of LANGUAGES) {
        const setup = openSetup({ language, draft: COMPLETE_DRAFT, width, height });
        const shown = setup.visibleNodes();
        const words = shown.filter((n) => n.kind === 'dom' || (n.kind === 'text' && n.text !== ''));
        expect(words.length).toBeGreaterThan(0);
        for (const node of words) {
          expect(setup.shownPx(node), `"${node.text || 'text field'}" in ${language} at ${width}x${height}`).toBeGreaterThanOrEqual(MIN_TEXT_PX);
        }
        for (const node of shown.filter((n) => n.kind === 'text' || (n.kind === 'rectangle' && n.listeners.length > 0))) {
          expectInsideWindow(setup.worldBox(node), width, height, `${node.kind} "${node.text}" in ${language}`);
        }
        setup.shutdown();
      }
    }
  });

  it("keeps today's portrait column of the owner's drawing in portrait windows", () => {
    const unitBoxes: readonly [SetupPart, Box][] = [
      ['girl', { x: 65, y: 25, width: 250, height: 250 }],
      ['boy', { x: 405, y: 25, width: 250, height: 250 }],
      ['belt-white', { x: 140, y: 590, width: 160, height: 60 }],
      ['floor-1', { x: 540, y: 751, width: 150, height: 50 }],
      ['stop', { x: 40, y: 730, width: 440, height: 70 }],
      ['pet-cat', { x: 40, y: 900, width: 100, height: 100 }],
      ['kimono-none', { x: 503, y: 876, width: 48, height: 48 }],
      ['ready', { x: 440, y: 1145, width: 240, height: 90 }],
    ];
    for (const { width, height } of PORTRAIT_WINDOWS) {
      const layout = characterSetupLayout(width, height);
      expect(layout.orientation, `${width}x${height}`).toBe('portrait');
      expect(layout.scale, `scale at ${width}x${height}`).toBeCloseTo(portraitBox(width, height, { x: 0, y: 0, width: 1, height: 1 }).width, 4);
      expectBox(layout.content, portraitBox(width, height, { x: 0, y: 0, width: 720, height: 1280 }), `content at ${width}x${height}`);
      for (const [part, unit] of unitBoxes) {
        expectBox(layout.parts[part], portraitBox(width, height, unit), `${part} at ${width}x${height}`);
      }
    }
  });

  it('gives wide and square windows the landscape arrangement instead of the portrait column', () => {
    const windows = [
      { width: 844, height: 390, orientation: 'landscape' },
      { width: 750, height: 331, orientation: 'landscape' },
      { width: 1180, height: 820, orientation: 'landscape' },
      { width: 1280, height: 720, orientation: 'landscape' },
      { width: 600, height: 600, orientation: 'landscape' },
      { width: 390, height: 844, orientation: 'portrait' },
      { width: 720, height: 1280, orientation: 'portrait' },
      { width: 820, height: 1180, orientation: 'portrait' },
    ] as const;
    for (const { width, height, orientation } of windows) {
      expect(windowOrientation(width, height), `${width}x${height}`).toBe(orientation);
    }
    const desktop = characterSetupLayout(1180, 820);
    expect(desktop.orientation).toBe('landscape');
    expect(right(desktop.parts.girl)).toBeLessThanOrEqual(desktop.parts.name.x + 0.01);
  });

  it('rearranges at once on a turn and back, keeping the answers and both name fields with their questions', () => {
    const setup = openSetup({ language: 'en', draft: COMPLETE_DRAFT, width: 390, height: 844 });
    setup.nameField().typeText('Mia');
    for (const { width, height } of [{ width: 844, height: 390 }, { width: 390, height: 844 }, { width: 750, height: 331 }]) {
      setup.resize(width, height);
      const layout = characterSetupLayout(width, height);
      expect(setup.fields, `no field is created again at ${width}x${height}`).toHaveLength(2);
      expect(setup.nameField().value).toBe('Mia');
      expect(setup.petNameField().value).toBe('Milo');
      expect(loadCharacterDraft()).toMatchObject({ ...COMPLETE_DRAFT, name: 'Mia' });
      expect(holds(layout.parts.name, setup.worldPoint(setup.nameDom())), `name field at ${width}x${height}`).toBe(true);
      expect(holds(layout.parts.petName, setup.worldPoint(setup.petNameDom())), `pet name field at ${width}x${height}`).toBe(true);
      expect(setup.nameDom().visible).toBe(true);
      expect(setup.petNameDom().visible).toBe(true);
    }
  });

  it('keeps all 11 home stops readable inside the window when the list is open during a turn', () => {
    const setup = openSetup({ language: 'en', draft: COMPLETE_DRAFT, width: 390, height: 844 });
    const stopNames = HOME_STOPS.map((stop) => TEXTS.en.stations[stop]);
    const expectReadableList = (width: number, height: number): void => {
      const shown = setup.visibleNodes().filter((n) => n.kind === 'text' && stopNames.includes(n.text));
      expect(new Set(shown.map((n) => n.text)).size, `stops shown at ${width}x${height}`).toBe(11);
      for (const node of shown) {
        expect(setup.shownPx(node), `"${node.text}" at ${width}x${height}`).toBeGreaterThanOrEqual(MIN_TEXT_PX);
        expectInsideWindow(setup.worldBox(node), width, height, `"${node.text}"`);
      }
    };
    const button = portraitBox(390, 844, { x: 40, y: 730, width: 440, height: 70 });
    setup.tapWorld(button.x + button.width / 2, button.y + button.height / 2, 'pointerup');
    expect(setup.nameDom().visible).toBe(false);
    expectReadableList(390, 844);

    setup.resize(844, 390);
    expectReadableList(844, 390);
    setup.resize(750, 331);
    expectReadableList(750, 331);

    const avlabari = setup.visibleNodes().find((n) => n.kind === 'text' && n.text === TEXTS.en.stations.avlabari)!;
    const place = setup.worldBox(avlabari);
    setup.tapWorld(place.x + place.width / 2, place.y + place.height / 2, 'pointerup');
    expect(loadCharacterDraft().homeStop).toBe('avlabari');
    expect(setup.nameDom().visible).toBe(true);
    expect(new Set(setup.visibleTexts().filter((text) => stopNames.includes(text))).size).toBe(1);
  });
});

describe('character setup questions in landscape windows', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps every question clear of the choices, pictures and fields around it', () => {
    for (const { width, height } of [...LANDSCAPE_PHONES, { width: 1180, height: 820 }]) {
      for (const language of LANGUAGES) {
        const setup = openSetup({ language, draft: COMPLETE_DRAFT, width, height });
        const shown = setup.visibleNodes();
        const controls = shown.filter((n) => n.kind === 'rectangle' || n.kind === 'image' || n.kind === 'dom');
        for (const text of shown.filter((n) => n.kind === 'text' && n.text !== '')) {
          const box = setup.worldBox(text);
          const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          for (const control of controls.filter((n) => !holds(setup.worldBox(n), middle))) {
            expect(overlaps(box, setup.worldBox(control)), `"${text.text}" crosses a ${control.kind} ${control.key} in ${language} at ${width}x${height}`).toBe(false);
          }
        }
        setup.shutdown();
      }
    }
  });
});

describe('character setup texts in portrait windows', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows every setup text at 12 px or more in a portrait window in every language', () => {
    for (const { width, height } of PORTRAIT_WINDOWS) {
      for (const language of LANGUAGES) {
        const setup = openSetup({ language, draft: COMPLETE_DRAFT, width, height });
        for (const node of setup.visibleNodes().filter((n) => n.kind === 'dom' || (n.kind === 'text' && n.text !== ''))) {
          expect(setup.shownPx(node), `"${node.text || 'text field'}" in ${language} at ${width}x${height}`).toBeGreaterThanOrEqual(MIN_TEXT_PX);
        }
        setup.shutdown();
      }
    }
  });
});

describe('character setup person pictures', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const PERSONS = [
    { body: GIRL.key, gi: GIRL_GI.key, hair: GIRL_HAIR.key },
    { body: BOY.key, gi: BOY_GI.key, hair: BOY_HAIR.key },
  ] as const;
  const TURNS = [{ width: 844, height: 390 }, { width: 750, height: 331 }, { width: 1180, height: 820 }, { width: 390, height: 844 }] as const;

  it('keeps the body at the size of its kimono, hair and belt for every child age at the first layout and after each turn', () => {
    for (const gender of ['girl', 'boy'] as const) {
      for (let age = AGE_MIN; age < ADULT_AGE; age += 1) {
        const setup = openSetup({ draft: { ...COMPLETE_DRAFT, gender, age }, width: 390, height: 844 });
        const expectBodyFits = (where: string): void => {
          for (const person of PERSONS) {
            const images = setup.visibleNodes().filter((n) => n.kind === 'image');
            const body = images.find((n) => n.key === person.body);
            expect(body, `${person.body} body for a ${gender} draft of age ${age} ${where}`).toBeDefined();
            const layers = images.filter((n) => n.parent === body!.parent && n.x === body!.x && n.y === body!.y &&
              (n.key === person.gi || n.key === person.hair || n.key === WORN_BELT_WHITE.key));
            expect(layers.map((n) => n.key).sort(), `${person.body} layers ${where}`).toEqual([person.gi, person.hair, WORN_BELT_WHITE.key].sort());
            for (const layer of layers) {
              expect([body!.width, body!.height, body!.originY], `${person.body} body against ${layer.key} for a ${gender} draft of age ${age} ${where}`)
                .toEqual([layer.width, layer.height, layer.originY]);
            }
          }
        };
        expectBodyFits('at 390x844');
        for (const { width, height } of TURNS) {
          setup.resize(width, height);
          expectBodyFits(`after a turn to ${width}x${height}`);
        }
        setup.shutdown();
      }
    }
  });
});
