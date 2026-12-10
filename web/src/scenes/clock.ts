import * as Phaser from 'phaser';

import { type ClockTime, GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { type Language, loadLanguage, onLanguageChange } from '../language';
import { fitTextWidth, TEXTS } from '../texts';
import { CLOCK_PADDING, clockPlace } from './clock-place';
import { CLOCK_SCENE_KEY, TRAINING_SCENE_KEY } from './scene-keys';

const TEXT_STYLE = { fontFamily: 'sans-serif', color: '#000000', backgroundColor: 'rgba(255, 255, 255, 0.8)', padding: CLOCK_PADDING };

function timeText({ hour, minute }: ClockTime): string {
  return `${hour}:${String(minute).padStart(2, '0')}`;
}

export function clockText(clock: GameClock, language: Language): string {
  const { weekdays, training } = TEXTS[language];
  const now = `${weekdays[clock.weekday()]}, ${timeText(clock.time())}`;
  const trainingTime = clock.trainingTime();
  return trainingTime === undefined ? now : `${now} · ${training} ${timeText(trainingTime)}`;
}

// lies over every screen of the game
export class ClockScene extends Phaser.Scene {
  private onFrame: (delta: number) => void = () => undefined;

  constructor() {
    super(CLOCK_SCENE_KEY);
  }

  create(): void {
    const clock = new GameClock();
    this.registry.set(GAME_CLOCK_KEY, clock);
    let language = loadLanguage();
    const text = this.add.text(0, 0, '', TEXT_STYLE).setOrigin(0.5, 0);
    const layOut = (width: number, height: number): void => {
      const { x, y, fontSize, maxWidth } = clockPlace(width, height);
      text.setPosition(x, y);
      fitTextWidth(text, fontSize, maxWidth);
    };
    const showTime = (): void => {
      const words = clockText(clock, language);
      if (words !== text.text) {
        text.setText(words);
        layOut(this.scale.width, this.scale.height);
      }
    };
    showTime();

    onLanguageChange((chosen) => {
      language = chosen;
      showTime();
    });
    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => layOut(gameSize.width, gameSize.height));
    this.onFrame = (deltaMs) => {
      if (this.scene.isActive(TRAINING_SCENE_KEY)) {
        clock.run(deltaMs);
      }
      showTime();
    };
  }

  override update(_time: number, delta: number): void {
    this.onFrame(delta);
  }
}
