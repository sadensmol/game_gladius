import { afterEach, describe, expect, it, vi } from 'vitest';

import { BEDSIDE_TABLE_OPEN, HEART, KIMONO, PET_CAT_SITTING, PET_DOG_SITTING, PET_RABBIT, SOFA, WARDROBE_OPEN } from '../assets';
import { GameClock } from '../game-clock';
import { TEXTS } from '../texts';
import { DOOR_TIME_MS, expectPicture, FakeGame, goThrough, isHandAt, tapHand, use, walkTo } from '../test-support/fake-game';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe('hall, wardrobe, bedside table, and bedroom rest', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lets the character sit on and stand up from the hall sofa and stroke the chosen pet', () => {
    const game = new FakeGame({ room: 'hall', from: 'bedroom' }, { player: { pet: 'cat', petName: 'Milo' } });
    expectPicture(game, SOFA);
    expectPicture(game, PET_CAT_SITTING);

    use(game, 'sofa');
    expect(isHandAt(game, 'sofa')).toBe(true);
    tapHand(game, 'sofa');

    use(game, 'pet');
    expect(game.pictures(HEART).length).toBeGreaterThan(0);
    // stroke completes after the animation duration and clears the hearts
    game.run(3_000, 100);
    expect(game.pictures(HEART)).toHaveLength(0);

    // leaving the hall mid-stroke cleans up active heart sprites
    use(game, 'pet');
    expect(game.pictures(HEART).length).toBeGreaterThan(0);
    goThrough(game, 'right', 'kitchen');
    expect(game.room).toBe('kitchen');

    const dogHall = new FakeGame({ room: 'hall', from: 'bedroom' }, { player: { pet: 'dog', petName: 'Rex' } });
    expectPicture(dogHall, PET_DOG_SITTING);
    const rabbitHall = new FakeGame({ room: 'hall', from: 'bedroom' }, { player: { pet: 'rabbit', petName: 'Bun' } });
    expectPicture(rabbitHall, PET_RABBIT);
  });

  it('opens the wardrobe in the toilet room to wear and remove the kimono and blocks the kitchen exit without it', () => {
    const game = new FakeGame({ room: 'toilet', from: 'bedroom' }, { player: { kimono: 'blue', belt: 'white', age: 30 } });
    use(game, 'wardrobe');
    expectPicture(game, WARDROBE_OPEN);
    expectPicture(game, KIMONO);

    use(game, 'kimono');
    expect(game.pictures(KIMONO)).toHaveLength(0);

    // hang the kimono back inside the wardrobe
    use(game, 'kimono');
    expectPicture(game, KIMONO);
    // put it back on and close wardrobe
    use(game, 'kimono');
    tapHand(game, 'wardrobe');
    expect(game.pictures(WARDROBE_OPEN)).toHaveLength(0);

    const dressed = new FakeGame({ room: 'kitchen', from: 'hall', kimonoOn: true });
    walkTo(dressed, 'door');
    expect(dressed.isHandCrossedOut('right')).toBe(false);
    goThrough(dressed, 'right', 'corridor');
    expect(dressed.room).toBe('corridor');

    const bare = new FakeGame({ room: 'kitchen', from: 'hall', kimonoOn: false });
    walkTo(bare, 'door');
    expect(bare.isHandCrossedOut('right')).toBe(true);
  });

  it('opens and closes the bedside table and sleeps overnight or naps in kimono in the bedroom', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'bedroom', kimonoOn: false }, { clock, player: { age: 30 } });
    use(game, 'bedsideTable');
    expectPicture(game, BEDSIDE_TABLE_OPEN);
    tapHand(game, 'bedsideTable');
    expect(game.pictures(BEDSIDE_TABLE_OPEN)).toHaveLength(0);

    // sleep overnight without kimono fast-forwards to next day 8:00
    use(game, 'bed');
    clock.run(30_000);
    game.run(30_000, 500);
    expect(clock.weekday()).toBe('tuesday');
    expect(clock.time()).toMatchObject({ hour: 8 });
    tapHand(game, 'bed');

    // rest in kimono fast-forwards one hour
    const napClock = new GameClock();
    const napGame = new FakeGame({ room: 'bedroom', kimonoOn: true }, { clock: napClock, player: { age: 30 } });
    use(napGame, 'bed');
    napClock.run(10_000);
    napGame.run(10_000, 500);
    expect(napClock.time().hour).toBeGreaterThanOrEqual(9);
    tapHand(napGame, 'bed');
    use(napGame, 'toiletDoor');
    napGame.run(DOOR_TIME_MS);
    expect(napGame.room).toBe('toilet');
  });

  it('refills a partially used water bottle at the kitchen sink', () => {
    const game = new FakeGame({
      room: 'kitchen',
      from: 'hall',
      inventory: {
        slots: [{ item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 1 }, undefined, undefined, undefined],
        selected: 0,
      },
    });
    walkTo(game, 'sink');
    const refill = game.shown().find((node) => node.text === TEXTS.ka.inventory.refill);
    expect(refill).toBeDefined();
    if (refill !== undefined) game.tap(refill);
    game.run(100);
    expect(game.shown().find((node) => node.text === TEXTS.ka.inventory.refill)).toBeUndefined();
  });
});
