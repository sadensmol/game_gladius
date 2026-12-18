import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import type { Inventory } from '../../inventory';
import type { Language } from '../../language';
import { TRAINING_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout } from '../../scenes/training';
import { TEXTS } from '../../texts';
import type { Node } from '../inventory/combined-game';
import {
  boxesOverlap,
  displayedSlots,
  independentTargetRect,
  nodeRect,
  startGame,
  walkToX,
} from './test-helpers';

vi.mock('phaser', () => ({
  Scene: class {},
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 8 } as const;
const LANGUAGES: readonly Language[] = ['ka', 'ru', 'uk', 'en'];

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function extraInventoryTexts(game: ReturnType<typeof startGame>, excluded: readonly string[]): readonly Node[] {
  return game.shown(TRAINING_SCENE_KEY).filter((node) =>
    node.kind === 'text' && node.text.trim().length > 0 && !excluded.includes(node.text),
  );
}

function topmostInteractiveAt(game: ReturnType<typeof startGame>, x: number, y: number): Node | undefined {
  return game.shown(TRAINING_SCENE_KEY).filter((node) => node.interactive && (node.kind === 'circle'
    ? Math.hypot(x - node.x, y - node.y) <= node.displayWidth / 2
    : x >= node.x - node.originX * node.displayWidth && x <= node.x + (1 - node.originX) * node.displayWidth
      && y >= node.y - node.originY * node.displayHeight && y <= node.y + (1 - node.originY) * node.displayHeight)).at(-1);
}

describe('localized free-hands hint and control separation', () => {
  it('shows a distinct localized non-interactive free-hands hint in all four languages when an occupied slot is selected and hides it when hands are free', () => {
    const hints = new Map<Language, string>();

    for (const language of LANGUAGES) {
      const inventory: Inventory = { slots: [PLATE, APPLE, MUG, BOTTLE], selected: 0 };
      const game = startGame({ room: 'bedroom', from: 'hall', inventory }, { language });
      const invTexts = TEXTS[language].inventory;
      const selectedCaption = `${invTexts.title} · ${invTexts.items.plate}`;
      const emptyCaption = `${invTexts.title} · ${invTexts.empty}`;

      expect(game.words(), `${language}: selected item caption remains intact`).toContain(selectedCaption);
      const visibleHints = extraInventoryTexts(game, [selectedCaption]);
      expect(visibleHints, `${language}: a visible free-hands hint must appear when an occupied slot is selected`).toHaveLength(1);
      const hint = visibleHints[0];
      assert(hint !== undefined);
      expect(hint.interactive, `${language}: hint must be non-interactive`).toBe(false);
      expect(hint.text.trim().length, `${language}: hint must be non-empty`).toBeGreaterThan(0);
      hints.set(language, hint.text.trim());

      const slot0 = displayedSlots(game)[0];
      assert(slot0 !== undefined);
      game.tap({ x: slot0.x, y: slot0.y });
      game.run(20);

      expect(game.words(), `${language}: empty caption shows after freeing hands`).toContain(emptyCaption);
      expect(extraInventoryTexts(game, [emptyCaption]), `${language}: hint hides when hands are free`).toHaveLength(0);
    }

    expect(new Set(hints.values()).size, 'all four languages must provide distinct localized hints').toBe(4);
  });

  it('hides the hint when slots are hidden and keeps hint, slots, contextual actions and movement controls non-overlapping and tappable across viewports', () => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 820, height: 1180 },
      { width: 1180, height: 820 },
      { width: 1920, height: 1080 },
    ] as const;

    const inventory: Inventory = { slots: [APPLE, PLATE, MUG, BOTTLE], selected: 0 };
    const game = startGame({ room: 'bedroom', from: 'hall', inventory });
    const selectedCaption = `${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.items.apple}`;
    let hintText = '';

    for (const size of viewports) {
      game.resize(size);
      game.run(20);
      const visibleHints = extraInventoryTexts(game, [selectedCaption, TEXTS.en.inventory.eat]);
      expect(visibleHints, `${size.width}x${size.height}: hint must be visible when apple is selected`).toHaveLength(1);
      const hint = visibleHints[0];
      assert(hint !== undefined);
      hintText = hint.text;
      expect(hint.interactive, `${size.width}x${size.height}: hint must not intercept pointers`).toBe(false);

      const hintRect = nodeRect(hint);
      expect(hint.x, `${size.width}x${size.height}: hint x inside viewport`).toBeGreaterThanOrEqual(0);
      expect(hint.x, `${size.width}x${size.height}: hint x inside viewport`).toBeLessThanOrEqual(size.width);
      expect(hintRect.top, `${size.width}x${size.height}: hint top inside viewport`).toBeGreaterThanOrEqual(0);
      expect(hintRect.bottom, `${size.width}x${size.height}: hint bottom inside viewport`).toBeLessThanOrEqual(size.height);

      const slots = displayedSlots(game);
      for (const [index, slot] of slots.entries()) {
        expect(boxesOverlap(hintRect, nodeRect(slot)), `${size.width}x${size.height}: hint must not cover slot ${index}`).toBe(false);
        expect(topmostInteractiveAt(game, slot.x, slot.y), `${size.width}x${size.height}: slot ${index} stays independently tappable`).toBe(slot);
      }

      const eatLabel = game.shown(TRAINING_SCENE_KEY).find((node) => node.kind === 'text' && node.text === TEXTS.en.inventory.eat);
      assert(eatLabel !== undefined);
      const eatHit = game.shown(TRAINING_SCENE_KEY).find((node) =>
        node.kind === 'rectangle' && node.interactive && node.x === eatLabel.x && node.y === eatLabel.y,
      );
      assert(eatHit !== undefined);
      expect(boxesOverlap(hintRect, nodeRect(eatHit)), `${size.width}x${size.height}: hint must not cover Eat action`).toBe(false);
      expect(topmostInteractiveAt(game, eatHit.x, eatHit.y), `${size.width}x${size.height}: Eat remains independently tappable`).toBe(eatHit);

      for (const control of ['left', 'right', 'up'] as const) {
        const point = buttonLayout(size.width, size.height)[control];
        const button = game.shown(TRAINING_SCENE_KEY).find((node) =>
          node.kind === 'circle' && node.interactive && Math.abs(node.x - point.x) < 0.5 && Math.abs(node.y - point.y) < 0.5,
        );
        assert(button !== undefined);
        expect(boxesOverlap(hintRect, nodeRect(button)), `${size.width}x${size.height}: hint must not cover ${control} button`).toBe(false);
      }

      game.tap({ x: hintRect.centerX, y: hintRect.centerY });
      game.run(20);
      expect(game.checkpoint(), `${size.width}x${size.height}: tapping hint does not change selection or start eating`).toEqual({
        slots: [APPLE, PLATE, MUG, BOTTLE],
        selected: 0,
      });
    }

    const cafe = startGame(
      { room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true, inventory },
      { size: { width: 390, height: 844 } },
    );
    expect(cafe.words(), 'hint shows in school cafe when slots are visible and item is selected').toContain(hintText);
    walkToX(cafe, independentTargetRect(390, 844, 'counter').centerX);
    cafe.text(TEXTS.en.school.takeSnack);
    cafe.run(20);
    expect(cafe.words(), 'hint hides when school snack menu hides the inventory slots').not.toContain(hintText);
  });
});
