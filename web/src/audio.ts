export type AudioSessionPage = { audioSession?: { type: string } };

export type WakeableAudio = { readonly state: string; resume(): Promise<void> };

export type WakeEvents = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

export function allowSoundInSilentMode(_page: AudioSessionPage): void {}

export function wakeAudio(_context: WakeableAudio, _page: WakeEvents): void {}
