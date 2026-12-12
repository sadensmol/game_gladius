import type * as Phaser from 'phaser';

import { BJJ_SPEECH } from '../assets';
import { advanceBjjPractice, BJJ_CHOICES, BJJ_SEQUENCE, type BjjPractice, type BjjSequence, chooseBjjMove, startBjjPractice } from '../bjj-training';
import type { Character } from '../character';
import { characterAbilities } from '../character-abilities';
import { characterLook } from '../character-look';
import { GAME_AUDIO_KEY, type GameAudio } from '../game-audio';
import type { Language } from '../language';
import { fitTextWidth, TEXTS } from '../texts';
import { addBjjCoach, type BjjActorPlace, bjjActorPlace } from './bjj-movement';
import { clockStripHeight } from './clock-place';

type Command = { readonly hit: Phaser.GameObjects.Rectangle; readonly text: Phaser.GameObjects.Text };

export type BjjLesson = {
  readonly active: boolean;
  readonly shown: boolean;
  readonly state: BjjPractice;
  readonly begin: () => void;
  readonly passTime: (ms: number) => void;
  readonly layOut: () => void;
  readonly playerPlace: () => BjjActorPlace | undefined;
  readonly pause: () => void;
  readonly resume: () => void;
  readonly destroy: () => void;
};

export type BjjLessonParams = {
  readonly language: Language;
  readonly player: () => Character;
  readonly ready: () => boolean;
  readonly onStart: () => void;
  readonly sequence?: BjjSequence;
  readonly onComplete?: () => void;
  readonly beforeStart?: () => boolean;
};

export function startBjjLesson(scene: Phaser.Scene, { language, player, ready, onStart, sequence = BJJ_SEQUENCE, onComplete, beforeStart }: BjjLessonParams): BjjLesson {
  const texts = TEXTS[language].bjj;
  const audio: GameAudio | undefined = scene.registry.get(GAME_AUDIO_KEY);
  let state: BjjPractice = { phase: 'idle' };
  let voice: Phaser.Sound.BaseSound | undefined;
  let paused = false;
  let laidOut = '';
  const coach = addBjjCoach(scene, 0);
  const caption = scene.add.text(0, 0, '', { fontFamily: 'sans-serif', color: '#000000', backgroundColor: '#ffffff', align: 'center' }).setOrigin(0.5, 0).setDepth(2);
  const movementName = scene.add.text(0, 0, '', { fontFamily: 'sans-serif', color: '#000000', backgroundColor: '#ffffff' }).setOrigin(0.5).setDepth(2);
  const command = (words: string, use: () => void): Command => {
    const hit = scene.add.rectangle(0, 0, 1, 1, 0xffffff).setStrokeStyle(2, 0x172334).setDepth(3).setVisible(false);
    hit.on('pointerdown', use);
    const text = scene.add.text(0, 0, words, { fontFamily: 'sans-serif', color: '#000000', align: 'center' }).setOrigin(0.5).setDepth(4).setVisible(false);
    return { hit, text };
  };
  const stopSpeech = (): void => {
    voice?.destroy();
    voice = undefined;
  };
  const speak = (cue: 'watch' | 'turn' | 'retry' | 'success'): void => {
    stopSpeech();
    voice = audio?.playSpeech(BJJ_SPEECH[language][cue]);
  };
  const begin = (): void => {
    if (!ready() || paused || beforeStart?.() === false) {
      return;
    }
    onStart();
    state = startBjjPractice();
    speak('watch');
    layOut();
  };
  const start = command(texts.practice, begin);
  const replay = command(texts.replay, begin);
  const close = command(texts.close, () => {
    stopSpeech();
    state = { phase: 'idle' };
    layOut();
  });
  const choices = BJJ_CHOICES.map((move) => ({
    move,
    ...command(texts.moves[move], () => {
      if (!paused) {
        state = chooseBjjMove(state, move, sequence);
        layOut();
      }
    }),
    picture: addBjjCoach(scene, 3),
  }));
  const stage = (): { readonly scale: number; readonly size: number; readonly floorY: number } => {
    const { width, height } = scene.scale;
    const scale = Math.min(width / 800, height / 600, 1.6);
    return { scale, size: Math.min(width * 0.43, height * 0.48), floorY: height - 180 * scale };
  };
  const layOut = (): void => {
    const { width, height } = scene.scale;
    if (width <= 0 || height <= 0) {
      return;
    }
    const { scale, size, floorY } = stage();
    const active = state.phase !== 'idle' && state.phase !== 'complete';
    const shown = state.phase !== 'idle';
    const demonstration = state.phase === 'demonstrating' ? state : undefined;
    const move = demonstration === undefined ? 'frame' : (sequence[Math.floor(demonstration.elapsedMs / 1_800)] ?? 'frame');
    const progress = demonstration === undefined ? 0 : Math.min(1, (demonstration.elapsedMs % 1_800) / 1_500);
    coach.show(bjjActorPlace({ move, progress }, { middleX: width * 0.25, floorY, size }), active);
    const wanted = `${width} ${height} ${state.phase} ${'correctCount' in state ? state.correctCount : 0} ${'feedback' in state ? state.feedback : ''} ${move} ${ready()} ${paused}`;
    if (wanted === laidOut) {
      return;
    }
    laidOut = wanted;
    const top = Math.max(clockStripHeight(width, height) + 12 * scale, height * 0.15);
    for (const [button, x, y, buttonWidth, visible] of [
      [start, width / 2, height - 65 * scale, Math.min(300 * scale, width * 0.6), !active && ready()],
      [replay, width * 0.58, top + 20 * scale, width * 0.28, shown && (onComplete === undefined || state.phase !== 'complete')],
      [close, width * 0.87, top + 20 * scale, width * 0.2, shown],
    ] as const) {
      button.hit.setPosition(x, y).setDisplaySize(buttonWidth, 44 * scale).setVisible(visible);
      button.text.setPosition(x, y).setVisible(visible);
      fitTextWidth(button.text, 22 * scale, buttonWidth - 16 * scale);
      if (visible && (!paused || button === close)) button.hit.setInteractive();
      else button.hit.disableInteractive();
    }
    let instruction = texts.watch;
    let count = 0;
    if (state.phase === 'choosing') {
      instruction = state.feedback === 'retry' ? texts.retry : texts.turn;
      count = state.correctCount;
    } else if (state.phase === 'moving') {
      instruction = texts.turn;
      count = state.correctCount;
    } else if (state.phase === 'complete') {
      instruction = texts.success;
      count = 3;
    }
    caption.setText(`${instruction}\n${count} / 3`).setPosition(width / 2, top + 54 * scale).setVisible(shown);
    fitTextWidth(caption, 24 * scale, width - 24 * scale);
    movementName.setText(demonstration === undefined ? '' : `${Math.floor(demonstration.elapsedMs / 1_800) + 1}. ${texts.moves[move]}`)
      .setPosition(width * 0.25, floorY + 15 * scale).setVisible(demonstration !== undefined);
    fitTextWidth(movementName, 19 * scale, width * 0.46);
    const showChoices = state.phase === 'choosing' || state.phase === 'moving';
    const cardWidth = (width - 24 * scale) / 5;
    choices.forEach(({ hit, text, picture, move }, index) => {
      const x = 12 * scale + cardWidth * (index + 0.5);
      const y = height - 65 * scale;
      hit.setPosition(x, y).setDisplaySize(cardWidth - 8 * scale, 110 * scale).setVisible(showChoices);
      text.setPosition(x, y + 34 * scale).setVisible(showChoices);
      fitTextWidth(text, 18 * scale, cardWidth - 18 * scale);
      if (state.phase === 'choosing' && !paused) hit.setInteractive();
      else hit.disableInteractive();
      picture.show(bjjActorPlace({ move, progress: 0.58 }, { middleX: x, floorY: y + 13 * scale, size: 78 * scale }), showChoices);
    });
  };
  layOut();
  return {
    get active() { return state.phase !== 'idle' && state.phase !== 'complete'; },
    get shown() { return state.phase !== 'idle'; },
    get state() { return state; },
    begin,
    passTime: (ms) => {
      if (paused || scene.scale.width <= 0 || scene.scale.height <= 0) {
        return;
      }
      const previous = state;
      const character = player();
      state = advanceBjjPractice(state, ms * (state.phase === 'moving' ? characterAbilities(character.gender, character.age).speedShare : 1));
      if (state.phase === 'choosing' && previous.phase === 'demonstrating') speak('turn');
      if (state.phase === 'choosing' && state.feedback === 'retry' && previous.phase === 'moving') speak('retry');
      if (state.phase === 'complete' && previous.phase !== 'complete') {
        speak('success');
        onComplete?.();
      }
      layOut();
    },
    layOut,
    playerPlace: () => {
      if (state.phase === 'idle' || state.phase === 'complete') {
        return undefined;
      }
      const { size, floorY } = stage();
      const character = player();
      return bjjActorPlace({ move: state.phase === 'moving' ? state.move : 'frame', progress: state.phase === 'moving' ? state.elapsedMs / 1_500 : 0 },
        { middleX: scene.scale.width * 0.75, floorY, size: size * characterLook(character.gender, character).heightShare });
    },
    pause: () => {
      paused = true;
      if (voice?.isPlaying === true && !voice.pendingRemove) voice.pause();
    },
    resume: () => {
      paused = false;
      if (voice?.isPaused === true && !voice.pendingRemove) voice.resume();
      layOut();
    },
    destroy: () => {
      stopSpeech();
      coach.destroy();
      caption.destroy();
      movementName.destroy();
      for (const { hit, text } of [start, replay, close, ...choices]) { hit.destroy(); text.destroy(); }
      for (const { picture } of choices) picture.destroy();
    },
  };
}
