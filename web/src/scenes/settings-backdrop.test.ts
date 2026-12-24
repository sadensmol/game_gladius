import { describe, expect, it } from 'vitest';
import { clockStripHeight } from './clock-place';
import { cardAround, type Rect } from './settings-backdrop';

const CARD_PADDING = 24;

type CardCase = { readonly width: number; readonly height: number; readonly content: Rect };

function expectedCard({ width, height, content }: CardCase): Rect {
  const left = Math.max(0, content.x - CARD_PADDING);
  const right = Math.min(width, content.x + content.width + CARD_PADDING);
  const top = Math.max(clockStripHeight(width, height), content.y - CARD_PADDING);
  const bottom = Math.min(height, content.y + content.height + CARD_PADDING);
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

function closeTo(rect: Rect): Rect {
  return { x: expect.closeTo(rect.x, 6), y: expect.closeTo(rect.y, 6), width: expect.closeTo(rect.width, 6), height: expect.closeTo(rect.height, 6) };
}

const SETUP_COLUMN: CardCase = { width: 390, height: 844, content: { x: 45, y: 120, width: 300, height: 533 } };
const SETTINGS_COLUMN: CardCase = { width: 1440, height: 900, content: { x: 460, y: 140, width: 520, height: 440 } };
const TALLER_THAN_WINDOW: CardCase = { width: 844, height: 390, content: { x: 300, y: 70, width: 244, height: 434 } };
const WIDER_THAN_WINDOW: CardCase = { width: 820, height: 1180, content: { x: -40, y: 200, width: 900, height: 600 } };
const LIST_IN_STRIP: CardCase = { width: 1180, height: 820, content: { x: 310, y: 90, width: 560, height: 700 } };
const ABOVE_STRIP: CardCase = { width: 1440, height: 900, content: { x: 100, y: 0, width: 200, height: 10 } };
const WINDOW_UNDER_STRIP: CardCase = { width: 844, height: 40, content: { x: 100, y: 10, width: 300, height: 20 } };

function expectCardHolds(card: CardCase): void {
  expect(cardAround(card.content, card.width, card.height)).toEqual(closeTo(expectedCard(card)));
}

function expectZeroHeightCardAtStrip(card: CardCase): void {
  const placed = cardAround(card.content, card.width, card.height);
  expect(placed.height).toBe(0);
  expect(placed.y).toBeCloseTo(clockStripHeight(card.width, card.height), 6);
  expect(placed).toEqual(closeTo(expectedCard(card)));
}

describe('settings backdrop card', () => {
  it('holds the setup column inside a 390 x 844 window below the clock strip', () => expectCardHolds(SETUP_COLUMN));
  it('holds the settings column inside a 1440 x 900 window below the clock strip', () => expectCardHolds(SETTINGS_COLUMN));
  it('holds a column taller than the window inside a 844 x 390 window below the clock strip', () => expectCardHolds(TALLER_THAN_WINDOW));
  it('holds a column wider than the window inside a 820 x 1180 window below the clock strip', () => expectCardHolds(WIDER_THAN_WINDOW));
  it('holds a list that starts in the clock strip inside a 1180 x 820 window below the clock strip', () => expectCardHolds(LIST_IN_STRIP));
  it('gives a zero-height card at the clock strip for content above the clock strip in a 1440 x 900 window', () => expectZeroHeightCardAtStrip(ABOVE_STRIP));
  it('gives a zero-height card at the clock strip for content in a window under the strip in a 844 x 40 window', () => expectZeroHeightCardAtStrip(WINDOW_UNDER_STRIP));
});
