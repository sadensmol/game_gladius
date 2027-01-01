import type * as Phaser from 'phaser';

import { BJJ_MOVE_PICTURES, BJJ_SPEECH } from '../assets';
import { advanceBjjPractice, BJJ_CHOICES, BJJ_SEQUENCE, type BjjMove, type BjjPractice, type BjjSequence, chooseBjjMove, startBjjPractice } from '../bjj-training';
import type { Character } from '../character';
import { characterAbilities } from '../character-abilities';
import { characterLook } from '../character-look';
import { GAME_AUDIO_KEY, type GameAudio } from '../game-audio';
import type { Language } from '../language';
import { fitTextWidth, TEXTS } from '../texts';
import { addBjjCoach, type BjjActorPlace, bjjActorPlace } from './bjj-movement';
import { BUTTON_INSET, BUTTON_RADIUS } from './button-place';
import { clockStripHeight } from './clock-place';
import { type Box, roomScale } from './room-geometry';

type Command = { readonly hit: Phaser.GameObjects.Rectangle; readonly text: Phaser.GameObjects.Text };

export function bjjStage(width: number, height: number, showChoices = false): {
  readonly top: number;
  readonly floorY: number;
  readonly size: number;
  readonly columns: number;
  readonly cardHeight: number;
  readonly trayTop: number;
  readonly commandY: number;
  readonly spectators: readonly { readonly x: number; readonly y: number }[];
} {
  const top = Math.max(clockStripHeight(width, height) + 8, 60);
  const columns = width < 560 && height - top >= 2 * (108 + 6) + 8 + 28 + 108 + 24 + 16 ? 3 : 5;
  const cardHeight = columns === 3 ? 108 : Math.min(116, Math.max(72, height * 0.2));
  const trayTop = height - (showChoices ? (columns === 3 ? 2 : 1) * (cardHeight + 6) + 8 : 12);
  const floorY = trayTop - (cardHeight < 108 ? 16 : 28);
  const size = Math.max(0, Math.min(width * 0.4, (floorY - top - 108) / 0.9));
  return {
    top, floorY, size, columns, cardHeight, trayTop,
    commandY: height - Math.max(110, 140 * Math.min(width / 800, height / 600)) - 52,
    spectators: [
      { x: width * 0.80, y: floorY - size * 0.40 },
      { x: width * 0.93, y: floorY - size * 0.40 },
      { x: width * 0.80, y: floorY },
      { x: width * 0.93, y: floorY },
    ],
  };
}

export type BjjLesson = {
  readonly active: boolean;
  readonly shown: boolean;
  readonly practiceBounds?: Box;
  readonly summaryTop?: number;
  readonly itemActionPlace?: { readonly x: number; readonly y: number };
  readonly state: BjjPractice;
  readonly begin: () => void;
  readonly passTime: (ms: number) => void;
  readonly sync?: (next: BjjPractice) => void;
  readonly layOut: () => void;
  readonly playerPlace: () => BjjActorPlace | undefined;
  readonly pause: () => void;
  readonly resume: () => void;
  readonly destroy: () => void;
};

export type BjjLessonParams = {
  readonly canParticipate?: () => boolean;
  readonly itemAction?: boolean;
  readonly language: Language;
  readonly player: () => Character;
  readonly ready: () => boolean;
  readonly onStart: () => void;
  readonly sequence?: BjjSequence;
  readonly onComplete?: () => void;
  readonly beforeStart?: () => boolean;
  readonly lessonLabel?: () => string;
  readonly startPlace?: () => Box;
  readonly managed?: {
    readonly begin: () => void;
    readonly replay: () => void;
    readonly close: () => void;
    readonly choose: (move: BjjMove) => void;
  };
};

export function startBjjLesson(scene: Phaser.Scene, { language, player, ready, onStart, sequence = BJJ_SEQUENCE, onComplete, beforeStart, lessonLabel, startPlace, canParticipate, itemAction = false, managed }: BjjLessonParams): BjjLesson {
  const texts = TEXTS[language].bjj;
  const audio: GameAudio | undefined = scene.registry.get(GAME_AUDIO_KEY);
  let state: BjjPractice = { phase: 'idle' };
  let voice: Phaser.Sound.BaseSound | undefined;
  let paused = false;
  let voiceSuspended = false;
  let laidOut = '';
  const coach = addBjjCoach(scene, 0);
  const mats = scene.add.graphics().setDepth(-2);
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
    if (!ready() || paused || canParticipate?.() === false || beforeStart?.() === false) {
      return;
    }
    if (managed !== undefined) {
      onStart();
      managed.begin();
      return;
    }
    onStart();
    state = startBjjPractice();
    speak('watch');
    layOut();
  };
  const start = command(texts.practice, begin);
  const replay = command(texts.replay, () => {
    if (managed !== undefined) {
      if (!paused && canParticipate?.() !== false) managed.replay();
      return;
    }
    begin();
  });
  const close = command(texts.close, () => {
    if (managed !== undefined) {
      managed.close();
      return;
    }
    canParticipate?.();
    stopSpeech();
    state = { phase: 'idle' };
    layOut();
  });
  const choices = BJJ_CHOICES.map((move) => ({
    move,
    ...command(texts.moves[move], () => {
      if (!paused && canParticipate?.() !== false && scene.scale.width > 0 && scene.scale.height > 0) {
        if (managed !== undefined) { managed.choose(move); return; }
        state = chooseBjjMove(state, move, sequence);
        layOut();
      }
    }),
    picture: scene.add.image(0, 0, BJJ_MOVE_PICTURES[move].key).setDepth(4).setVisible(false),
  }));
  const layOut = (): void => {
    const { width, height } = scene.scale;
    const available = !paused && canParticipate?.() !== false && width > 0 && height > 0;
    if (voiceSuspended !== !available) {
      voiceSuspended = !available;
      if (voice !== undefined) {
        if (voiceSuspended) audio?.pauseSpeech(voice);
        else audio?.resumeSpeech(voice);
      }
    }
    if (width <= 0 || height <= 0) {
      return;
    }
    const showChoices = state.phase === 'choosing' || state.phase === 'moving';
    const { top, size: stageSize, floorY, columns, cardHeight, trayTop, commandY } = bjjStage(width, height, showChoices);
    const context = lessonLabel?.() ?? '';
    const startAt = startPlace?.();
    const headerExtra = (context !== '' && columns === 3 ? 24 : 0) + (itemAction ? 36 : 0);
    const size = Math.max(0, Math.min(stageSize, (floorY - top - 108 - headerExtra) / 0.9));
    const active = state.phase !== 'idle' && state.phase !== 'complete';
    const shown = state.phase !== 'idle' && (onComplete === undefined || state.phase !== 'complete');
    const demonstration = state.phase === 'demonstrating' ? state : undefined;
    const move = demonstration === undefined ? 'frame' : (sequence[Math.floor(demonstration.elapsedMs / 1_800)] ?? 'frame');
    const progress = demonstration === undefined ? 0 : Math.min(1, (demonstration.elapsedMs % 1_800) / 1_500);
    coach.show(bjjActorPlace({ move, progress }, { middleX: width * 0.28, floorY, size }), active);
    const wanted = `${width} ${height} ${state.phase} ${'correctCount' in state ? state.correctCount : 0} ${'feedback' in state ? state.feedback : ''} ${move} ${ready()} ${available} ${context} ${startAt?.x} ${startAt?.y} ${startAt?.width}`;
    if (wanted === laidOut) {
      return;
    }
    laidOut = wanted;
    mats.clear().setVisible(active);
    if (active) {
      mats.fillStyle(0x9dc7e2).fillRoundedRect(8, top + 104 + headerExtra, width * 0.47, Math.max(0, floorY - top - 94 - headerExtra), 8);
      mats.fillStyle(0xf5d779).fillRoundedRect(width * 0.50, top + 104 + headerExtra, width * 0.48 - 8, Math.max(0, floorY - top - 94 - headerExtra), 8);
    }
    const settingsRadius = Math.max(22, BUTTON_RADIUS * roomScale(width, height));
    const side = Math.max(BUTTON_INSET * roomScale(width, height), settingsRadius + 8) + settingsRadius + 8;
    const commandWidth = width - 2 * side - 8;
    for (const [button, x, y, buttonWidth, visible] of [
      [start, startAt === undefined ? width / 2 : startAt.x + startAt.width / 2, startAt === undefined ? commandY : startAt.y + startAt.height / 2,
        startAt?.width ?? Math.min(300, width * 0.5), !active && ready() && onComplete === undefined],
      [replay, side + commandWidth * (itemAction ? 1 / 6 : 0.3), top + 22, commandWidth * (itemAction ? 1 / 3 : 0.6) - (itemAction ? 8 : 0), shown && (onComplete === undefined || state.phase !== 'complete')],
      [close, width - side - commandWidth * (itemAction ? 1 / 6 : 0.2), top + 22, commandWidth * (itemAction ? 1 / 3 : 0.4) - (itemAction ? 8 : 0), shown],
    ] as const) {
      button.hit.setPosition(x, y).setSize(buttonWidth, 44).setDisplaySize(buttonWidth, 44).setVisible(visible);
      button.text.setPosition(x, y).setWordWrapWidth(buttonWidth - 12, true).setVisible(visible);
      fitTextWidth(button.text, 16, buttonWidth - 12);
      if (visible && (available || button === close)) button.hit.setInteractive();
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
    caption.setText(`${instruction}\n${count} / 3${context === '' ? '' : ` · ${context}`}`).setPosition(width / 2, top + 50).setWordWrapWidth(width - 24, true).setFontSize(14).setVisible(shown);
    movementName.setText(demonstration === undefined ? '' : `${Math.floor(demonstration.elapsedMs / 1_800) + 1}. ${texts.moves[move]}`)
      .setPosition(width * 0.28, floorY + 14).setVisible(demonstration !== undefined);
    fitTextWidth(movementName, 16, width * 0.46);
    const cardWidth = (width - 16) / columns;
    choices.forEach(({ hit, text, picture }, index) => {
      const x = 8 + cardWidth * ((index % columns) + 0.5);
      const y = trayTop + Math.floor(index / columns) * (cardHeight + 6) + cardHeight / 2;
      hit.setPosition(x, y).setSize(cardWidth - 6, cardHeight).setDisplaySize(cardWidth - 6, cardHeight).setVisible(showChoices);
      text.setPosition(x, y + (cardHeight < 108 ? cardHeight / 2 - 20 : 24)).setWordWrapWidth(cardWidth - 18, true).setFontSize(14).setVisible(showChoices);
      if (state.phase === 'choosing' && available) hit.setInteractive();
      else hit.disableInteractive();
      const pictureWidth = Math.min(cardWidth - 12, 132, cardHeight < 108 ? (cardHeight - 40) * 240 / 140 : 132);
      picture.setPosition(x, cardHeight < 108 ? y - cardHeight / 2 + 4 + pictureWidth * 140 / 240 / 2 : y - 20)
        .setDisplaySize(pictureWidth, pictureWidth * 140 / 240).setVisible(showChoices);
    });
  };
  layOut();
  return {
    get active() { return state.phase !== 'idle' && state.phase !== 'complete'; },
    get shown() { return state.phase !== 'idle' && (onComplete === undefined || state.phase !== 'complete'); },
    get practiceBounds() {
      const { hit } = start;
      if (!hit.visible) return undefined;
      return {
        x: hit.x - hit.displayWidth * hit.originX, y: hit.y - hit.displayHeight * hit.originY,
        width: hit.displayWidth, height: hit.displayHeight,
      };
    },
    get state() { return state; },
    begin,
    passTime: (ms) => {
      if (paused || canParticipate?.() === false || scene.scale.width <= 0 || scene.scale.height <= 0) {
        layOut();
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
    sync: (next) => {
      const previous = state;
      state = next;
      if (state.phase === 'demonstrating' && (previous.phase === 'idle' || previous.phase === 'complete')) speak('watch');
      if (state.phase === 'choosing' && previous.phase === 'demonstrating') speak('turn');
      if (state.phase === 'choosing' && state.feedback === 'retry' && previous.phase === 'moving') speak('retry');
      if (state.phase === 'complete' && previous.phase !== 'complete') speak('success');
      if (state.phase === 'idle' && previous.phase !== 'idle') stopSpeech();
      layOut();
    },
    layOut,
    playerPlace: () => {
      if (state.phase === 'idle' || state.phase === 'complete' || canParticipate?.() === false) {
        return undefined;
      }
      const { size: stageSize, floorY, top, columns } = bjjStage(scene.scale.width, scene.scale.height, state.phase === 'choosing' || state.phase === 'moving');
      const headerExtra = ((lessonLabel?.() ?? '') !== '' && columns === 3 ? 24 : 0) + (itemAction ? 36 : 0);
      const size = Math.max(0, Math.min(stageSize, (floorY - top - 108 - headerExtra) / 0.9));
      const character = player();
      return bjjActorPlace({ move: state.phase === 'moving' ? state.move : 'frame', progress: state.phase === 'moving' ? state.elapsedMs / 1_500 : 0 },
        { middleX: scene.scale.width * 0.62, floorY, size: size * 0.85 * characterLook(character.gender, character).heightShare });
    },
    pause: () => {
      paused = true;
      voiceSuspended = true;
      if (voice !== undefined) audio?.pauseSpeech(voice);
    },
    resume: () => {
      paused = false;
      layOut();
    },
    destroy: () => {
      stopSpeech();
      coach.destroy();
      mats.destroy();
      caption.destroy();
      movementName.destroy();
      for (const { hit, text } of [start, replay, close, ...choices]) { hit.destroy(); text.destroy(); }
      for (const { picture } of choices) picture.destroy();
    },
  };
}
