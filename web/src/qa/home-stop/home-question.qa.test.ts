import { afterEach, describe, expect, it, vi } from 'vitest';

import { type Character, completeCharacter, HOME_STOPS, homeStopOf } from '../../character';
import { loadCharacterDraft } from '../../character-memory';
import type { Station } from '../../metro';
import { TEXTS } from '../../texts';
import { FakeSetup, newDevice, useDevice } from './fake-setup';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class {},
}));

const STOPS: readonly Station[] = [
  'varketili',
  'samgori',
  'isani',
  'aragveli300',
  'avlabari',
  'libertySquare',
  'rustaveli',
  'marjanishvili',
  'stationSquare',
  'tsereteli',
  'technicalUniversity',
];
const CODES = ['ka', 'ru', 'uk', 'en'] as const;
type Code = (typeof CODES)[number];
const QUESTIONS: Readonly<Record<Code, string>> = {
  ka: 'რომელ გაჩერებაზე ცხოვრობ?',
  ru: 'На какой остановке живёшь?',
  uk: 'На якій зупинці живеш?',
  en: 'Which stop do you live at?',
};
const ANSWERS = { gender: 'girl', name: 'Nika', age: 8, belt: 'white', floor: 1, pet: 'none', kimono: 'black' } as const;

// the stops that the player sees, each once
function shownStops(setup: FakeSetup, language: Code = 'ka'): readonly Station[] {
  return STOPS.filter((stop) => setup.texts().includes(TEXTS[language].stations[stop]));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the question about the home stop', () => {
  it('shows the stop on a button, and a tap opens the list where the player chooses (TECH-129 home AC9)', () => {
    const { stations } = TEXTS.ka;
    const setup = new FakeSetup(newDevice());
    expect(setup.texts(), 'the question').toContain(QUESTIONS.ka);
    expect(shownStops(setup), 'before a choice').toEqual(['varketili']);

    setup.tapText(stations.varketili);
    expect(shownStops(setup), 'the list').toEqual(STOPS);
    setup.tapText(stations.rustaveli);
    expect(shownStops(setup), 'after the choice').toEqual(['rustaveli']);

    setup.tapText(stations.rustaveli);
    expect(shownStops(setup), 'the list again').toEqual(STOPS);
    setup.tapText(stations.technicalUniversity);
    expect(shownStops(setup), 'after another choice').toEqual(['technicalUniversity']);
  });

  it('is in the language of the game, with its stops (TECH-129 home AC9)', () => {
    for (const language of CODES) {
      const setup = new FakeSetup(newDevice(language));
      expect(setup.texts(), `${language}: the question`).toContain(QUESTIONS[language]);
      setup.tapText(TEXTS[language].stations.varketili);
      expect(shownStops(setup, language), `${language}: the list`).toEqual(STOPS);
    }
  });
});

describe('the chosen home stop', () => {
  it('is on this device at the next launch (TECH-129 home AC10)', () => {
    const device = newDevice('ka', ANSWERS);
    const setup = new FakeSetup(device);
    expect(shownStops(setup), 'before a choice').toEqual(['varketili']);
    setup.tapText(TEXTS.ka.stations.varketili);
    setup.tapText(TEXTS.ka.stations.tsereteli);

    expect(shownStops(new FakeSetup(device)), 'at the next launch').toEqual(['tsereteli']);
    expect(loadCharacterDraft(), 'saved answers').toMatchObject({ ...ANSWERS, homeStop: 'tsereteli' });
  });

  it('is one of 11, and a character has it (TECH-129 home AC10)', () => {
    expect(HOME_STOPS).toEqual(STOPS);
    for (const homeStop of STOPS) {
      const character: Character | undefined = completeCharacter({ ...ANSWERS, homeStop });
      expect(character, `a character from ${homeStop}`).toEqual({ ...ANSWERS, homeStop });
      expect(homeStopOf({ homeStop }), `the home of one from ${homeStop}`).toBe(homeStop);
    }
    expect(completeCharacter(ANSWERS), 'a character without a choice').toEqual(ANSWERS);
    expect(homeStopOf({}), 'the home without a choice').toBe('varketili');
  });

  it('is Varketili when the saved one is unknown (TECH-129 home AC10)', () => {
    for (const homeStop of ['atlantis', 'Varketili', 5, null, ['isani']]) {
      const device = newDevice('ka', { ...ANSWERS, homeStop });
      expect(shownStops(new FakeSetup(device)), `saved: ${String(homeStop)}`).toEqual(['varketili']);
      useDevice(device);
      expect(homeStopOf(loadCharacterDraft()), `saved: ${String(homeStop)}`).toBe('varketili');
    }
  });
});
