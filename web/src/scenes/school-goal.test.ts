import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ControlledClock, englishDevice, SchoolGame } from '../qa/school98/runtime';
import { SchoolGoalScene } from './school-goal';
import { SCHOOL_GOAL_SCENE_KEY, TRAINING_SCENE_KEY } from './scene-keys';
import { buttonLayout } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const GOAL = 'School No. 98 · Arrive by 14:20';

beforeEach(englishDevice);
afterEach(() => vi.unstubAllGlobals());

describe('school goal scene ownership', () => {
  it('renders the same noninteractive goal in every ordinary place through a real registered HUD', () => {
    for (const room of ['bedroom', 'corridor', 'varketili', 'firstTrain', 'avlabariStreet', 'school98'] as const) {
      const game = new SchoolGame({ room, kimonoOn: true });
      expect(game.scene.scene.get(SCHOOL_GOAL_SCENE_KEY)).toBeInstanceOf(SchoolGoalScene);
      expect(game.scene.scene.isActive(SCHOOL_GOAL_SCENE_KEY)).toBe(true);
      const goals = game.shown().filter(({ kind, text }) => kind === 'text' && text === GOAL);
      expect(goals, room).toHaveLength(1);
      expect(goals[0]?.interactive, room).toBe(false);
      expect(game.clock.writes, room).toEqual([]);
    }
  });

  it('retains one registration and replaces the owned display on repeated room journeys', () => {
    const game = new SchoolGame({ room: 'avlabariStreet', from: 'avlabari', kimonoOn: true });
    const hud = game.scene.scene.get(SCHOOL_GOAL_SCENE_KEY);
    for (let visit = 0; visit < 3; visit += 1) {
      const previous = game.shown().find(({ text }) => text === GOAL);
      game.use('school');
      expect(previous?.visible).toBe(false);
      expect(game.scene.scene.get(SCHOOL_GOAL_SCENE_KEY)).toBe(hud);
      expect(game.shown().filter(({ text }) => text === GOAL)).toHaveLength(1);
      game.use('leftDoor');
      expect(game.scene.scene.get(SCHOOL_GOAL_SCENE_KEY)).toBe(hud);
      expect(game.shown().filter(({ text }) => text === GOAL)).toHaveLength(1);
    }
    expect(game.clock.writes).toEqual([]);
  });

  it('follows lesson and settings visibility without changing the shared clock', () => {
    const clock = new ControlledClock();
    const game = new SchoolGame({ room: 'school98', from: 'avlabariStreet', kimonoOn: true }, clock);
    expect(game.texts()).toContain(GOAL);
    game.tap(/^Practice$/i);
    game.run(20);
    expect(game.texts()).not.toContain(GOAL);
    game.tapPoint(buttonLayout(game.scale.width, game.scale.height).settings);
    game.run(100);
    expect(game.paused).toBe(true);
    expect(game.texts()).not.toContain(GOAL);
    game.resume();
    game.run(20);
    expect(game.texts()).not.toContain(GOAL);
    game.tap(/^Close$/i);
    game.run(20);
    expect(game.texts()).toContain(GOAL);
    expect(clock.snapshot).toEqual({ totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' });
    expect(clock.writes).toEqual([]);
  });

  it('resizes its own display and stops it when its room shuts down', () => {
    const game = new SchoolGame({ room: 'bedroom' });
    game.resize({ width: 820, height: 1180 });
    const portrait = game.shown().find(({ text }) => text === GOAL);
    expect(portrait?.x).toBe(410);
    expect(portrait?.y).toBeCloseTo(1036.5);
    game.resize({ width: 0, height: 0 });
    expect(game.texts()).not.toContain(GOAL);
    game.resize({ width: 1180, height: 820 });
    const landscape = game.shown().find(({ text }) => text === GOAL);
    expect(landscape?.x).toBe(590);
    expect(landscape?.y).toBeCloseTo(628.666667);
    game.scene.scene.stop(TRAINING_SCENE_KEY);
    expect(game.shown()).toEqual([]);
    expect(game.scene.scene.isActive(SCHOOL_GOAL_SCENE_KEY)).toBe(false);
    game.resize({ width: 820, height: 1180 });
    expect(game.shown()).toEqual([]);
    expect(game.clock.writes).toEqual([]);
  });
});
