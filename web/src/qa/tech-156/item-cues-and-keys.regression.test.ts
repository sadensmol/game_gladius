import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import type { Inventory } from '../../inventory';
import type { Language } from '../../language';
import { gameKey, isGameKeyPress } from '../../scenes/game-keys';
import { inventoryLayout } from '../../scenes/inventory-bar';
import { ITEM_CUE_TEXTS } from '../../scenes/item-cue-texts';
import { handPlace, TrainingScene } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { openCombinedGame } from '../inventory/combined-game';

vi.mock('phaser', () => ({
  Scene: class {},
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const PASTA = { item: 'pasta', sourceId: 'kitchen.fridge.pasta' } as const;
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const SOAP = { item: 'soap', sourceId: 'toilet.washCabinet.soap' } as const;
const SHAMPOO = { item: 'shampoo', sourceId: 'toilet.washCabinet.shampoo' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;

const ACTION_LABELS = ['Eat', 'Cook', 'Wash hands', 'Dry', 'Brush teeth', 'Drink', 'Refill', 'Use phone', 'Use'] as const;

function start(data: Parameters<typeof openCombinedGame>[0], language: Language = 'en') {
  const game = openCombinedGame(data);
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.device.localStorage.setItem('gladius.language', language);
  game.start();
  return game;
}

function approach(game: ReturnType<typeof start>, part: Parameters<typeof handPlace>[0]): void {
  const goal = handPlace(part, game.window.width, game.window.height).x;
  for (let step = 0; step < 250; step += 1) {
    const body = game.body();
    const middle = body.x + (0.5 - body.originX) * body.displayWidth;
    if (Math.abs(middle - goal) < 20) return;
    game.holdKey(middle < goal ? 'ArrowRight' : 'ArrowLeft', 40);
  }
  assert.fail(`${part} is reachable`);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('Bug 1 open-storage item cues and nearest-target tie-breaking', () => {
  it.each(['ka', 'ru', 'uk', 'en'] as const)('taps displaced cues and switches Take/Return and Wear/Remove labels in %s', (language) => {
    const game = start({ room: 'toilet', from: 'bedroom' }, language);
    game.use('wardrobe');
    const cueWords = ITEM_CUE_TEXTS[language];
    const towelName = TEXTS[language].inventory.items.towel;
    const wearLabel = `${cueWords.wear} · ${cueWords.kimono}`;
    const removeLabel = `${cueWords.remove} · ${cueWords.kimono}`;
    const takeLabel = `${cueWords.take} · ${towelName}`;
    const returnLabel = `${cueWords.giveBack} · ${towelName}`;

    expect(game.words()).toContain(wearLabel);
    expect(game.words()).toContain(takeLabel);

    const towelCue = game.shown().find((node) => node.kind === 'text' && node.text === takeLabel);
    assert(towelCue !== undefined);
    const originalAnchor = handPlace('towel', game.window.width, game.window.height);
    expect(Math.hypot(towelCue.x - originalAnchor.x, towelCue.y - originalAnchor.y)).toBeGreaterThan(20);

    game.tap(towelCue);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, null, null, null], selected: 0 });
    expect(game.words()).toContain(returnLabel);

    const kimonoCue = game.shown().find((node) => node.kind === 'text' && node.text === wearLabel);
    assert(kimonoCue !== undefined);
    game.tap(kimonoCue);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, null, null, null], selected: 0 });
    expect(game.words()).toContain(removeLabel);

    game.text(returnLabel);
    expect(game.checkpoint()).toEqual({ selected: 0 });
    expect(game.words()).toContain(takeLabel);

    game.text(removeLabel);
    expect(game.words()).toContain(wearLabel);
  });

  it('prefers a displayed stored item over its open holder when Space resolves an exact tie', () => {
    const game = start({ room: 'toilet', from: 'bedroom' });
    game.use('wardrobe');
    expect(handPlace('kimono', game.window.width, game.window.height).x)
      .toBeCloseTo(handPlace('wardrobe', game.window.width, game.window.height).x, 5);
    expect(game.words()).toContain('Wear · Kimono');
    game.key('Space');
    expect(game.words()).toContain('Remove · Kimono');
    expect(game.words()).toContain('Take · Towel');
  });
});

describe('Bug 4 desktop slot labels and key guards', () => {
  it('shows slot numbers 1-4 below slots on fine-pointer touchscreen laptops and hides them on coarse-only devices', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: fine)' }));
    vi.stubGlobal('navigator', { maxTouchPoints: 10 });
    const desktop = start({ room: 'kitchen', from: 'hall' });
    const boxes = inventoryLayout(desktop.window.width, desktop.window.height);
    for (const [index, box] of boxes.entries()) {
      const label = desktop.shown().find((node) => node.kind === 'text' && node.text === String(index + 1));
      assert(label !== undefined, `slot ${index + 1} label is visible`);
      expect(label.x).toBeCloseTo(box.x + box.width / 2, 5);
      expect(label.y).toBeCloseTo(box.y + box.height + 2, 5);
    }

    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const touchOnly = start({ room: 'kitchen', from: 'hall' });
    for (const digit of ['1', '2', '3', '4']) {
      expect(touchOnly.shown().some((node) => node.kind === 'text' && node.text === digit)).toBe(false);
    }
  });

  it('maps digits 1-9 and 0 across row and numpad and enforces contentEditable, modifier, and repeat guards', () => {
    for (const [digit, expected] of [
      ['1', 'slot1'], ['2', 'slot2'], ['3', 'slot3'], ['4', 'slot4'], ['5', 'slot5'],
      ['6', 'slot6'], ['7', 'slot7'], ['8', 'slot8'], ['9', 'slot9'], ['0', 'slot10'],
    ] as const) {
      expect(gameKey({ code: `Digit${digit}` } as KeyboardEvent)).toBe(expected);
      expect(gameKey({ code: `Numpad${digit}` } as KeyboardEvent)).toBe(expected);
    }
    expect(isGameKeyPress({ altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'BODY', isContentEditable: false } } as unknown as KeyboardEvent)).toBe(true);
    for (const blocked of [
      { altKey: true, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' } },
      { altKey: false, ctrlKey: true, metaKey: false, target: { tagName: 'BODY' } },
      { altKey: false, ctrlKey: false, metaKey: true, target: { tagName: 'BODY' } },
      { altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'INPUT' } },
      { altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'TEXTAREA' } },
      { altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'DIV', isContentEditable: true } },
    ]) {
      expect(isGameKeyPress(blocked as unknown as KeyboardEvent)).toBe(false);
    }

    let keyboardEmitter: { emit: (event: string, payload: unknown) => void } | undefined;
    const createScene = TrainingScene.prototype.create;
    vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
      keyboardEmitter = this.input.keyboard as unknown as { emit: (event: string, payload: unknown) => void };
      return createScene.apply(this, args);
    });
    const game = start({ room: 'kitchen', from: 'hall', inventory: { slots: [PLATE, APPLE, undefined, undefined], selected: 0 } });
    assert(keyboardEmitter !== undefined);
    for (const ignored of [
      { code: 'Digit2', key: '2', type: 'keydown', repeat: true, altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault: () => undefined },
      { code: 'Digit2', key: '2', type: 'keydown', repeat: false, altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'DIV', isContentEditable: true }, preventDefault: () => undefined },
      { code: 'Digit2', key: '2', type: 'keydown', repeat: false, altKey: false, ctrlKey: true, metaKey: false, target: { tagName: 'BODY' }, preventDefault: () => undefined },
      { code: 'Digit2', key: '2', type: 'keydown', repeat: false, altKey: true, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault: () => undefined },
      { code: 'Digit2', key: '2', type: 'keydown', repeat: false, altKey: false, ctrlKey: false, metaKey: true, target: { tagName: 'BODY' }, preventDefault: () => undefined },
    ]) {
      keyboardEmitter.emit('keydown', ignored);
      expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, null, null], selected: 0 });
    }
    game.key('Digit2');
    expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, null, null], selected: 1 });
  });

  it('ignores slot keys during club hydration recovery and active school lessons when slots are hidden', () => {
    const bag: Inventory = { slots: [PLATE, APPLE, undefined, undefined], selected: 0 };
    const club = start({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory: bag, hydration: { phase: 'recovering', remainingMs: 2500, sips: 0 } });
    club.key('Digit2');
    expect(club.checkpoint()).toEqual({ slots: [PLATE, APPLE, null, null], selected: 0 });

    const school = start({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true, inventory: bag });
    school.clock().run(380_000 * 3);
    school.run(40);
    const hasQuestion = () => school.words().some((word) => word.includes(TEXTS.en.school.activities[0].question));
    for (let step = 0; step < 120 && !hasQuestion(); step += 1) {
      school.holdKey(step < 60 ? 'ArrowRight' : 'ArrowLeft', 40);
      school.key('Space');
    }
    expect(hasQuestion()).toBe(true);
    school.key('Digit2');
    expect(school.checkpoint()).toEqual({ slots: [PLATE, APPLE, null, null], selected: 0 });
  });
});

describe('AC7 inert items and stale-target action refusals', () => {
  it('offers no contextual action for plate, mug, or shampoo, and blocks towel actions while resting', () => {
    const kitchen = start({ room: 'kitchen', from: 'hall', inventory: { slots: [PLATE, MUG, SHAMPOO, TOWEL], selected: 0 } });
    approach(kitchen, 'stove');
    for (const slotKey of ['Digit1', 'Digit2', 'Digit3']) {
      kitchen.key(slotKey);
      for (const action of ACTION_LABELS) expect(kitchen.words()).not.toContain(action);
    }
    approach(kitchen, 'sink');
    for (const slotKey of ['Digit1', 'Digit2', 'Digit3']) {
      kitchen.key(slotKey);
      for (const action of ACTION_LABELS) expect(kitchen.words()).not.toContain(action);
    }
    kitchen.key('Digit4');
    expect(kitchen.words()).not.toContain('Wash hands');
    expect(kitchen.words()).not.toContain('Cook');
    expect(kitchen.words()).not.toContain('Use');
    kitchen.use('chair1');
    for (const action of ACTION_LABELS) expect(kitchen.words()).not.toContain(action);

    const toilet = start({ room: 'toilet', from: 'bedroom', inventory: { slots: [SHAMPOO, undefined, undefined, undefined], selected: 0 } });
    approach(toilet, 'washbasin');
    for (const action of ACTION_LABELS) expect(toilet.words()).not.toContain(action);
  });

  it('rechecks eligibility on stale Cook and Wash hands targets after moving away or switching slots', () => {
    const game = start({ room: 'kitchen', from: 'hall', inventory: { slots: [PASTA, PLATE, SOAP, undefined], selected: 0 } });
    approach(game, 'stove');
    const cookLabel = game.shown().find((node) => node.kind === 'text' && node.text === 'Cook');
    assert(cookLabel !== undefined);
    const actionHit = game.shown().find((node) => node.kind === 'rectangle' && node.x === cookLabel.x && node.y === cookLabel.y);
    assert(actionHit !== undefined);

    game.key('Digit2');
    expect(game.words()).not.toContain('Cook');
    actionHit.handlers.emit('pointerdown');
    expect(game.checkpoint()).toEqual({ slots: [PASTA, PLATE, SOAP, null], selected: 1 });

    game.key('Digit1');
    expect(game.words()).toContain('Cook');
    game.holdKey('ArrowLeft', 1400);
    expect(game.words()).not.toContain('Cook');
    actionHit.handlers.emit('pointerdown');
    expect(game.checkpoint()).toEqual({ slots: [PASTA, PLATE, SOAP, null], selected: 0 });
    game.use('leftDoor');
    game.run(1000);
    expect(game.transitions.at(-1)?.data?.cooking).toBeUndefined();

    const washGame = start({ room: 'kitchen', from: 'hall', inventory: { slots: [SOAP, PLATE, undefined, undefined], selected: 0 } });
    approach(washGame, 'sink');
    const washLabel = washGame.shown().find((node) => node.kind === 'text' && node.text === 'Wash hands');
    assert(washLabel !== undefined);
    const washHit = washGame.shown().find((node) => node.kind === 'rectangle' && node.x === washLabel.x && node.y === washLabel.y);
    assert(washHit !== undefined);
    washGame.holdKey('ArrowLeft', 1400);
    expect(washGame.words()).not.toContain('Wash hands');
    const beforeGraphics = washGame.shown().filter((node) => node.kind === 'graphics');
    washHit.handlers.emit('pointerdown');
    washGame.run(100);
    expect(washGame.shown().filter((node) => node.kind === 'graphics' && !beforeGraphics.includes(node))).toEqual([]);
  });
});
