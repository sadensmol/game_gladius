import { describe, expect, it } from 'vitest';

import * as assets from './assets';
import { DETAIL_PICTURES } from './character-pictures';
import { LANGUAGES } from './language';
import { CITY_STATIONS } from './metro';

type AssetEntry = { readonly key: string; readonly url: string };

function isAssetEntry(value: unknown): value is AssetEntry {
  return typeof value === 'object' && value !== null && 'key' in value && 'url' in value &&
    typeof value.key === 'string' && typeof value.url === 'string';
}

describe('runtime asset registry', () => {
  it('assigns unique non-empty keys and URLs to all exported image and sound assets', () => {
    const entries: AssetEntry[] = [];
    for (const value of Object.values(assets)) {
      if (isAssetEntry(value)) {
        entries.push(value);
      } else if (typeof value === 'object' && value !== null) {
        for (const nested of Object.values(value)) {
          if (isAssetEntry(nested)) entries.push(nested);
        }
      }
    }
    expect(entries.length).toBeGreaterThan(40);
    const keys = entries.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const entry of entries) {
      expect(entry.key.trim()).not.toBe('');
      expect(entry.url.trim()).not.toBe('');
    }
  });

  it.each(LANGUAGES)('registers trainer welcome audio for %s', (code) => {
    const welcome = assets.TRAINER_WELCOME[code];
    expect(welcome.key).toBe(`trainer-welcome-${code}`);
    expect(welcome.url).not.toBe('');
  });

  it.each(CITY_STATIONS)('registers a distinct sight picture for station %s', (station) => {
    expect(assets.SIGHTS[station].key).toMatch(/^sight-/);
    expect(assets.SIGHTS[station].url).not.toBe('');
  });

  it('registers age detail pictures for girl and boy', () => {
    expect(DETAIL_PICTURES.girl.length).toBe(7);
    expect(DETAIL_PICTURES.boy.length).toBe(6);
    for (const entry of [...DETAIL_PICTURES.girl, ...DETAIL_PICTURES.boy]) {
      expect(entry.asset.key).not.toBe('');
      expect(entry.asset.url).not.toBe('');
    }
  });

  it.each([
    ['cat', assets.PET_CAT_WALKING],
    ['dog', assets.PET_DOG_WALKING],
    ['rabbit', assets.PET_RABBIT_WALKING],
  ] as const)('registers walking pet picture for %s', (species, asset) => {
    expect(asset.key).toBe(`pet-${species}-walking`);
    expect(asset.url).not.toBe('');
  });
});
