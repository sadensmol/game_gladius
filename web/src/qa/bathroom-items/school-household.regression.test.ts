import { afterEach, describe, expect, it, vi } from 'vitest';

import { showNotice } from '../../notices';
import { TEXTS } from '../../texts';
import { openCombinedGame } from '../inventory/combined-game';
import { approachSchool } from '../school-loop/regression-controls';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const BRUSH = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' } as const;
const ITEMS = [
  { entry: TOWEL, kind: 'dry', action: 'Dry', remaining: 1600 },
  { entry: BRUSH, kind: 'brush', action: 'Brush teeth', remaining: 2600 },
] as const;

function start(data: Parameters<typeof openCombinedGame>[0]) {
  const game = openCombinedGame(data);
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.start();
  return game;
}

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('household use with the merged school visit', () => {
  it.each(ITEMS)('pauses $kind while seated through both settings and resumes the same remaining use', ({ entry, kind, action, remaining }) => {
    const game = start({ room: 'school98', schoolArea: 'cafe', from: 'avlabariStreet',
      inventory: { slots: [PLATE, undefined, entry, undefined], selected: 2 } });
    approachSchool(game, 'seat');
    game.text(action); game.run(400); game.text(TEXTS.en.school.sit); game.run(4000);
    expect(game.words()).toContain(TEXTS.en.school.getUp);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, entry, null], selected: 2, using: { slot: 2, elapsedMs: 400, kind } });
    for (const route of ['settings', 'gameSettings'] as const) {
      game.button(route); game.run(4000); game.text(route === 'settings' ? 'Done' : 'Back');
      expect(game.words()).toContain(TEXTS.en.school.getUp);
      expect(game.checkpoint()).toEqual({ slots: [PLATE, null, entry, null], selected: 2, using: { slot: 2, elapsedMs: 400, kind } });
    }
    game.text(TEXTS.en.school.getUp); game.run(remaining - 1);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 2, elapsedMs: remaining + 399, kind } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, entry, null], selected: 2 });
  });

  it('pauses brushing during school washing and settings without losing either possession', () => {
    const game = start({ room: 'school98', schoolArea: 'cafe', from: 'avlabariStreet',
      inventory: { slots: [TOWEL, BRUSH, PLATE, undefined], selected: 1 } });
    approachSchool(game, 'sink');
    game.text('Brush teeth'); game.run(400); game.text(TEXTS.en.school.washHands); game.run(1000);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, BRUSH, PLATE, null], selected: 1, using: { slot: 1, elapsedMs: 400, kind: 'brush' } });
    game.button('gameSettings'); game.run(4000); game.text('Back');
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, BRUSH, PLATE, null], selected: 1, using: { slot: 1, elapsedMs: 400, kind: 'brush' } });
    game.run(4000);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, BRUSH, PLATE, null], selected: 1 });
  });

  it('pauses drying in the snack menu and refuses acquisition without replacing the active item', () => {
    const game = start({ room: 'school98', schoolArea: 'cafe', from: 'avlabariStreet',
      inventory: { slots: [TOWEL, PLATE, undefined, undefined], selected: 0 } });
    approachSchool(game, 'counter');
    game.text('Dry'); game.run(400); game.text(TEXTS.en.school.takeSnack); game.run(4000);
    game.text(TEXTS.en.inventory.items.apple);
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 400, kind: 'dry' } });
    game.text(TEXTS.en.bjj.close); game.run(1599);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 0, elapsedMs: 1999, kind: 'dry' } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, PLATE, null, null], selected: 0 });
  });

  it('allows the teacher to start a lesson while drying and preserves progress until the lesson closes', () => {
    const game = start({ room: 'school98', schoolArea: 'classroomA', from: 'avlabariStreet',
      inventory: { slots: [PLATE, TOWEL, undefined, undefined], selected: 1 } });
    game.clock().run(380 * 3000); game.run(20);
    approachSchool(game, 'teacher');
    game.text('Dry'); game.run(400); game.text(TEXTS.en.school.teacher);
    expect(game.words().some((words) => words.includes(TEXTS.en.school.activities[0].question))).toBe(true);
    game.run(4000);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, TOWEL, null, null], selected: 1, using: { slot: 1, elapsedMs: 400, kind: 'dry' } });
    game.text(TEXTS.en.bjj.close); game.run(1599);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 1, elapsedMs: 1999, kind: 'dry' } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, TOWEL, null, null], selected: 1 });
  });

  it('retains the same unfinished brush through an internal school door without crediting transition time', () => {
    const inventory = { slots: [PLATE, BRUSH, undefined, undefined], selected: 1 } as const;
    const game = start({ room: 'school98', schoolArea: 'cafe', from: 'avlabariStreet', inventory });
    approachSchool(game, 'hall');
    game.text('Brush teeth'); game.run(400); game.text(TEXTS.en.school.areas.hall);
    game.until(() => game.transitions.at(-1)?.data?.schoolArea === 'hall');
    expect(game.transitions.at(-1)?.data?.inventory).toEqual({ ...inventory, using: { slot: 1, elapsedMs: 400, kind: 'brush' } });
    game.run(2599);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 1, elapsedMs: 2999, kind: 'brush' } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, BRUSH, null, null], selected: 1 });
  });
});
