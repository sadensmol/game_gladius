import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { BJJ_COACH } from '../../assets';
import type { Character } from '../../character';
import { characterLook } from '../../character-look';
import { bjjStage, startBjjLesson } from '../../scenes/bjj-training';
import { type Shown } from '../club-entrance/fake-game';
import { englishDevice, SchoolGame } from '../school98/runtime';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const LANDSCAPE = { width: 480, height: 320 };
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 1, kimono: 'white', pet: 'none', homeStop: 'varketili' };
const CHOICES = ['Frame', 'Hip escape', 'Technical stand-up', 'Bridge', 'Hip switch'] as const;

function target(game: SchoolGame, words: string): Shown {
  const label = game.shown().find((node) => node.kind === 'text' && node.text === words);
  assert(label !== undefined, `the lesson must display ${words}`);
  const hits = game.shown().filter((node) => node.kind === 'rectangle' && node.x === label.x
    && label.y >= node.y - node.originY * node.displayHeight
    && label.y <= node.y + (1 - node.originY) * node.displayHeight);
  expect(hits, `one target for ${words}`).toHaveLength(1);
  const hit = hits[0];
  assert(hit !== undefined);
  return hit;
}

beforeEach(englishDevice);
afterEach(() => vi.unstubAllGlobals());

describe('short-landscape lesson geometry (TECH-150 B2)', () => {
  it.each(['club', 'school'] as const)('keeps %s actors positive and command targets separate after answer-phase rotation', (place) => {
    const game = new SchoolGame({ room: 'bedroom', kimonoOn: true });
    const lesson = startBjjLesson(game.scene, {
      language: 'en', player: () => PLAYER, ready: () => true, onStart: () => undefined,
      lessonLabel: () => place === 'school' ? 'Lessons 0 / 5 · Lesson 1 / 5' : '',
    });
    lesson.begin();
    lesson.passTime(5_400);
    expect(lesson.state.phase).toBe('choosing');
    game.resize(LANDSCAPE);
    lesson.layOut();

    for (const phase of ['choosing', 'moving'] as const) {
      expect(lesson.state.phase).toBe(phase);
      const coach = game.shown().find((node) => node.kind === 'image' && node.key === BJJ_COACH.key);
      const player = lesson.playerPlace();
      assert(coach !== undefined);
      assert(player !== undefined);
      expect.soft(bjjStage(LANDSCAPE.width, LANDSCAPE.height, true).size, `${place}/${phase}: stage actor size`).toBeGreaterThan(0);
      expect.soft(coach.displayWidth, `${place}/${phase}: rendered coach size`).toBeGreaterThan(0);
      expect.soft(player.size, `${place}/${phase}: public player placement size`).toBeGreaterThan(0);
      expect(player.size / (0.85 * characterLook(PLAYER.gender, PLAYER).heightShare), `${place}/${phase}: player and coach use the same lesson scale`)
        .toBeCloseTo(coach.displayWidth, 6);

      const overlaps: string[] = [];
      for (const command of ['Watch again', 'Close']) {
        const button = target(game, command);
        expect(button.interactive, `${phase}: ${command} stays available`).toBe(true);
        for (const choice of CHOICES) {
          const card = target(game, choice);
          if (Math.abs(button.x - card.x) < (button.displayWidth + card.displayWidth) / 2
            && Math.abs(button.y - card.y) < (button.displayHeight + card.displayHeight) / 2) {
            overlaps.push(`${command}/${choice}`);
          }
        }
      }
      expect.soft(overlaps, `${place}/${phase}: command and card targets must not intersect`).toEqual([]);
      if (phase === 'choosing') game.tapPoint(target(game, 'Frame'));
    }
    lesson.destroy();
  });
});
