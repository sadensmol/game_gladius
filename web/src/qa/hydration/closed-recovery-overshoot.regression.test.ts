import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { onNotice } from '../../notices';
import { TEXTS } from '../../texts';
import { installActualSessions, sessionFrame, socketForNewGame, startActualGame } from '../inventory/actual-integration-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 7 } as const;
const notices: string[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });
let network: ReturnType<typeof installActualSessions> | undefined;

beforeEach(() => { notices.length = 0; vi.useFakeTimers(); network = installActualSessions(); });
afterEach(() => {
  network?.destroy(); network = undefined;
  vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

function recoveringPractice() {
  const game = startActualGame({ room: 'club', from: 'clubStreet', kimonoOn: true,
    inventory: { slots: [APPLE, undefined, BOTTLE, undefined], selected: 0 } });
  game.until(() => game.words().includes('Practice'));
  const socket = socketForNewGame(0);
  let worldMs = 2100000;
  let sequence = 1;
  sessionFrame(socket, worldMs, sequence);
  game.text('Practice');
  game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));
  const advance = (elapsedGameMs: number): void => {
    worldMs += elapsedGameMs;
    sessionFrame(socket, worldMs, ++sequence);
    game.run(20);
  };
  advance(12000);
  expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(1);
  game.text('Drink'); game.text('Drink');
  advance(2000);
  expect(game.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 5 }, null], selected: 0 });
  return { game, advance };
}

describe('closed-practice recovery eligibility', () => {
  it.each([
    { label: 'small', elapsedGameMs: 1500 },
    { label: 'large', elapsedGameMs: 13000 },
  ])('excludes $label recovery overshoot and idle duration until explicit Practice', ({ elapsedGameMs }) => {
    const { game, advance } = recoveringPractice();
    game.text('Close');
    advance(elapsedGameMs);
    expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(1);
    expect(game.words()).toContain('Practice');

    advance(17000);
    expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(1);
    game.text('Practice');
    game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));
    expect(game.words()).toContain('Water 2 / 3 · 12 min Sips left: 5');

    advance(11999);
    expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(1);
    expect(game.words()).toContain('Drink three sips every twelve training minutes. Water 2 / 3 · 1 min · Sips left: 5');
    advance(1);
    expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(2);
    expect(game.words()).toContain('You feel unwell. Rest · 3 min Sips left: 5');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 5 }, null], selected: 0 });
  });

  it('keeps full recovery overshoot eligible when Practice remains active', () => {
    const { game, advance } = recoveringPractice();
    advance(13000);
    expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(2);
    expect(game.words()).toContain('You feel unwell. Rest · 3 min Sips left: 5');
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 0 / 3`);
    advance(3000);
    expect(game.words()).toContain('Water 0 / 3 · 12 min Sips left: 5');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 5 }, null], selected: 0 });
  });
});
