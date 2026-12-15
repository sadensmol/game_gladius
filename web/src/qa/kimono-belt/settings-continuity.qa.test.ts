import { afterEach, describe, expect, it, vi } from 'vitest';

import { BELT_GREY_WHITE, BELT_WHITE, COOKED_PASTA, FRIDGE_OPEN, PLATE, WORN_BELT_GREY_WHITE, WORN_BELT_WHITE } from '../../assets';
import type { Belt } from '../../character';
import { comeInWithSettings } from '../club-warm-up/warm-up-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

type Game = ReturnType<typeof comeInWithSettings>;

function until(game: Game, reached: () => boolean): void {
  for (let elapsed = 0; elapsed < 120_000 && !reached(); elapsed += 40) game.run(40);
  expect(reached(), 'the complete requested lesson state').toBe(true);
}

function editBelt(game: Game, belt: Belt): void {
  const time = game.clock.totalMs();
  const previous = game.character();
  game.button('settings');
  expect(game.current()).toBe('character-setup');
  expect(game.launches.at(-1)).toEqual({ key: 'character-setup', data: { resumeTraining: true } });
  expect(game.transitions.at(-2)).toBe('sleep:training');
  if (belt === 'none') {
    const white = game.shown().find((node) => node.kind === 'image' && node.key === BELT_WHITE.key) ?? expect.fail('missing belt choice row');
    const none = game.shown().filter((node) => node.kind === 'text' && node.text === 'Ø' && node.y === white.y);
    expect(none, 'one explicit no-belt choice on the belt row').toHaveLength(1);
    game.tap(none[0] ?? expect.fail('missing no-belt choice'));
  } else {
    game.picture(belt === 'white' ? BELT_WHITE.key : BELT_GREY_WHITE.key);
  }
  game.run(10_000);
  expect(game.clock.totalMs(), 'settings time never consumes gameplay time').toBe(time);
  expect(game.character(), 'draft selection does not replace the active character before Done').toBe(previous);
  game.words('Done');
  expect(game.current()).toBe('training');
  expect(game.character()).toMatchObject({ belt });
  expect(game.clock.totalMs()).toBe(time);
  expect(game.transitions.slice(-2)).toEqual(['wake:training', 'stop:character-setup']);
}

function belts(game: Game): { white: number; grey: number } {
  return { white: game.pictures(WORN_BELT_WHITE).length, grey: game.pictures(WORN_BELT_GREY_WHITE).length };
}

function control(game: Game, words: string) {
  const label = game.shown().find((node) => node.kind === 'text' && node.text === words);
  if (label === undefined) return undefined;
  const x = label.x + (0.5 - label.originX) * label.displayWidth;
  const y = label.y + (0.5 - label.originY) * label.displayHeight;
  return game.shown().filter((node) => node.interactive && node.listeners.some(({ event }) => event === 'pointerdown') &&
    x >= node.x - node.originX * node.displayWidth && x <= node.x + (1 - node.originX) * node.displayWidth &&
    y >= node.y - node.originY * node.displayHeight && y <= node.y + (1 - node.originY) * node.displayHeight).at(-1);
}

function command(game: Game, words: string): void {
  const target = control(game, words) ?? expect.fail(`missing interactive command ${words}`);
  game.tap({ x: target.x, y: target.y });
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('selected belt through real shared settings (TECH-142 AC7)', () => {
  it('refreshes white grey-white and none before practice without losing room clothes items or cooking', () => {
    const options = { roomData: { room: 'kitchen', from: 'hall', kimonoOn: true }, player: { kimono: 'blue' } } as const;
    const reference = comeInWithSettings('en', options);
    const game = comeInWithSettings('en', options);
    for (const part of ['fridge', 'pasta', 'stove', 'wallCabinet', 'plate'] as const) {
      reference.useHand(part);
      game.useHand(part);
    }
    reference.run(40);
    game.run(40);
    expect(game.pictures(FRIDGE_OPEN)).toHaveLength(1);
    expect(game.pictures(PLATE)).toHaveLength(1);
    const body = game.bodies().map(({ x, y, displayWidth, displayHeight, angle }) => ({ x, y, displayWidth, displayHeight, angle }));
    const countdown = game.texts();
    const observed = [];
    for (const belt of ['grey-white', 'none', 'white'] as const) {
      editBelt(game, belt);
      expect(game.room()).toBe('kitchen');
      expect(game.pictures(FRIDGE_OPEN)).toHaveLength(1);
      expect(game.pictures(PLATE)).toHaveLength(1);
      const current = game.bodies();
      expect(current).toHaveLength(body.length);
      body.forEach((before, index) => {
        for (const key of ['x', 'y', 'displayWidth', 'displayHeight', 'angle'] as const) expect(current[index]?.[key]).toBeCloseTo(before[key], 6);
      });
      expect(game.texts()).toEqual(countdown);
      observed.push(belts(game));
    }
    for (let elapsed = 0; elapsed < 30_000 && game.pictures(COOKED_PASTA).length === 0; elapsed += 40) {
      game.run(40);
      reference.run(40);
      expect(game.pictures(COOKED_PASTA).length, 'cooking finishes on the uninterrupted control frame').toBe(reference.pictures(COOKED_PASTA).length);
    }
    expect(game.pictures(COOKED_PASTA)).toHaveLength(1);
    expect(game.pictures(PLATE)).toHaveLength(1);
    expect(game.transitions.filter((event) => event.startsWith('restart:'))).toEqual([]);
    expect(observed, 'each real settings return refreshes only the selected belt').toEqual([{ white: 0, grey: 1 }, { white: 0, grey: 0 }, { white: 1, grey: 0 }]);
  });

  it('preserves demonstration answers and unfinished motion through belt edits and keeps the belt after success', () => {
    const game = comeInWithSettings('en');
    until(game, () => control(game, 'Practice') !== undefined);
    game.words('Practice');
    game.run(200);
    editBelt(game, 'grey-white');
    expect(belts(game)).toEqual({ white: 0, grey: 1 });
    game.run(5_199);
    expect(control(game, 'Frame')).toBeUndefined();
    game.run(1);
    expect(control(game, 'Frame')).toBeDefined();
    command(game, 'Frame');
    until(game, () => game.texts().some((words) => words.includes('1 / 3')) && control(game, 'Hip escape') !== undefined);
    command(game, 'Hip escape');
    game.run(200);
    expect(game.texts().join(' | ')).toContain('2 / 3');
    expect(control(game, 'Technical stand-up')).toBeUndefined();
    const pose = game.bodies().map(({ x, y, displayWidth, displayHeight, angle }) => ({ x, y, displayWidth, displayHeight, angle }));
    editBelt(game, 'none');
    expect(game.texts().join(' | ')).toContain('2 / 3');
    expect(control(game, 'Technical stand-up')).toBeUndefined();
    expect(game.bodies().map(({ x, y, displayWidth, displayHeight, angle }) => ({ x, y, displayWidth, displayHeight, angle }))).toEqual(pose);
    expect(belts(game)).toEqual({ white: 0, grey: 0 });
    until(game, () => game.texts().some((words) => words.includes('2 / 3')) && control(game, 'Technical stand-up') !== undefined);
    editBelt(game, 'white');
    expect(game.texts().join(' | ')).toContain('2 / 3');
    expect(belts(game)).toEqual({ white: 1, grey: 0 });
    command(game, 'Technical stand-up');
    until(game, () => game.texts().some((words) => words.includes('3 / 3')) && game.texts().some((words) => words.includes('Well done! All three moves are correct!')) && control(game, 'Practice') !== undefined);
    expect(game.room()).toBe('club');
    expect(game.transitions.filter((event) => event === 'sleep:training')).toHaveLength(3);
    expect(game.transitions.filter((event) => event === 'wake:training')).toHaveLength(3);
    expect(belts(game), 'successful practice must not hide the belt selected through settings').toEqual({ white: 1, grey: 0 });
  });

  it('refreshes the ordinary club outfit after Close and refuses invalid Done without losing the retained game', () => {
    const game = comeInWithSettings('en', { roomData: { carried: 'plate' } });
    until(game, () => control(game, 'Practice') !== undefined);
    game.words('Practice');
    game.run(200);
    game.words('Close');
    game.run(40);
    expect(game.texts()).toContain('Practice');
    expect(game.pictures(PLATE)).toHaveLength(1);
    const active = game.character();
    const time = game.clock.totalMs();
    game.button('settings');
    game.field(0, '   ');
    game.words('Done');
    game.run(10_000);
    expect(game.current()).toBe('character-setup');
    expect(game.character()).toBe(active);
    expect(game.clock.totalMs()).toBe(time);
    expect(game.transitions.filter((event) => event === 'wake:training')).toHaveLength(0);
    game.field(0, 'Nika');
    game.picture(BELT_GREY_WHITE.key);
    game.words('Done');
    expect(game.room()).toBe('club');
    expect(game.pictures(PLATE)).toHaveLength(1);
    expect(game.texts()).toContain('Practice');
    const grey = belts(game);
    editBelt(game, 'none');
    expect(game.pictures(PLATE)).toHaveLength(1);
    expect(belts(game)).toEqual({ white: 0, grey: 0 });
    editBelt(game, 'white');
    expect(game.pictures(PLATE)).toHaveLength(1);
    expect(game.room()).toBe('club');
    expect(game.texts()).toContain('Practice');
    expect(grey, 'ordinary club return refreshes the grey-white belt after Close').toEqual({ white: 0, grey: 1 });
    expect(belts(game)).toEqual({ white: 1, grey: 0 });
  });
});
