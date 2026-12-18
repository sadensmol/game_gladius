import type * as Phaser from 'phaser';
import { assert } from 'vitest';

import { type ClockTime, GameClock, type Weekday } from '../game-clock';
import { type Notice, onNotice } from '../notices';
import type { SchoolGoalData, SchoolGoalScene } from '../scenes/school-goal';
import { SCHOOL_GOAL_SCENE_KEY, TRAINING_SCENE_KEY } from '../scenes/scene-keys';
import { TEXTS } from '../texts';

export type RecordedText = { text: string; visible: boolean; interactive: boolean };

export function isSchoolGoal(text: string): boolean {
  return Object.values(TEXTS).some(({ school }) => text === `${school.name} · ${school.arriveBy}`);
}

export function recordSceneText({ calls, texts, text }: { readonly calls: string[]; readonly texts: RecordedText[]; readonly text: string | number }): object {
  const state: RecordedText = { text: String(text), visible: true, interactive: false };
  texts.push(state);
  calls.push('add.text');
  let fontSize = 16;
  const self: object = new Proxy(state, {
    get: (target, property) => {
      if (property in target) return Reflect.get(target, property);
      if (property === 'then') return undefined;
      if (property === 'width') return state.text.length * fontSize * 0.6;
      if (property === 'height') return fontSize * 1.2;
      return (...args: unknown[]): object => {
        calls.push(`add.text().${String(property)}`);
        if (property === 'setText') state.text = String(args[0]);
        if (property === 'setFontSize') fontSize = Number.parseFloat(String(args[0]));
        if (property === 'setVisible') state.visible = args[0] === true;
        if (property === 'setInteractive') state.interactive = true;
        if (property === 'disableInteractive') state.interactive = false;
        if (property === 'destroy') state.visible = false;
        return self;
      };
    },
  });
  return self;
}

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

const noticeLog: (Notice | undefined)[] = [];
onNotice((notice) => { noticeLog.push(notice); });

export function clearLog(): void { noticeLog.length = 0; }
export function shownNotices(): readonly Notice[] { return noticeLog.filter((notice) => notice !== undefined); }
export function noticeNow(): Notice | undefined { return noticeLog.at(-1); }

const CLOCK_STEP_MS = 100;
const CLOCK_MAX_STEPS = 1_000_000;
const HOURS_IN_A_WEEK = 7 * 24;

export function runUntil(clock: GameClock, hour: number, minute: number): void {
  const isThere = ({ hour: nowHour, minute: nowMinute }: ClockTime): boolean => nowHour === hour && nowMinute === minute;
  for (let step = 0; step < CLOCK_MAX_STEPS && !isThere(clock.time()); step += 1) {
    clock.run(CLOCK_STEP_MS);
  }
  if (!isThere(clock.time())) {
    throw new Error(`the clock does not come to ${hour}:${minute}`);
  }
}

export function clockAt(weekday: Weekday, hour: number, minute = 0): GameClock {
  const clock = new GameClock();
  for (let hours = 0; hours < HOURS_IN_A_WEEK && !(clock.weekday() === weekday && clock.time().hour === hour); hours += 1) {
    clock.nap();
    clock.wakeUp();
  }
  runUntil(clock, hour, minute);
  return clock;
}
