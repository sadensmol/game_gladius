import { EventEmitter } from 'node:events';
import type * as Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMBAT_ATTACKS, COMBAT_MOVES, combatList } from '../combat';
import { COMBAT_TEXTS } from '../combat-texts';
import type { Language } from '../language';
import type { CombatExchange, CombatMove, CombatSlot, CombatState } from '../meet/gameplay';
import { BUTTON_INSET, BUTTON_PITCH, BUTTON_RADIUS, type ButtonPlace } from './button-place';
import { clockStripHeight } from './clock-place';
import { pushUpButtonPlace } from './club';
import { addCombatControls, type CombatButtonPlaces, combatButtonPlaces } from './combat-controls';
import { inventoryLayout } from './inventory-bar';
import { type Box, roomScale } from './room-geometry';

const CHAINED = /^(set|fill|stroke|line|clear|begin|close|move|arc|draw|translate|rotate|save|restore|slice)/;

class Drawing extends EventEmitter {
  x = 0;
  y = 0;
  radius = 0;
  displayWidth = 1;
  displayHeight = 1;
  visible = false;
  interactive = false;
  depth = 0;
  alpha = 1;
  text = '';
  width = 0;
  setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }
  setSize(width: number, height: number) { this.displayWidth = width; this.displayHeight = height; this.radius = width / 2; return this; }
  setDisplaySize(width: number, height: number) { return this.setSize(width, height); }
  setRadius(radius: number) { return this.setSize(2 * radius, 2 * radius); }
  setVisible(visible: boolean) { this.visible = visible; return this; }
  setInteractive() { this.interactive = true; return this; }
  disableInteractive() { this.interactive = false; return this; }
  setDepth(depth: number) { this.depth = depth; return this; }
  setAlpha(alpha: number) { this.alpha = alpha; return this; }
  setText(text: string) { this.text = text; return this; }
}

function chained(drawing: Drawing): Drawing {
  const proxy: Drawing = new Proxy(drawing, {
    get(target, name, receiver) {
      if (typeof name === 'string' && !(name in target) && CHAINED.test(name)) return () => proxy;
      const value: unknown = Reflect.get(target, name, receiver);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        const result: unknown = value.apply(target, args);
        return result === target ? proxy : result;
      };
    },
  });
  return proxy;
}

type Size = Readonly<{ width: number; height: number }>;

const WIDE: Size = { width: 1024, height: 768 };
const SHORT: Size = { width: 844, height: 390 };
const NARROW: Size = { width: 390, height: 844 };
const PLACES: ReadonlyMap<string, CombatButtonPlaces> = new Map([
  ['1024x768', { attack: { x: 934, y: 525, radius: 64 }, defense: { x: 794, y: 525, radius: 64 } }],
  ['844x390', { attack: { x: 798, y: 266, radius: 32 }, defense: { x: 727, y: 266, radius: 32 } }],
  ['390x844', { attack: { x: 356, y: 749, radius: 24 }, defense: { x: 302, y: 749, radius: 24 } }],
]);

function placesOf({ width, height }: Size): CombatButtonPlaces {
  return PLACES.get(`${width}x${height}`) ?? expect.unreachable(`no places for ${width}x${height}`);
}

function pairTop({ attack, defense }: CombatButtonPlaces): number {
  return Math.min(attack.y - attack.radius, defense.y - defense.radius);
}

type ControlsOptions = Readonly<{ language?: Language; size?: Size; places?: CombatButtonPlaces }>;

function controlsAt({ language = 'en', size = WIDE, places = placesOf(size) }: ControlsOptions = {}) {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const drawings: Drawing[] = [];
  const create = (...args: unknown[]): Drawing => {
    const drawing = new Drawing();
    const [x, y, radius] = args;
    if (typeof x === 'number' && typeof y === 'number') drawing.setPosition(x, y);
    if (typeof radius === 'number') drawing.setRadius(radius);
    drawings.push(drawing);
    return chained(drawing);
  };
  const add = new Proxy({}, { get: () => create });
  const input = Object.assign(new EventEmitter(), { keyboard: new EventEmitter() });
  const events = new EventEmitter();
  const game = { events: new EventEmitter() };
  const scale = Object.assign(new EventEmitter(), { ...size });
  const scene = { add, input, events, game, scale };
  let state: CombatState = { attack: 'single-leg', defense: 'sprawl' };
  let view = { visible: true, message: '', places: places as CombatButtonPlaces | undefined };
  const selections: { slot: CombatSlot; move: CombatMove }[] = [];
  const uses: CombatSlot[] = [];
  const controls = addCombatControls(scene as unknown as Phaser.Scene, language, {
    select: (slot, move) => { selections.push({ slot, move }); state = { ...state, [slot]: move }; },
    use: (slot) => uses.push(slot),
    release: () => undefined,
  });
  const frame = (): void => controls.show(state, view);
  const shownText = (text: string) => drawings.find((drawing) => drawing.visible && drawing.text === text);
  const point = (text: string) => {
    const label = shownText(text) ?? expect.unreachable(`missing visible control: ${text}`);
    return { x: label.x, y: label.y };
  };
  const discAt = ({ x, y }: ButtonPlace) => drawings.find((drawing) => drawing.visible && drawing.interactive &&
    Math.abs(drawing.x - x) <= 1 && Math.abs(drawing.y - y) <= 1);
  const down = (position: { x: number; y: number }, id = 1): void => {
    const pointer = { ...position, id };
    const hit = drawings.filter((drawing) => drawing.visible && drawing.interactive &&
      Math.abs(position.x - drawing.x) <= drawing.displayWidth / 2 &&
      Math.abs(position.y - drawing.y) <= drawing.displayHeight / 2)
      .sort((a, b) => a.depth - b.depth).at(-1);
    hit?.emit('pointerdown', pointer);
    input.emit('pointerdown', pointer);
  };
  const up = (position: { x: number; y: number }, wasCanceled = false): void => {
    input.emit('pointerup', { ...position, id: 1, wasCanceled });
    frame();
  };
  const hold = (): void => { now += 450; frame(); };
  frame();
  return {
    controls, drawings, selections, uses, input, events, game, scale, frame, point, shownText, discAt, down, up, hold,
    state: () => state,
    setState: (next: CombatState) => { state = next; frame(); },
    setView: (next: Partial<typeof view>) => { view = { ...view, ...next }; frame(); },
    attack: () => ({ x: places.attack.x, y: places.attack.y }),
  };
}

function overlapsDisc(a: ButtonPlace, b: ButtonPlace): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) < a.radius + b.radius;
}

function overlapsBox({ x, y, radius }: ButtonPlace, box: Box): boolean {
  const nearX = Math.max(box.x, Math.min(x, box.x + box.width));
  const nearY = Math.max(box.y, Math.min(y, box.y + box.height));
  return Math.hypot(x - nearX, y - nearY) < radius;
}

function movementButtons({ width, height }: Size) {
  const scale = roomScale(width, height);
  const inset = BUTTON_INSET * scale;
  const place = (x: number, y: number): ButtonPlace => ({ x, y, radius: BUTTON_RADIUS * scale });
  return {
    left: place(inset, height - inset),
    right: place((BUTTON_INSET + BUTTON_PITCH) * scale, height - inset),
    jump: place(width - inset, height - inset),
    settings: place(inset, inset),
    gameSettings: place(width - inset, inset),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('combat controls', () => {
  // fails when selector reflow turns an unmoved held press into a choice.
  it.each(['en', 'ka', 'ru', 'uk'] as const)('preserves the selected attack after stationary hold/release in %s', (language) => {
    const view = controlsAt({ language });
    const pressed = view.attack();
    view.down(pressed);
    view.hold();
    expect(view.controls.opened()).toBe(true);
    view.up(pressed);
    expect(view.state().attack).toBe('single-leg');
    expect(view.state().defense).toBe('sprawl');
    expect(view.selections).toEqual([]);
    expect(view.uses).toEqual([]);
  });

  it('still selects on a deliberate slide and does not use the selected move on release', () => {
    const view = controlsAt();
    view.down(view.attack());
    view.hold();
    view.up(view.point('Double-leg takedown'));
    expect(view.selections).toEqual([{ slot: 'attack', move: 'double-leg' }]);
    expect(view.uses).toEqual([]);
  });

  it('still selects with a separate choice tap after releasing the hold', () => {
    const view = controlsAt();
    const pressed = view.attack();
    view.down(pressed);
    view.hold();
    view.up({ x: 10, y: 10 });
    const choice = view.point('Body-lock takedown');
    view.down(choice);
    view.up(choice);
    expect(view.selections).toEqual([{ slot: 'attack', move: 'body-lock' }]);
    expect(view.uses).toEqual([]);
  });

  it('uses once for a short tap without changing the choice', () => {
    const view = controlsAt();
    const pressed = view.attack();
    view.down(pressed);
    view.up(pressed);
    expect(view.uses).toEqual(['attack']);
    expect(view.selections).toEqual([]);
  });

  it.each(['pointer', 'blur', 'escape', 'resize', 'settings', 'second pointer'] as const)(
    'does not select or use after %s interrupts the held gesture', (reason) => {
      const view = controlsAt();
      const pressed = view.attack();
      view.down(pressed);
      view.hold();
      if (reason === 'blur') view.game.events.emit('blur');
      if (reason === 'escape') view.input.keyboard.emit('keydown', { key: 'Escape' });
      if (reason === 'resize') view.scale.emit('resize');
      if (reason === 'settings') view.events.emit('sleep');
      if (reason === 'second pointer') view.down({ x: 10, y: 10 }, 2);
      view.up(view.point('Double-leg takedown'), reason === 'pointer');
      expect(view.selections).toEqual([]);
      expect(view.uses).toEqual([]);
    },
  );

  it('draws attack and defense as round buttons at their places with no text on them', () => {
    const view = controlsAt();
    const places = placesOf(WIDE);
    const texts = COMBAT_TEXTS.en;
    expect(view.discAt(places.attack), 'attack button').toBeDefined();
    expect(view.discAt(places.defense), 'defense button').toBeDefined();
    const shownTexts = view.drawings.filter((drawing) => drawing.visible && drawing.text !== '');
    expect(shownTexts.filter(({ x, y }) => [places.attack, places.defense].some((place) =>
      Math.hypot(x - place.x, y - place.y) <= place.radius)), 'text on a button').toEqual([]);
    expect(shownTexts.filter(({ text }) => text.includes(texts.attack) || text.includes(texts.defense)), 'slot cards').toEqual([]);
    expect(view.controls.targets()).toEqual(expect.arrayContaining([places.attack, places.defense].map(({ x, y, radius }) =>
      expect.objectContaining({ x: expect.closeTo(x, 0), y: expect.closeTo(y, 0), radius: expect.closeTo(radius, 0) }))));
  });

  it('shows no combat control anywhere when no place is free for the buttons', () => {
    const view = controlsAt();
    view.setView({ places: undefined });
    expect(view.drawings.filter((drawing) => drawing.visible), 'shown combat drawings').toEqual([]);
    expect(view.controls.targets()).toEqual([]);
  });

  function expectRowBesideJump(size: Size): void {
    const { width, height } = size;
    const buttons = movementButtons(size);
    const action = pushUpButtonPlace(width, height);
    const inventory = inventoryLayout(width, height);
    const places = combatButtonPlaces(width, height, { jump: buttons.jump, action, inventory });
    const where = `${width}x${height}`;
    const { attack, defense } = places ?? expect.fail(`${where}: no places for the pair`);
    expect(attack.y, `${where}: attack in the row of jump`).toBeCloseTo(buttons.jump.y, 0);
    expect(defense.y, `${where}: defense in the row of jump`).toBeCloseTo(buttons.jump.y, 0);
    expect(attack.x, `${where}: attack left of the action slot`).toBeLessThan(action.x);
    expect(defense.x, `${where}: defense left of attack`).toBeLessThan(attack.x);
    for (const [name, place] of [['attack', attack], ['defense', defense]] as const) {
      expect(2 * place.radius, `${where}: ${name} touch size`).toBeGreaterThanOrEqual(44);
      expect(place.y - place.radius, `${where}: ${name} under the clock`).toBeGreaterThanOrEqual(clockStripHeight(width, height));
      expect(place.x - place.radius, `${where}: ${name} inside the window`).toBeGreaterThanOrEqual(0);
      expect(place.y + place.radius, `${where}: ${name} inside the window`).toBeLessThanOrEqual(height);
      for (const [other, disc] of [...Object.entries(buttons), ['action', action]] as const) {
        expect(overlapsDisc(place, disc), `${where}: ${name} over ${other}`).toBe(false);
      }
      expect(inventory.filter((box) => overlapsBox(place, box)), `${where}: ${name} over inventory`).toEqual([]);
    }
    expect(overlapsDisc(attack, defense), `${where}: attack over defense`).toBe(false);
  }

  it('puts attack and defense in the row of jump, left of the action slot, in a wide 1180 x 820 window', () => {
    expectRowBesideJump({ width: 1180, height: 820 });
  });

  it('keeps the row of the pair clear of every other control and at least 44 px wide in wide 844 x 390, 1440 x 900 and 3840 x 480 windows', () => {
    for (const size of [{ width: 844, height: 390 }, { width: 1440, height: 900 }, { width: 3840, height: 480 }]) expectRowBesideJump(size);
  });

  // no pair in jump's row where two 44 px buttons do not fit there: the pair rises above jump and the action slot
  // instead and never disappears; a phone window keeps its inventory in the card, so its pair stays in the row
  it('shows no pair in a wide window where two 44 px buttons do not fit between the inventory and the action slot', () => {
    for (const size of [{ width: 568, height: 320 }, { width: 600, height: 560 }, { width: 667, height: 375 }]) expectRowBesideJump(size);
    for (const size of [{ width: 640, height: 600 }, { width: 700, height: 600 }, { width: 800, height: 600 }]) {
      const { width, height } = size;
      const buttons = movementButtons(size);
      const action = pushUpButtonPlace(width, height);
      const inventory = inventoryLayout(width, height);
      const where = `${width}x${height}`;
      const places = combatButtonPlaces(width, height, { jump: buttons.jump, action, inventory });
      const { attack, defense } = places ?? expect.fail(`${where}: the pair disappeared`);
      for (const [name, place] of [['attack', attack], ['defense', defense]] as const) {
        expect(place.y + place.radius, `${where}: ${name} not in the row of jump`).toBeLessThanOrEqual(buttons.jump.y - buttons.jump.radius);
        expect(2 * place.radius, `${where}: ${name} touch size`).toBeGreaterThanOrEqual(44);
        expect(place.y - place.radius, `${where}: ${name} under the clock`).toBeGreaterThanOrEqual(clockStripHeight(width, height));
        for (const [other, disc] of [...Object.entries(buttons), ['action', action]] as const) {
          expect(overlapsDisc(place, disc), `${where}: ${name} over ${other}`).toBe(false);
        }
        expect(inventory.filter((box) => overlapsBox(place, box)), `${where}: ${name} over inventory`).toEqual([]);
      }
      expect(attack.x, `${where}: attack right above jump`).toBeCloseTo(buttons.jump.x, 0);
      expect(defense.x, `${where}: defense right above the action slot`).toBeCloseTo(action.x, 0);
      expect(defense.y, `${where}: defense beside attack`).toBeCloseTo(attack.y, 0);
      expect(overlapsDisc(attack, defense), `${where}: attack over defense`).toBe(false);
    }
  });

  it.each([WIDE, SHORT, NARROW])('opens the attack choices right above the pair inside a $width x $height window', (size) => {
    const view = controlsAt({ size });
    const places = placesOf(size);
    view.down(view.attack());
    view.hold();
    expect(view.controls.opened()).toBe(true);
    const labels = COMBAT_ATTACKS.map((move) => view.shownText(COMBAT_TEXTS.en.moves[move]));
    expect(labels.filter((label) => label === undefined), 'missing choices').toEqual([]);
    const shown = labels.filter((label) => label !== undefined);
    for (const { x, y, text } of shown) {
      expect(x, `${text} inside the window`).toBeGreaterThan(0);
      expect(x, `${text} inside the window`).toBeLessThan(size.width);
      expect(y, `${text} under the clock`).toBeGreaterThan(clockStripHeight(size.width, size.height));
      expect(y, `${text} above the pair`).toBeLessThan(pairTop(places));
    }
    expect(Math.max(...shown.map(({ y }) => y)), 'nearest choice').toBeGreaterThan(pairTop(places) - 100);
    expect(Math.max(...shown.map(({ x }) => x)), 'right side').toBeGreaterThan(size.width / 2);
  });

  it.each(['en', 'ka', 'ru', 'uk'] as const)('shows the incoming attack line right above the pair in %s', (language) => {
    const view = controlsAt({ language });
    const places = placesOf(WIDE);
    const message = COMBAT_TEXTS[language].incoming;
    view.setView({ message });
    const line = view.shownText(message) ?? expect.unreachable(`missing line: ${message}`);
    expect(line.x).toBeGreaterThan(WIDE.width / 2);
    expect(line.x).toBeLessThanOrEqual(WIDE.width);
    expect(line.y).toBeLessThan(pairTop(places));
    expect(line.y).toBeGreaterThan(pairTop(places) - 60);
  });

  it('moves the hint line above the open choices', () => {
    const view = controlsAt();
    view.down(view.attack());
    view.hold();
    const choices = COMBAT_ATTACKS.map((move) => view.point(COMBAT_TEXTS.en.moves[move]));
    const line = view.shownText(COMBAT_TEXTS.en.hold) ?? expect.unreachable('missing hint');
    expect(line.y).toBeLessThan(Math.min(...choices.map(({ y }) => y)));
    expect(line.x).toBeGreaterThan(WIDE.width / 2);
  });

  const EXCHANGE: CombatExchange = { id: 1, role: 'attacker', move: 'single-leg', phase: 'action', elapsedMs: 1000, durationMs: 1950 };
  const RESPONSE_DUE: CombatExchange = { id: 2, role: 'defender', phase: 'windup', elapsedMs: 300, durationMs: 1950, incomingMove: 'double-leg' };

  it.each([
    { when: 'an exchange runs', active: EXCHANGE, dimmed: true },
    { when: 'a response is due', active: RESPONSE_DUE, dimmed: false },
  ])('dims both buttons ($dimmed) while $when', ({ active, dimmed }) => {
    const view = controlsAt();
    const places = placesOf(WIDE);
    view.setState({ attack: 'single-leg', defense: 'sprawl', active });
    for (const place of [places.attack, places.defense]) {
      const disc = view.discAt(place) ?? expect.unreachable('missing button');
      if (dimmed) expect(disc.alpha).toBeLessThan(1);
      else expect(disc.alpha).toBe(1);
    }
  });

  it('hides both buttons while the view is hidden and brings them back when it shows again', () => {
    const view = controlsAt();
    const places = placesOf(WIDE);
    view.setView({ visible: false });
    expect(view.drawings.filter((drawing) => drawing.visible && drawing.interactive), 'touchable while hidden').toEqual([]);
    view.setView({ visible: true });
    expect(view.discAt(places.attack), 'attack button').toBeDefined();
    expect(view.discAt(places.defense), 'defense button').toBeDefined();
  });
});

describe('combat lists by position', () => {
  const HOLD = { id: 41, partnerId: 7, idleMs: 0 } as const;

  it('lists for every position and side only its own moves, most common first, and the standing moves without a hold', () => {
    for (const [hold, attacks, defenses] of [
      [undefined, ['double-leg', 'single-leg', 'body-lock'], ['sprawl', 'frame', 'hip-escape']],
      [{ position: 'down', top: true }, ['closed-guard', 'knee-cut', 'mount'], []],
      [{ position: 'down', top: false }, [], ['hip-escape', 'knee-shield', 'technical-stand-up']],
      [{ position: 'guard', top: true }, ['knee-cut', 'toreando'], ['posture', 'base']],
      [{ position: 'guard', top: false }, ['armbar', 'triangle', 'scissor-sweep'], ['knee-shield', 'hip-escape']],
      [{ position: 'side-control', top: true }, ['americana', 'kimura', 'mount'], []],
      [{ position: 'side-control', top: false }, [], ['elbow-tuck', 'hip-escape']],
      [{ position: 'mount', top: true }, ['americana', 'collar-choke', 'armbar'], []],
      [{ position: 'mount', top: false }, [], ['elbow-tuck', 'bridge']],
    ] as const) {
      const where = hold === undefined ? 'standing' : `${hold.position} ${hold.top ? 'top' : 'bottom'}`;
      expect([combatList(hold, 'attack'), combatList(hold, 'defense')], where).toEqual([attacks, defenses]);
    }
  });

  function choiceTexts(view: ReturnType<typeof controlsAt>): readonly string[] {
    const names: readonly string[] = Object.values(COMBAT_TEXTS.en.moves);
    return view.drawings.filter((drawing) => drawing.visible && drawing.text !== '' && names.includes(drawing.text))
      .sort((a, b) => a.y - b.y || a.x - b.x).map(({ text }) => text);
  }

  it('opens only the moves of the current position and side and selects the one tapped', () => {
    for (const [slot, hold, moves] of [
      ['attack', { position: 'guard', top: false, attack: 'armbar', defense: 'knee-shield' }, ['armbar', 'triangle', 'scissor-sweep']],
      ['attack', { position: 'guard', top: true, attack: 'knee-cut', defense: 'posture' }, ['knee-cut', 'toreando']],
      ['defense', { position: 'mount', top: false, defense: 'elbow-tuck' }, ['elbow-tuck', 'bridge']],
    ] as const) {
      const view = controlsAt();
      view.setState({ attack: 'single-leg', defense: 'sprawl', hold: { ...HOLD, ...hold } });
      const pressed = slot === 'attack' ? view.attack() : placesOf(WIDE).defense;
      view.down(pressed);
      view.hold();
      const names = moves.map((move) => COMBAT_TEXTS.en.moves[move]);
      expect(choiceTexts(view), `${hold.position} ${slot} choices`).toEqual(names);
      view.up({ x: 10, y: 10 });
      const last = view.point(names.at(-1) ?? expect.unreachable('no move'));
      view.down(last);
      view.up(last);
      expect(view.selections, `${hold.position} ${slot} tap`).toEqual([{ slot, move: moves.at(-1) }]);
    }
  });

  it('dims a button whose list is empty in the position and opens no choices for it', () => {
    for (const [slot, hold] of [
      ['attack', { position: 'down', top: false, defense: 'hip-escape' }],
      ['defense', { position: 'mount', top: true, attack: 'americana' }],
    ] as const) {
      const view = controlsAt();
      view.setState({ attack: 'single-leg', defense: 'sprawl', hold: { ...HOLD, ...hold } });
      const places = placesOf(WIDE);
      const empty = slot === 'attack' ? places.attack : places.defense;
      const full = slot === 'attack' ? places.defense : places.attack;
      expect(view.discAt(empty)?.alpha, `${slot} of ${hold.position}`).toBeLessThan(1);
      expect(view.discAt(full)?.alpha, `the other button of ${hold.position}`).toBe(1);
      view.down(empty);
      view.hold();
      expect(choiceTexts(view), `choices of the empty ${slot}`).toEqual([]);
      expect(view.selections).toEqual([]);
    }
  });

  it('names every move and every chain caption and notice in all four languages', () => {
    for (const language of ['en', 'ka', 'ru', 'uk'] as const) {
      const texts = COMBAT_TEXTS[language];
      const names = COMBAT_MOVES.map((move) => texts.moves[move]);
      expect(names.filter((name) => name.trim() === ''), `${language}: moves without a name`).toEqual([]);
      expect(new Set(names).size, `${language}: every move has its own name`).toBe(COMBAT_MOVES.length);
      const chain = { noAttack: texts.noAttack, waitAttack: texts.waitAttack, reversal: texts.reversal, submissionWon: texts.submissionWon,
        submissionLost: texts.submissionLost, blocked: texts.blocked, ...texts.positions };
      expect(Object.entries(chain).filter(([, text]) => text.trim() === '').map(([key]) => key), `${language}: captions without text`).toEqual([]);
    }
  });
});
