import { afterEach, describe, expect, it, vi } from 'vitest';

import { CAKE } from '../../assets';
import { TrainingScene } from '../../scenes/training';
import { comeInWithSettings } from '../club-warm-up/warm-up-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('saved inventory through actual initial Done', () => {
  it('restores a hole nonzero selection and partial food use without changing unrelated saves', () => {
    const page = new EventTarget();
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
    const createTraining = vi.spyOn(TrainingScene.prototype, 'create');
    const plate = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' };
    const cake = { item: 'cake', sourceId: 'kitchen.fridge.cake' };
    const mug = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' };
    const saved = { slots: [plate, null, cake, mug], selected: 2, using: { slot: 2, elapsedMs: 400 } };
    const character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, pet: 'none', kimono: 'white', homeStop: 'varketili' };
    const audio = JSON.stringify({ musicEnabled: false, sfxEnabled: true });
    const game = comeInWithSettings('en', {
      initialSetup: true,
      savedRecords: {
        'gladius.inventory': JSON.stringify(saved), 'gladius.character': JSON.stringify(character),
        'gladius.language': 'en', 'gladius.settings': audio,
      },
    });
    expect(game.current()).toBe('character-setup');
    expect(createTraining).not.toHaveBeenCalled();
    expect(game.starts).toEqual([]);
    expect(JSON.parse(game.storage.get('gladius.character') ?? 'null')).toEqual(character);
    expect(game.storage.get('gladius.character')).toBe(JSON.stringify(character));
    const unrelated = ['gladius.character', 'gladius.language', 'gladius.settings'].map((key) => [key, game.storage.get(key)] as const);
    const checkpoint = () => {
      page.dispatchEvent(new Event('pagehide'));
      return JSON.parse(game.storage.get('gladius.inventory') ?? 'null');
    };
    const unchanged = () => {
      for (const [key, value] of unrelated) expect(game.storage.get(key), `${key} stays byte-identical after Done and gameplay`).toBe(value);
      expect(game.storage.get('gladius.language')).toBe('en');
      expect(game.storage.get('gladius.settings')).toBe(audio);
    };

    game.words('Done');
    expect(game.current()).toBe('training');
    expect(game.room()).toBe('bedroom');
    expect(game.starts).toHaveLength(1);
    expect(game.starts[0]).toEqual({ key: 'training', data: { room: 'bedroom', inventory: {
      slots: [plate, undefined, cake, mug], selected: 2, using: { slot: 2, elapsedMs: 400 },
    } } });
    expect(createTraining).toHaveBeenCalledTimes(1);
    expect(createTraining.mock.calls[0]?.[0]).toBe(game.starts[0]?.data);
    expect(checkpoint()).toEqual(saved); unchanged();
    expect(game.pictures(CAKE)).toHaveLength(1);
    game.run(1099);
    expect(checkpoint()).toEqual({ ...saved, using: { slot: 2, elapsedMs: 1499 } }); unchanged();
    expect(game.pictures(CAKE)).toHaveLength(1);
    game.run(1);
    expect(checkpoint()).toEqual({ slots: [plate, null, null, mug], selected: 2 }); unchanged();
    expect(game.pictures(CAKE)).toHaveLength(0);
    expect(game.starts).toHaveLength(1);
  });
});
