import type { Station } from './metro';

const URLS = import.meta.glob<string>('./assets/images/tbilisi-*.svg', { query: '?url', import: 'default', eager: true });

export function tbilisiPicture(kind: 'platform' | 'entrance' | 'frontage', station: Station | 'stationSquare2'): { readonly key: string; readonly url: string } {
  const key = `tbilisi-${kind}-${station}`;
  const url = URLS[`./assets/images/${key}.svg`];
  if (url === undefined) throw new Error(`Missing Tbilisi drawing: ${key}`);
  return { key, url };
}
