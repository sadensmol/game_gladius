import type * as Phaser from 'phaser';
import { combatList, DEFAULT_COMBAT } from '../combat';
import { COMBAT_TEXTS } from '../combat-texts';
import type { Language } from '../language';
import type { CombatMove, CombatSlot, CombatState } from '../meet/gameplay';
import { fitTextWidth } from '../texts';
import { BUTTON_ALPHA, BUTTON_BORDER_WIDTH, BUTTON_PITCH, BUTTON_RADIUS, type ButtonPlace } from './button-place';
import { clockStripHeight } from './clock-place';
import { drawCombatIcon } from './combat-movement';
import { type Box, roomScale } from './room-geometry';

type Callbacks = Readonly<{
  select: (slot: CombatSlot, move: CombatMove) => void;
  use: (slot: CombatSlot) => void;
  release: () => void;
}>;

export type CombatButtonPlaces = Readonly<{ attack: ButtonPlace; defense: ButtonPlace }>;
type CombatView = Readonly<{ visible: boolean; message: string; places?: CombatButtonPlaces }>;
type CombatControls = Readonly<{
  cancel: () => void;
  opened: () => boolean;
  targets: () => readonly ButtonPlace[];
  show: (state: CombatState, view: CombatView) => void;
}>;

// smaller windows show no combat controls
const SMALLEST_SIDE = 280;
// half of the smallest touch target
const SMALLEST_RADIUS = 22;
const PAIR_GAP = 12;
// between the buttons of a row
const ROW_GAP = 2;
const CLOCK_GAP = 8;
const EDGE = 8;
const CHOICE_GAP = 6;
const CHOICE_HEIGHT = 60;
const HOLD_MS = 400;
const SLIDE = 8;
const DIMMED = 0.65;
const OPEN_RIM = 0x287fb5;
// the name of the attack and the defense button, so that a test tells them from a hand
export const COMBAT_BUTTON_NAME = 'combatButton';

function overlapsRow(box: Box, y: number, radius: number): boolean {
  return box.y < y + radius && box.y + box.height > y - radius;
}

// one fixed place of the pair for each window: in a wide window both in the row of jump, left of the action slot,
// smaller where the inventory leaves less room; in a tall window, or where that row has no room for the smallest pair,
// attack right above jump and defense right above the action slot; none when even that does not fit
export function combatButtonPlaces(
  width: number, height: number,
  { jump, action, inventory }: Readonly<{ jump: ButtonPlace; action: ButtonPlace; inventory: readonly Box[] }>,
): CombatButtonPlaces | undefined {
  if (width < SMALLEST_SIDE || height < SMALLEST_SIDE) return undefined;
  const radius = Math.max(SMALLEST_RADIUS, jump.radius);
  if (width >= height) {
    const right = action.x - action.radius - ROW_GAP;
    const left = Math.max(EDGE, ...inventory.filter((box) => box.x < right && overlapsRow(box, jump.y, radius)).map((box) => box.x + box.width + ROW_GAP));
    const fitted = Math.min(radius, (right - left - ROW_GAP) / 4);
    if (fitted >= SMALLEST_RADIUS) {
      return {
        attack: { x: right - fitted, y: jump.y, radius: fitted },
        defense: { x: right - 3 * fitted - ROW_GAP, y: jump.y, radius: fitted },
      };
    }
  }
  const pitch = Math.max(BUTTON_PITCH * roomScale(width, height), 2 * radius + PAIR_GAP);
  const y = jump.y - pitch;
  if (y - radius < clockStripHeight(width, height) + CLOCK_GAP) return undefined;
  return { attack: { x: jump.x, y, radius }, defense: { x: action.x, y, radius } };
}

export function addCombatControls(scene: Phaser.Scene, language: Language, callbacks: Callbacks): CombatControls {
  const texts = COMBAT_TEXTS[language];
  const slots = (['attack', 'defense'] as const).map((slot) => ({
    slot,
    hit: scene.add.circle(0, 0, BUTTON_RADIUS, 0xffffff, BUTTON_ALPHA).setStrokeStyle(BUTTON_BORDER_WIDTH, 0x000000).setDepth(1).setVisible(false)
      .setName(COMBAT_BUTTON_NAME),
    icon: scene.add.graphics().setDepth(2).setVisible(false),
    drawn: undefined as CombatMove | undefined,
  }));
  const choices = [0, 1, 2].map(() => ({
    hit: scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.9).setStrokeStyle(2, 0x000000).setDepth(7).setVisible(false),
    icon: scene.add.graphics().setDepth(8).setVisible(false),
    label: scene.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '14px', color: '#000000', align: 'center' }).setOrigin(0.5).setDepth(8).setVisible(false),
    drawn: undefined as CombatMove | undefined,
  }));
  const shield = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.001).setDepth(6).setVisible(false);
  const hint = scene.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '12px', color: '#000000', backgroundColor: '#ffffff', align: 'right' })
    .setOrigin(1, 1).setDepth(8).setVisible(false);
  let open: CombatSlot | undefined;
  let current: CombatState = DEFAULT_COMBAT;
  const movesOf = (slot: CombatSlot): readonly CombatMove[] => combatList(current.hold, slot);
  const selectedOf = (slot: CombatSlot): CombatMove | undefined => current.hold === undefined ? current[slot] : current.hold[slot];
  let pending: { id: number; slot: CombatSlot; time: number; x: number; y: number } | undefined;
  let enabled = false;
  let lastWidth = 0;
  let lastHeight = 0;
  const contains = (hit: Phaser.GameObjects.Shape, pointer: Phaser.Input.Pointer) =>
    hit.visible && Math.abs(pointer.x - hit.x) <= hit.displayWidth / 2 && Math.abs(pointer.y - hit.y) <= hit.displayHeight / 2;
  const cancel = (): void => { pending = undefined; open = undefined; };
  const pick = (index: number): void => {
    const move = open === undefined ? undefined : movesOf(open)[index];
    if (open !== undefined && move !== undefined) callbacks.select(open, move);
    cancel();
  };
  for (const { slot, hit } of slots) {
    hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!enabled || pointer === undefined) return;
      if (pending !== undefined) { cancel(); return; }
      callbacks.release();
      if (open !== undefined) { open = open === slot || movesOf(slot).length === 0 ? undefined : slot; return; }
      pending = { id: pointer.id, slot, time: performance.now(), x: pointer.x, y: pointer.y };
    }).on('pointerout', () => { if (open === undefined) pending = undefined; });
  }
  choices.forEach(({ hit }, index) => hit.on('pointerdown', () => pick(index)));
  const up = (pointer: Phaser.Input.Pointer): void => {
    if (pending === undefined || pointer.id !== pending.id) return;
    if (pointer.wasCanceled || !enabled) { cancel(); return; }
    if (open !== undefined) {
      const index = Math.hypot(pointer.x - pending.x, pointer.y - pending.y) >= SLIDE
        ? choices.findIndex(({ hit }) => contains(hit, pointer)) : -1;
      if (index >= 0) pick(index);
      else pending = undefined;
      return;
    }
    const card = slots.find(({ slot }) => slot === pending?.slot);
    if (performance.now() - pending.time >= HOLD_MS) {
      if (movesOf(pending.slot).length > 0) open = pending.slot;
      pending = undefined;
      return;
    }
    const slot = pending.slot;
    cancel();
    if (card !== undefined && contains(card.hit, pointer)) callbacks.use(slot);
  };
  const down = (pointer: Phaser.Input.Pointer): void => {
    if (open !== undefined && ![...slots, ...choices].some(({ hit }) => contains(hit, pointer))) cancel();
    if (pending !== undefined && pending.id !== pointer.id) cancel();
  };
  const key = (event: KeyboardEvent): void => { if (event.key === 'Escape') cancel(); };
  scene.input.on?.('pointerup', up);
  scene.input.on?.('pointerdown', down);
  scene.input.on?.('pointerupoutside', cancel);
  scene.input.on?.('gameout', cancel);
  scene.input.keyboard?.on?.('keydown', key);
  scene.input.mouse?.disableContextMenu?.();
  scene.game?.events?.on?.('blur', cancel);
  scene.scale.on?.('resize', cancel);
  scene.events.on('sleep', cancel);
  scene.events.once('shutdown', () => {
    scene.input.off?.('pointerup', up);
    scene.input.off?.('pointerdown', down);
    scene.input.off?.('pointerupoutside', cancel);
    scene.input.off?.('gameout', cancel);
    scene.input.keyboard?.off?.('keydown', key);
    scene.game?.events?.off?.('blur', cancel);
    scene.scale.off?.('resize', cancel);
    scene.events.off('sleep', cancel);
    cancel();
  });
  const hideAll = (): void => {
    for (const { hit, icon } of [...slots, ...choices]) {
      hit.setVisible(false).disableInteractive();
      icon.setVisible(false);
    }
    for (const { label } of choices) label.setVisible(false);
    shield.setVisible(false).disableInteractive();
    hint.setVisible(false);
  };
  return {
    cancel,
    opened: () => open !== undefined,
    targets: (): readonly ButtonPlace[] => [
      ...slots.filter(({ hit }) => hit.visible).map(({ hit }) => ({ x: hit.x, y: hit.y, radius: hit.displayWidth / 2 })),
      ...choices.filter(({ hit }) => hit.visible).map(({ hit }) => ({ x: hit.x, y: hit.y, radius: Math.hypot(hit.displayWidth, hit.displayHeight) / 2 })),
    ],
    show: (state: CombatState, view: CombatView): void => {
      const { width, height } = scene.scale;
      const places = view.places;
      enabled = view.visible && places !== undefined;
      if (!enabled || width !== lastWidth || height !== lastHeight) cancel();
      lastWidth = width; lastHeight = height;
      if (!enabled || places === undefined) { hideAll(); return; }
      current = state;
      if (pending !== undefined && performance.now() - pending.time >= HOLD_MS && movesOf(pending.slot).length > 0) open = pending.slot;
      shield.setVisible(open !== undefined).setPosition(width / 2, height / 2).setSize(width, height).setDisplaySize(width, height);
      if (shield.visible) shield.setInteractive(); else shield.disableInteractive();
      const response = state.active?.phase === 'windup' && state.active.role === 'defender' && state.active.move === undefined;
      const alpha = state.active === undefined || response ? 1 : DIMMED;
      for (const card of slots) {
        const { x, y, radius } = places[card.slot];
        const move = selectedOf(card.slot);
        const empty = movesOf(card.slot).length === 0;
        const isOpen = open === card.slot;
        const shade = empty ? DIMMED : alpha;
        card.hit.setVisible(true).setPosition(x, y).setDisplaySize(2 * radius, 2 * radius).setDepth(open === undefined ? 1 : 7)
          .setStrokeStyle(isOpen ? BUTTON_BORDER_WIDTH + 2 : BUTTON_BORDER_WIDTH, isOpen ? OPEN_RIM : 0x000000).setAlpha(shade).setInteractive();
        if (move !== undefined && card.drawn !== move) { drawCombatIcon(card.icon, move); card.drawn = move; }
        card.icon.setVisible(!empty && move !== undefined).setPosition(x, y).setScale(radius / BUTTON_RADIUS).setDepth(open === undefined ? 2 : 8).setAlpha(shade);
      }
      const pairTop = Math.min(places.attack.y - places.attack.radius, places.defense.y - places.defense.radius);
      const clockBottom = clockStripHeight(width, height);
      const moves = open === undefined ? [] : movesOf(open);
      const inRow = height < 500;
      const choiceWidth = inRow ? Math.min(210, (width - 2 * EDGE - 2 * CHOICE_GAP) / 3) : Math.min(width - 3 * EDGE, 300);
      const bottom = pairTop - EDGE;
      const choicesTop = Math.max(clockBottom + CHOICE_GAP, inRow ? bottom - CHOICE_HEIGHT : bottom - 3 * CHOICE_HEIGHT - 2 * CHOICE_GAP);
      choices.forEach((card, index) => {
        const move = moves[index] ?? 'sprawl';
        const shown = open !== undefined && index < moves.length;
        const x = inRow ? width - EDGE - choiceWidth / 2 - (2 - index) * (choiceWidth + CHOICE_GAP) : width - EDGE - choiceWidth / 2;
        const y = (inRow ? choicesTop : choicesTop + index * (CHOICE_HEIGHT + CHOICE_GAP)) + CHOICE_HEIGHT / 2;
        card.hit.setVisible(shown).setPosition(x, y).setSize(choiceWidth, CHOICE_HEIGHT).setDisplaySize(choiceWidth, CHOICE_HEIGHT)
          .setStrokeStyle(selectedOf(open ?? 'attack') === move ? BUTTON_BORDER_WIDTH : 2, 0x000000);
        if (card.drawn !== move) { drawCombatIcon(card.icon, move); card.drawn = move; }
        card.icon.setVisible(shown).setPosition(x - choiceWidth / 2 + 30, y).setScale(0.5);
        card.label.setVisible(shown).setWordWrapWidth(choiceWidth - 60, true).setText(texts.moves[move]).setPosition(x + 22, y);
        fitTextWidth(card.label, 13, choiceWidth - 60);
        if (shown) card.hit.setInteractive(); else card.hit.disableInteractive();
      });
      hint.setDepth(open === undefined ? 2 : 8).setVisible(true).setText(view.message || texts.hold)
        .setPosition(width - EDGE, (open === undefined ? pairTop : choicesTop) - CHOICE_GAP);
      fitTextWidth(hint, 12, Math.max(1, width - 20));
    },
  };
}
