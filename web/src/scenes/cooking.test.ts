import { describe, expect, it, vi } from 'vitest';

import { PIE, PLATE, SOAP } from '../assets';
import { GameClock } from '../game-clock';
import { FakeGame } from '../qa/club-entrance/fake-game';
import { expectHand, expectPicture, isHandAt, jump, MINUTE_MS, use } from '../qa/metro-stops/moves';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const BAKED_MS = 4 * MINUTE_MS;

function kitchenWithPie(): { readonly game: FakeGame; readonly clock: GameClock } {
  const clock = new GameClock();
  const game = new FakeGame({ room: 'kitchen', from: 'hall' }, { clock });
  use(game, 'stove');
  jump(game, clock, BAKED_MS);
  return { game, clock };
}

describe('a pie from the stove', () => {
  it('is back on the stove when the character takes another thing', () => {
    const { game } = kitchenWithPie();
    use(game, 'pie');
    use(game, 'wallCabinet');
    use(game, 'plate');

    expectPicture(game, PIE);
    use(game, 'pie');
    expectPicture(game, PLATE);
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
