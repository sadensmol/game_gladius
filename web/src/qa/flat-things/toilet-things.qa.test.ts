import { describe, expect, it, vi } from 'vitest';

import { BATH, BATH_FRONT, GIRL, GIRL_GI_SITTING, GIRL_HOME_CLOTHES_SITTING, GIRL_SITTING, KIMONO, SHAMPOO, SOAP, TOILET_OPEN, TOWEL, WASH_CABINET_OPEN } from '../../assets';
import { FakeGame } from '../club-entrance/fake-game';
import { expectHand, expectPicture, type HandName, tapHand, use, walkTo } from '../metro-stops/moves';
import { expectSits, expectStands, expectTakes, expectWashes } from './things';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

function atThing(part: HandName, kimonoOn = false): FakeGame {
  const game = new FakeGame({ room: 'toilet', from: 'bedroom', kimonoOn });
  walkTo(game, part);
  expectHand(game, part);
  return game;
}

describe('the toilet', () => {
  it('opens, seats the character and closes when it stands up (TECH-129 flat AC16)', () => {
    const game = atThing('toilet');
    expectPicture(game, TOILET_OPEN, 0);
    tapHand(game, 'toilet');
    expectPicture(game, TOILET_OPEN);
    expectPicture(game, GIRL);
    expectSits(game, 'toilet');
    expectPicture(game, TOILET_OPEN, 0);
  });

  it('seats the character in the clothes that it wears (TECH-129 flat AC16)', () => {
    for (const { kimonoOn, clothes } of [
      { kimonoOn: false, clothes: GIRL_HOME_CLOTHES_SITTING },
      { kimonoOn: true, clothes: GIRL_GI_SITTING },
    ]) {
      const game = atThing('toilet', kimonoOn);
      tapHand(game, 'toilet');
      tapHand(game, 'toilet');
      expectPicture(game, clothes);
    }
  });
});

describe('the washbasin', () => {
  it('has water and foam for a moment (TECH-129 flat AC17)', () => {
    expectWashes(atThing('washbasin'), 'washbasin');
  });
});

describe('the bath', () => {
  it('lies over the character in it, and the next tap makes it stand where it stood (TECH-129 flat AC17)', () => {
    const game = atThing('bath');
    expectPicture(game, BATH);
    const stood = game.bodyMiddle();
    tapHand(game, 'bath');
    const order = game.shown();
    const [front] = expectPicture(game, BATH_FRONT);
    const bodies = [GIRL, GIRL_SITTING].flatMap((picture) => game.pictures(picture));
    expect(bodies, 'the character in the bath').toHaveLength(1);
    for (const body of bodies) {
      expect(front && order.indexOf(front), 'the front of the bath over the character').toBeGreaterThan(order.indexOf(body));
    }

    tapHand(game, 'bath');
    expectStands(game, stood, 'after the bath');
  });

  it('keeps the character in it while the arrows are held (TECH-129 flat AC17)', () => {
    const game = atThing('bath');
    const stood = game.bodyMiddle();
    tapHand(game, 'bath');
    game.holdButton('left', 500);
    game.holdButton('up', 100);
    expectHand(game, 'bath');
    tapHand(game, 'bath');
    expectStands(game, stood, 'after the bath');
  });
});

describe('the things of the toilet room', () => {
  it('are soap and shampoo in the cabinet, which opens and closes (TECH-129 flat AC18)', () => {
    const game = atThing('washCabinet');
    for (const count of [1, 0]) {
      use(game, 'washCabinet');
      for (const picture of [WASH_CABINET_OPEN, SOAP, SHAMPOO]) {
        expectPicture(game, picture, count);
      }
    }
  });

  it('are each for the character to take and put back (TECH-129 flat AC18)', () => {
    const cabinet = atThing('washCabinet');
    use(cabinet, 'washCabinet');
    expectTakes(cabinet, 'soap', SOAP);
    expectTakes(cabinet, 'shampoo', SHAMPOO);

    const wardrobe = atThing('wardrobe');
    use(wardrobe, 'wardrobe');
    expectPicture(wardrobe, KIMONO);
    expectTakes(wardrobe, 'towel', TOWEL);
    expect(wardrobe.opened, 'rooms opened').toEqual([]);
  });
});
