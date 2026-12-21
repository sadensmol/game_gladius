import type * as Phaser from 'phaser';
import { COMBAT_ATTACKS, COMBAT_DEFENSES } from '../combat';
import { COMBAT_TEXTS } from '../combat-texts';
import type { Language } from '../language';
import type { CombatMove, CombatSlot, CombatState } from '../meet/gameplay';
import { fitTextWidth } from '../texts';
import type { ButtonPlace } from './button-place';
import { clockStripHeight } from './clock-place';
import { drawCombatIcon } from './combat-movement';
import type { Box } from './room-geometry';

type Callbacks = Readonly<{
  select: (slot: CombatSlot, move: CombatMove) => void;
  use: (slot: CombatSlot) => void;
  release: () => void;
}>;

export type CombatButtonPlaces = Readonly<{ attack: ButtonPlace; defense: ButtonPlace }>;
type CombatView = Readonly<{ visible: boolean; message: string; places?: CombatButtonPlaces; reserved?: readonly Box[] }>;
type CombatControls = Readonly<{
  cancel: () => void;
  opened: () => boolean;
  targets: () => readonly ButtonPlace[];
  show: (state: CombatState, view: CombatView) => void;
}>;

export function combatButtonPlaces(
  _width: number, _height: number, _around: Readonly<{ jump: ButtonPlace; action: ButtonPlace; reserved: readonly Box[] }>,
): CombatButtonPlaces | undefined {
  return undefined;
}

export function addCombatControls(scene: Phaser.Scene, language: Language, callbacks: Callbacks): CombatControls {
  const texts = COMBAT_TEXTS[language];
  const makeCard = () => ({
    hit: scene.add.rectangle(0, 0, 1, 1, 0xf5fbff, 0.97).setDepth(7).setVisible(false),
    icon: scene.add.graphics().setDepth(8).setVisible(false),
    label: scene.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '14px', color: '#142d45', align: 'center' }).setOrigin(0.5).setDepth(8).setVisible(false),
  });
  const slots = (['attack', 'defense'] as const).map((slot) => ({ slot, ...makeCard() }));
  const choices = [makeCard(), makeCard(), makeCard()];
  const shield = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.001).setDepth(6).setVisible(false);
  const hint = scene.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '12px', color: '#142d45', backgroundColor: '#ffffff', align: 'center' }).setOrigin(0.5).setDepth(8).setVisible(false);
  let open: CombatSlot | undefined;
  let pending: { id: number; slot: CombatSlot; time: number; x: number; y: number } | undefined;
  let enabled = false;
  let lastWidth = 0;
  let lastHeight = 0;
  const contains = (hit: Phaser.GameObjects.Rectangle, pointer: Phaser.Input.Pointer) =>
    hit.visible && Math.abs(pointer.x - hit.x) <= hit.displayWidth / 2 && Math.abs(pointer.y - hit.y) <= hit.displayHeight / 2;
  const cancel = (): void => { pending = undefined; open = undefined; };
  const pick = (index: number): void => {
    const move = (open === 'attack' ? COMBAT_ATTACKS : COMBAT_DEFENSES)[index];
    if (open !== undefined && move !== undefined) callbacks.select(open, move);
    cancel();
  };
  for (const { slot, hit } of slots) {
    hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!enabled || pointer === undefined) return;
      if (pending !== undefined) { cancel(); return; }
      callbacks.release();
      if (open !== undefined) { open = open === slot ? undefined : slot; return; }
      pending = { id: pointer.id, slot, time: performance.now(), x: pointer.x, y: pointer.y };
    }).on('pointerout', () => { if (open === undefined) pending = undefined; });
  }
  choices.forEach(({ hit }, index) => hit.on('pointerdown', () => pick(index)));
  const up = (pointer: Phaser.Input.Pointer): void => {
    if (pending === undefined || pointer.id !== pending.id) return;
    if (pointer.wasCanceled || !enabled) { cancel(); return; }
    if (open !== undefined) {
      const index = Math.hypot(pointer.x - pending.x, pointer.y - pending.y) >= 8
        ? choices.findIndex(({ hit }) => contains(hit, pointer)) : -1;
      if (index >= 0) pick(index);
      else pending = undefined;
      return;
    }
    const card = slots.find(({ slot }) => slot === pending?.slot);
    if (performance.now() - pending.time >= 400) { open = pending.slot; pending = undefined; return; }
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
  return {
    cancel,
    opened: () => open !== undefined,
    targets: (): readonly ButtonPlace[] => [...slots, ...choices].filter(({ hit }) => hit.visible)
      .map(({ hit }) => ({ x: hit.x, y: hit.y, radius: Math.hypot(hit.displayWidth, hit.displayHeight) / 2 })),
    show: (state: CombatState, view: CombatView): void => {
      const { width, height } = scene.scale;
      enabled = view.visible && width >= 280 && height >= 280;
      if (!enabled || width !== lastWidth || height !== lastHeight) cancel();
      lastWidth = width; lastHeight = height;
      if (pending !== undefined && performance.now() - pending.time >= 400) open = pending.slot;
      shield.setVisible(enabled && open !== undefined).setPosition(width / 2, height / 2).setSize(width, height).setDisplaySize(width, height);
      if (shield.visible) shield.setInteractive(); else shield.disableInteractive();
      const side = Math.min(156, (width - 28) / 2);
      const clockBottom = clockStripHeight(width, height);
      const preferred = height - (width < 600 ? 155 : 220);
      const rows = [preferred, ...Array.from({ length: Math.max(0, Math.floor((height - clockBottom - 126) / 12)) },
        (_, index) => height - 100 - index * 12)];
      const y = open !== undefined ? Math.max(clockBottom + (height < 500 ? 80 : 210), preferred)
        : rows.find((top) => top >= clockBottom + 20 && top + 90 < height &&
          !(view.reserved ?? []).some((box) => box.x < width / 2 + side + 8 && box.x + box.width > width / 2 - side - 8 &&
            box.y < top + 90 && box.y + box.height > top - 8));
      if (y === undefined) {
        for (const card of [...slots, ...choices]) {
          card.hit.setVisible(false).disableInteractive(); card.icon.setVisible(false); card.label.setVisible(false);
        }
        hint.setVisible(false);
        return;
      }
      const draw = (card: ReturnType<typeof makeCard>, data: Readonly<{
        move: CombatMove; x: number; top: number; w: number; h: number; label: string; shown: boolean; selected: boolean;
      }>): void => {
        const { move, x, top, w, h, label, shown, selected } = data;
        card.hit.setVisible(shown).setPosition(x, top + h / 2).setSize(w, h).setDisplaySize(w, h).setStrokeStyle(selected ? 3 : 1, selected ? 0x287fb5 : 0x8aaabd);
        card.icon.setVisible(shown).setPosition(x - w / 2 + 30, top + h / 2).setScale(0.5);
        card.label.setVisible(shown).setWordWrapWidth(w - 60, true).setText(label).setPosition(x + 22, top + h / 2);
        fitTextWidth(card.label, 13, w - 60);
        if (shown) { drawCombatIcon(card.icon, move); card.hit.setInteractive(); } else card.hit.disableInteractive();
      };
      slots.forEach((card, index) => {
        card.hit.setDepth(open === undefined ? 1 : 7);
        card.icon.setDepth(open === undefined ? 2 : 8);
        card.label.setDepth(open === undefined ? 2 : 8);
        const move = state[card.slot];
        draw(card, { move, x: width / 2 + (index === 0 ? -1 : 1) * (side + 8) / 2, top: y, w: side, h: 60,
          label: `${texts[card.slot]}\n${texts.moves[move]}`, shown: enabled, selected: open === card.slot });
        const response = state.active?.phase === 'windup' && state.active.role === 'defender' && state.active.move === undefined;
        card.hit.setAlpha(state.active === undefined || response ? 1 : 0.65);
      });
      const moves = open === 'attack' ? COMBAT_ATTACKS : COMBAT_DEFENSES;
      const horizontal = height < 500;
      choices.forEach((card, index) => {
        const move = moves[index] ?? 'sprawl';
        const w = horizontal ? Math.min(210, (width - 32) / 3) : Math.min(width - 24, 300);
        draw(card, { move, x: horizontal ? width / 2 + (index - 1) * (w + 6) : width / 2,
          top: horizontal ? y - 72 : y - (3 - index) * 66 - 6, w, h: 60, label: texts.moves[move],
          shown: enabled && open !== undefined, selected: state[open ?? 'attack'] === move });
      });
      hint.setDepth(open === undefined ? 2 : 8).setVisible(enabled).setText(view.message || texts.hold).setPosition(width / 2, y + 76);
      fitTextWidth(hint, 12, Math.max(1, width - 20));
    },
  };
}
