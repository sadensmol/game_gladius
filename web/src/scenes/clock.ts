import * as Phaser from 'phaser';

import { GAME_CLOCK_KEY, GameClock, timeText } from '../game-clock';
import { type Language, loadLanguage, onLanguageChange } from '../language';
import { fitTextWidth, TEXTS } from '../texts';
import { CLOCK_PADDING, clockPlace } from './clock-place';
import { addNoticePlate } from './notice-plate';
import { CLOCK_SCENE_KEY, TRAINING_SCENE_KEY } from './scene-keys';

const TEXT_STYLE = { fontFamily: 'sans-serif', color: '#000000', backgroundColor: 'rgba(255, 255, 255, 0.8)', padding: CLOCK_PADDING };

export function clockText(clock: GameClock, language: Language): string {
  const { weekdays, training } = TEXTS[language];
  const now = `${weekdays[clock.weekday()]}, ${timeText(clock.time())}`;
  const trainingTime = clock.trainingTime();
  return trainingTime === undefined ? now : `${now} · ${training} ${timeText(trainingTime)}`;
}

// lies over every screen of the game, with the notices
export class ClockScene extends Phaser.Scene {
  private onFrame: (delta: number) => void = () => undefined;

  constructor() {
    super(CLOCK_SCENE_KEY);
  }

  create(): void {
    const clock: GameClock = this.registry.get(GAME_CLOCK_KEY) ?? new GameClock();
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
    const notices = addNoticePlate(this, (notice) => TEXTS[language].notices[notice]);

    onLanguageChange((chosen) => {
      language = chosen;
      showTime();
    });
    this.scale.on('resize', ({ width, height }: Phaser.Structs.Size) => {
      layOut(width, height);
      notices.layOut(width, height);
    });
    this.onFrame = (deltaMs) => {
      if (this.scene.isActive(TRAINING_SCENE_KEY)) {
        clock.run(deltaMs);
      }
      showTime();
      notices.passTime(deltaMs);
    };
  }

  override update(_time: number, delta: number): void {
    this.onFrame(delta);
  }
}
