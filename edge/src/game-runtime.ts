export interface GameBridge {
  connect(send: (data: Uint8Array) => boolean, close: (code: number, reason: string) => boolean): number;
  frame(id: number, data: Uint8Array, binary: boolean): void;
  drop(id: number): void;
}

export interface RunningGame {
  readonly bridge: GameBridge;
  // done settles when the Go program ends, by an exit or a failure.
  readonly done: Promise<unknown>;
}

// GameRuntime keeps one Go game server for the isolate. A Go program that ends, for example after a panic, can take
// no more calls, so the runtime reports the stop and the next connection starts a fresh game server.
export class GameRuntime {
  private running: GameBridge | undefined;

  constructor(private readonly boot: () => RunningGame) {}

  bridge(stopped: (reason: unknown) => void): GameBridge {
    if (this.running !== undefined) return this.running;
    const { bridge, done } = this.boot();
    this.running = bridge;
    done
      .then(
        () => new Error('the game server exited'),
        (error: unknown) => error,
      )
      .then((reason) => {
        if (this.running === bridge) this.running = undefined;
        stopped(reason);
      });
    return bridge;
  }
}
