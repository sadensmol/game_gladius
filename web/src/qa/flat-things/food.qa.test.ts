import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { APPLE, COOKED_PASTA, COOKIES, JAM, MILK, PIE, PLATE } from '../../assets';
import { GameClock } from '../../game-clock';
import type { Inventory } from '../../inventory';
import { showNotice } from '../../notices';
import { isFood } from '../../scenes/eating';
import type { ItemPart } from '../../scenes/storage';
import { type RoomName, TrainingScene } from '../../scenes/training';
import { FakeGame } from '../club-entrance/fake-game';
import { expectPicture, goThrough, jump, MINUTE_MS, pass, tapHand, use } from '../metro-stops/moves';

const runtime = vi.hoisted(() => ({ scenes: [] as object[] }));
vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor() { runtime.scenes.push(this); } },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

const COOKING_MS = 3 * MINUTE_MS;
const EATING_MS = 2_500;
const FOOD = { apple: APPLE, milk: MILK, cookies: COOKIES, jam: JAM, pie: PIE, cookedPasta: COOKED_PASTA } as const;
const NO_FOOD: readonly ItemPart[] = ['plate', 'mug', 'pasta', 'soap', 'shampoo', 'towel'];
const FOOD_PLACES: readonly { readonly room: RoomName; readonly from: RoomName }[] = [
  { room: 'kitchen', from: 'hall' },
  { room: 'toilet', from: 'bedroom' },
  { room: 'street', from: 'ground' },
  { room: 'firstTrain', from: 'varketili' },
  { room: 'universityStreet', from: 'technicalUniversity' },
];
const PLATE_ENTRY = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const APPLE_ENTRY = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;

beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() }); });
afterEach(() => { runtime.scenes.length = 0; vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function leaveState(game: FakeGame, end: 'left' | 'right', to: RoomName): object {
  const scene = [...runtime.scenes].reverse().find((scene) => scene instanceof TrainingScene);
  assert(scene instanceof TrainingScene);
  const restart = vi.spyOn(scene.scene, 'restart');
  goThrough(game, end, to);
  const data = restart.mock.calls.at(-1)?.[0];
  assert(data !== undefined);
  return data;
}

function inKitchen(carried?: ItemPart): { readonly game: FakeGame; readonly clock: GameClock } {
  const clock = new GameClock();
  return { game: new FakeGame({ room: 'kitchen', from: 'hall', ...(carried === undefined ? {} : { carried }) }, { clock }), clock };
}

describe('the stove', () => {
  it('bakes a pie in three minutes, which count down, and the character takes it (TECH-129 flat AC13)', () => {
    const { game, clock } = inKitchen();
    use(game, 'stove');
    const counts: string[] = [];
    for (let passed = 0; passed < COOKING_MS - MINUTE_MS / 2; passed += MINUTE_MS) {
      pass(game, clock, MINUTE_MS / 2);
      counts.push(game.texts().filter((text) => /^\d$/.test(text)).join());
      expectPicture(game, PIE, 0);
      pass(game, clock, MINUTE_MS / 2);
    }
    expect(counts, 'the minutes left').toEqual(['3', '2', '1']);

    pass(game, clock, MINUTE_MS / 2);
    expect(game.texts().filter((text) => /^\d$/.test(text)), 'the count at the end').toEqual([]);
    expectPicture(game, PIE);
    use(game, 'pie');
    goThrough(game, 'left', 'hall');
    expectPicture(game, PIE);
  });

  it('cooks the raw pasta that the character holds (TECH-129 flat AC13)', () => {
    const { game, clock } = inKitchen('pasta');
    use(game, 'stove');
    jump(game, clock, COOKING_MS + MINUTE_MS / 2);
    expectPicture(game, COOKED_PASTA);
    expectPicture(game, PIE, 0);
  });

  it('goes on cooking one dish while the character taps again and is in another room (TECH-129 flat AC13)', () => {
    const { game, clock } = inKitchen('plate');
    use(game, 'stove');
    jump(game, clock, MINUTE_MS);
    tapHand(game, 'stove');
    goThrough(game, 'left', 'hall');
    jump(game, clock, 1.9 * MINUTE_MS);
    goThrough(game, 'right', 'kitchen');
    expectPicture(game, PIE, 0);
    goThrough(game, 'left', 'hall');
    jump(game, clock, 0.2 * MINUTE_MS);
    goThrough(game, 'right', 'kitchen');
    expectPicture(game, PIE);
    expectPicture(game, PLATE);
    use(game, 'pie');
    use(game, 'wallCabinet'); use(game, 'cookies');
    expectPicture(game, PIE, 0);
    expect(leaveState(game, 'left', 'hall')).toMatchObject({
      inventory: { slots: [PLATE_ENTRY, { item: 'pie', sourceId: 'kitchen.stove.pie' }, { item: 'cookies', sourceId: 'kitchen.wallCabinet.cookies' }, undefined], selected: 2 },
      cooking: { dish: 'pie' }, carried: 'cookies',
    });
  });
});

describe('the button of the food in the hand', () => {
  it('shows with each food, and a tap eats it (TECH-129 flat AC14)', () => {
    for (const [carried, picture] of Object.entries(FOOD) as [ItemPart, (typeof FOOD)[keyof typeof FOOD]][]) {
      const game = new FakeGame({ room: 'bedroom', carried });
      expect(game.pushUpButton(), `${carried}: the button`).toBeDefined();
      game.tapPushUp();
      game.run(EATING_MS);
      expectPicture(game, picture, 0);
      expect(game.pushUpButton(), `${carried}: the button after the meal`).toBeUndefined();
    }
    const game = new FakeGame({ room: 'bedroom', inventory: { slots: [APPLE_ENTRY, PLATE_ENTRY, undefined, undefined], selected: 0 } });
    expect(game.pushUpButton(), 'the selected inventory portion uses the existing action').toBeDefined();
    game.tapPushUp(); game.run(EATING_MS);
    expectPicture(game, APPLE, 0);
    expect(game.pushUpButton()).toBeUndefined();
    expect(leaveState(game, 'right', 'hall')).toMatchObject({ inventory: { slots: [undefined, PLATE_ENTRY, undefined, undefined], selected: 0 }, carried: undefined });
  });

  it('shows in other rooms and places (TECH-129 flat AC14)', () => {
    for (const place of FOOD_PLACES) {
      const game = new FakeGame({ ...place, carried: 'apple', kimonoOn: true }, { clock: new GameClock() });
      expect(game.pushUpButton(), `${place.room}: the button`).toBeDefined();
      const bodyDepth = game.body().depth;
      const world = game.pictures(APPLE).filter(({ depth }) => depth !== bodyDepth);
      expect(world, `${place.room}: independent world sources before use`).toHaveLength(place.room === 'street' ? 1 : 0);
      expect(game.pictures(APPLE).filter(({ depth }) => depth === bodyDepth), `${place.room}: one carried portion`).toHaveLength(1);
      game.tapPushUp();
      game.run(EATING_MS);
      expect(game.pictures(APPLE).filter(({ depth }) => depth === game.body().depth), `${place.room}: the consumed possession disappears`).toHaveLength(0);
      expect(game.pushUpButton(), `${place.room}: the consumed portion has no remaining use action`).toBeUndefined();
      expect(game.pictures(APPLE).filter(({ depth }) => depth !== game.body().depth), `${place.room}: independent source stays available`).toHaveLength(world.length);
      if (place.room === 'street') {
        const source = world[0]; assert(source !== undefined);
        const point = { x: source.x, y: source.y };
        for (let step = 0; step < 100 && Math.abs(game.bodyMiddle().x - point.x) > 20; step += 1) {
          game.holdButton(game.bodyMiddle().x < point.x ? 'right' : 'left', 60, 20);
        }
        game.tap(point); game.run(20);
        expect(game.pictures(APPLE).filter(({ depth }) => depth !== game.body().depth), 'the explicitly acquired street source is no longer duplicated in the world').toHaveLength(0);
        expect(leaveState(game, 'left', 'ground')).toMatchObject({ inventory: { slots: [{ item: 'apple', sourceId: 'street.apple' }, undefined, undefined, undefined], selected: 0 }, carried: 'apple' });
      }
    }
  });

  it('is only for food (TECH-129 flat AC14)', () => {
    for (const food of Object.keys(FOOD) as ItemPart[]) {
      expect(isFood(food), food).toBe(true);
    }
    for (const item of NO_FOOD) {
      expect(isFood(item), item).toBe(false);
      expect(new FakeGame({ room: 'bedroom', carried: item }).pushUpButton(), `${item}: a button`).toBeUndefined();
    }
    const inventory: Inventory = { slots: [PLATE_ENTRY, { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' }, { item: 'soap', sourceId: 'toilet.washCabinet.soap' }, { item: 'towel', sourceId: 'toilet.wardrobe.towel' }], selected: 1 };
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory });
    expect(game.pushUpButton(), 'selected nonfood stays nonfood in a full inventory').toBeUndefined();
    use(game, 'fridge');
    expectPicture(game, APPLE);
    use(game, 'apple');
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expectPicture(game, APPLE);
    expect(leaveState(game, 'left', 'hall')).toMatchObject({ inventory, carried: 'mug' });
  });

  it('is away while the menu of the McDonald\'s is open (TECH-129 flat AC14)', () => {
    const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', carried: 'apple' });
    expect(game.pushUpButton(), 'the button at the door').toBeDefined();
    use(game, 'counter');
    expect(game.pushUpButton(), 'the button with the open menu').toBeUndefined();
  });
});
