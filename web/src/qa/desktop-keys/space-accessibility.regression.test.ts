import { describe, expect, it, vi } from 'vitest';

import { GIRL_GI, KIMONO, WARDROBE_OPEN } from '../../assets';
import { FakeKeyboardGame, FRAME_MS } from './fake-keyboard-game';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CROSS_ROOM_MS = 10_000;
const DOOR_MS = 1_000;

function approachHand(game: FakeKeyboardGame, part: Parameters<FakeKeyboardGame['hand']>[0]): void {
  const goal = game.hand(part).x;
  const key = goal < game.middleX() ? 'ArrowLeft' : 'ArrowRight';
  game.keyDown(key);
  for (let elapsed = 0; elapsed < CROSS_ROOM_MS && (game.middleX() < goal) === (key === 'ArrowRight'); elapsed += FRAME_MS) {
    const before = game.middleX();
    game.run(FRAME_MS);
    if (game.middleX() === before) break;
  }
  game.keyUp(key);
  game.run(FRAME_MS);
  expect(game.isHandShown(part), `${part}: its hand is within reach`).toBe(true);
}

describe('essential Space targets', () => {
  it.each([8, 30])('keeps the kimono and kitchen exit selectable at age %i', (age) => {
    const wardrobe = new FakeKeyboardGame({ room: 'toilet', from: 'bedroom' }, age);
    approachHand(wardrobe, 'wardrobe');
    expect(wardrobe.isHandShown('wardrobe'), 'the wardrobe is within reach').toBe(true);
    wardrobe.tapKey('Space');
    expect(wardrobe.isPictureShown(WARDROBE_OPEN), 'Space opens the wardrobe').toBe(true);
    expect(wardrobe.isPictureShown(KIMONO), 'the required kimono is available').toBe(true);
    approachHand(wardrobe, 'kimono');
    wardrobe.tapKey('Space');
    expect.soft(wardrobe.isPictureShown(GIRL_GI), 'the next Space puts on the required kimono').toBe(true);
    expect.soft(wardrobe.isPictureShown(KIMONO), 'the worn kimono leaves the wardrobe').toBe(false);

    const kitchen = new FakeKeyboardGame({ room: 'kitchen', from: 'hall', kimonoOn: true }, age);
    approachHand(kitchen, 'door');
    expect(kitchen.isHandShown('door'), 'the unbarred exit is within reach').toBe(true);
    kitchen.tapKey('Space');
    kitchen.run(DOOR_MS);
    expect(kitchen.opened, 'Space opens the exit instead of sitting on a competing chair').toEqual(['corridor']);
  });
});
