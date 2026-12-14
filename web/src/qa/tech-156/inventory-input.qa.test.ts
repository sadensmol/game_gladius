import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import type { Inventory } from '../../inventory';
import { showNotice } from '../../notices';
import { handPlace } from '../../scenes/training';
import { openCombinedGame } from '../inventory/combined-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PASTA = { item: 'pasta', sourceId: 'kitchen.fridge.pasta' } as const;
const SOAP = { item: 'soap', sourceId: 'toilet.washCabinet.soap' } as const;

function start(data: Parameters<typeof openCombinedGame>[0]) {
  const game = openCombinedGame(data);
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.start();
  return game;
}

function approach(game: ReturnType<typeof start>, part: Parameters<typeof handPlace>[0]): void {
  const goal = handPlace(part, game.window.width, game.window.height).x;
  for (let step = 0; step < 200; step += 1) {
    const body = game.body();
    const middle = body.x + (0.5 - body.originX) * body.displayWidth;
    if (Math.abs(middle - goal) < 20) return;
    game.holdKey(middle < goal ? 'ArrowRight' : 'ArrowLeft', 40);
  }
  assert.fail(`the actual ${part} is reachable`);
}

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('inventory key and action routing', () => {
  it('selects available slots by number and numpad without consuming possessions', () => {
    const game = start({ room: 'kitchen', from: 'hall', inventory: { slots: [PLATE, APPLE, SOAP, undefined], selected: 0 } });
    for (const [code, selected] of [['Digit2', 1], ['Numpad3', 2], ['Digit1', 0], ['Digit4', undefined]] as const) {
      game.key(code); game.key(code, 'keyup');
      expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, SOAP, null], ...(selected === undefined ? {} : { selected }) });
    }
    for (const code of ['Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0']) {
      game.key(code); game.key(code, 'keyup');
      expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, SOAP, null] });
    }
  });

  it('explains a refused number selection while preserving an unfinished portion', () => {
    const inventory: Inventory = { slots: [APPLE, PLATE, undefined, undefined], selected: 0, using: { slot: 0, elapsedMs: 400 } };
    const game = start({ room: 'kitchen', from: 'hall', inventory });
    game.key('Digit2');
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 400 } });
  });

  it.each([
    { name: 'selected pasta', slots: [PLATE, PASTA, undefined, undefined], selected: 1 },
    { name: 'last slot in a full bag', slots: [PLATE, APPLE, SOAP, PASTA], selected: 3 },
  ] satisfies { name: string; slots: Inventory['slots']; selected: Inventory['selected'] }[])('cooks $name through its contextual action exactly once', ({ slots, selected }) => {
    const game = start({ room: 'kitchen', from: 'hall', inventory: { slots, selected } });
    approach(game, 'stove');
    expect(game.words()).toContain('Cook');
    const label = game.shown().find((node) => node.text === 'Cook');
    assert(label !== undefined);
    game.tap(label); game.tap(label);
    expect(game.checkpoint()).toEqual({ slots: slots.map((entry, index) => index === selected ? null : entry ?? null), selected });
    game.use('leftDoor'); game.run(1000);
    expect(game.transitions.at(-1)?.data?.cooking?.dish).toBe('cookedPasta');
  });

  it.each([
    { room: 'kitchen', from: 'hall', part: 'sink', slots: [SOAP, PLATE, undefined, undefined], selected: 0 },
    { room: 'toilet', from: 'bedroom', part: 'washbasin', slots: [PLATE, APPLE, PASTA, SOAP], selected: 3 },
  ] as const)('washes with the selected soap in $room without consuming any entry', ({ room, from, part, slots, selected }) => {
    const game = start({ room, from, inventory: { slots, selected } });
    approach(game, part);
    expect(game.words()).toContain('Wash hands');
    const label = game.shown().find((node) => node.text === 'Wash hands');
    assert(label !== undefined);
    const before = game.shown().filter((node) => node.kind === 'graphics');
    game.tap(label); game.tap(label); game.run(100);
    expect(game.shown().filter((node) => node.kind === 'graphics' && !before.includes(node))).toHaveLength(1);
    expect(game.checkpoint()).toEqual({ slots: slots.map((entry) => entry ?? null), selected });
    game.run(2000);
    expect(game.shown().filter((node) => node.kind === 'graphics' && !before.includes(node))).toEqual([]);
    expect(game.checkpoint()).toEqual({ slots: slots.map((entry) => entry ?? null), selected });
  });
});
