import { describe, expect, it } from 'vitest';

import { fetchVersion, OFFLINE_VERSION } from './version';

const BUILD = 'game_gladius sha-abc1234';

describe('fetchVersion', () => {
  it('returns the build the server names', async () => {
    const fetcher: typeof fetch = async () => new Response(`${BUILD}\n`);

    expect(await fetchVersion(fetcher)).toBe(BUILD);
  });

  it('returns offline when the server answers with an error', async () => {
    const fetcher: typeof fetch = async () => new Response('', { status: 503 });

    expect(await fetchVersion(fetcher)).toBe(OFFLINE_VERSION);
  });

  it('returns offline when the server cannot be reached', async () => {
    const fetcher: typeof fetch = async () => {
      throw new TypeError('network down');
    };

    expect(await fetchVersion(fetcher)).toBe(OFFLINE_VERSION);
  });
});
