import { describe, expect, it } from 'vitest';

import { LOGO } from './assets';

const LOGO_KEY = 'gladius-logo';
const ATTACHMENT_SIZE = 605136;
const ATTACHMENT_SHA256 = 'd9da216f06a578edd8ec0ebbf451c052903ce9211c38a197ecff535baeab4e3b';
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';

function isInlineAsset(module: unknown): module is { default: string } {
  return typeof module === 'object' && module !== null && 'default' in module && typeof module.default === 'string';
}

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

describe('LOGO', () => {
  it('has the shared name gladius-logo', () => {
    expect(LOGO.key).toBe(LOGO_KEY);
  });

  it('points at a PNG in the game assets that is byte for byte the attached logo', async () => {
    expect(LOGO.url).toMatch(/^\/src\/assets\/.+\.png$/);

    const module: unknown = await import(/* @vite-ignore */ `${LOGO.url}?inline`);
    expect(isInlineAsset(module)).toBe(true);
    if (!isInlineAsset(module)) {
      return;
    }
    expect(module.default.startsWith(PNG_DATA_URL_PREFIX)).toBe(true);
    const bytes = Uint8Array.from(atob(module.default.slice(PNG_DATA_URL_PREFIX.length)), (char) => char.charCodeAt(0));

    expect(bytes.length).toBe(ATTACHMENT_SIZE);
    expect(await sha256Hex(bytes)).toBe(ATTACHMENT_SHA256);
  });
});
