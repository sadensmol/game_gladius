import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { showNotice } from '../../notices';
import { PHONE, readSaved, ride, slot } from './phone-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const BRUSH = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 3 } as const;
const SLOTS = [PHONE, TOWEL, BRUSH, BOTTLE] as const;

beforeEach(() => { vi.spyOn(Math, 'random').mockReturnValue(0.99); vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('phone and reusable household inventory boundaries', () => {
  it.each([
    { kind: 'dry', selected: 1, label: 'Dry', duration: 2000 },
    { kind: 'brush', selected: 2, label: 'Brush teeth', duration: 3000 },
  ] as const)('keeps phone and all possessions through blocked selection and paused $kind completion', ({ kind, selected, label, duration }) => {
    const game = ride({ inventory: readSaved({ slots: SLOTS, selected: 0 }) });
    game.text('Use phone'); game.text('Next'); slot(game, selected);
    expect(showNotice).toHaveBeenLastCalledWith('closePhone');
    expect(game.words()).not.toContain(label);
    expect(game.checkpoint()).toEqual({ slots: SLOTS, selected: 0 });
    game.text('Close'); slot(game, selected); game.text(label); game.run(400);
    slot(game, 0);
    expect(showNotice).toHaveBeenLastCalledWith('inventoryBusy');
    expect(game.words()).not.toContain('Use phone');
    for (const route of ['settings', 'gameSettings'] as const) {
      game.button(route); game.run(5000);
      expect(game.checkpoint()).toEqual({ slots: SLOTS, selected, using: { slot: selected, elapsedMs: 400, kind } });
      game.text(route === 'settings' ? 'Done' : 'Back');
    }
    game.run(duration - 401);
    expect(game.checkpoint()).toEqual({ slots: SLOTS, selected, using: { slot: selected, elapsedMs: duration - 1, kind } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: SLOTS, selected });
    slot(game, 0); game.text('Use phone'); expect(game.words()).toContain('Frame'); game.text('Close');
    expect(game.checkpoint()).toEqual({ slots: SLOTS, selected: 0 });
  });

  it('rejects restored household tags on the phone without discarding reusable objects or partial water', () => {
    for (const kind of ['dry', 'brush'] as const) {
      expect(readSaved({ slots: SLOTS, selected: 0, using: { slot: 0, elapsedMs: 400, kind } })).toEqual({ slots: SLOTS, selected: 0 });
    }
  });
});
