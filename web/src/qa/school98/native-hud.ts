import type * as Phaser from 'phaser';
import { assert } from 'vitest';

import type { SchoolGoalData, SchoolGoalScene } from '../../scenes/school-goal';
import { SCHOOL_GOAL_SCENE_KEY, TRAINING_SCENE_KEY } from '../../scenes/scene-keys';
import { type RecordedText, recordSceneText } from './legacy-goal';

export function nativeHud(owner: Phaser.Scene, delegate: object = owner.scene ?? {}): { readonly plugin: object; readonly update: () => void } {
  let hud: SchoolGoalScene | null = null;
  let running = false;
  let ownerActive = true;
  let ownerVisible = true;
  const shutdown: (() => void)[] = [];
  const resized = new Map<(...args: unknown[]) => void, unknown>();
  const texts: RecordedText[] = [];
  const call = (method: string, args: unknown[]): unknown => {
    const action: unknown = Reflect.get(delegate, method);
    assert(typeof action === 'function', `the legacy scene must implement ${method}`);
    return Reflect.apply(action, delegate, args);
  };
  const stop = (): void => {
    if (!running) return;
    running = false;
    for (const callback of shutdown.splice(0)) callback();
    resized.clear();
  };
  const update = (): void => { if (running) hud?.update(); };
  const resize = (...args: unknown[]): void => {
    for (const [callback, context] of resized) callback.apply(context, args);
  };
  const scale = {
    get width() { return owner.scale.width; },
    get height() { return owner.scale.height; },
    on: (event: string, callback: (...args: unknown[]) => void, context?: unknown) => {
      assert(event === 'resize', 'the HUD subscribes only to native resize events');
      resized.set(callback, context);
      return scale;
    },
    off: (_event: string, callback: (...args: unknown[]) => void) => { resized.delete(callback); return scale; },
  };
  owner.scale.on('resize', resize);
  owner.events.on('resume', () => { ownerActive = true; ownerVisible = true; update(); });
  owner.events.on('wake', () => { ownerActive = true; ownerVisible = true; update(); });
  owner.events.on('shutdown', stop);
  const childPlugin = {
    get: (key: string) => key === TRAINING_SCENE_KEY ? owner : key === SCHOOL_GOAL_SCENE_KEY ? hud : null,
    isActive: (key = SCHOOL_GOAL_SCENE_KEY) => key === TRAINING_SCENE_KEY ? ownerActive : key === SCHOOL_GOAL_SCENE_KEY && running,
    isVisible: (key = SCHOOL_GOAL_SCENE_KEY) => key === TRAINING_SCENE_KEY ? ownerVisible : key === SCHOOL_GOAL_SCENE_KEY && running,
    bringToTop: () => childPlugin,
  };
  const hooks: Record<string, unknown> = {};
  const plugin: object = new Proxy(delegate, {
    get: (target, key) => typeof key === 'string' && key in hooks ? hooks[key] : Reflect.get(target, key),
  });
  Object.assign(hooks, {
    get: (key: string) => {
      if (key === SCHOOL_GOAL_SCENE_KEY) return hud;
      if (key === TRAINING_SCENE_KEY) return owner;
      return Reflect.has(delegate, 'get') ? call('get', [key]) : null;
    },
    add: (key: string, constructor: new () => SchoolGoalScene, autoStart = false, data?: SchoolGoalData) => {
      if (key !== SCHOOL_GOAL_SCENE_KEY) return call('add', [key, constructor, autoStart, data]);
      assert(hud === null, 'the HUD key must be registered only once');
      hud = new constructor();
      if (autoStart) {
        assert(data !== undefined, 'a started HUD needs the real launch data');
        launch(key, data);
      }
      return hud;
    },
    launch,
    stop: (key?: string) => {
      if (key === SCHOOL_GOAL_SCENE_KEY) { stop(); return plugin; }
      return call('stop', [key]);
    },
    start: (key: string, ...args: unknown[]) => {
      ownerActive = false;
      ownerVisible = false;
      stop();
      return call('start', [key, ...args]);
    },
    pause: (...args: unknown[]) => { ownerActive = false; update(); return call('pause', args); },
    resume: (...args: unknown[]) => { ownerActive = true; update(); return call('resume', args); },
    sleep: (...args: unknown[]) => { ownerActive = false; ownerVisible = false; update(); return call('sleep', args); },
    wake: (...args: unknown[]) => { ownerActive = true; ownerVisible = true; update(); return call('wake', args); },
    setVisible: (visible: boolean, ...args: unknown[]) => { ownerVisible = visible; update(); return call('setVisible', [visible, ...args]); },
  });
  function launch(key: string, data: SchoolGoalData): unknown {
    if (key !== SCHOOL_GOAL_SCENE_KEY) return call('launch', [key, data]);
    assert(hud !== null, 'launch must use the real registered HUD constructor');
    stop();
    texts.length = 0;
    Object.assign(hud, {
      registry: owner.registry,
      scale,
      scene: childPlugin,
      events: { once: (event: string, callback: () => void) => { assert(event === 'shutdown'); shutdown.push(callback); } },
      add: { text: (_x: number, _y: number, text: string | number) => recordSceneText({ calls: [], texts, text }) },
    });
    running = true;
    hud.create(data);
    return plugin;
  }
  return { plugin, update };
}
