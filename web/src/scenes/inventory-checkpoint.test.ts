import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type * as Phaser from 'phaser';
import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { openCombinedGame } from '../qa/inventory/combined-game';
import { TrainingScene } from './training';

const runtime = vi.hoisted(() => ({ scenes: [] as object[] }));
vi.mock('phaser', () => ({
  Scene: class { constructor() { runtime.scenes.push(this); } },
  Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const require = createRequire(import.meta.url);
const phaserRoot = dirname(require.resolve('phaser/package.json'));
type NativeSystems = Phaser.Scenes.Systems & { destroy: () => void };
const Systems: new (...args: ConstructorParameters<typeof Phaser.Scenes.Systems>) => NativeSystems = require(join(phaserRoot, 'src/scene/Systems.js'));
const SceneManager: typeof Phaser.Scenes.SceneManager = require(join(phaserRoot, 'src/scene/SceneManager.js'));
const Scene: typeof Phaser.Scene = require(join(phaserRoot, 'src/scene/Scene.js'));
const Emitter: typeof Phaser.Events.EventEmitter = require(join(phaserRoot, 'src/events/EventEmitter.js'));
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;

afterEach(() => { runtime.scenes.length = 0; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function systemsFor(scene: TrainingScene): NativeSystems {
  const systems = new Systems(scene, { key: 'training' });
  systems.events = scene.events;
  systems.settings.status = 5;
  systems.settings.active = true;
  systems.settings.visible = true;
  Object.assign(scene, { sys: systems });
  return systems;
}

function managerFor(scene: TrainingScene): Phaser.Scenes.SceneManager {
  const manager = new SceneManager(scene.game, []);
  const systemScene = new Scene('__SYSTEM');
  systemScene.sys.events = new Emitter();
  Object.assign(manager, { scenes: [scene], systemScene });
  return manager;
}

describe('inventory checkpoint native scene lifecycle', () => {
  it.each([false, true])('retires the checkpoint when the actual scene manager destroys a game, sleeping=%s', (sleeping) => {
    const page = new EventTarget();
    for (let generation = 0; generation < 3; generation += 1) {
      const game = openCombinedGame({
        room: 'hall', from: 'bedroom',
        inventory: { slots: [APPLE, undefined, undefined, undefined], selected: 0 },
      });
      for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
      vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
      vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
      const write = vi.spyOn(game.device.localStorage, 'setItem');
      game.start();
      const scene = runtime.scenes.filter((candidate) => candidate instanceof TrainingScene).at(-1);
      assert(scene instanceof TrainingScene);
      const systems = systemsFor(scene);
      if (sleeping) {
        game.button('settings');
        systems.sleep();
        expect(game.current()).toBe('character-setup');
        expect(systems.isSleeping()).toBe(true);
      }
      const shutdown = vi.fn();
      scene.events.on('shutdown', shutdown);
      write.mockClear();
      page.dispatchEvent(new Event('pagehide'));
      expect(write).toHaveBeenCalledTimes(1);
      managerFor(scene).destroy();
      expect(shutdown).not.toHaveBeenCalled();
      write.mockClear();
      page.dispatchEvent(new Event('pagehide'));
      page.dispatchEvent(new Event('pagehide'));
      expect(write).not.toHaveBeenCalled();
    }
  });

  it('removes pending destroy cleanup on native shutdown and retains one live checkpoint after restart', () => {
    const game = openCombinedGame({ room: 'hall', from: 'bedroom' });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    const page = new EventTarget();
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
    const write = vi.spyOn(game.device.localStorage, 'setItem');
    for (let generation = 0; generation < 3; generation += 1) {
      game.start();
      const scene = runtime.scenes.filter((candidate) => candidate instanceof TrainingScene).at(-1);
      assert(scene instanceof TrainingScene);
      const systems = systemsFor(scene);
      expect(scene.events.listenerCount('destroy')).toBe(1);
      write.mockClear();
      page.dispatchEvent(new Event('pagehide'));
      expect(write).toHaveBeenCalledTimes(1);
      systems.shutdown();
      expect(scene.events.listenerCount('destroy')).toBe(0);
      write.mockClear();
      systems.shutdown();
      systems.destroy();
      page.dispatchEvent(new Event('pagehide'));
      expect(write).not.toHaveBeenCalled();
    }
  });
});
