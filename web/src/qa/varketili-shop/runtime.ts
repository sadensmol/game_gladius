import { expect, vi } from 'vitest';

import type { Inventory } from '../../inventory';
import { buttonLayout } from '../../scenes/training';
import { shopLayout } from '../../scenes/shop';
import { SchoolGame } from '../school98/runtime';

export const HOME_APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
export const HOME_SOAP = { item: 'soap', sourceId: 'toilet.washCabinet.soap' } as const;
export const HOME_MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
export const GAP: Inventory = { slots: [undefined, HOME_APPLE, undefined, undefined], selected: 1 };
export const FULL: Inventory = { slots: [HOME_APPLE, HOME_SOAP, HOME_MUG, { item: 'burger' }], selected: 2 };

export function aperture(game: SchoolGame): { readonly x: number; readonly y: number } {
  const facades = game.shown().filter((node) => node.kind === 'image'
    && ['shop-building', 'shop-building-open'].includes(node.key.replace(/^room-/, '')));
  expect(facades, 'one actual projected shop facade must identify the entrance').toHaveLength(1);
  const facade = facades[0];
  if (facade === undefined) return expect.fail('the shop facade must exist');
  return {
    x: facade.x - facade.originX * facade.displayWidth + 230 * facade.displayWidth / 460,
    y: facade.y - facade.originY * facade.displayHeight + 190 * facade.displayHeight / 280,
  };
}

export function device(record: unknown = { slots: [] }): Map<string, string> {
  const records = new Map([['gladius.language', 'en'], ['gladius.inventory', JSON.stringify(record)]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => { records.set(key, value); },
  });
  return records;
}

export function walk(game: SchoolGame, target: () => { readonly x: number; readonly y: number }, visibleOnly = false): void {
  for (let step = 0; step < 1_200; step += 1) {
    const body = game.shown().find((node) => node.kind === 'image' && /^room-(boy|girl)(-moving-(front|side))?$/.test(node.key));
    expect(body, 'the real scene must draw its player').toBeDefined();
    if (body === undefined) return;
    const center = body.x + (0.5 - body.originX) * body.displayWidth;
    const { x, y } = target();
    const visible = x > 30 && x < game.scale.width - 30 && y > 0 && y < game.scale.height;
    if (visible && (visibleOnly || Math.abs(x - center) < 12 * Math.min(game.scale.width / 800, game.scale.height / 600))) return;
    const point = buttonLayout(game.scale.width, game.scale.height)[x < center ? 'left' : 'right'];
    const arrow = game.shown().find((node) => node.kind === 'circle' && node.interactive && node.x === point.x && node.y === point.y);
    expect(arrow, 'ordinary movement must remain available outside the catalogue').toBeDefined();
    for (const listener of arrow?.listeners.filter(({ event }) => event === 'pointerdown') ?? []) {
      listener.handler.call(listener.context, { id: 1, pointerId: 11 });
    }
    game.run(40);
    for (const listener of arrow?.listeners.filter(({ event }) => event === 'pointerup' || event === 'pointerout') ?? []) {
      listener.handler.call(listener.context, { id: 1, pointerId: 11 });
    }
  }
  expect.fail('ordinary movement did not reach the current projected shop target');
}

export function enter(inventory: Inventory = GAP, visitor = false): SchoolGame {
  const game = new SchoolGame({ room: visitor ? 'varketili' : 'street', from: visitor ? 'firstTrain' : 'ground', kimonoOn: true, inventory }, undefined,
    { homeStop: visitor ? 'isani' : 'varketili' });
  game.resize({ width: 800, height: 600 });
  if (visitor) {
    game.use('leftDoor');
    expect(game.data.room).toBe('varketiliStreet');
  }
  walk(game, () => aperture(game));
  game.tapPoint(aperture(game));
  game.until(() => String(game.data.room) === 'varketiliShop');
  expect(game.data.room).toBe('varketiliShop');
  return game;
}

export function checkout(game: SchoolGame): void {
  const counter = shopLayout(game.scale.width, game.scale.height).shopCounter;
  walk(game, () => ({ x: counter.x + counter.width / 2, y: counter.y + counter.height / 2 }));
  game.tapPoint({ x: counter.x + counter.width / 2, y: counter.y + counter.height / 2 });
}
