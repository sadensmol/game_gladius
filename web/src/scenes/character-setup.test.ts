import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AGE_CHEEKS,
  AGE_HEADBAND,
  AGE_LAUGH_LINES,
  AGE_SMILE,
  BOY_BEARD,
  BOY_GI,
  BOY_HAIR,
  BOY_NO_GI,
  BOY_STUBBLE,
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
import { CharacterSetupScene } from './character-setup';
import { TRAINING_SCENE_KEY } from './scene-keys';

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
      key: '', text: '', x: 0, y: 0, width: 0, height: 0, scale: 1, alpha: 1, tint: undefined,
      visible: true, destroyed: false, strokeWidth: 0, parent: undefined, children: [], listeners: [],
      ...init,
    };
    nodes.push(node);
    const api: Record<string, unknown> = {
      get x() { return node.x; },
      get y() { return node.y; },
      get width() { return node.kind === 'text' ? node.text.length * 14 : node.width; },
      add: (child: unknown) => {
        const list = Array.isArray(child) ? child : [child];
        for (const item of list) {
          const target = handles.get(item);
          if (target) {
            target.parent = node;
            node.children.push(target);
          }
        }
        return api;
      },
      setPosition: (x: number, y: number) => { node.x = x; node.y = y; return api; },
      setScale: (s: number) => { node.scale = s; return api; },
      setDisplaySize: (w: number, h: number) => { node.width = w; node.height = h; return api; },
      setOrigin: () => api,
      setAlpha: (a: number) => { node.alpha = a; return api; },
      setTint: (t: number) => { node.tint = t; return api; },
      setVisible: (v: boolean) => { node.visible = v; return api; },
      setStrokeStyle: (w: number) => { node.strokeWidth = w; return api; },
      setText: (t: string) => { node.text = t; return api; },
      setFontSize: () => api,
      setInteractive: () => api,
      on: (event: string, fn: Handler) => { node.listeners.push({ event, fn }); return api; },
      destroy: () => {
        node.destroyed = true;
        for (const child of node.children) child.destroyed = true;
      },
    };
    handles.set(api, node);
    return api;
  };

  const scene = new CharacterSetupScene();
  Object.assign(scene, {
    cameras: { main: { setBackgroundColor: (c: string) => { cameraBg = c; } } },
    load: { svg: (key: string) => loaded.push(key) },
    add: {
      container: (x = 0, y = 0) => makeNode({ kind: 'container', x, y }),
      rectangle: (x: number, y: number, width: number, height: number) => makeNode({ kind: 'rectangle', x, y, width, height }),
      circle: (x: number, y: number, r: number) => makeNode({ kind: 'circle', x, y, width: r * 2, height: r * 2 }),
      image: (x: number, y: number, key: string) => makeNode({ kind: 'image', x, y, key }),
      text: (x: number, y: number, text: string) => makeNode({ kind: 'text', x, y, text }),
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
    scale: {
      width: opts.width ?? 720,
      height: opts.height ?? 1280,
      on: (_e: string, fn: Handler) => { scaleListeners.push(fn); },
      off: (_e: string, fn: Handler) => {
        const idx = scaleListeners.indexOf(fn);
        if (idx >= 0) scaleListeners.splice(idx, 1);
      },
    },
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
    resize: (width: number, height: number) => { for (const fn of [...scaleListeners]) fn({ width, height }); },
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
