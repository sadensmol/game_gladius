import * as Phaser from 'phaser';

import { FIGHTER, FIGHTER_BACK_ARM_UP, FIGHTER_FRONT_ARM_UP, LOGO, TRAINER_WELCOME } from '../assets';
import { fetchVersion } from '../version';
import { CHARACTER_SETUP_SCENE_KEY } from './character-setup';

export const TITLE_SCENE_KEY = 'title';

const LOGO_TOP = 40;
const LOGO_SIZE = 340;
const TITLE_GAP = 60;
const TITLE_FONT_SIZE = 64;
const SUBTITLE_GAP = 120;
const SUBTITLE_FONT_SIZE = 24;
const FIGHTER_TOP = 525;
const FIGHTER_SIZE = 180;
const COLUMN_WIDTH = 400;
const COLUMN_HEIGHT = 720;
const MAX_SCALE = 2;
// below this width the fighter and the version can share a row, so the column leaves the bottom strip to the version
const NARROW_WINDOW_WIDTH = 800;
const VERSION_STRIP = 30;
const VERSION_MARGIN = 12;
const ARM_SWAP_MS = 200;
const SWITCH_PAUSE_MS = 300;

type TitleItems = {
  readonly logo: Phaser.GameObjects.Image;
  readonly title: Phaser.GameObjects.Text;
  readonly subtitle: Phaser.GameObjects.Text;
  readonly fighter: Phaser.GameObjects.Image;
  readonly version: Phaser.GameObjects.Text;
};

function layOut(items: TitleItems, width: number, height: number): void {
  const usableHeight = width < NARROW_WINDOW_WIDTH ? height - VERSION_STRIP : height;
  const scale = Math.min(width / COLUMN_WIDTH, usableHeight / COLUMN_HEIGHT, MAX_SCALE);
  const top = (usableHeight - COLUMN_HEIGHT * scale) / 2;
  const centerX = width / 2;
  const logoBottom = LOGO_TOP + LOGO_SIZE;
  items.logo.setPosition(centerX, top + scale * (LOGO_TOP + LOGO_SIZE / 2)).setDisplaySize(scale * LOGO_SIZE, scale * LOGO_SIZE);
  items.title.setPosition(centerX, top + scale * (logoBottom + TITLE_GAP)).setFontSize(`${scale * TITLE_FONT_SIZE}px`);
  items.subtitle.setPosition(centerX, top + scale * (logoBottom + SUBTITLE_GAP)).setFontSize(`${scale * SUBTITLE_FONT_SIZE}px`);
  items.fighter
    .setPosition(centerX, top + scale * (FIGHTER_TOP + FIGHTER_SIZE / 2))
    .setDisplaySize(scale * FIGHTER_SIZE, scale * FIGHTER_SIZE);
  items.version.setPosition(width - VERSION_MARGIN, height - VERSION_MARGIN);
}

export class TitleScene extends Phaser.Scene {
  constructor() {
    super(TITLE_SCENE_KEY);
  }

  preload(): void {
    this.load.image(LOGO.key, LOGO.url);
    // rasterised at its largest shown size, so it stays sharp when the column scales up to fit the window;
    // the poses share that size, so a pose change keeps the fighter's displayed size
    const fighterRaster = { width: MAX_SCALE * FIGHTER_SIZE, height: MAX_SCALE * FIGHTER_SIZE };
    this.load.svg(FIGHTER.key, FIGHTER.url, fighterRaster);
    this.load.svg(FIGHTER_FRONT_ARM_UP.key, FIGHTER_FRONT_ARM_UP.url, fighterRaster);
    this.load.svg(FIGHTER_BACK_ARM_UP.key, FIGHTER_BACK_ARM_UP.url, fighterRaster);
    this.load.audio(TRAINER_WELCOME.ru.key, TRAINER_WELCOME.ru.url);
  }

  create(): void {
    const items: TitleItems = {
      logo: this.add.image(0, 0, LOGO.key),
      title: this.add
        .text(0, 0, 'GLADIUS', { fontFamily: 'sans-serif', fontSize: `${TITLE_FONT_SIZE}px`, color: '#000000' })
        .setOrigin(0.5),
      subtitle: this.add
        .text(0, 0, 'BJJ training and teaching', { fontFamily: 'sans-serif', fontSize: `${SUBTITLE_FONT_SIZE}px`, color: '#333333' })
        .setOrigin(0.5),
      fighter: this.add.image(0, 0, FIGHTER.key),
      version: this.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '12px', color: '#5c6370' }).setOrigin(1, 1),
    };
    layOut(items, this.scale.width, this.scale.height);

    const onResize = (gameSize: Phaser.Structs.Size): void => layOut(items, gameSize.width, gameSize.height);
    this.scale.on('resize', onResize);
    let shutDown = false;
    this.events.once('shutdown', () => {
      shutDown = true;
      this.scale.off('resize', onResize);
    });

    items.fighter.setInteractive().once('pointerdown', () => this.greet(items.fighter));

    // shutdown destroys the version text, and the reply can come after the greeting opened the next screen
    void fetchVersion(fetch).then((version) => {
      if (!shutDown) {
        items.version.setText(version);
      }
    });
  }

  private greet(fighter: Phaser.GameObjects.Image): void {
    let frontArmUp = true;
    fighter.setTexture(FIGHTER_FRONT_ARM_UP.key);
    this.time.addEvent({
      delay: ARM_SWAP_MS,
      loop: true,
      callback: () => {
        frontArmUp = !frontArmUp;
        fighter.setTexture(frontArmUp ? FIGHTER_FRONT_ARM_UP.key : FIGHTER_BACK_ARM_UP.key);
      },
    });
    // timed by the known phrase length, so a muted, locked or failed sound still opens the next screen
    this.time.delayedCall(TRAINER_WELCOME.ru.durationMs + SWITCH_PAUSE_MS, () => this.scene.start(CHARACTER_SETUP_SCENE_KEY));
    // Phaser throws when the sound is missing from the cache, e.g. after a failed download or decode
    if (this.cache.audio.exists(TRAINER_WELCOME.ru.key)) {
      this.sound.play(TRAINER_WELCOME.ru.key);
    }
  }
}
