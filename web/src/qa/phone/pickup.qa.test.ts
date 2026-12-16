import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Inventory } from '../../inventory';
import { showNotice } from '../../notices';
import { startActualGame } from '../inventory/actual-integration-game';
import { APPLE, bedsidePhone, COOKIES, PHONE, PLATE, slot } from './phone-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('bedside phone', () => {
  it('takes and returns one phone through its real hand without replacing the cookies', () => {
    const game = startActualGame({ room: 'bedroom', from: 'hall' });
    expect(game.pictures('room-phone')).toHaveLength(0);
    game.use('bedsideTable');
    const { phone, point, hand } = bedsidePhone(game);
    expect(game.pictures('room-cookies')).toHaveLength(1);
    expect(game.shown().filter((node) => node.kind === 'circle' && node.interactive && node !== hand).length).toBeGreaterThan(0);
    game.tap(point);
    expect(game.checkpoint()).toEqual({ slots: [PHONE, null, null, null], selected: 0 });
    expect(phone.visible).toBe(false);
    game.use('bedsideCookies');
    expect(game.checkpoint()).toEqual({ slots: [PHONE, COOKIES, null, null], selected: 1 });
    slot(game, 0); game.tap(point);
    expect(game.checkpoint()).toMatchObject({ slots: [null, COOKIES, null, null] });
    expect(phone.visible).toBe(true);
  });

  it('fills slot two and returns that source with another slot selected after a room visit', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, undefined, undefined], selected: 1 };
    const game = startActualGame({ room: 'bedroom', from: 'hall', inventory });
    game.use('bedsideTable');
    const { point } = bedsidePhone(game); game.tap(point);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, PHONE, null], selected: 2 });
    game.use('door'); game.run(1000);
    expect(game.room()).toBe('hall');
    expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, PHONE, null], selected: 2 });
    game.use('leftDoor'); game.run(1000); game.use('bedsideTable');
    expect(game.pictures('room-phone').filter((node) => node.depth !== game.body().depth)).toHaveLength(0);
    slot(game, 0);
    for (let step = 0; step < 300 && !game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - point.x, node.y - point.y) < 1); step += 1) {
      const body = game.body();
      game.holdKey(body.x + (0.5 - body.originX) * body.displayWidth < point.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    expect(game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - point.x, node.y - point.y) < 1), 'the owned phone retains its separate return hand').toBe(true);
    game.tap(point);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, null, null], selected: 0 });
    expect(game.pictures('room-phone').filter((node) => node.depth !== game.body().depth)).toHaveLength(1);
    game.tap(bedsidePhone(game).point);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, PHONE, null], selected: 2 });
  });

  it('refuses a full bag at the phone hand without losing any source or slot', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, { item: 'mug' }, { item: 'towel' }], selected: 1 };
    const game = startActualGame({ room: 'bedroom', from: 'hall', inventory });
    game.use('bedsideTable');
    const { point, phone } = bedsidePhone(game);
    const before = game.checkpoint();
    vi.mocked(showNotice).mockClear(); game.tap(point);
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.checkpoint()).toEqual(before);
    expect(phone.visible).toBe(true);
    expect(game.pictures('room-cookies')).toHaveLength(1);
  });

  it('refuses phone pickup during unfinished food use without restarting the portion', () => {
    const game = startActualGame({ room: 'bedroom', from: 'hall', inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 } });
    game.use('bedsideTable');
    const { point, phone } = bedsidePhone(game);
    game.text('Eat'); game.run(400);
    const before = game.checkpoint();
    vi.mocked(showNotice).mockClear(); game.tap(point);
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    expect(game.checkpoint()).toEqual(before);
    expect(before).toMatchObject({ using: { slot: 0, elapsedMs: 400 } });
    expect(phone.visible).toBe(true);
  });
});
