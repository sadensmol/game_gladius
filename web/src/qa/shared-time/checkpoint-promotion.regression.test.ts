import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { CHARACTER } from './codec';
import { Fixture } from './fixture';

const fixture = new Fixture();
beforeAll(async () => { await fixture.start(); }, 120_000);
beforeEach(async () => { await fixture.reset(); });
afterEach(async () => { await fixture.clear(); });
afterAll(async () => { await fixture.stop(); });

describe('acknowledged solo checkpoint', () => {
  it('promotes the advanced incumbent calendar after a same-socket processing barrier', async () => {
    const incumbent = await fixture.connect();
    incumbent.send({ join: { soloTimeMs: 480_000 } });
    await expect.poll(() => incumbent.latestSession()).toMatchObject({ mode: 1, gameTimeMs: 480_000 });
    const epoch = incumbent.latestSession()?.epoch;
    incumbent.send({ soloClock: { gameTimeMs: 1_920_000 } });
    incumbent.send({ here: { place: 'club', entry: 17, character: CHARACTER } });
    await expect.poll(() => incumbent.latestPlayers()).toMatchObject({ entry: 17 });
    const newcomer = await fixture.connect();
    newcomer.send({ join: { soloTimeMs: 9_000_000 } });
    await expect.poll(() => [incumbent.latestSession(), newcomer.latestSession()], { timeout: 2_000 }).toEqual([
      expect.objectContaining({ epoch, mode: 2, gameTimeMs: 1_920_000 }),
      expect.objectContaining({ epoch, mode: 2, gameTimeMs: 1_920_000 }),
    ]);
  });
});
