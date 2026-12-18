import { afterEach, describe, expect, it, vi } from 'vitest';

import { FIGHTER, FIGHTER_BACK_ARM_UP, FIGHTER_FRONT_ARM_UP, LOGO, TRAINER_WELCOME } from '../assets';
import { type Language, LANGUAGES } from '../language';
import { TEXTS } from '../texts';
import { stubStorage } from '../test-support/storage';
import { CHARACTER_SETUP_SCENE_KEY } from './scene-keys';
import { TitleScene } from './title';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor(_config?: unknown) {} },
}));

type Handler = (...args: unknown[]) => void;
type FakeNode = {
  kind: 'image' | 'text' | 'rectangle';
  key: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  fontSize: number;
  strokeWidth: number;
  visible: boolean;
  destroyed: boolean;
  listeners: { event: string; fn: Handler; once: boolean }[];
};

function openTitle(opts: {
  width?: number;
  height?: number;
  language?: Language;
  sfxEnabled?: boolean;
  audioCached?: boolean;
  hasContext?: boolean;
  versionPromise?: Promise<string>;
} = {}) {
  const storage = stubStorage({
    ...(opts.language ? { 'gladius.language': opts.language } : {}),
    ...(opts.sfxEnabled === false ? { 'gladius.settings': JSON.stringify({ musicEnabled: true, sfxEnabled: false }) } : {}),
  });
  const page = { documentElement: { lang: 'en' }, title: '', addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('document', page);
  const versionPromise = opts.versionPromise ?? Promise.resolve('game_gladius sha-abc1234');
  vi.stubGlobal('fetch', vi.fn(() => versionPromise.then((text) => ({ ok: true, text: () => Promise.resolve(text) }))));

  const nodes: FakeNode[] = [];
  const loaded: { kind: string; key: string }[] = [];
  const timers: { at: number; delay: number; loop: boolean; fn: Handler }[] = [];
  const starts: { key: string; data: unknown }[] = [];
  const plays: string[] = [];
  const scaleListeners: Handler[] = [];
  const shutdownListeners: Handler[] = [];
  let now = 0;

  const makeNode = (init: Partial<FakeNode> & Pick<FakeNode, 'kind'>) => {
    const node: FakeNode = {
      key: '', text: '', x: 0, y: 0, width: 100, height: 40, scaleX: 1, scaleY: 1,
      fontSize: 16, strokeWidth: 0, visible: true, destroyed: false, listeners: [], ...init,
    };
    nodes.push(node);
    const api: Record<string, unknown> = {
      get width() { return node.kind === 'text' ? node.text.length * node.fontSize * 0.6 : node.width; },
      setOrigin: () => api,
      setPosition: (x: number, y: number) => { node.x = x; node.y = y; return api; },
      setScale: (s: number) => { node.scaleX = s; node.scaleY = s; return api; },
      setDisplaySize: (w: number, h: number) => { node.width = w; node.height = h; return api; },
      setFontSize: (size: string | number) => { node.fontSize = Number.parseFloat(String(size)); return api; },
      setStrokeStyle: (w: number) => { node.strokeWidth = w; return api; },
      setVisible: (v: boolean) => { node.visible = v; return api; },
      setTexture: (k: string) => { node.key = k; return api; },
      setText: (t: string) => {
        if (node.destroyed) throw new Error('destroyed text updated');
        node.text = t;
        return api;
      },
      setInteractive: () => api,
      on: (event: string, fn: Handler) => { node.listeners.push({ event, fn, once: false }); return api; },
      once: (event: string, fn: Handler) => { node.listeners.push({ event, fn, once: true }); return api; },
    };
    return api;
  };

  const context = { state: 'suspended', resume: vi.fn(() => Promise.resolve()) };
  const sound: Record<string, unknown> = {
    play: (key: string) => { plays.push(key); return true; },
    ...(opts.hasContext !== false ? { context } : {}),
  };

  const scene = new TitleScene();
  Object.assign(scene, {
    scale: {
      width: opts.width ?? 1280,
      height: opts.height ?? 720,
      on: (_e: string, fn: Handler) => { scaleListeners.push(fn); },
      off: (_e: string, fn: Handler) => {
        const idx = scaleListeners.indexOf(fn);
        if (idx >= 0) scaleListeners.splice(idx, 1);
      },
    },
    events: { once: (_e: string, fn: Handler) => { shutdownListeners.push(fn); } },
    load: {
      image: (key: string) => loaded.push({ kind: 'image', key }),
      svg: (key: string) => loaded.push({ kind: 'svg', key }),
      audio: (key: string) => loaded.push({ kind: 'audio', key }),
    },
    add: {
      rectangle: (x: number, y: number, w: number, h: number) => makeNode({ kind: 'rectangle', x, y, width: w, height: h }),
      text: (x: number, y: number, text: string) => makeNode({ kind: 'text', x, y, text }),
      image: (x: number, y: number, key: string) => makeNode({ kind: 'image', x, y, key }),
    },
    time: {
      addEvent: ({ delay, loop, callback }: { delay: number; loop?: boolean; callback: Handler }) => {
        timers.push({ at: now + delay, delay, loop: loop === true, fn: callback });
      },
      delayedCall: (delay: number, callback: Handler) => {
        timers.push({ at: now + delay, delay, loop: false, fn: callback });
      },
    },
    cache: { audio: { exists: () => opts.audioCached !== false } },
    sound,
    scene: { start: (key: string, data?: unknown) => starts.push({ key, data }) },
  });

  scene.preload();
  scene.create();

  const click = (node: FakeNode) => {
    for (const listener of [...node.listeners]) {
      if (listener.event !== 'pointerdown') continue;
      if (listener.once) node.listeners = node.listeners.filter((l) => l !== listener);
      listener.fn();
    }
  };

  return {
    storage, page, nodes, loaded, plays, starts, context, scaleListeners,
    fighter: () => nodes.find((n) => n.kind === 'image' && n.key.startsWith(FIGHTER.key))!,
    texts: () => nodes.filter((n) => n.kind === 'text').map((n) => n.text),
    languageBox: (language: Language) => {
      const idx = LANGUAGES.indexOf(language);
      return nodes.filter((n) => n.kind === 'rectangle')[idx * 2]!;
    },
    languageFrame: (language: Language) => {
      const idx = LANGUAGES.indexOf(language);
      return nodes.filter((n) => n.kind === 'rectangle')[idx * 2 + 1]!;
    },
    tapLanguage: (language: Language) => click(nodes.filter((n) => n.kind === 'rectangle')[LANGUAGES.indexOf(language) * 2]!),
    tapFighter: () => click(nodes.find((n) => n.kind === 'image' && n.key.startsWith(FIGHTER.key))!),
    resize: (width: number, height: number) => {
      for (const fn of [...scaleListeners]) fn({ width, height });
    },
    shutdown: () => {
      for (const node of nodes) node.destroyed = true;
      for (const fn of shutdownListeners.splice(0)) fn();
    },
    advance: (ms: number) => {
      const target = now + ms;
      while (true) {
        const next = timers.filter((t) => t.at <= target).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        now = next.at;
        if (next.loop) next.at += next.delay;
        else timers.splice(timers.indexOf(next), 1);
        next.fn();
      }
      now = target;
    },
  };
}

describe('TitleScene', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('preloads logo, fighter poses, and all four language welcomes and renders default Georgian title', async () => {
    const title = openTitle();
    expect(title.loaded).toEqual(expect.arrayContaining([
      { kind: 'image', key: LOGO.key },
      { kind: 'svg', key: FIGHTER.key },
      { kind: 'svg', key: FIGHTER_FRONT_ARM_UP.key },
      { kind: 'svg', key: FIGHTER_BACK_ARM_UP.key },
      ...LANGUAGES.map((code) => ({ kind: 'audio', key: TRAINER_WELCOME[code].key })),
    ]));
    await vi.waitFor(() => expect(title.texts()).toContain('game_gladius sha-abc1234'));
    expect(title.texts()).toContain('GLADIUS');
    expect(title.texts()).toContain(TEXTS.ka.subtitle);
    expect(title.languageFrame('ka').visible).toBe(true);
    expect(title.languageFrame('en').visible).toBe(false);
  });

  it.each(LANGUAGES)('switches language to %s, saves choice, updates document, and moves highlight frame', (language) => {
    const title = openTitle({ language: language === 'ka' ? 'en' : 'ka' });
    title.tapLanguage(language);
    expect(title.storage.getItem('gladius.language')).toBe(language);
    expect(title.page.documentElement.lang).toBe(language);
    expect(title.page.title).toBe(TEXTS[language].pageTitle);
    expect(title.texts()).toContain(TEXTS[language].subtitle);
    for (const code of LANGUAGES) {
      expect(title.languageFrame(code).visible).toBe(code === language);
    }
  });

  it.each([
    { label: 'wide desktop', width: 1280, height: 720 },
    { label: 'narrow mobile', width: 390, height: 844 },
  ])('lays out cleanly in $label viewport and detaches resize listener on shutdown', ({ width, height }) => {
    const title = openTitle({ width, height });
    title.resize(height, width);
    expect(title.scaleListeners).toHaveLength(1);
    title.shutdown();
    expect(title.scaleListeners).toHaveLength(0);
  });

  it('animates fighter, wakes and plays welcome audio, locks language taps, and opens character setup', () => {
    const title = openTitle({ language: 'uk' });
    title.tapFighter();
    expect(title.fighter().key).toBe(FIGHTER_FRONT_ARM_UP.key);
    expect(title.plays).toEqual([TRAINER_WELCOME.uk.key]);
    expect(title.context.resume).toHaveBeenCalled();

    title.tapLanguage('en');
    expect(title.storage.getItem('gladius.language')).toBe('uk');

    title.advance(200);
    expect(title.fighter().key).toBe(FIGHTER_BACK_ARM_UP.key);
    title.advance(200);
    expect(title.fighter().key).toBe(FIGHTER_FRONT_ARM_UP.key);

    title.advance(TRAINER_WELCOME.uk.durationMs + 300);
    expect(title.starts).toEqual([{ key: CHARACTER_SETUP_SCENE_KEY, data: { resumeTraining: false } }]);
  });

  it.each([
    { label: 'sfx disabled', opts: { sfxEnabled: false } },
    { label: 'missing audio cache', opts: { audioCached: false } },
    { label: 'no WebAudio context', opts: { hasContext: false } },
  ])('still transitions cleanly when $label', ({ opts }) => {
    const title = openTitle({ language: 'en', ...opts });
    title.tapFighter();
    if (opts.sfxEnabled === false || opts.audioCached === false) {
      expect(title.plays).toEqual([]);
    } else {
      expect(title.plays).toEqual([TRAINER_WELCOME.en.key]);
    }
    title.advance(TRAINER_WELCOME.en.durationMs + 300);
    expect(title.starts).toEqual([{ key: CHARACTER_SETUP_SCENE_KEY, data: { resumeTraining: false } }]);
  });

  // Regression: late /version response after shutdown must not touch destroyed version text
  it('ignores a late /version response arriving after scene shutdown', async () => {
    let resolveVersion!: (value: string) => void;
    const pending = new Promise<string>((resolve) => { resolveVersion = resolve; });
    const title = openTitle({ versionPromise: pending });
    title.shutdown();
    resolveVersion('game_gladius late');
    await Promise.resolve();
    await Promise.resolve();
    expect(title.texts()).not.toContain('game_gladius late');
  });
});
