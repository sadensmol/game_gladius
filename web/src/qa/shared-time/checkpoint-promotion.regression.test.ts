import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { SEED } from '../tech-156/authority-codec';
import { frames, intent, open } from '../tech-156/authority-peer';
import { Fixture, type Peer } from './fixture';

const fixture = new Fixture();
beforeAll(async () => { await fixture.start(); }, 120_000);
beforeEach(async () => { await fixture.reset(); });
afterEach(async () => { await fixture.clear(); });
afterAll(async () => { await fixture.stop(); });

const latestSession = (peer: Peer) => frames(peer).filter((frame) => frame.session !== undefined).at(-1)?.session;

describe('acknowledged solo checkpoint', () => {
  it('promotes the advanced incumbent calendar after a same-socket processing barrier', async () => {
    const incumbent = await open(fixture, { ...SEED, soloTimeMs: 1_920_000 });
    await expect.poll(() => latestSession(incumbent)).toMatchObject({ mode: 1, gameTimeMs: 1_920_000 });
    const epoch = latestSession(incumbent)?.epoch;
    await fixture.advance(3_000);
    expect(await intent(incumbent, { selectSlot: { slot: 1 } })).toMatchObject({ status: 1 });
    await expect.poll(() => latestSession(incumbent)).toMatchObject({ mode: 1, gameTimeMs: 1_921_000 });
    const newcomer = await open(fixture, { ...SEED, soloTimeMs: 9_000_000 });
    await expect.poll(() => [latestSession(incumbent), latestSession(newcomer)], { timeout: 2_000 }).toEqual([
      expect.objectContaining({ epoch, mode: 2, gameTimeMs: 1_921_000 }),
      expect.objectContaining({ epoch, mode: 2, gameTimeMs: 1_921_000 }),
    ]);
  });
});
