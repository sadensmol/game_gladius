import { assert, describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { PIE, PLATE, SOAP, APPLE, COOKED_PASTA, COOKIES, JAM, MILK, FRIDGE_OPEN, GIRL_SITTING, KITCHEN_BASE_CABINET_OPEN, KITCHEN_TABLE, KITCHEN_WALL_CABINET_OPEN, MUG, PASTA, DISH_BURGER, DISH_FRIES } from '../assets';
import { GameClock } from '../game-clock';
import { boxOf, FakeGame, expectHand, expectPicture, goThrough, isHandAt, jump, MINUTE_MS, use, pass, tapHand, EVERY_WINDOW, type WindowSize, type HandName, walkTo } from '../test-support/fake-game';
import { TrainingScene, type RoomName, buttonLayout, handPlace } from './training';
import { type Inventory } from '../inventory';
import { showNotice } from '../notices';
import { isFood } from './eating';
import { type ItemPart } from './storage';
import { approachDrawnSource, expectSits, expectTakes, expectWashes } from '../test-support/scene-helpers';
import { pushUpButtonPlace } from './club';
import { menuLayout } from './mcdonalds-menu';

const sceneRuntime = ({ scene: undefined as unknown, scenes: [] as object[] });
vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) { sceneRuntime.scene = this; sceneRuntime.scenes.push(this); } },
}));

vi.mock('../notices', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../notices')>();
  return { ...actual, showNotice: vi.fn((...args: Parameters<typeof actual.showNotice>) => actual.showNotice(...args)) };
});

describe('cooking', () => {
const runtime = sceneRuntime;


const BAKED_MS = 4 * MINUTE_MS;

function kitchenWithPie(): { readonly game: FakeGame; readonly clock: GameClock } {
  const clock = new GameClock();
  const game = new FakeGame({ room: 'kitchen', from: 'hall' }, { clock });
  use(game, 'stove');
  jump(game, clock, BAKED_MS);
  return { game, clock };
}

describe('a pie from the stove', () => {
  it('stays owned off the stove when the character takes another thing', () => {
    const { game } = kitchenWithPie();
    const source = game.pictures(PIE).map(boxOf);
    use(game, 'pie');
    use(game, 'wallCabinet');
    use(game, 'plate');
    expect(game.pictures(PIE).map(boxOf).some((box) => source.some((original) => original.left === box.left && original.top === box.top)), 'the owned pie must not return to its stove').toBe(false);

    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const restart = vi.spyOn(scene.scene, 'restart');
    goThrough(game, 'left', 'hall');
    expect(restart.mock.calls.at(-1)?.[0]).toMatchObject({
      inventory: { slots: [{ item: 'pie' }, { item: 'plate' }, undefined, undefined], selected: 1 }, carried: 'plate',
    });
  });

  it('is gone from the stove when the character has eaten it, and the stove bakes the next one', () => {
    const { game, clock } = kitchenWithPie();
    use(game, 'pie');
    game.tapPushUp();
    game.run(2_000);
    expectPicture(game, PIE, 0);

    use(game, 'stove');
    jump(game, clock, BAKED_MS);
    expectPicture(game, PIE);
    expect(isHandAt(game, 'stove'), 'the hand of the stove beside the pie').toBe(false);
  });
});

describe('a thing in the hand', () => {
  it('does not show while the character is in the bath', () => {
    const game = new FakeGame({ room: 'toilet', from: 'bedroom', carried: 'soap' });
    use(game, 'bath');
    expectPicture(game, SOAP, 0);
  });
});

describe('a grown-up', () => {
  it('comes up to the last chair in the smallest window that shows the room in full', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall', carried: 'plate' }, { size: { width: 800, height: 600 } });
    game.walk('right');
    expectHand(game, 'chair3');
    use(game, 'chair3');
    expectPicture(game, PLATE);
  });
});
});

describe('food', () => {
const runtime = sceneRuntime;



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
        game.tap(approachDrawnSource(game, source)); game.run(20);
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
});

describe('hand-places', () => {
// the hands that can show together
const KITCHEN_HANDS: readonly HandName[] = [
  'leftDoor',
  'door',
  'fridge',
  'pasta',
  'apple',
  'milk',
  'wallCabinet',
  'plate',
  'cookies',
  'baseCabinet',
  'mug',
  'jam',
  'sink',
  'chair1',
  'chair2',
  'chair3',
];
// the stove, or a dish on it
const KITCHENS: readonly (readonly HandName[])[] = (['stove', 'pie', 'cookedPasta'] as const).map((part) => [...KITCHEN_HANDS, part]);
const TOILET_ROOM: readonly HandName[] = ['leftDoor', 'toilet', 'washbasin', 'washCabinet', 'soap', 'shampoo', 'bath', 'wardrobe', 'kimono', 'towel'];
const WINDOWS: readonly WindowSize[] = [...EVERY_WINDOW, { width: 800, height: 600 }, { width: 1280, height: 720 }];

// both keep the places that they had before
function isOldPair(name: string, other: string): boolean {
  return name === 'hand of "mug"' && other === 'button "food"';
}

function expectApart(parts: readonly HandName[], { width, height }: WindowSize): void {
  const hands = parts.map((name) => ({ name: `hand of "${name}"`, ...handPlace(name, width, height) }));
  const buttons = Object.entries({ ...buttonLayout(width, height), food: pushUpButtonPlace(width, height) }).map(([name, place]) => ({ name: `button "${name}"`, ...place }));
  for (const { name, x, y, radius } of hands) {
    const label = `${width}x${height}, ${name}`;
    const inside = Math.min(x, y, width - x, height - y);
    expect(inside, `${label}: whole in the window`).toBeGreaterThanOrEqual(radius);
    for (const other of [...hands, ...buttons].filter((place) => place.name !== name && !isOldPair(name, place.name))) {
      expect(Math.hypot(x - other.x, y - other.y), `${label}: clear of the ${other.name}`).toBeGreaterThanOrEqual(radius + other.radius);
    }
  }
}

describe('the hands', () => {
  it('of the kitchen are whole and clear of each other and of the buttons in every window (TECH-129 flat AC19)', () => {
    for (const size of WINDOWS) {
      for (const parts of KITCHENS) {
        expectApart(parts, size);
      }
    }
  });

  it('of the toilet room are whole and clear of each other and of the buttons in every window (TECH-129 flat AC19)', () => {
    for (const size of WINDOWS) {
      expectApart(TOILET_ROOM, size);
    }
  });
});
});

describe('kitchen-things', () => {
const HOLDERS = [
  { part: 'fridge', open: FRIDGE_OPEN, items: { pasta: PASTA, apple: APPLE, milk: MILK } },
  { part: 'wallCabinet', open: KITCHEN_WALL_CABINET_OPEN, items: { plate: PLATE, cookies: COOKIES } },
  { part: 'baseCabinet', open: KITCHEN_BASE_CABINET_OPEN, items: { mug: MUG, jam: JAM } },
] as const;
const CHAIRS = ['chair1', 'chair2', 'chair3'] as const;

function inKitchen(): FakeGame {
  return new FakeGame({ room: 'kitchen', from: 'hall' });
}

function atThing(part: HandName): FakeGame {
  const game = inKitchen();
  walkTo(game, part);
  expectHand(game, part);
  return game;
}

describe('the kitchen', () => {
  it('shows a hand on each thing when the character is at it (TECH-129 flat AC12)', () => {
    for (const part of ['fridge', 'stove', 'sink', 'wallCabinet', 'baseCabinet', ...CHAIRS] as const) {
      atThing(part);
    }
  });

  it('shows no hand on a thing far from the character (TECH-129 flat AC12)', () => {
    const game = atThing('fridge');
    game.walk('right');
    expect(isHandAt(game, 'fridge'), 'the hand of the fridge from the right end').toBe(false);
    expect(CHAIRS.some((chair) => isHandAt(game, chair)), 'a hand of a chair at the right end').toBe(true);
    game.walk('left');
    expect(CHAIRS.some((chair) => isHandAt(game, chair)), 'a hand of a chair from the left end').toBe(false);
  });

  it('has the food in the fridge and the cabinets, which open and close (TECH-129 flat AC12)', () => {
    for (const { part, open, items } of HOLDERS) {
      const game = inKitchen();
      for (const count of [1, 0]) {
        use(game, part);
        expectPicture(game, open, count);
        for (const picture of Object.values(items)) {
          expectPicture(game, picture, count);
        }
      }
    }
  });

  it('gives the character each thing, and takes it back (TECH-129 flat AC12)', () => {
    for (const { part, items } of HOLDERS) {
      const game = inKitchen();
      use(game, part);
      for (const [item, picture] of Object.entries(items) as [HandName, (typeof items)[keyof typeof items]][]) {
        expectTakes(game, item, picture);
      }
    }
  });

  it('has a table with three chairs, where the character sits down and stands up (TECH-129 flat AC15)', () => {
    expectPicture(inKitchen(), KITCHEN_TABLE);
    for (const chair of CHAIRS) {
      expectSits(atThing(chair), chair);
    }
  });

  it('seats the character only when it is at the chair (TECH-129 flat AC15)', () => {
    const game = inKitchen();
    game.walk('left');
    tapHand(game, 'chair2');
    expectPicture(game, GIRL_SITTING, 0);
    use(game, 'chair2');
    expectPicture(game, GIRL_SITTING);
  });

  it('has a sink with water for a moment (TECH-129 flat AC15)', () => {
    expectWashes(atThing('sink'), 'sink');
  });
});
});

describe('tray-meal-supplementary', () => {
describe('carried food during a restaurant visit', () => {
  it('keeps the apple through ordering and every tray dish, then restores its food action (TECH-129 B6)', () => {
    const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', carried: 'apple' });
    expectPicture(game, APPLE);
    expect(game.pushUpButton(), 'food action before ordering').toBeDefined();

    use(game, 'counter');
    expect(game.pushUpButton(), 'no carried-food action in the menu').toBeUndefined();
    const menu = menuLayout(game.window.width, game.window.height);
    for (const box of [menu.dishes.burger, menu.dishes.fries, menu.order]) {
      game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      game.run(20);
    }
    expect(game.pushUpButton(), 'food action while the order cooks').toBeDefined();
    expectPicture(game, DISH_BURGER, 0);
    expectPicture(game, DISH_FRIES, 0);
    game.run(5_000);
    expect(game.pushUpButton(), 'food action during cooking').toBeDefined();
    game.run(5_000);
    expectPicture(game, DISH_BURGER);
    expectPicture(game, DISH_FRIES);
    expectPicture(game, APPLE);
    expect(game.pushUpButton(), 'no carried-food action with a full tray').toBeUndefined();

    use(game, 'table');
    game.run(700);
    expectPicture(game, DISH_BURGER);
    expectPicture(game, DISH_FRIES);
    expect(game.pushUpButton(), 'no carried-food action during the first dish').toBeUndefined();
    game.run(800);
    expectPicture(game, DISH_BURGER, 0);
    expectPicture(game, DISH_FRIES);
    expectPicture(game, APPLE);
    expect(game.pushUpButton(), 'no carried-food action while a tray dish remains').toBeUndefined();

    tapHand(game, 'table');
    game.run(700);
    expectPicture(game, DISH_FRIES);
    expectPicture(game, APPLE);
    expect(game.pushUpButton(), 'no carried-food action while the last dish is being eaten').toBeUndefined();
    game.run(800);
    expectPicture(game, DISH_FRIES, 0);
    expectPicture(game, APPLE);
    expect(game.pushUpButton(), 'food action returns only after the meal').toBeDefined();

    goThrough(game, 'left', 'clubStreet');
    expectPicture(game, APPLE);
    game.tapPushUp();
    game.run(2_000);
    expectPicture(game, APPLE, 0);
    expect(game.pushUpButton(), 'the apple was still carried and can now be eaten').toBeUndefined();
  });
});
});
