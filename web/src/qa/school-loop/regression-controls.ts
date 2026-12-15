import { assert, expect } from 'vitest';

import { schoolRoomBoxes, type SchoolObject } from '../../scenes/school-environment';
import { buttonLayout } from '../../scenes/training';
import { TEXTS } from '../../texts';
import type { comeInWithSettings } from '../club-warm-up/warm-up-game';
import type { openCombinedGame } from '../inventory/combined-game';
import type { SchoolGame } from '../school98/runtime';

type Game = SchoolGame | ReturnType<typeof openCombinedGame> | ReturnType<typeof comeInWithSettings>;

export function schoolWords(game: Game): string {
  if ('words' in game && 'controlsUsed' in game) return game.words().join('\n');
  const words = game.texts();
  return typeof words === 'string' ? words : words.join('\n');
}

export function schoolClick(game: Game, words: string): void {
  if ('controlsUsed' in game) game.text(words);
  else if ('bodies' in game) game.words(words);
  else game.tap(new RegExp(`^${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
}

export function approachSchool(game: Game, object: SchoolObject): void {
  const size = 'scale' in game ? game.scale : game.window;
  const box = schoolRoomBoxes(size.width, size.height)[object];
  const x = box.x + box.width / 2;
  for (let step = 0; step < 400; step += 1) {
    const body = game.shown().find((node) => node.kind === 'image' && /^room-(girl|boy)(-moving-(front|side))?$/.test(node.key));
    assert(body !== undefined, 'a school approach needs the actual rendered player');
    const middle = body.x + (0.5 - body.originX) * body.displayWidth;
    if (Math.abs(x - middle) < Math.max(12, 60 * Math.min(size.width / 800, size.height / 600))) return;
    const direction = x < middle ? 'left' : 'right';
    if ('holdKey' in game) game.holdKey(direction === 'left' ? 'ArrowLeft' : 'ArrowRight', 40);
    else if ('holdButton' in game) game.holdButton(direction, 40);
    else {
      const point = buttonLayout(size.width, size.height)[direction];
      const button = game.shown().find((node) => node.kind === 'circle' && node.interactive && node.x === point.x && node.y === point.y);
      assert(button !== undefined, 'the school approach uses an enabled movement button');
      const finger = { id: 1, pointerId: 11 };
      for (const event of ['pointerdown', 'pointerup'] as const) {
        for (const listener of button.listeners.filter((listener) => listener.event === event)) {
          listener.handler.call(listener.context, finger);
        }
        if (event === 'pointerdown') game.run(40);
      }
    }
  }
  const body = game.shown().find((node) => node.kind === 'image' && /^room-(girl|boy)(-moving-(front|side))?$/.test(node.key));
  expect.fail(`the player must reach the school ${object}: target=${x}, body=${body === undefined ? 'absent' : body.x + (0.5 - body.originX) * body.displayWidth}, words=${schoolWords(game)}`);
}

export function useSchool(game: Game, object: SchoolObject): void {
  approachSchool(game, object);
  const words = object === 'teacher' ? TEXTS.en.school.teacher : object === 'counter' ? TEXTS.en.school.takeSnack
    : object === 'seat' ? TEXTS.en.school.sit : object === 'sink' ? TEXTS.en.school.washHands : TEXTS.en.school.areas[object];
  schoolClick(game, words);
  game.run(600);
}

export function startSchoolDrill(game: Game, index = 0): void {
  useSchool(game, 'teacher');
  expect(schoolWords(game)).toContain(TEXTS.en.school.activities[index]?.question);
  schoolClick(game, ['Frame', 'Hip escape', 'Bridge', 'Hip switch', 'Technical stand-up'][index] ?? expect.fail('only five questions exist'));
  schoolClick(game, TEXTS.en.school.continue);
}
