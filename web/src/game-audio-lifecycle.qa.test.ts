import EventEmitter from 'eventemitter3';
import type * as Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KNOCK } from './assets';
import { BACKGROUND_MUSIC, GAME_AUDIO_KEY, GameAudio, LOCATION_SOUNDS } from './game-audio';

type SoundConfig = { readonly loop?: boolean; readonly volume?: number };
type BufferSource = {
  onended: ((event: { target: BufferSource }) => void) | null;
  connect: () => void; stop: () => void; disconnect: () => void;
};
type Voice = EventEmitter & {
  key: string; isPlaying: boolean; pendingRemove: boolean; currentConfig: SoundConfig | null;
  source: BufferSource | null; hasEnded: boolean;
  play(config?: SoundConfig): boolean; destroy(): void; update(time: number, delta: number): void;
  stopAndRemoveBufferSource(): void; stopAndRemoveLoopBufferSource(): void;
};
type Manager = EventEmitter & {
  sounds: Voice[] | null; locked: boolean; unlocked: boolean;
  add(key: string, config?: SoundConfig): Voice;
  remove(voice: Voice): boolean; update(time: number, delta: number): void;
  destroy(): void; unlock(): void;
};
const { default: BaseManager } = await vi.importActual<{ default: new (game: object) => Manager }>('../node_modules/phaser/src/sound/BaseSoundManager.js');
const { default: BaseVoice } = await vi.importActual<{ default: new (manager: Manager, key: string, config?: SoundConfig) => Voice }>('../node_modules/phaser/src/sound/BaseSound.js');
const { default: WebManager } = await vi.importActual<{ default: { prototype: Pick<Manager, 'unlock'> } }>('../node_modules/phaser/src/sound/webaudio/WebAudioSoundManager.js');
const { default: WebVoice } = await vi.importActual<{ default: {
  prototype: Pick<Voice, 'update' | 'stopAndRemoveBufferSource' | 'stopAndRemoveLoopBufferSource'> & { createBufferSource(this: Voice): BufferSource };
} }>('../node_modules/phaser/src/sound/webaudio/WebAudioSound.js');
const BOTH = { musicEnabled: true, sfxEnabled: true };

const boot = vi.hoisted(() => ({ postBoot: undefined as ((game: unknown) => void) | undefined }));
vi.mock('phaser', () => ({
  AUTO: 'auto', Scale: { RESIZE: 'resize', Events: { RESIZE: 'resize' } }, Scene: class {},
  Game: class {
    constructor(config: { callbacks?: { postBoot?: (game: unknown) => void } }) { boot.postBoot = config.callbacks?.postBoot; }
  },
}));

class GesturePage extends EventTarget {
  readonly body = new EventTarget();
  readonly documentElement = { lang: '' };
  title = '';
  gesture(): void {
    this.dispatchEvent(new Event('touchend'));
    this.body.dispatchEvent(new Event('touchend'));
  }
}

function audioGame(browserContext = false) {
  const events = new EventEmitter();
  const available = new Set([...Object.values(LOCATION_SOUNDS), BACKGROUND_MUSIC, KNOCK].map(({ key }) => key));
  const game = {
    events, cache: { json: new Map(), audio: { exists: (key: string) => available.has(key) } },
    registry: new Map<string, unknown>(), scene: { add: vi.fn() },
    sound: undefined as unknown as Manager,
  };
  const sound = new BaseManager(game);
  game.sound = sound;
  const voices: Voice[] = [];
  const context = Object.assign(new EventTarget(), {
    state: 'suspended', allowed: false,
    onstatechange: null as ((event: Event) => void) | null,
    resume: vi.fn(async () => {
      if (context.state === 'running') return;
      if (!context.allowed) throw new DOMException('Gesture refused', 'NotAllowedError');
      context.state = 'running';
      const event = new Event('statechange');
      context.dispatchEvent(event);
      context.onstatechange?.(event);
    }),
    createBufferSource: (): BufferSource => ({ onended: null, connect: () => undefined, stop: () => undefined, disconnect: () => undefined }),
  });
  if (browserContext) Object.assign(sound, { context, locked: true, unlock: WebManager.prototype.unlock });
  sound.add = (key, config) => {
    expect(available.has(key), 'only decoded sounds can be added').toBe(true);
    const voice = new BaseVoice(sound, key, config);
    Object.assign(voice, {
      audioBuffer: { duration: 1 }, muteNode: {},
      update: WebVoice.prototype.update,
      stopAndRemoveBufferSource: WebVoice.prototype.stopAndRemoveBufferSource,
      stopAndRemoveLoopBufferSource: WebVoice.prototype.stopAndRemoveLoopBufferSource,
    });
    if (browserContext) voice.source = WebVoice.prototype.createBufferSource.call(voice);
    voices.push(voice);
    sound.sounds?.push(voice);
    return voice;
  };
  return {
    game, sound, context, voices,
    api: game as unknown as Pick<Phaser.Game, 'sound' | 'cache'>,
    step: () => events.emit('prestep', 16, 16),
    playing: () => voices.filter(({ isPlaying }) => isPlaying),
  };
}

let page: GesturePage;
beforeEach(() => {
  page = new GesturePage();
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('TECH-138 audio lifecycle regressions', () => {
  it('recovers current enabled loops after Phaser unlock refuses the first gesture without replaying old effects', async () => {
    const rig = audioGame(true);
    const removed = vi.spyOn(page.body, 'removeEventListener');
    rig.sound.unlock();
    const audio = new GameAudio(rig.api);
    audio.applySettings(BOTH);
    audio.enterRoom('bedroom');
    audio.playEffect(KNOCK);
    page.gesture();
    await vi.waitFor(() => {
      expect(removed).toHaveBeenCalledTimes(5);
      expect(rig.context.state).toBe('suspended');
    });
    audio.enterRoom('hall');
    rig.context.allowed = true;
    page.gesture();
    await vi.waitFor(() => {
      rig.step();
      expect({ context: rig.context.state, locked: rig.sound.locked, playing: rig.playing().map(({ key }) => key).sort() }).toEqual({
        context: 'running', locked: false, playing: [BACKGROUND_MUSIC.key, LOCATION_SOUNDS.hall.key].sort(),
      });
    }, { timeout: 300, interval: 10 });
    page.gesture();
    rig.step();
    expect(rig.playing().filter(({ key }) => key === KNOCK.key || key === LOCATION_SOUNDS.bedroom.key)).toEqual([]);
    expect(rig.voices.filter(({ key }) => key === BACKGROUND_MUSIC.key)).toHaveLength(1);
    expect(rig.voices.filter(({ key }) => key === LOCATION_SOUNDS.hall.key)).toHaveLength(1);
  });

  it('continues game teardown when Phaser destroys its sound manager before the postBoot audio listener', async () => {
    const rig = audioGame();
    await import('./main');
    expect(boot.postBoot).toBeTypeOf('function');
    boot.postBoot?.(rig.game);
    const audio = rig.game.registry.get(GAME_AUDIO_KEY);
    expect(audio).toBeInstanceOf(GameAudio);
    if (!(audio instanceof GameAudio)) return;
    audio.applySettings(BOTH);
    audio.enterRoom('bedroom');
    expect(rig.playing()).toHaveLength(2);
    audio.leaveRoom();
    expect(rig.playing().map(({ key }) => key)).toEqual([BACKGROUND_MUSIC.key]);
    const remainingGameCleanup = vi.fn();
    expect(() => {
      rig.game.events.emit('destroy');
      remainingGameCleanup();
    }).not.toThrow();
    expect(remainingGameCleanup).toHaveBeenCalledOnce();
    expect(rig.sound.sounds).toBeNull();
    expect(rig.voices.every(({ pendingRemove }) => pendingRemove)).toBe(true);
  });

  it('removes a naturally completed one-shot exactly once and keeps both loops until their own lifecycle ends', () => {
    const rig = audioGame(true);
    rig.context.state = 'running';
    rig.sound.locked = false;
    const audio = new GameAudio(rig.api);
    const remove = vi.spyOn(rig.sound, 'remove');
    audio.applySettings(BOTH);
    audio.enterRoom('bedroom');
    const loops = [...rig.playing()];
    expect(loops).toHaveLength(2);
    expect(loops.map(({ key }) => key).sort()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.bedroom.key].sort());
    expect(loops.every(({ currentConfig }) => currentConfig?.loop === true)).toBe(true);
    audio.playEffect(KNOCK);
    const effect = rig.voices.find(({ key }) => key === KNOCK.key) ?? expect.fail('missing effect');
    const destroy = vi.spyOn(effect, 'destroy');
    const source = effect.source ?? expect.fail('missing buffer source');
    expect(effect.isPlaying).toBe(true);
    source.onended?.({ target: source });
    rig.step();
    expect(destroy).toHaveBeenCalledOnce();
    expect(effect.pendingRemove).toBe(true);
    expect(rig.sound.sounds).not.toContain(effect);
    expect(rig.playing()).toEqual(loops);
    source.onended?.({ target: source });
    rig.step();
    audio.applySettings({ musicEnabled: true, sfxEnabled: false });
    audio.enterRoom('hall');
    audio.applySettings(BOTH);
    audio.leaveRoom();
    audio.destroy();
    expect(remove.mock.calls.filter(([voice]) => voice === effect)).toHaveLength(1);
    expect(destroy).toHaveBeenCalledOnce();
    expect(rig.voices.filter(({ key }) => key === KNOCK.key)).toEqual([effect]);
    expect(rig.playing()).toEqual([]);
  });
});
