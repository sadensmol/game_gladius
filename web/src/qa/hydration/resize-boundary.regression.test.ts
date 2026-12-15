import { afterEach, describe, expect, it, vi } from 'vitest';

import { onNotice } from '../../notices';
import { installActualSessions, sessionFrame, socketForNewGame, startActualGame } from '../inventory/actual-integration-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

let network: ReturnType<typeof installActualSessions> | undefined;
afterEach(() => {
  network?.destroy(); network = undefined;
  vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe('hydration resize boundary regression', () => {
  it('settles visible world duration before excluding the zero-size span', () => {
    vi.useFakeTimers();
    const notices: string[] = [];
    onNotice((notice) => { if (notice !== undefined) notices.push(notice); });
    network = installActualSessions();
    const game = startActualGame({ room: 'club', from: 'clubStreet', kimonoOn: true });
    game.until(() => game.words().includes('Practice'));
    const socket = socketForNewGame(0);
    sessionFrame(socket, 2100000);
    game.text('Practice');
    game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));

    sessionFrame(socket, 2111999, 2);
    game.resize({ width: 0, height: 0 });
    sessionFrame(socket, 2123999, 3);
    game.resize({ width: 1180, height: 820 });
    game.run(20);
    expect(notices).not.toContain('dehydrated');

    sessionFrame(socket, 2124000, 4);
    game.run(20);
    expect(notices).toContain('dehydrated');
  });
});
