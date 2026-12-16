import { afterEach, describe, expect, it, vi } from 'vitest';

import { CHARACTER_SETUP_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout } from '../../scenes/training';
import { FakeGame } from '../club-entrance/fake-game';
import { approach, inputsIn, portal } from './observations';

vi.mock('phaser', () => ({ Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } }, Scene: class {} }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('street input integration', () => {
  it('keeps controls fixed during travel and uses the actual nearby portal with Space in every language', () => {
    for (const language of ['ka', 'ru', 'uk', 'en']) {
      vi.restoreAllMocks();
      vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? language : null });
      const input = inputsIn();
      const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { size: { width: 800, height: 600 } });
      const controls = Object.values(buttonLayout(800, 600)).map((point) => {
        const object = game.shown().find(({ kind, interactive, x, y }) => kind === 'circle' && interactive && Math.hypot(x - point.x, y - point.y) < 1);
        return { object: object ?? expect.fail('missing input control'), x: point.x, y: point.y };
      });
      const entrance = portal(game, 'leftDoor');
      const initial = entrance.x;
      input.key('ArrowRight', 'keydown');
      game.run(4_000, 50);
      input.key('ArrowRight', 'keyup');
      expect(entrance.x, `${language}: keyboard moves the world, not the fixed controls`).toBeLessThan(initial - 400);
      for (const { object, x, y } of controls) expect({ x: object.x, y: object.y }).toEqual({ x, y });
      const floor = game.bodyMiddle().y;
      input.key('ArrowUp', 'keydown');
      input.key('ArrowUp', 'keyup');
      game.run(160, 20);
      expect(game.bodyMiddle().y).toBeLessThan(floor);
      game.run(2_000, 50);
      approach(game, 'leftDoor');
      input.key('Space', 'keydown');
      input.key('Space', 'keyup');
      game.run(1_000, 50);
      expect(game.room).toBe('samgori');
      game.tap(buttonLayout(800, 600).settings);
      expect(input.starts).toEqual([CHARACTER_SETUP_SCENE_KEY]);
    }
  });

  it('ends a scrolled walk on blur and ignores arrows and Space in text fields', () => {
    const input = inputsIn();
    const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { size: { width: 800, height: 600 } });
    const entrance = portal(game, 'leftDoor');
    const initial = entrance.x;
    input.key('ArrowRight', 'keydown');
    game.run(4_000, 50);
    expect(entrance.x).toBeLessThan(initial - 400);
    input.blur();
    game.run(20);
    const stopped = { body: game.bodyMiddle().x, anchor: entrance.x };
    game.run(500, 50);
    expect({ body: game.bodyMiddle().x, anchor: entrance.x }).toEqual(stopped);
    approach(game, 'leftDoor');
    const before = { body: game.bodyMiddle().x, anchor: entrance.x };
    for (const tagName of ['INPUT', 'TEXTAREA']) {
      for (const code of ['ArrowLeft', 'ArrowUp', 'Space']) {
        input.key(code, 'keydown', tagName);
        input.key(code, 'keyup', tagName);
      }
      game.run(500, 50);
      expect({ body: game.bodyMiddle().x, anchor: entrance.x }).toEqual(before);
      expect(game.room).toBe('samgoriStreet');
    }
  });
});
