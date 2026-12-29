import * as Phaser from 'phaser';

import { FIGHTER, FIGHTER_BACK_ARM_UP, FIGHTER_FRONT_ARM_UP, LOGO, TRAINER_WELCOME } from '../assets';
import { wakeAudio } from '../audio';
import { loadGameSettings } from '../game-settings';
import { type Language, LANGUAGES, loadLanguage, saveLanguage } from '../language';
import { fitTextWidth, showPageLanguage, TEXTS } from '../texts';
import { fetchVersion } from '../version';
import { clockStripHeight } from './clock-place';
import type { Box } from './room-geometry';
import { CHARACTER_SETUP_SCENE_KEY } from './scene-keys';
import { type Orientation, windowOrientation } from './window-orientation';

export const TITLE_SCENE_KEY = 'title';

// the row of language buttons sits on top of the column and moves every other item down
const LANGUAGE_ROW = 56;
const LANGUAGE_BUTTON_Y = 30;
const LANGUAGE_BUTTON_WIDTH = 92;
const LANGUAGE_BUTTON_HEIGHT = 40;
const LANGUAGE_BUTTON_PITCH = 100;
const FIRST_LANGUAGE_BUTTON_X = 50;
const LANGUAGE_FONT_SIZE = 18;
const LANGUAGE_TEXT_WIDTH = 84;
const LANGUAGE_BORDER_WIDTH = 2;
const LANGUAGE_FRAME_WIDTH = 6;
const LOGO_TOP = LANGUAGE_ROW + 40;
const LOGO_SIZE = 340;
const TITLE_GAP = 60;
const TITLE_FONT_SIZE = 64;
const SUBTITLE_GAP = 120;
const SUBTITLE_FONT_SIZE = 24;
const SUBTITLE_WIDTH = 380;
const FIGHTER_TOP = LANGUAGE_ROW + 525;
const FIGHTER_SIZE = 180;
const COLUMN_WIDTH = 400;
const COLUMN_HEIGHT = 720 + LANGUAGE_ROW;
const MAX_SCALE = 2;
// below this width the fighter and the version can share a row, so the column leaves the bottom strip to the version
const NARROW_WINDOW_WIDTH = 800;
const VERSION_STRIP = 30;
const VERSION_MARGIN = 12;
const ARM_SWAP_MS = 200;
const SWITCH_PAUSE_MS = 300;
const BLACK_COLOR = 0x000000;
const WHITE_COLOR = 0xffffff;
const TEXT_LINE_HEIGHT = 1.2;

type LanguageButton = {
  readonly language: Language;
  readonly box: Phaser.GameObjects.Rectangle;
  readonly frame: Phaser.GameObjects.Rectangle;
  readonly label: Phaser.GameObjects.Text;
};

type TitleItems = {
  readonly languageButtons: readonly LanguageButton[];
  readonly logo: Phaser.GameObjects.Image;
  readonly title: Phaser.GameObjects.Text;
  readonly subtitle: Phaser.GameObjects.Text;
  readonly fighter: Phaser.GameObjects.Image;
  readonly version: Phaser.GameObjects.Text;
};

// in window pixels
export type TitleLayout = {
  readonly orientation: Orientation;
  readonly scale: number;
  readonly languageButtons: readonly Box[];
  readonly logo: Box;
  readonly title: Box;
  readonly subtitle: Box;
  readonly fighter: Box;
  readonly languageFontSize: number;
  readonly titleFontSize: number;
  readonly subtitleFontSize: number;
};

type Point = { readonly x: number; readonly y: number };

// in units of its own content; every item is placed by its middle
type Arrangement = {
  readonly width: number;
  readonly height: number;
  readonly languageButtons: readonly Point[];
  readonly logo: Point & { readonly size: number };
  readonly title: Point & { readonly fontSize: number };
  readonly subtitle: Point & { readonly fontSize: number; readonly width: number };
  readonly fighter: Point & { readonly size: number };
};

const LOGO_BOTTOM = LOGO_TOP + LOGO_SIZE;

// a portrait column; in a landscape window the logo stands on the left of the other items
const ARRANGEMENTS: Readonly<Record<Orientation, Arrangement>> = {
  portrait: {
    width: COLUMN_WIDTH,
    height: COLUMN_HEIGHT,
    languageButtons: LANGUAGES.map((_, i) => ({ x: FIRST_LANGUAGE_BUTTON_X + i * LANGUAGE_BUTTON_PITCH, y: LANGUAGE_BUTTON_Y })),
    logo: { x: COLUMN_WIDTH / 2, y: LOGO_TOP + LOGO_SIZE / 2, size: LOGO_SIZE },
    title: { x: COLUMN_WIDTH / 2, y: LOGO_BOTTOM + TITLE_GAP, fontSize: TITLE_FONT_SIZE },
    subtitle: { x: COLUMN_WIDTH / 2, y: LOGO_BOTTOM + SUBTITLE_GAP, fontSize: SUBTITLE_FONT_SIZE, width: SUBTITLE_WIDTH },
    fighter: { x: COLUMN_WIDTH / 2, y: FIGHTER_TOP + FIGHTER_SIZE / 2, size: FIGHTER_SIZE },
  },
  // the fighter keeps left of the bottom-right corner, where the version stands
  landscape: {
    width: 720,
    height: 310,
    languageButtons: LANGUAGES.map((_, i) => ({ x: 360 + i * LANGUAGE_BUTTON_PITCH, y: LANGUAGE_BUTTON_Y })),
    logo: { x: 150, y: 155, size: 270 },
    title: { x: 510, y: 100, fontSize: 48 },
    subtitle: { x: 510, y: 145, fontSize: 20, width: 400 },
    fighter: { x: 490, y: 235, size: 130 },
  },
};

export function titleLayout(width: number, height: number): TitleLayout {
  const orientation = windowOrientation(width, height);
  const arrangement = ARRANGEMENTS[orientation];
  const clockStrip = clockStripHeight(width, height);
  const usableHeight = height - clockStrip - (orientation === 'portrait' && width < NARROW_WINDOW_WIDTH ? VERSION_STRIP : 0);
  const scale = Math.max(0, Math.min(width / arrangement.width, usableHeight / arrangement.height, MAX_SCALE));
  const left = (width - arrangement.width * scale) / 2;
  const top = clockStrip + (usableHeight - arrangement.height * scale) / 2;
  const box = ({ x, y }: Point, boxWidth: number, boxHeight: number): Box => ({
    x: left + scale * (x - boxWidth / 2), y: top + scale * (y - boxHeight / 2), width: scale * boxWidth, height: scale * boxHeight,
  });
  const { logo, title, subtitle, fighter } = arrangement;
  return {
    orientation,
    scale,
    languageButtons: arrangement.languageButtons.map((point) => box(point, LANGUAGE_BUTTON_WIDTH, LANGUAGE_BUTTON_HEIGHT)),
    logo: box(logo, logo.size, logo.size),
    title: box(title, subtitle.width, TEXT_LINE_HEIGHT * title.fontSize),
    subtitle: box(subtitle, subtitle.width, TEXT_LINE_HEIGHT * subtitle.fontSize),
    fighter: box(fighter, fighter.size, fighter.size),
    languageFontSize: scale * LANGUAGE_FONT_SIZE,
    titleFontSize: scale * title.fontSize,
    subtitleFontSize: scale * subtitle.fontSize,
  };
}

function middle(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function layOut(items: TitleItems, width: number, height: number): void {
  const layout = titleLayout(width, height);
  for (const [i, button] of items.languageButtons.entries()) {
    const place = layout.languageButtons[i];
    if (place === undefined) continue;
    const { x, y } = middle(place);
    button.box.setPosition(x, y).setScale(layout.scale);
    button.frame.setPosition(x, y).setScale(layout.scale);
    button.label.setPosition(x, y);
    fitTextWidth(button.label, layout.languageFontSize, layout.scale * LANGUAGE_TEXT_WIDTH);
  }
  const logo = middle(layout.logo);
  items.logo.setPosition(logo.x, logo.y).setDisplaySize(layout.logo.width, layout.logo.height);
  const title = middle(layout.title);
  items.title.setPosition(title.x, title.y).setFontSize(`${layout.titleFontSize}px`);
  const subtitle = middle(layout.subtitle);
  items.subtitle.setPosition(subtitle.x, subtitle.y);
  fitTextWidth(items.subtitle, layout.subtitleFontSize, layout.subtitle.width);
  const fighter = middle(layout.fighter);
  items.fighter.setPosition(fighter.x, fighter.y).setDisplaySize(layout.fighter.width, layout.fighter.height);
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
    // every greeting is loaded, so a language switch right before the tap still plays the right phrase
    for (const language of LANGUAGES) {
      this.load.audio(TRAINER_WELCOME[language].key, TRAINER_WELCOME[language].url);
    }
  }

  create(): void {
    let language = loadLanguage();
    let greeting = false;
    const textStyle = { fontFamily: 'sans-serif', color: '#000000' };
    const items: TitleItems = {
      languageButtons: LANGUAGES.map((buttonLanguage) => ({
        language: buttonLanguage,
        box: this.add
          .rectangle(0, 0, LANGUAGE_BUTTON_WIDTH, LANGUAGE_BUTTON_HEIGHT, WHITE_COLOR)
          .setStrokeStyle(LANGUAGE_BORDER_WIDTH, BLACK_COLOR),
        frame: this.add
          .rectangle(0, 0, LANGUAGE_BUTTON_WIDTH + LANGUAGE_FRAME_WIDTH, LANGUAGE_BUTTON_HEIGHT + LANGUAGE_FRAME_WIDTH)
          .setStrokeStyle(LANGUAGE_FRAME_WIDTH, BLACK_COLOR),
        label: this.add
          .text(0, 0, TEXTS[buttonLanguage].languageName, { ...textStyle, fontSize: `${LANGUAGE_FONT_SIZE}px` })
          .setOrigin(0.5),
      })),
      logo: this.add.image(0, 0, LOGO.key),
      title: this.add.text(0, 0, 'GLADIUS', { ...textStyle, fontSize: `${TITLE_FONT_SIZE}px` }).setOrigin(0.5),
      subtitle: this.add
        .text(0, 0, TEXTS[language].subtitle, { fontFamily: 'sans-serif', fontSize: `${SUBTITLE_FONT_SIZE}px`, color: '#333333' })
        .setOrigin(0.5),
      fighter: this.add.image(0, 0, FIGHTER.key),
      version: this.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '12px', color: '#5c6370' }).setOrigin(1, 1),
    };
    const markChosen = (): void => {
      for (const button of items.languageButtons) {
        button.frame.setVisible(button.language === language);
      }
    };
    markChosen();
    layOut(items, this.scale.width, this.scale.height);

    for (const button of items.languageButtons) {
      button.box.setInteractive().on('pointerdown', () => {
        // the greeting already speaks the language it started with
        if (greeting) {
          return;
        }
        language = button.language;
        saveLanguage(language);
        showPageLanguage(language);
        items.subtitle.setText(TEXTS[language].subtitle);
        markChosen();
        layOut(items, this.scale.width, this.scale.height);
      });
    }

    const onResize = (gameSize: Phaser.Structs.Size): void => layOut(items, gameSize.width, gameSize.height);
    this.scale.on('resize', onResize);
    let shutDown = false;
    this.events.once('shutdown', () => {
      shutDown = true;
      this.scale.off('resize', onResize);
    });

    items.fighter.setInteractive().once('pointerdown', () => {
      greeting = true;
      this.greet(items.fighter, language);
    });

    // shutdown destroys the version text, and the reply can come after the greeting opened the next screen
    void fetchVersion(fetch).then((version) => {
      if (!shutDown) {
        items.version.setText(version);
      }
    });
  }

  private greet(fighter: Phaser.GameObjects.Image, language: Language): void {
    const welcome = TRAINER_WELCOME[language];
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
    this.time.delayedCall(welcome.durationMs + SWITCH_PAUSE_MS, () => this.scene.start(CHARACTER_SETUP_SCENE_KEY, { resumeTraining: false }));
    // Phaser throws when the sound is missing from the cache, e.g. after a failed download or decode
    if (loadGameSettings().sfxEnabled && this.cache.audio.exists(welcome.key)) {
      // the phrase starts on the touch, before iOS lets audio start, and plays once the finger lift wakes it
      if ('context' in this.sound) {
        wakeAudio(this.sound.context, document);
      }
      this.sound.play(welcome.key);
    }
  }
}
