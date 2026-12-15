import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { serverMeeting } from '../../meet/meeting';
import { GameSettingsScene } from '../../scenes/game-settings';
import { GAME_SETTINGS_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout } from '../../scenes/training';
import { englishDevice, SchoolGame } from '../school98/runtime';
import { EPOCH } from '../shared-time/codec';
import { FakeSocket, openPage } from '../shared-time/fake-socket';
import { sentFrames } from './codec';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

beforeEach(() => { vi.useFakeTimers(); openPage(); englishDevice(); });
afterEach(() => { vi.clearAllTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('accepted roster page completion', () => {
  it('finishes Refresh when the new first page equals the old last page after members leave', () => {
    const session = serverMeeting();
    try {
      const game = new SchoolGame({ room: 'bedroom' }, undefined, {}, session);
      game.scene.scene.add(GAME_SETTINGS_SCENE_KEY, GameSettingsScene, false);
      game.resize({ width: 820, height: 1180 });
      const socket = FakeSocket.all[0];
      expect(socket).toBeDefined();
      if (!socket) return;
      socket.open();
      socket.receive({ session: { epoch: EPOCH, sequence: 1, mode: 2, gameTimeMs: 480_000 } });
      game.tapPoint(buttonLayout(game.scale.width, game.scale.height).gameSettings);
      expect(game.canTap(/^Online players$/)).toBe(true);
      game.tap(/^Online players$/);
      const first = sentFrames(socket.sent).flatMap((frame) => frame.rosterRequest ?? []).at(-1);
      expect(first?.requestId).toBeGreaterThan(0);
      socket.receive({ roster: { requestId: first?.requestId, players: Array.from({ length: 20 }, (_, index) => ({ id: index + 1, name: `Player ${index + 1}` })), nextAfterId: 20 } });
      vi.advanceTimersByTime(100);
      expect(game.canTap(/^Next$/)).toBe(true);
      game.tap(/^Next$/);
      const last = sentFrames(socket.sent).flatMap((frame) => frame.rosterRequest ?? []).at(-1);
      expect(last?.requestId).toBeGreaterThan(first?.requestId ?? 0);
      expect(last?.afterId).toBe(20);
      const remaining = [{ id: 21, name: 'Luka' }];
      socket.receive({ roster: { requestId: last?.requestId, players: remaining } });
      vi.advanceTimersByTime(100);
      expect(game.texts()).toContain('Luka');
      expect(game.canTap(/^Refresh$/)).toBe(true);
      game.tap(/^Refresh$/);
      const refresh = sentFrames(socket.sent).flatMap((frame) => frame.rosterRequest ?? []).at(-1);
      expect(refresh?.requestId).toBeGreaterThan(last?.requestId ?? 0);
      expect(refresh?.afterId ?? 0).toBe(0);
      socket.receive({ roster: { requestId: refresh?.requestId, players: remaining } });
      expect(session.roster()).toEqual({ players: remaining });
      vi.advanceTimersByTime(100);
      expect(game.texts()).toContain('Luka');
      expect(game.canTap(/^Refresh$/)).toBe(true);
      expect(game.canTap(/^Previous$/)).toBe(false);
      expect(game.canTap(/^Next$/)).toBe(false);
      expect(socket.readyState).toBe(FakeSocket.OPEN);
    } finally { session.destroy(); }
  });
});
