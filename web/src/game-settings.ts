export type GameSettings = {
  readonly musicEnabled: boolean;
  readonly sfxEnabled: boolean;
};

export function loadGameSettings(): GameSettings {
  return { musicEnabled: false, sfxEnabled: false };
}

export function saveGameSettings(_settings: GameSettings): void {}
