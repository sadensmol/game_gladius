import { afterEach, describe, expect, it, vi } from 'vitest';

import { comeInWithSettings } from '../club-warm-up/warm-up-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
}));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('household saved launch', () => {
  it('restores both possessions selection and unfinished brushing through the actual initial Done', () => {
    const page = new EventTarget();
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
    const plate = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' };
    const brush = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' };
    const towel = { item: 'towel', sourceId: 'toilet.wardrobe.towel' };
    const saved = { slots: [plate, null, brush, towel], selected: 2, using: { slot: 2, elapsedMs: 400, kind: 'brush' } };
    const game = comeInWithSettings('en', { initialSetup: true, savedRecords: {
      'gladius.inventory': JSON.stringify(saved),
      'gladius.character': JSON.stringify({ gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, pet: 'none', kimono: 'white', homeStop: 'varketili' }),
      'gladius.language': 'en',
    } });
    expect(game.current()).toBe('character-setup');
    game.words('Done');
    expect(game.starts[0]).toEqual({ key: 'training', data: { room: 'bedroom', inventory: {
      slots: [plate, undefined, brush, towel], selected: 2, using: { slot: 2, elapsedMs: 400, kind: 'brush' },
    } } });
    game.run(2599);
    page.dispatchEvent(new Event('pagehide'));
    expect(JSON.parse(game.storage.get('gladius.inventory') ?? 'null')).toMatchObject({ slots: saved.slots });
    expect(JSON.parse(game.storage.get('gladius.inventory') ?? 'null')).toEqual({
      slots: saved.slots, selected: 2, using: { slot: 2, elapsedMs: 2999, kind: 'brush' },
    });
    game.run(1);
    expect(JSON.parse(game.storage.get('gladius.inventory') ?? 'null')).toEqual({ slots: saved.slots, selected: 2 });
  });
});
