import { describe, expect, it, vi } from 'vitest';

import { BED_BLANKET } from '../../assets';
import { FakeKeyboardGame } from './fake-keyboard-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const SHORT_MS = 300;

describe('the key events of the browser', () => {
  it('end a walk with Cmd, because macOS does not tell of an arrow let go while Cmd is down (TECH-133)', () => {
    const game = new FakeKeyboardGame({ room: 'hall', from: 'bedroom' });
    const walk = (): number => {
      const before = game.place().x;
      game.run(SHORT_MS);
      return game.place().x - before;
    };

    game.keyDown('ArrowRight');
    expect(walk(), 'before').toBeGreaterThan(0);
    game.keyDown('MetaLeft', { metaKey: true });
    game.keyUp('MetaLeft');
    expect(walk(), 'after Cmd').toBe(0);
    game.keyDown('ArrowRight');
    expect(walk(), 'a new press').toBeGreaterThan(0);
  });

  it('count once when several come in one frame (TECH-133)', () => {
    const game = new FakeKeyboardGame({ room: 'bedroom' });
    game.walkTo('bed');

    game.tapKey('Space');
    // the third event of the frame: Phaser gives the first two again
    game.keyDown('ArrowUp');
    game.run(SHORT_MS);

    expect(game.isPictureShown(BED_BLANKET), 'in the bed').toBe(true);
  });
});
