import { EventEmitter } from 'node:events';
import type * as Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMBAT_TEXTS } from '../combat-texts';
import type { Language } from '../language';
import type { CombatMove, CombatSlot, CombatState } from '../meet/gameplay';
import { addCombatControls } from './combat-controls';

class Drawing extends EventEmitter {
  x = 0;
  y = 0;
  displayWidth = 1;
  displayHeight = 1;
  visible = false;
  interactive = false;
  depth = 0;
  text = '';
  width = 0;
  setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }
  setSize(width: number, height: number) { this.displayWidth = width; this.displayHeight = height; return this; }
  setDisplaySize(width: number, height: number) { return this.setSize(width, height); }
  setVisible(visible: boolean) { this.visible = visible; return this; }
  setInteractive() { this.interactive = true; return this; }
  disableInteractive() { this.interactive = false; return this; }
  setDepth(depth: number) { this.depth = depth; return this; }
  setText(text: string) { this.text = text; return this; }
  setOrigin() { return this; }
  setStrokeStyle() { return this; }
  setScale() { return this; }
  setAlpha() { return this; }
  setWordWrapWidth() { return this; }
  setFontSize() { return this; }
  clear() { return this; }
  fillStyle() { return this; }
  fillRoundedRect() { return this; }
  lineStyle() { return this; }
  lineBetween() { return this; }
  fillCircle() { return this; }
}

function controlsAt(language: Language = 'en') {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const drawings: Drawing[] = [];
  const add = (): Drawing => { const drawing = new Drawing(); drawings.push(drawing); return drawing; };
  const input = Object.assign(new EventEmitter(), { keyboard: new EventEmitter() });
  const events = new EventEmitter();
  const game = { events: new EventEmitter() };
  const scale = Object.assign(new EventEmitter(), { width: 1024, height: 768 });
  const scene = { add: { rectangle: add, graphics: add, text: add }, input, events, game, scale };
  let state: CombatState = { attack: 'single-leg', defense: 'sprawl' };
  const selections: { slot: CombatSlot; move: CombatMove }[] = [];
  const uses: CombatSlot[] = [];
  const controls = addCombatControls(scene as unknown as Phaser.Scene, language, {
    select: (slot, move) => { selections.push({ slot, move }); state = { ...state, [slot]: move }; },
    use: (slot) => uses.push(slot),
    release: () => undefined,
  });
  const frame = (): void => controls.show(state, {
    visible: true, message: '', reserved: [{ x: 0, y: 550, width: 1024, height: 218 }],
  });
  const point = (text: string) => {
    const label = drawings.find((drawing) => drawing.visible && drawing.text === text);
    if (label === undefined) throw new Error(`missing visible control: ${text}`);
    return { x: label.x, y: label.y };
  };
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
    controls, selections, uses, input, events, game, scale, frame, point, down, up, hold,
    state: () => state,
    attack: () => point(`${COMBAT_TEXTS[language].attack}\n${COMBAT_TEXTS[language].moves[state.attack]}`),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('combat controls', () => {
  // fails when selector reflow turns an unmoved held press into a choice.
  it.each(['en', 'ka', 'ru', 'uk'] as const)('preserves the selected attack after stationary hold/release in %s', (language) => {
    const view = controlsAt(language);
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
});
