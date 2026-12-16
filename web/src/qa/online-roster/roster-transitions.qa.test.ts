import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BootstrapSeed } from '../../meet/gameplay';
import { serverMeeting } from '../../meet/meeting';
import { GameSettingsScene } from '../../scenes/game-settings';
import { GAME_SETTINGS_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout } from '../../scenes/training';
import { BufferedSocket, sessionFrame } from '../inventory/actual-integration-game';
import { englishDevice, SchoolGame } from '../school98/runtime';

const APP_SEED: BootstrapSeed = {
  soloTimeMs: 480_000,
  profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
  inventory: { slots: [undefined, undefined, undefined, undefined] },
};

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

beforeEach(() => {
  vi.useFakeTimers();
  BufferedSocket.all = [];
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } });
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.stubGlobal('WebSocket', BufferedSocket);
  englishDevice();
});
afterEach(() => { vi.clearAllTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('accepted roster page completion', () => {
  it('finishes Refresh when the new first page equals the old last page after members leave', () => {
    const session = serverMeeting();
    try {
      session.initialize(APP_SEED);
      const game = new SchoolGame({ room: 'bedroom' }, undefined, {}, session);
      game.scene.scene.add(GAME_SETTINGS_SCENE_KEY, GameSettingsScene, false);
      game.resize({ width: 820, height: 1180 });
      const socket = BufferedSocket.all[0];
      assert(socket !== undefined);
      socket.open();
      sessionFrame(socket, 480_000);
      game.tapPoint(buttonLayout(game.scale.width, game.scale.height).gameSettings);
      expect(game.canTap(/^Online players$/)).toBe(true);
      game.tap(/^Online players$/);
      const first = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
      assert(first?.payload.case === 'rosterRequest');
      expect(first.payload.value.requestId).toBeGreaterThan(0n);
      socket.receive({ payload: { case: 'roster', value: { requestId: first.payload.value.requestId, players: Array.from({ length: 20 }, (_, index) => ({ id: BigInt(index + 1), name: `Player ${index + 1}` })), nextAfterId: 20n } } });
      vi.advanceTimersByTime(100);
      expect(game.canTap(/^Next$/)).toBe(true);
      game.tap(/^Next$/);
      const last = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
      assert(last?.payload.case === 'rosterRequest');
      expect(last.payload.value.requestId).toBeGreaterThan(first.payload.value.requestId);
      expect(last.payload.value.afterId).toBe(20n);
      const remaining = [{ id: 21n, name: 'Luka' }];
      socket.receive({ payload: { case: 'roster', value: { requestId: last.payload.value.requestId, players: remaining } } });
      vi.advanceTimersByTime(100);
      expect(game.texts()).toContain('Luka');
      expect(game.canTap(/^Refresh$/)).toBe(true);
      game.tap(/^Refresh$/);
      const refresh = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
      assert(refresh?.payload.case === 'rosterRequest');
      expect(refresh.payload.value.requestId).toBeGreaterThan(last.payload.value.requestId);
      expect(refresh.payload.value.afterId).toBe(0n);
      socket.receive({ payload: { case: 'roster', value: { requestId: refresh.payload.value.requestId, players: remaining } } });
      expect(session.roster()).toEqual({ players: [{ id: 21, name: 'Luka' }] });
      vi.advanceTimersByTime(100);
      expect(game.texts()).toContain('Luka');
      expect(game.canTap(/^Refresh$/)).toBe(true);
      expect(game.canTap(/^Previous$/)).toBe(false);
      expect(game.canTap(/^Next$/)).toBe(false);
      expect(socket.readyState).toBe(BufferedSocket.OPEN);
    } finally { session.destroy(); }
  });
});
