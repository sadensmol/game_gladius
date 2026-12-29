import type * as Phaser from 'phaser';

import type { GameSession } from '../meet/meeting';
import { fitTextWidth, type Texts } from '../texts';
import { clockStripHeight } from './clock-place';
import type { Rect } from './settings-backdrop';

export type RosterView = { readonly resize: () => void; readonly destroy: () => void };

// window pixels: the list fills the window below the clock strip, at most 560 wide
export function rosterArea(width: number, height: number): Rect {
  const strip = clockStripHeight(width, height);
  const contentWidth = Math.max(1, Math.min(560, width - 24));
  return { x: (width - contentWidth) / 2, y: strip + 8, width: contentWidth, height: Math.max(0, height - strip - 16) };
}

export type RosterButton = 'previous' | 'next' | 'refresh' | 'close';

// in window pixels
export type RosterLayout = {
  readonly rowsPerView: number;
  readonly rows: readonly Rect[];
  readonly buttons: Readonly<Record<RosterButton, Rect>>;
};

export function rosterLayout(_width: number, _height: number): RosterLayout {
  const none: Rect = { x: 0, y: 0, width: 0, height: 0 };
  return { rowsPerView: 0, rows: [], buttons: { previous: none, next: none, refresh: none, close: none } };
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
  const buttons: { readonly hit: Phaser.GameObjects.Rectangle; readonly label: Phaser.GameObjects.Text }[] = [];
  const button = (words: string, action: () => void): void => {
    const hit = scene.add.rectangle(0, 0, 100, 48, 0xffffff).setStrokeStyle(2, 0x000000).setInteractive();
    const label = scene.add.text(0, 0, words, style).setOrigin(0.5);
    hit.on('pointerdown', action);
    column.add([hit, label]);
    buttons.push({ hit, label });
  };
  const request = (cursor: number): void => {
    changingPage = cursor !== after;
    after = cursor;
    rowOffset = 0;
    session?.requestRoster(after);
  };
  button(texts.previous, () => {
    if (changingPage) return;
    if (rowOffset > 0) rowOffset = Math.max(0, rowOffset - rowsPerView);
    else if (previous.length > 0) request(previous.pop() ?? 0);
    render();
  });
  button(texts.next, () => {
    if (changingPage) return;
    const page = session?.roster();
    if (page === undefined) return;
    if (rowOffset + rowsPerView < page.players.length) rowOffset += rowsPerView;
    else if (page.nextAfter !== undefined) { previous.push(after); request(page.nextAfter); }
    render();
  });
  button(texts.refresh, () => {
    previous.length = 0;
    request(0);
    render();
  });
  button(texts.close, close);
  const render = (): void => {
    if (!active) return;
    const { width, height } = scene.scale;
    const { y: top, width: contentWidth, height: available } = rosterArea(width, height);
    column.setPosition(width / 2, top);
    fitTextWidth(title, 28, contentWidth);
    fitTextWidth(status, 20, contentWidth);
    rowsPerView = Math.max(1, Math.min(20, Math.floor((available - 200) / 40)));
    let page = session?.roster();
    if (changingPage) {
      if (session?.rosterCursor() === after) changingPage = false;
      else page = undefined;
    }
    const connected = session?.session() !== undefined;
    if (!connected) { page = undefined; changingPage = false; }
    status.setText(!connected ? texts.unavailable : page === undefined ? texts.loading : page.players.length === 0 ? texts.empty : '');
    fitTextWidth(status, 20, contentWidth);
    for (const [index, row] of rows.entries()) {
      const player = index < rowsPerView ? page?.players[rowOffset + index] : undefined;
      row.setVisible(player !== undefined);
      if (player === undefined) continue;
      row.setText((player.name ?? `${texts.player} ${player.id}`).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' '));
      row.setPosition(-contentWidth / 2, 90 + index * 40);
      fitTextWidth(row, 24, contentWidth);
    }
    for (const [index, control] of buttons.entries()) {
      const closeButton = index === 3;
      const buttonWidth = closeButton ? contentWidth : (contentWidth - 16) / 3;
      const x = closeButton ? 0 : (index - 1) * (buttonWidth + 8);
      const y = closeButton ? available - 28 : available - 88;
      control.hit.setPosition(x, y).setDisplaySize(buttonWidth, 48);
      control.label.setPosition(x, y);
      fitTextWidth(control.label, 22, Math.max(1, buttonWidth - 12));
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
