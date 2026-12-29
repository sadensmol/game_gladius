import type * as Phaser from 'phaser';

import type { GameSession } from '../meet/meeting';
import { fitTextWidth, type Texts } from '../texts';
import { clockStripHeight } from './clock-place';
import type { Rect } from './settings-backdrop';
import { windowOrientation } from './window-orientation';

export type RosterView = { readonly resize: () => void; readonly destroy: () => void };

export type RosterButton = 'previous' | 'next' | 'refresh' | 'close';

// in window pixels; the list part holds the title, the status and the rows
export type RosterLayout = {
  readonly list: Rect;
  readonly rowsPerView: number;
  readonly rows: readonly Rect[];
  readonly buttons: Readonly<Record<RosterButton, Rect>>;
};

const LANDSCAPE_WIDTH = 720;
const PORTRAIT_WIDTH = 560;
const FIRST_ROW_Y = 90;
const ROW_PITCH = 40;
const MAX_ROWS = 20;
const BUTTON_HEIGHT = 48;
const BUTTON_GAP = 8;
const SIDE_WIDTH = 180;
const SIDE_GAP = 16;
const SIDE_BUTTON_GAP = 12;
const BUTTONS: readonly RosterButton[] = ['previous', 'next', 'refresh', 'close'];

// window pixels: the list fills the window below the clock strip, at most 560 wide, or 720 in a landscape window
export function rosterArea(width: number, height: number): Rect {
  const strip = clockStripHeight(width, height);
  const contentWidth = Math.max(1, Math.min(windowOrientation(width, height) === 'landscape' ? LANDSCAPE_WIDTH : PORTRAIT_WIDTH, width - 24));
  return { x: (width - contentWidth) / 2, y: strip + 8, width: contentWidth, height: Math.max(0, height - strip - 16) };
}

// a portrait window puts the buttons under the rows; a landscape one stacks them on the right, so the rows get the full height
export function rosterLayout(width: number, height: number): RosterLayout {
  const area = rosterArea(width, height);
  const rowsOf = (count: number, list: Rect): readonly Rect[] => Array.from({ length: count }, (_, index) => ({
    x: list.x, y: area.y + FIRST_ROW_Y + index * ROW_PITCH - ROW_PITCH / 2, width: list.width, height: ROW_PITCH,
  }));
  if (windowOrientation(width, height) === 'landscape') {
    const list = { ...area, width: Math.max(1, area.width - SIDE_WIDTH - SIDE_GAP) };
    const rowsPerView = Math.max(1, Math.min(MAX_ROWS, Math.floor((area.height - FIRST_ROW_Y - ROW_PITCH / 2) / ROW_PITCH) + 1));
    const stack = BUTTONS.length * BUTTON_HEIGHT + (BUTTONS.length - 1) * SIDE_BUTTON_GAP;
    const firstY = area.y + Math.max(0, (area.height - stack) / 2);
    const side = (index: number): Rect => ({
      x: area.x + area.width - SIDE_WIDTH, y: firstY + index * (BUTTON_HEIGHT + SIDE_BUTTON_GAP), width: SIDE_WIDTH, height: BUTTON_HEIGHT,
    });
    return { list, rowsPerView, rows: rowsOf(rowsPerView, list), buttons: { previous: side(0), next: side(1), refresh: side(2), close: side(3) } };
  }
  const rowsPerView = Math.max(1, Math.min(MAX_ROWS, Math.floor((area.height - 200) / ROW_PITCH)));
  const pageWidth = (area.width - 2 * BUTTON_GAP) / 3;
  const page = (index: number): Rect => ({
    x: area.x + index * (pageWidth + BUTTON_GAP), y: area.y + area.height - 88 - BUTTON_HEIGHT / 2, width: pageWidth, height: BUTTON_HEIGHT,
  });
  return {
    list: area,
    rowsPerView,
    rows: rowsOf(rowsPerView, area),
    buttons: {
      previous: page(0),
      next: page(1),
      refresh: page(2),
      close: { x: area.x, y: area.y + area.height - 28 - BUTTON_HEIGHT / 2, width: area.width, height: BUTTON_HEIGHT },
    },
  };
}

type RosterData = { readonly session: GameSession | undefined; readonly close: () => void; readonly texts: Texts['online'] };

export function addRoster(scene: Phaser.Scene, { session, close, texts }: RosterData): RosterView {
  const column = scene.add.container(0, 0);
  const style = { fontFamily: 'sans-serif', color: '#000000', fontSize: '24px' };
  const title = scene.add.text(0, 0, texts.title, { ...style, fontSize: '28px' }).setOrigin(0.5, 0);
  const status = scene.add.text(0, 40, '', style).setOrigin(0.5, 0);
  const rows = Array.from({ length: 20 }, () => scene.add.text(0, 0, '', style).setOrigin(0, 0.5));
  column.add([title, status, ...rows]);
  let rowOffset = 0;
  let after = 0;
  const previous: number[] = [];
  let changingPage = false;
  let rowsPerView = 1;
  let active = true;
  const buttons: { readonly name: RosterButton; readonly hit: Phaser.GameObjects.Rectangle; readonly label: Phaser.GameObjects.Text }[] = [];
  const button = (name: RosterButton, words: string, action: () => void): void => {
    const hit = scene.add.rectangle(0, 0, 100, 48, 0xffffff).setStrokeStyle(2, 0x000000).setInteractive();
    const label = scene.add.text(0, 0, words, style).setOrigin(0.5);
    hit.on('pointerdown', action);
    column.add([hit, label]);
    buttons.push({ name, hit, label });
  };
  const request = (cursor: number): void => {
    changingPage = cursor !== after;
    after = cursor;
    rowOffset = 0;
    session?.requestRoster(after);
  };
  button('previous', texts.previous, () => {
    if (changingPage) return;
    if (rowOffset > 0) rowOffset = Math.max(0, rowOffset - rowsPerView);
    else if (previous.length > 0) request(previous.pop() ?? 0);
    render();
  });
  button('next', texts.next, () => {
    if (changingPage) return;
    const page = session?.roster();
    if (page === undefined) return;
    if (rowOffset + rowsPerView < page.players.length) rowOffset += rowsPerView;
    else if (page.nextAfter !== undefined) { previous.push(after); request(page.nextAfter); }
    render();
  });
  button('refresh', texts.refresh, () => {
    previous.length = 0;
    request(0);
    render();
  });
  button('close', texts.close, close);
  const render = (): void => {
    if (!active) return;
    const { width, height } = scene.scale;
    const layout = rosterLayout(width, height);
    const top = rosterArea(width, height).y;
    // the column stands at the top middle of the window, so every window box shifts by that point
    const local = (box: Rect): { readonly x: number; readonly y: number } => ({ x: box.x + box.width / 2 - width / 2, y: box.y + box.height / 2 - top });
    column.setPosition(width / 2, top);
    const listMiddle = local(layout.list).x;
    title.setPosition(listMiddle, 0);
    status.setPosition(listMiddle, 40);
    fitTextWidth(title, 28, layout.list.width);
    rowsPerView = layout.rowsPerView;
    let page = session?.roster();
    if (changingPage) {
      if (session?.rosterCursor() === after) changingPage = false;
      else page = undefined;
    }
    const connected = session?.session() !== undefined;
    if (!connected) { page = undefined; changingPage = false; }
    status.setText(!connected ? texts.unavailable : page === undefined ? texts.loading : page.players.length === 0 ? texts.empty : '');
    fitTextWidth(status, 20, layout.list.width);
    for (const [index, row] of rows.entries()) {
      const player = index < rowsPerView ? page?.players[rowOffset + index] : undefined;
      row.setVisible(player !== undefined);
      if (player === undefined) continue;
      row.setText((player.name ?? `${texts.player} ${player.id}`).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' '));
      const box = layout.rows[index];
      if (box === undefined) continue;
      row.setPosition(box.x - width / 2, local(box).y);
      fitTextWidth(row, 24, box.width);
    }
    for (const [index, control] of buttons.entries()) {
      const closeButton = index === 3;
      const box = layout.buttons[control.name];
      const { x, y } = local(box);
      control.hit.setPosition(x, y).setDisplaySize(box.width, box.height);
      control.label.setPosition(x, y);
      fitTextWidth(control.label, 22, Math.max(1, box.width - 12));
      const enabled = closeButton || (index === 2 ? connected && !changingPage : page !== undefined &&
        (index === 0 ? rowOffset > 0 || previous.length > 0 : rowOffset + rowsPerView < page.players.length || page.nextAfter !== undefined));
      control.hit.setAlpha(enabled ? 1 : 0.35);
      if (enabled) control.hit.setInteractive(); else control.hit.disableInteractive();
    }
  };
  session?.requestRoster();
  render();
  const refreshTimer = setInterval(() => { if (active) session?.requestRoster(after); }, 1_000);
  const displayTimer = setInterval(render, 100);
  return {
    resize: render,
    destroy: () => {
      if (!active) return;
      active = false;
      clearInterval(refreshTimer);
      clearInterval(displayTimer);
      column.destroy(true);
    },
  };
}
