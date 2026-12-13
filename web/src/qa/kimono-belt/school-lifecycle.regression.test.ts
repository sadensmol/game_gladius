import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WORN_BELT_GREY_WHITE, WORN_BELT_WHITE } from '../../assets';
import type { Belt } from '../../character';
import { englishDevice, SchoolGame } from '../school98/runtime';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Scene: class {},
}));

function expectBelt(game: SchoolGame, belt: Belt, checkpoint: string): void {
  const textures = game.shown().filter(({ kind, key }) => kind === 'image' &&
    (key === `room-${WORN_BELT_WHITE.key}` || key === `room-${WORN_BELT_GREY_WHITE.key}`)).map(({ key }) => key);
  expect(textures, `${checkpoint}: exactly the selected belt, no duplicate or stale alternative`).toEqual(
    belt === 'none' ? [] : [`room-${belt === 'white' ? WORN_BELT_WHITE.key : WORN_BELT_GREY_WHITE.key}`],
  );
  expect(game.data.room, `${checkpoint}: the same school scene`).toBe('school98');
}

beforeEach(() => englishDevice());
afterEach(() => vi.unstubAllGlobals());

describe('selected belt through the actual school lesson lifecycle (TECH-142 B1)', () => {
  it.each(['white', 'grey-white', 'none'] as const)('keeps %s before practice and after Close success and next-lesson replacement', (belt) => {
    const game = new SchoolGame({ room: 'school98', from: 'avlabariStreet', kimonoOn: true }, undefined, { belt });
    expect(game.canTap(/^Practice$/i)).toBe(true);
    expectBelt(game, belt, 'before practice');

    game.tap(/^Practice$/i);
    game.until(() => game.canTap(/^Frame$/i));
    expectBelt(game, belt, 'during the first school lesson');
    game.tap(/^Frame$/i);
    game.until(() => game.canTap(/^Frame$/i) && /1\s*\/\s*3/.test(game.texts()));
    game.tap(/^Close$/i);
    game.until(() => game.canTap(/^Practice$/i) && !game.canTap(/^Close$/i));
    expectBelt(game, belt, 'after Close');

    game.tap(/^Practice$/i);
    for (const move of [/^Frame$/i, /^Hip escape$/i, /^Technical stand-up$/i]) {
      game.until(() => game.canTap(move));
      game.tap(move);
    }
    game.until(() => game.canTap(/next/i) && /1\s*\/\s*5/.test(game.texts()));
    expectBelt(game, belt, 'after successful school completion');

    game.tap(/next/i);
    game.until(() => game.canTap(/^Bridge$/i));
    expectBelt(game, belt, 'after the actual school wrapper replaces the lesson');
    game.tap(/^Close$/i);
    game.until(() => game.canTap(/^Practice$/i) && !game.canTap(/^Close$/i));
    expectBelt(game, belt, 'after closing the replacement lesson');
    expect(game.opened, 'lesson transitions do not restart or leave school').toEqual([]);
  });
});
