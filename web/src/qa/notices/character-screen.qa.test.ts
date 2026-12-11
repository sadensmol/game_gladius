import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BELT_WHITE, GIRL, KIMONO, PET_CAT } from '../../assets';
import { type CharacterDraft, missingAnswer, NAME_MAX_LENGTH } from '../../character';
import { showNotice } from '../../notices';
import { FakeSetupScreen, stubDevice } from './fake-setup-screen';
import { clearLog, noticeNow, shownNotices } from './notice-log';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
// the screen speaks Georgian on a first launch
const READY = 'მზადაა';
const NAME = 'Ника';
const PET_NAME = 'Мурка';
const BLANK = '   ';
const ANSWERED: CharacterDraft = { gender: 'boy', name: NAME, age: 8, belt: 'white', floor: 1, kimono: 'black', pet: 'cat', petName: PET_NAME };

function answerAll(screen: FakeSetupScreen): void {
  screen.tapPicture(GIRL);
  screen.typeName(NAME);
  screen.tapPicture(PET_CAT);
  screen.typePetName(PET_NAME);
}

beforeEach(() => {
  stubDevice();
  clearLog();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the notification of the character screen', () => {
  it('goes away with the screen (TECH-134 AC3)', () => {
    const screen = new FakeSetupScreen();
    answerAll(screen);
    showNotice('noKimono');
    expect(noticeNow(), 'on the screen').toBe('noKimono');

    screen.tapText(READY);
    expect(screen.started, 'screens opened').toEqual(['training']);
    expect(noticeNow(), 'on the next screen').toBeUndefined();
  });

  it('names the first missing answer at each tap on the ready button, until the next answer (TECH-134 AC10)', () => {
    const screen = new FakeSetupScreen();
    const steps = [
      { notice: 'missingGender', answer: () => screen.tapPicture(GIRL) },
      { notice: 'missingName', answer: () => screen.typeName(NAME) },
      { notice: 'missingPet', answer: () => screen.tapPicture(PET_CAT) },
      { notice: 'missingPetName', answer: () => screen.typePetName(PET_NAME) },
    ] as const;
    for (const { notice, answer } of steps) {
      screen.tapText(READY);
      expect(noticeNow(), 'after the ready button').toBe(notice);
      expect(screen.started, `${notice}: screens opened`).toEqual([]);
      answer();
      expect(noticeNow(), `${notice}: after the answer`).toBeUndefined();
    }
  });

  it('asks for a name again when only spaces are typed (TECH-134 AC10)', () => {
    const screen = new FakeSetupScreen();
    answerAll(screen);
    screen.typePetName(BLANK);
    screen.tapText(READY);
    expect(noticeNow(), 'a blank name of the pet').toBe('missingPetName');

    screen.typeName(BLANK);
    screen.tapText(READY);
    expect(noticeNow(), 'a blank name').toBe('missingName');
    expect(screen.started, 'screens opened').toEqual([]);
  });

  it('warns that no kimono is chosen, until another answer (TECH-134 AC11)', () => {
    const screen = new FakeSetupScreen();
    screen.tapNoneBeside(BELT_WHITE);
    expect(shownNotices(), 'no belt').toEqual([]);

    screen.tapNoneBeside(KIMONO);
    expect(noticeNow(), 'no kimono').toBe('noKimono');

    screen.tapPicture(KIMONO);
    expect(noticeNow(), 'a kimono').toBeUndefined();
  });

  it('lets a character without a kimono through (TECH-134 AC11)', () => {
    const screen = new FakeSetupScreen();
    answerAll(screen);
    screen.tapNoneBeside(KIMONO);
    expect(noticeNow(), 'no kimono').toBe('noKimono');

    screen.tapText(READY);
    expect(screen.started, 'screens opened').toEqual(['training']);
    expect(screen.registry.get(CHARACTER_KEY)).toMatchObject({ kimono: 'none' });
    expect(shownNotices(), 'notices').toEqual(['noKimono']);
  });

  it('shows nothing for a complete character (TECH-134 AC13)', () => {
    const screen = new FakeSetupScreen();
    screen.tapText(READY);
    expect(shownNotices(), 'with nothing answered').toEqual(['missingGender']);

    clearLog();
    answerAll(screen);
    screen.tapText(READY);
    expect(screen.started, 'screens opened').toEqual(['training']);
    expect(shownNotices(), 'with everything answered').toEqual([]);
  });
});

describe('missingAnswer', () => {
  it('names the first missing answer in the order of the screen (TECH-134 AC10)', () => {
    const { gender, name, pet, petName, ...defaults } = ANSWERED;
    const missing = (answers: CharacterDraft): unknown => missingAnswer({ ...defaults, ...answers });

    expect(missing({}), 'nothing').toBe('gender');
    expect(missing({ name, pet, petName }), 'no gender').toBe('gender');
    expect(missing({ gender, pet }), 'no name and no name of the pet').toBe('name');
    expect(missing({ gender, name }), 'no pet').toBe('pet');
    expect(missing({ gender, name, pet }), 'no name of the pet').toBe('petName');
    expect(missing({ gender, name, pet: 'none' }), 'no pet chosen').toBeUndefined();
    expect(missing({ gender, name, pet, petName }), 'all').toBeUndefined();
  });

  it('takes no blank and no too long name (TECH-134 AC10)', () => {
    const longName = 'я'.repeat(NAME_MAX_LENGTH + 1);

    expect(missingAnswer({ ...ANSWERED, name: BLANK })).toBe('name');
    expect(missingAnswer({ ...ANSWERED, name: longName })).toBe('name');
    expect(missingAnswer({ ...ANSWERED, petName: BLANK })).toBe('petName');
    expect(missingAnswer({ ...ANSWERED, petName: longName })).toBe('petName');
    expect(missingAnswer({ ...ANSWERED, name: longName.slice(1) })).toBeUndefined();
  });
});
