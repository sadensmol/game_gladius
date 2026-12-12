import { afterEach, describe, expect, it, vi } from 'vitest';

import { BOY, TRAINER_HELLO, TRAINER_START } from '../../assets';
import { hideNotice } from '../../notices';
import { TEXTS } from '../../texts';
import type { Shown } from '../club-entrance/fake-game';
import { comeInWithSettings, isTrainingStarted } from './warm-up-game';

vi.mock('phaser', () => ({
  Scene: class {},
  Scale: { Events: { RESIZE: 'resize' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

type Club = ReturnType<typeof comeInWithSettings>;

function snapshot(nodes: readonly Shown[]) {
  return nodes.map(({ key, x, y, displayWidth, displayHeight, angle }) => ({ key, x, y, displayWidth, displayHeight, angle }));
}

function finishTogether(game: Club, reference: Club): void {
  for (let elapsed = 0; elapsed < 120_000 && !isTrainingStarted(game); elapsed += 40) {
    game.run(40);
    reference.run(40);
    expect(isTrainingStarted(game), 'settings cannot change the completion frame').toBe(isTrainingStarted(reference));
  }
  expect(isTrainingStarted(game)).toBe(true);
  expect(isTrainingStarted(reference)).toBe(true);
}

afterEach(() => {
  hideNotice();
  vi.unstubAllGlobals();
});

describe('TECH-138 integrated warm-up continuation', () => {
  it('retains the same course and classmates through both settings screens before and during rolls', () => {
    const reference = comeInWithSettings('en');
    const game = comeInWithSettings('en');
    game.run(8_000);
    reference.run(8_000);
    expect(game.bodies()).toHaveLength(5);
    expect(game.bodies().every(({ angle }) => angle === 0)).toBe(true);

    for (const duringRolls of [false, true]) {
      if (duringRolls) {
        for (let elapsed = 0; elapsed < 60_000 && !game.bodies().some(({ angle }) => angle !== 0); elapsed += 40) {
          game.run(40);
          reference.run(40);
        }
        expect(game.bodies().some(({ angle }) => angle !== 0), 'a real roll is in progress').toBe(true);
      }
      for (const entry of ['gameSettings', 'settings'] as const) {
        const people = game.bodies();
        const before = snapshot(people);
        const time = game.clock.totalMs();
        game.button('left');
        expect(game.noticeWords()).toEqual([TEXTS.en.notices.finishWarmUp]);
        game.button(entry);
        expect(game.current()).toBe(entry === 'settings' ? 'character-setup' : 'game-settings');
        expect(game.noticeWords(), 'screen entry clears the refusal notice').toEqual([]);
        game.run(12_000);
        expect(game.clock.totalMs()).toBe(time);
        expect(snapshot(game.bodies()), 'no warm-up time passes in settings').toEqual(before);
        game.words(entry === 'settings' ? TEXTS.en.ready : TEXTS.en.back);
        expect(game.current()).toBe('training');
        expect(game.noticeWords()).toEqual([]);
        expect(game.bodies()).toHaveLength(people.length);
        for (const person of people) expect(game.bodies().includes(person), 'the existing people are retained').toBe(true);
        expect(snapshot(game.bodies())).toEqual(before);
        game.run(360);
        reference.run(360);
        expect(snapshot(game.bodies()), 'resume matches the uninterrupted course').toEqual(snapshot(reference.bodies()));
        expect(game.clock.totalMs()).toBe(reference.clock.totalMs());
      }
    }

    finishTogether(game, reference);
    expect(snapshot(game.bodies())).toEqual(snapshot(reference.bodies()));
    expect(game.bodies()).toHaveLength(5);
    expect(game.effects.filter((key) => key === TRAINER_HELLO.en.key)).toHaveLength(1);
    expect(game.effects.filter((key) => key === TRAINER_START.en.key)).toHaveLength(1);
    expect(game.transitions.filter((event) => event === 'sleep:training')).toHaveLength(4);
    expect(game.transitions.filter((event) => event === 'wake:training')).toHaveLength(4);
  });

  it('rejects invalid drafts with real-time notices and applies valid edits without replacing classmates or elapsed warm-up', () => {
    const reference = comeInWithSettings('en');
    const referencePlayer = reference.bodies()[0] ?? expect.fail('missing reference player');
    const game = comeInWithSettings('en');
    const player = game.bodies()[0] ?? expect.fail('missing player');
    game.run(8_000);
    reference.run(8_000);
    const classmates = game.bodies().filter((person) => person !== player);
    const referenceClassmates = reference.bodies().filter((person) => person !== referencePlayer);
    expect(classmates).toHaveLength(4);
    const before = snapshot(game.bodies());
    const character = game.character();
    const time = game.clock.totalMs();
    game.button('up');
    expect(game.noticeWords()).toEqual([TEXTS.en.notices.finishWarmUp]);
    game.button('settings');
    expect(game.noticeWords()).toEqual([]);
    game.field(0, '   ');
    game.words(TEXTS.en.ready);
    expect(game.current()).toBe('character-setup');
    expect(game.character()).toBe(character);
    expect(game.noticeWords()).toEqual([TEXTS.en.notices.missingName]);
    game.run(4_999);
    expect(game.noticeWords()).toEqual([TEXTS.en.notices.missingName]);
    game.run(1);
    expect(game.noticeWords(), 'notice expiry uses real time while gameplay pauses').toEqual([]);
    expect(game.clock.totalMs()).toBe(time);
    expect(snapshot(game.bodies())).toEqual(before);
    game.words(TEXTS.en.ready);
    expect(game.noticeWords()).toEqual([TEXTS.en.notices.missingName]);
    expect(game.character()).toBe(character);
    game.field(0, 'Updated Nika');
    expect(game.noticeWords(), 'editing clears the missing-answer notice').toEqual([]);
    game.picture(BOY.key);
    game.words(TEXTS.en.ready);
    expect(game.current()).toBe('training');
    expect(game.noticeWords()).toEqual([]);
    expect(game.character()).toMatchObject({ name: 'Updated Nika', gender: 'boy' });
    expect(game.clock.totalMs()).toBe(time);
    for (const classmate of classmates) expect(game.bodies().includes(classmate)).toBe(true);
    expect(snapshot(classmates)).toEqual(snapshot(referenceClassmates));
    const updated = game.bodies().filter((person) => !classmates.includes(person));
    expect(updated).toHaveLength(1);
    expect(updated[0]?.key).toMatch(/^room-boy/);
    game.run(400);
    reference.run(400);
    expect(snapshot(classmates), 'classmate course did not restart after a visual rebuild').toEqual(snapshot(referenceClassmates));
    finishTogether(game, reference);
    expect(game.effects.filter((key) => key === TRAINER_HELLO.en.key)).toHaveLength(1);
    expect(game.effects.filter((key) => key === TRAINER_START.en.key)).toHaveLength(1);
    expect(game.bodies()).toHaveLength(5);
  });
});
