import { afterEach, describe, expect, it, vi } from 'vitest';

import { MCDONALDS_COUNTER, MCDONALDS_TABLE } from '../assets';
import { DISHES } from '../mcdonalds-order';
import { GameClock } from '../game-clock';
import { LANGUAGES } from '../language';
import { TEXTS } from '../texts';
import { stubStorage } from '../test-support/storage';
import { expectPicture, FakeGame, goThrough, use, walkTo } from '../test-support/fake-game';
import { menuLayout } from './mcdonalds-menu';
import { clockStripHeight } from './clock-place';
import type { Box } from './room-geometry';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe("McDonald's scene", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('orders dishes at the counter, waits for cooking, and eats at the table before leaving', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true }, { clock, player: { age: 30 } });
    expectPicture(game, MCDONALDS_COUNTER);
    expectPicture(game, MCDONALDS_TABLE);

    use(game, 'counter');
    const layout = menuLayout(game.window.width, game.window.height);
    const burger = layout.dishes.burger;
    game.tap({ x: burger.x + burger.width / 2, y: burger.y + burger.height / 2 });
    game.run(40);
    game.tap({ x: layout.order.x + layout.order.width / 2, y: layout.order.y + layout.order.height / 2 });
    game.run(40);

    for (let i = 0; i < 40; i += 1) {
      clock.run(500);
      game.run(500, 100);
    }

    walkTo(game, 'table');
    use(game, 'table');
    for (let i = 0; i < 40; i += 1) {
      clock.run(500);
      game.run(500, 100);
    }

    goThrough(game, 'left', 'clubStreet');
    expect(game.room).toBe('clubStreet');
  });
});

const REFERENCE_WINDOWS = [[390, 844], [844, 390], [750, 331], [820, 1180], [1180, 820]] as const;

function expectTouchTargetsApart(buttons: readonly [string, Box][], width: number, height: number): void {
  for (const [name, box] of buttons) {
    expect(box.x, `${name} left at ${width}x${height}`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${name} right at ${width}x${height}`).toBeLessThanOrEqual(width);
    expect(box.y, `${name} below the clock at ${width}x${height}`).toBeGreaterThanOrEqual(clockStripHeight(width, height));
    expect(box.y + box.height, `${name} bottom at ${width}x${height}`).toBeLessThanOrEqual(height);
  }
  for (const [index, [name, box]] of buttons.entries()) {
    for (const [other, otherBox] of buttons.slice(index + 1)) {
      const apart = box.x + box.width <= otherBox.x || otherBox.x + otherBox.width <= box.x
        || box.y + box.height <= otherBox.y || otherBox.y + otherBox.height <= box.y;
      expect(apart, `${name} and ${other} overlap at ${width}x${height}`).toBe(true);
    }
  }
}

describe("McDonald's menu in a portrait phone window", () => {
  const PORTRAIT_PHONE = { width: 390, height: 844 } as const;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('gives every dish, Order and Close a touch target of at least 44 x 44 px inside the window', () => {
    const { width, height } = PORTRAIT_PHONE;
    const layout = menuLayout(width, height);
    const buttons: readonly [string, Box][] = [...DISHES.map((dish): [string, Box] => [dish, layout.dishes[dish]]), ['order', layout.order], ['close', layout.close]];
    for (const [name, box] of buttons) {
      expect(box.width, `${name} touch width`).toBeGreaterThanOrEqual(44);
      expect(box.height, `${name} touch height`).toBeGreaterThanOrEqual(44);
      expect(box.x, `${name} left`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${name} right`).toBeLessThanOrEqual(width);
      expect(box.y, `${name} below the clock`).toBeGreaterThanOrEqual(clockStripHeight(width, height));
      expect(box.y + box.height, `${name} bottom`).toBeLessThanOrEqual(height);
    }
  });

  it('shows every dish name at 12 px or more in every language', () => {
    for (const language of LANGUAGES) {
      stubStorage({ 'gladius.language': language });
      const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true }, { clock: new GameClock(), player: { age: 30 }, size: PORTRAIT_PHONE });
      use(game, 'counter');
      for (const dish of DISHES) {
        const name = TEXTS[language].mcdonalds.dishes[dish];
        const shown = game.shown().filter((node) => node.kind === 'text' && node.text === name);
        expect(shown, `${dish} in ${language}`).toHaveLength(1);
        expect(shown[0]!.fontSize, `${dish} in ${language}`).toBeGreaterThanOrEqual(12);
      }
    }
  });
});

describe("McDonald's menu names at every reference window", () => {
  it('shows every dish name at 12 px or more at every reference window in every language', () => {
    for (const [width, height] of REFERENCE_WINDOWS) {
      for (const language of LANGUAGES) {
        stubStorage({ 'gladius.language': language });
        const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true }, { clock: new GameClock(), player: { age: 30 }, size: { width, height } });
        use(game, 'counter');
        for (const dish of DISHES) {
          const name = TEXTS[language].mcdonalds.dishes[dish];
          const shown = game.shown().filter((node) => node.kind === 'text' && node.text === name);
          expect(shown, `${dish} in ${language} at ${width}x${height}`).toHaveLength(1);
          expect(shown[0]!.fontSize, `${dish} in ${language} at ${width}x${height}`).toBeGreaterThanOrEqual(12);
        }
      }
    }
  });
});

describe("McDonald's menu touch targets", () => {
  it('keeps the dish, Order and Close touch targets below the clock and apart at every reference window', () => {
    for (const [width, height] of REFERENCE_WINDOWS) {
      const layout = menuLayout(width, height);
      const buttons: readonly [string, Box][] = [...DISHES.map((dish): [string, Box] => [dish, layout.dishes[dish]]), ['order', layout.order], ['close', layout.close]];
      expectTouchTargetsApart(buttons, width, height);
    }
  });
});
