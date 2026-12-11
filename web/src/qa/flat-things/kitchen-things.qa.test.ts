import { describe, expect, it, vi } from 'vitest';

import { APPLE, COOKIES, FRIDGE_OPEN, GIRL_SITTING, JAM, KITCHEN_BASE_CABINET_OPEN, KITCHEN_TABLE, KITCHEN_WALL_CABINET_OPEN, MILK, MUG, PASTA, PLATE } from '../../assets';
import { FakeGame } from '../club-entrance/fake-game';
import { expectHand, expectPicture, type HandName, isHandAt, tapHand, use, walkTo } from '../metro-stops/moves';
import { expectSits, expectTakes, expectWashes } from './things';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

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
