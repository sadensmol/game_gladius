export type GameSettings = {
  readonly musicEnabled: boolean;
  readonly sfxEnabled: boolean;
};

export function loadGameSettings(): GameSettings {
  try {
    const saved = globalThis.localStorage?.getItem('gladius.settings');
    const record: unknown = saved === null || saved === undefined ? {} : JSON.parse(saved);
    if (typeof record !== 'object' || record === null || Array.isArray(record)) {
      return { musicEnabled: true, sfxEnabled: true };
    }
    const music = Reflect.get(record, 'musicEnabled');
    const sfx = Reflect.get(record, 'sfxEnabled');
    return { musicEnabled: typeof music === 'boolean' ? music : true, sfxEnabled: typeof sfx === 'boolean' ? sfx : true };
  } catch (error) {
    console.warn('cannot load the saved audio settings', error);
    return { musicEnabled: true, sfxEnabled: true };
  }
}

export function saveGameSettings(settings: GameSettings): void {
  try {
    globalThis.localStorage?.setItem('gladius.settings', JSON.stringify(settings));
  } catch (error) {
    console.warn('cannot save the audio settings', error);
  }
}
