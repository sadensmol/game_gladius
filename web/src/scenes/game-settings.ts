import * as Phaser from 'phaser';

import { GAME_AUDIO_KEY, type GameAudio } from '../game-audio';
import { type GameSettings, loadGameSettings, saveGameSettings } from '../game-settings';
import { loadLanguage } from '../language';
import { MEETING_KEY, type GameSession } from '../meet/meeting';
import { hideNotice } from '../notices';
import { fitTextWidth, TEXTS } from '../texts';
import { clockStripHeight } from './clock-place';
import { GAME_SETTINGS_SCENE_KEY, TRAINING_SCENE_KEY } from './scene-keys';
import { addRoster, type RosterView } from './online-roster';

export class GameSettingsScene extends Phaser.Scene {
  private settings: GameSettings | undefined;

  constructor() {
    super(GAME_SETTINGS_SCENE_KEY);
  }

  create(): void {
    let settings = this.settings ?? loadGameSettings();
    const audio: GameAudio | undefined = this.registry.get(GAME_AUDIO_KEY);
    const session: GameSession | undefined = this.registry.get(MEETING_KEY);
    const texts = TEXTS[loadLanguage()];
    const column = this.add.container(0, 0);
    let roster: RosterView | undefined;
    const switchHits: Phaser.GameObjects.Rectangle[] = [];
    const style = { fontFamily: 'sans-serif', color: '#000000', fontSize: '28px' };
    const title = this.add.text(0, 0, texts.gameSettings, { ...style, fontSize: '32px' }).setOrigin(0.5);
    fitTextWidth(title, 32, 500);
    column.add(title);
    for (const [index, field] of (['musicEnabled', 'sfxEnabled'] as const).entries()) {
      const y = 90 + index * 90;
      const label = this.add.text(-230, y, field === 'musicEnabled' ? texts.music : texts.soundEffects, style).setOrigin(0, 0.5);
      fitTextWidth(label, 28, 300);
      const hit = this.add.rectangle(170, y, 140, 64, 0xffffff).setStrokeStyle(3, 0x000000).setInteractive();
      switchHits.push(hit);
      const value = this.add.text(170, y, settings[field] ? texts.on : texts.off, style).setOrigin(0.5);
      fitTextWidth(value, 28, 120);
      hit.on('pointerdown', () => {
        settings = { ...settings, [field]: !settings[field] };
        this.settings = settings;
        audio?.applySettings(settings);
        saveGameSettings(settings);
        value.setText(settings[field] ? texts.on : texts.off);
        fitTextWidth(value, 28, 120);
      });
      column.add([label, hit, value]);
    }
    const back = this.add.rectangle(0, 360, 240, 64, 0xffffff).setStrokeStyle(3, 0x000000).setInteractive();
    const backWords = this.add.text(0, 360, texts.back, style).setOrigin(0.5);
    fitTextWidth(backWords, 28, 220);
    column.add([back, backWords]);
    back.on('pointerdown', () => {
      this.scene.wake(TRAINING_SCENE_KEY);
      this.scene.stop();
    });
    const online = this.add.rectangle(0, 270, 480, 64, 0xffffff).setStrokeStyle(3, 0x000000).setInteractive();
    const onlineWords = this.add.text(0, 270, texts.online.title, style).setOrigin(0.5);
    fitTextWidth(onlineWords, 28, 460);
    column.add([online, onlineWords]);
    online.on('pointerdown', () => {
      if (roster !== undefined) return;
      column.setVisible(false);
      roster = addRoster(this, { session, close: () => {
        roster?.destroy();
        roster = undefined;
        column.setVisible(true);
      }, texts: texts.online });
    });
    const layOut = (width: number, height: number): void => {
      const strip = clockStripHeight(width, height);
      const scale = Math.max(0, Math.min(width / 560, (height - strip) / 470, 1.5));
      column.setPosition(width / 2, strip + (height - strip - 410 * scale) / 2 + 20 * scale).setScale(scale);
      if (scale > 0) {
        for (const hit of switchHits) hit.setDisplaySize(140, Math.max(64, 44 / scale));
        back.setDisplaySize(240, Math.max(64, 44 / scale));
        online.setDisplaySize(480, Math.max(64, 44 / scale));
      }
      roster?.resize();
    };
    layOut(this.scale.width, this.scale.height);
    const onResize = ({ width, height }: Phaser.Structs.Size): void => layOut(width, height);
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => {
      this.scale.off('resize', onResize);
      roster?.destroy();
      hideNotice();
    });
  }
}
