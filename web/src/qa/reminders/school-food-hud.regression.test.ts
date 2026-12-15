import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { clockStripHeight } from '../../scenes/clock-place';
import { SCHOOL_GOAL_SCENE_KEY } from '../../scenes/scene-keys';
import { openCombinedGame } from '../inventory/combined-game';
import { approachSchool, useSchool } from '../school-loop/regression-controls';
import { TEXTS } from '../../texts';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const LANDSCAPE = { width: 480, height: 320 };

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('ordinary school food action and reminder clearance (TECH-150 B4)', () => {
  it.each(['before Practice', 'after Close'])('keeps the actual Eat target below the HUD %s', (checkpoint) => {
    const game = openCombinedGame({
      room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true,
      inventory: { slots: [APPLE, undefined, undefined, undefined], selected: 0 },
    });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    game.clock().run(380 * 3_000);
    game.run(20);
    if (checkpoint === 'after Close') {
      useSchool(game, 'teacher');
      game.until(() => game.words().includes('Close') && !game.words().includes('Eat'));
      game.text('Close');
      game.until(() => game.words().includes('Eat') && game.words().includes(TEXTS.en.school.teacher));
    }
    approachSchool(game, 'teacher');
    game.resize(LANDSCAPE);
    const nodes = game.shown();
    const eatLabel = nodes.find((node) => node.kind === 'text' && node.text === 'Eat');
    const practiceLabel = nodes.find((node) => node.kind === 'text' && node.text === TEXTS.en.school.teacher);
    const summary = nodes.find((node) => node.kind === 'text' && node.text.includes(TEXTS.en.school.nextAt) && node.text.includes('\n'));
    const goals = game.shown(SCHOOL_GOAL_SCENE_KEY).filter((node) => node.kind === 'text' && node.text === 'School No. 98 · Arrive by 14:20');
    expect(goals).toHaveLength(1);
    const goal = goals[0];
    assert(eatLabel !== undefined && practiceLabel !== undefined && summary !== undefined && goal !== undefined);
    const eat = nodes.find((node) => node.kind === 'rectangle' && node.interactive && node.x === eatLabel.x && node.y === eatLabel.y);
    const practice = nodes.find((node) => node.kind === 'rectangle' && node.interactive && node.x === practiceLabel.x && node.y === practiceLabel.y);
    assert(eat !== undefined && practice !== undefined);
    const top = eat.y - eat.originY * eat.displayHeight;
    expect(eat.displayHeight).toBeGreaterThanOrEqual(44);
    expect.soft(top, 'the complete Eat target stays below the reserved clock-and-school strip')
      .toBeGreaterThanOrEqual(clockStripHeight(LANDSCAPE.width, LANDSCAPE.height));
    expect.soft(top, 'the actual school reminder background and Eat target keep a gap')
      .toBeGreaterThanOrEqual(goal.y + (1 - goal.originY) * goal.displayHeight + 4 + 8);
    for (const obstacle of [summary, practice]) {
      expect(Math.abs(eat.x - obstacle.x) >= (eat.displayWidth + obstacle.displayWidth) / 2
        || Math.abs(eat.y - obstacle.y) >= (eat.displayHeight + obstacle.displayHeight) / 2,
      'Eat does not cover the actual summary or Practice target').toBe(true);
    }
    expect(game.checkpoint()).toEqual({ slots: [APPLE, null, null, null], selected: 0 });
  });
});
