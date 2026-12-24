import { describe, expect, it } from 'vitest';
import { type GameBridge, GameRuntime } from './game-runtime';

function fakeGo() {
  const games: { bridge: GameBridge; end: (failure?: Error) => void }[] = [];
  const boot = () => {
    let exit!: () => void;
    let fail!: (error: Error) => void;
    const done = new Promise<void>((resolve, reject) => {
      exit = resolve;
      fail = reject;
    });
    const bridge: GameBridge = { connect: () => games.length, frame: () => {}, drop: () => {} };
    games.push({ bridge, end: (failure) => (failure === undefined ? exit() : fail(failure)) });
    return { bridge, done };
  };
  return { games, boot };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the Go game server of the edge', () => {
  it('serves every connection from one running game server', () => {
    const go = fakeGo();
    const runtime = new GameRuntime(go.boot);

    expect(runtime.bridge(() => {})).toBe(runtime.bridge(() => {}));
    expect(go.games).toHaveLength(1);
  });

  it.each([
    { name: 'exits', failure: undefined },
    { name: 'fails', failure: new Error('panic in a room') },
  ])('starts a fresh game server after the running one $name, and reports the stop', async ({ failure }) => {
    const go = fakeGo();
    const runtime = new GameRuntime(go.boot);
    const stops: unknown[] = [];
    const first = runtime.bridge((reason) => stops.push(reason));

    go.games[0]?.end(failure);
    await settle();

    expect(stops).toHaveLength(1);
    expect(runtime.bridge(() => {})).not.toBe(first);
    expect(go.games).toHaveLength(2);
  });
});
