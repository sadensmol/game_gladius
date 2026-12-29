import * as Phaser from 'phaser';

import {
  AGE_CHEEKS,
  AGE_HEADBAND,
  AGE_LAUGH_LINES,
  AGE_SMILE,
  BELT_GREY_WHITE,
  BELT_WHITE,
  BOY,
  BOY_BEARD,
  BOY_GI,
  BOY_HAIR,
  BOY_NO_GI,
  BOY_STUBBLE,
  GIRL,
  GIRL_BRAIDS,
  GIRL_BUN,
  GIRL_GI,
  GIRL_HAIR,
  GIRL_NO_GI,
  GIRL_PONYTAIL,
  KIMONO,
  PET_CAT,
  PET_DOG,
  PET_RABBIT,
  WORN_BELT_GREY_WHITE,
  WORN_BELT_WHITE,
} from '../assets';
import {
  AGE_MAX,
  AGE_MIN,
  type Belt,
  BELTS,
  CHARACTER_REGISTRY_KEY,
  type CharacterDraft,
  completeCharacter,
  FLOORS,
  type Floor,
  type Gender,
  GENDERS,
  HOME_STOPS,
  homeStopOf,
  KIMONO_COLORS,
  type Kimono,
  type MissingAnswer,
  missingAnswer,
  NAME_MAX_LENGTH,
  type Pet,
  PETS,
  withDefaultAnswers,
} from '../character';
import { characterLook, type CharacterLook } from '../character-look';
import { loadCharacterDraft, saveCharacterDraft } from '../character-memory';
import { loadInventory } from '../inventory-memory';
import { DETAIL_PICTURES, type DetailPicture } from '../character-pictures';
import { loadLanguage } from '../language';
import type { Station } from '../metro';
import { hideNotice, type Notice, showNotice } from '../notices';
import { fitTextWidth, type Texts, TEXTS } from '../texts';
import { clockStripHeight } from './clock-place';
import type { Box } from './room-geometry';
import { CHARACTER_SETUP_SCENE_KEY, TRAINING_SCENE_KEY } from './scene-keys';
import { addSettingsBackdrop, cardAround } from './settings-backdrop';
import type { Orientation } from './window-orientation';

// a portrait column laid out like the owner's drawing; it scales as a whole to fit the window
const COLUMN_WIDTH = 720;
const COLUMN_HEIGHT = 1280;
const MAX_SCALE = 1.5;
// pictures are rasterised at twice their column size, so they stay sharp when the column scales up
const RASTER_SCALE = 2;
const BLACK = '#000000';
const BLACK_COLOR = 0x000000;
const WHITE_COLOR = 0xffffff;
const LABEL_FONT_SIZE = 26;
const NONE_MARK = 'Ø';
const NONE_FONT_SIZE = 40;
const FRAME_WIDTH = 6;
const NONE_BORDER_WIDTH = 3;
const PICTURE_FILL = 0.85;
const DISABLED_ALPHA = 0.35;
const GROWTH_MS = 250;

const PERSON_SIZE = 250;
const PET_SIZE = 100;
const NONE_SIZE = 80;
const BELT_WIDTH = 160;
const BELT_HEIGHT = 60;
const FLOOR_WIDTH = 150;
const FLOOR_HEIGHT = 50;
const FLOOR_PITCH = 56;
const FLOOR_ONE_Y = 776;
const KIMONO_SIZE = 48;
const KIMONO_PITCH = 54;
const KIMONO_COLUMNS = 4;
const KIMONO_LEFT = 527;
const KIMONO_TOP = 900;

const NAME_INPUT_X = 200;
const NAME_INPUT_Y = 390;
const PET_NAME_INPUT_Y = 1190;
const INPUT_WIDTH = 320;
const INPUT_HEIGHT = 56;
const INPUT_FONT_SIZE = 28;

const AGE_TRACK_X = 545;
const AGE_TRACK_Y = 400;
const AGE_TRACK_WIDTH = 270;
const AGE_TRACK_HEIGHT = 44;
const AGE_LINE_HEIGHT = 6;
const AGE_KNOB_RADIUS = 16;

const READY_X = 560;
const READY_Y = 1190;
const READY_WIDTH = 240;
const READY_HEIGHT = 90;
const READY_FONT_SIZE = 32;
const READY_TEXT_WIDTH = 220;

const STOP_BUTTON_X = 260;
const STOP_BUTTON_Y = 765;
const STOP_BUTTON_WIDTH = 440;
const STOP_BUTTON_HEIGHT = 70;
const STOP_LIST_TOP = 180;
const STOP_LIST_PITCH = 96;
const STOP_LIST_WIDTH = 600;
const STOP_LIST_HEIGHT = 76;
const STOP_LIST_FONT_SIZE = 32;

// the widest place each question may take before it reaches the next item of its row or the column edge
const NAME_QUESTION_WIDTH = 340;
const AGE_QUESTION_WIDTH = 240;
const BELT_QUESTION_WIDTH = 460;
const FLOOR_QUESTION_WIDTH = 190;
const PET_QUESTION_WIDTH = 440;
const KIMONO_QUESTION_WIDTH = 210;
const PET_NAME_QUESTION_WIDTH = 640;
const STOP_QUESTION_WIDTH = 440;

const MISSING_NOTICES: Readonly<Record<MissingAnswer, Notice>> = {
  gender: 'missingGender',
  name: 'missingName',
  pet: 'missingPet',
  petName: 'missingPetName',
};

type Choice<T> = {
  readonly value: T;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  // no picture → the choice is the "no …" box with Ø, as in the drawing
  readonly picture?: string;
  readonly tint?: number;
  readonly caption?: string;
};

type ChoiceRow<T> = {
  readonly mark: (value: T | undefined) => void;
  readonly pictures: ReadonlyMap<T, Phaser.GameObjects.Image>;
};

// every layer is drawn in the 400×400 frame of the body, so all layers of a person share its position and size
type PersonLayers = {
  readonly gi: string;
  readonly noGi: string;
  readonly hair: string;
  readonly details: readonly DetailPicture[];
};

const PERSON_LAYERS: Readonly<Record<Gender, PersonLayers>> = {
  girl: { gi: GIRL_GI.key, noGi: GIRL_NO_GI.key, hair: GIRL_HAIR.key, details: DETAIL_PICTURES.girl },
  boy: { gi: BOY_GI.key, noGi: BOY_NO_GI.key, hair: BOY_HAIR.key, details: DETAIL_PICTURES.boy },
};

export type SetupPart =
  | Gender
  | 'name'
  | 'age'
  | `belt-${Belt}`
  | `floor-${Floor}`
  | 'stop'
  | `pet-${Pet}`
  | 'petName'
  | `kimono-${Kimono}`
  | 'ready';

// in window pixels
export type CharacterSetupLayout = {
  readonly orientation: Orientation;
  readonly scale: number;
  readonly content: Box;
  readonly parts: Readonly<Record<SetupPart, Box>>;
};

const NO_BOX: Box = { x: 0, y: 0, width: 0, height: 0 };

export function characterSetupLayout(_width: number, _height: number): CharacterSetupLayout {
  const parts: [SetupPart, Box][] = [
    ...GENDERS.map((gender): [SetupPart, Box] => [gender, NO_BOX]),
    ['name', NO_BOX],
    ['age', NO_BOX],
    ...BELTS.map((belt): [SetupPart, Box] => [`belt-${belt}`, NO_BOX]),
    ...FLOORS.map((floor): [SetupPart, Box] => [`floor-${floor}`, NO_BOX]),
    ['stop', NO_BOX],
    ...PETS.map((pet): [SetupPart, Box] => [`pet-${pet}`, NO_BOX]),
    ['petName', NO_BOX],
    ...(['none', ...KIMONO_COLORS.map((color) => color.key)] as const).map((kimono): [SetupPart, Box] => [`kimono-${kimono}`, NO_BOX]),
    ['ready', NO_BOX],
  ];
  return { orientation: 'portrait', scale: 0, content: NO_BOX, parts: Object.fromEntries(parts) as Record<SetupPart, Box> };
}

type NameInput = { readonly element: Phaser.GameObjects.DOMElement; readonly field: HTMLInputElement };

type PlacedInput = { readonly element: Phaser.GameObjects.DOMElement; readonly x: number; readonly y: number };

export class CharacterSetupScene extends Phaser.Scene {
  constructor() {
    super(CHARACTER_SETUP_SCENE_KEY);
  }

  preload(): void {
    for (const [asset, width, height] of [
      [GIRL, PERSON_SIZE, PERSON_SIZE],
      [GIRL_GI, PERSON_SIZE, PERSON_SIZE],
      [GIRL_NO_GI, PERSON_SIZE, PERSON_SIZE],
      [GIRL_HAIR, PERSON_SIZE, PERSON_SIZE],
      [GIRL_BRAIDS, PERSON_SIZE, PERSON_SIZE],
      [GIRL_PONYTAIL, PERSON_SIZE, PERSON_SIZE],
      [GIRL_BUN, PERSON_SIZE, PERSON_SIZE],
      [BOY, PERSON_SIZE, PERSON_SIZE],
      [BOY_GI, PERSON_SIZE, PERSON_SIZE],
      [BOY_NO_GI, PERSON_SIZE, PERSON_SIZE],
      [BOY_HAIR, PERSON_SIZE, PERSON_SIZE],
      [BOY_STUBBLE, PERSON_SIZE, PERSON_SIZE],
      [BOY_BEARD, PERSON_SIZE, PERSON_SIZE],
      [AGE_CHEEKS, PERSON_SIZE, PERSON_SIZE],
      [AGE_SMILE, PERSON_SIZE, PERSON_SIZE],
      [AGE_HEADBAND, PERSON_SIZE, PERSON_SIZE],
      [AGE_LAUGH_LINES, PERSON_SIZE, PERSON_SIZE],
      [WORN_BELT_WHITE, PERSON_SIZE, PERSON_SIZE],
      [WORN_BELT_GREY_WHITE, PERSON_SIZE, PERSON_SIZE],
      [PET_CAT, PET_SIZE, PET_SIZE],
      [PET_DOG, PET_SIZE, PET_SIZE],
      [PET_RABBIT, PET_SIZE, PET_SIZE],
      [BELT_WHITE, BELT_WIDTH, BELT_HEIGHT],
      [BELT_GREY_WHITE, BELT_WIDTH, BELT_HEIGHT],
      [KIMONO, KIMONO_SIZE, KIMONO_SIZE],
    ] as const) {
      this.load.svg(asset.key, asset.url, { width: RASTER_SCALE * width, height: RASTER_SCALE * height });
    }
  }

  create({ resumeTraining = false }: { readonly resumeTraining?: boolean } = {}): void {
    if (resumeTraining) {
      this.cameras.main.setBackgroundColor('#ffffff');
    }
    let draft: CharacterDraft = withDefaultAnswers(loadCharacterDraft());
    const texts = TEXTS[loadLanguage()];
    const backdrop = addSettingsBackdrop(this);
    const column = this.add.container(0, 0);
    const label = (x: number, y: number, text: string, maxWidth: number): Phaser.GameObjects.Text => {
      const shown = this.add.text(x, y, text, { fontFamily: 'sans-serif', fontSize: `${LABEL_FONT_SIZE}px`, color: BLACK });
      fitTextWidth(shown, LABEL_FONT_SIZE, maxWidth);
      column.add(shown);
      return shown;
    };

    const ready = [
      this.add.rectangle(READY_X, READY_Y, READY_WIDTH, READY_HEIGHT, WHITE_COLOR).setStrokeStyle(NONE_BORDER_WIDTH, BLACK_COLOR),
      this.add
        .text(READY_X, READY_Y, texts.ready, { fontFamily: 'sans-serif', fontSize: `${READY_FONT_SIZE}px`, color: BLACK })
        .setOrigin(0.5),
    ] as const;
    fitTextWidth(ready[1], READY_FONT_SIZE, READY_TEXT_WIDTH);
    const update = (change: CharacterDraft): void => {
      hideNotice();
      draft = { ...draft, ...change };
      saveCharacterDraft(draft);
      const alpha = completeCharacter(draft) === undefined ? DISABLED_ALPHA : 1;
      for (const part of ready) {
        part.setAlpha(alpha);
      }
      for (const person of persons) {
        person.draw(characterLook(person.gender, draft));
      }
    };

    const genderRow = this.addChoiceRow<Gender>(
      column,
      [
        { value: 'girl', x: 190, y: 150, width: PERSON_SIZE, height: PERSON_SIZE, picture: GIRL.key },
        { value: 'boy', x: 530, y: 150, width: PERSON_SIZE, height: PERSON_SIZE, picture: BOY.key },
      ],
      (gender) => update({ gender }),
    );
    genderRow.mark(draft.gender);
    const persons = GENDERS.flatMap((gender) => {
      const body = genderRow.pictures.get(gender);
      return body === undefined ? [] : [{ gender, draw: this.addPersonLayers(column, body, PERSON_LAYERS[gender]) }];
    });

    label(40, 310, texts.nameQuestion, NAME_QUESTION_WIDTH);
    const nameInput = this.addNameInput(draft.name, (name) => update({ name }));

    label(400, 310, texts.ageQuestion, AGE_QUESTION_WIDTH);
    this.addAgePicker(column, draft.age, (age) => update({ age }));

    label(40, 490, texts.beltQuestion, BELT_QUESTION_WIDTH);
    const beltRow = this.addChoiceRow<Belt>(
      column,
      [
        { value: 'none', x: 80, y: 620, width: NONE_SIZE, height: NONE_SIZE },
        { value: 'white', x: 220, y: 620, width: BELT_WIDTH, height: BELT_HEIGHT, picture: BELT_WHITE.key },
        { value: 'grey-white', x: 400, y: 620, width: BELT_WIDTH, height: BELT_HEIGHT, picture: BELT_GREY_WHITE.key },
      ],
      (belt) => update({ belt }),
    );
    beltRow.mark(draft.belt);

    label(520, 490, texts.floorQuestion, FLOOR_QUESTION_WIDTH);
    const floorRow = this.addChoiceRow<Floor>(
      column,
      FLOORS.map((floor) => ({
        value: floor,
        x: 615,
        y: FLOOR_ONE_Y - (floor - 1) * FLOOR_PITCH,
        width: FLOOR_WIDTH,
        height: FLOOR_HEIGHT,
        caption: String(floor),
      })),
      (floor) => update({ floor }),
    );
    floorRow.mark(draft.floor);

    label(40, 830, texts.petQuestion, PET_QUESTION_WIDTH);
    const petNameLabel = label(40, 1110, texts.petNameQuestion, PET_NAME_QUESTION_WIDTH);
    const petNameInput = this.addNameInput(draft.petName, (petName) => update({ petName }));
    const showPetName = (pet: Pet): void => {
      const shown = pet !== 'none';
      petNameLabel.setVisible(shown);
      petNameInput.element.setVisible(shown);
      if (!shown) {
        petNameInput.field.value = '';
      }
    };
    showPetName(draft.pet ?? 'none');
    const petRow = this.addChoiceRow<Pet>(
      column,
      [
        { value: 'cat', x: 90, y: 950, width: PET_SIZE, height: PET_SIZE, picture: PET_CAT.key },
        { value: 'dog', x: 205, y: 950, width: PET_SIZE, height: PET_SIZE, picture: PET_DOG.key },
        { value: 'rabbit', x: 320, y: 950, width: PET_SIZE, height: PET_SIZE, picture: PET_RABBIT.key },
        { value: 'none', x: 430, y: 950, width: NONE_SIZE, height: NONE_SIZE },
      ],
      (pet) => {
        showPetName(pet);
        update(pet === 'none' ? { pet, petName: undefined } : { pet });
      },
    );
    petRow.mark(draft.pet);

    label(500, 830, texts.kimonoQuestion, KIMONO_QUESTION_WIDTH);
    const kimonos: readonly { readonly value: Kimono; readonly tint?: number }[] = [
      { value: 'none' },
      ...KIMONO_COLORS.map((color) => ({ value: color.key, tint: color.hex })),
    ];
    const kimonoRow = this.addChoiceRow<Kimono>(
      column,
      kimonos.map(({ value, tint }, i) => ({
        value,
        x: KIMONO_LEFT + (i % KIMONO_COLUMNS) * KIMONO_PITCH,
        y: KIMONO_TOP + Math.floor(i / KIMONO_COLUMNS) * KIMONO_PITCH,
        width: KIMONO_SIZE,
        height: KIMONO_SIZE,
        picture: tint === undefined ? undefined : KIMONO.key,
        tint,
      })),
      (kimono) => {
        update({ kimono });
        if (kimono === 'none') {
          showNotice('noKimono');
        }
      },
    );
    kimonoRow.mark(draft.kimono);

    label(40, 685, texts.homeStopQuestion, STOP_QUESTION_WIDTH);
    const stopButton = this.add.rectangle(STOP_BUTTON_X, STOP_BUTTON_Y, STOP_BUTTON_WIDTH, STOP_BUTTON_HEIGHT, WHITE_COLOR).setStrokeStyle(NONE_BORDER_WIDTH, BLACK_COLOR);
    const shownStop = this.add.text(STOP_BUTTON_X, STOP_BUTTON_Y, '', { fontFamily: 'sans-serif', fontSize: `${LABEL_FONT_SIZE}px`, color: BLACK }).setOrigin(0.5);
    column.add([stopButton, shownStop]);
    const showStop = (): void => {
      shownStop.setText(texts.stations[homeStopOf(draft)]);
      fitTextWidth(shownStop, LABEL_FONT_SIZE, STOP_BUTTON_WIDTH * PICTURE_FILL);
    };
    showStop();
    // a page field always lies over the canvas
    const showInputs = (shown: boolean): void => {
      nameInput.element.setVisible(shown);
      petNameInput.element.setVisible(shown && (draft.pet ?? 'none') !== 'none');
    };
    // the finger that opens or closes the list must not touch what lies under it, so both wait until it lifts
    stopButton.setInteractive().on('pointerup', () => {
      showInputs(false);
      this.addStopList(column, { texts, chosen: homeStopOf(draft) }, (homeStop) => {
        if (homeStop !== undefined) {
          update({ homeStop });
          showStop();
        }
        showInputs(true);
      });
    });

    column.add([...ready]);
    ready[0].setInteractive().on('pointerdown', () => {
      const character = completeCharacter(draft);
      if (character !== undefined) {
        this.registry.set(CHARACTER_REGISTRY_KEY, character);
        if (resumeTraining) {
          this.scene.wake(TRAINING_SCENE_KEY);
          this.scene.stop();
        } else {
          this.scene.start(TRAINING_SCENE_KEY, { room: 'bedroom', inventory: loadInventory() });
        }
        return;
      }
      const missing = missingAnswer(draft);
      if (missing !== undefined) {
        showNotice(MISSING_NOTICES[missing]);
      }
    });
    update({});

    // Phaser stops the browser from moving the focus on a canvas tap, so a phone would keep its keyboard open
    this.input.on('pointerdown', () => {
      nameInput.field.blur();
      petNameInput.field.blur();
    });

    const inputs: readonly PlacedInput[] = [
      { element: nameInput.element, x: NAME_INPUT_X, y: NAME_INPUT_Y },
      { element: petNameInput.element, x: NAME_INPUT_X, y: PET_NAME_INPUT_Y },
    ];
    const layOut = (width: number, height: number): void => {
      const clockStrip = clockStripHeight(width, height);
      const usableHeight = height - clockStrip;
      const scale = Math.min(width / COLUMN_WIDTH, usableHeight / COLUMN_HEIGHT, MAX_SCALE);
      const left = (width - COLUMN_WIDTH * scale) / 2;
      const top = clockStrip + (usableHeight - COLUMN_HEIGHT * scale) / 2;
      column.setPosition(left, top).setScale(scale);
      backdrop.layOut(width, height, cardAround({ x: left, y: top, width: COLUMN_WIDTH * scale, height: COLUMN_HEIGHT * scale }, width, height));
      for (const input of inputs) {
        input.element.setPosition(left + scale * input.x, top + scale * input.y).setScale(scale);
      }
    };
    layOut(this.scale.width, this.scale.height);

    const onResize = (gameSize: Phaser.Structs.Size): void => layOut(gameSize.width, gameSize.height);
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => {
      this.scale.off('resize', onResize);
      hideNotice();
    });
  }

  private addChoiceRow<T>(
    column: Phaser.GameObjects.Container,
    choices: readonly Choice<T>[],
    onPick: (value: T) => void,
  ): ChoiceRow<T> {
    const frames: { readonly value: T; readonly frame: Phaser.GameObjects.Rectangle }[] = [];
    const pictures = new Map<T, Phaser.GameObjects.Image>();
    const mark = (value: T | undefined): void => {
      for (const other of frames) {
        other.frame.setVisible(other.value === value);
      }
    };
    for (const choice of choices) {
      const { x, y, width, height, picture } = choice;
      const hit = this.add.rectangle(x, y, width, height, WHITE_COLOR);
      column.add(hit);
      if (picture !== undefined) {
        const image = this.add.image(x, y, picture).setDisplaySize(width * PICTURE_FILL, height * PICTURE_FILL);
        if (choice.tint !== undefined) {
          image.setTint(choice.tint);
        }
        column.add(image);
        pictures.set(choice.value, image);
      } else {
        hit.setStrokeStyle(NONE_BORDER_WIDTH, BLACK_COLOR);
        const mark = choice.caption ?? NONE_MARK;
        const fontSize = choice.caption === undefined ? NONE_FONT_SIZE : LABEL_FONT_SIZE;
        column.add(this.add.text(x, y, mark, { fontFamily: 'sans-serif', fontSize: `${fontSize}px`, color: BLACK }).setOrigin(0.5));
      }
      const frame = this.add.rectangle(x, y, width + FRAME_WIDTH, height + FRAME_WIDTH).setStrokeStyle(FRAME_WIDTH, BLACK_COLOR).setVisible(false);
      column.add(frame);
      frames.push({ value: choice.value, frame });
      hit.setInteractive().on('pointerdown', () => {
        mark(choice.value);
        onPick(choice.value);
      });
    }
    return { mark, pictures };
  }

  // over the whole column, until the player taps a stop, or beside them to keep the old one
  private addStopList(
    column: Phaser.GameObjects.Container,
    { texts, chosen }: { readonly texts: Texts; readonly chosen: Station },
    onClose: (stop: Station | undefined) => void,
  ): void {
    const list = this.add.container(0, 0);
    column.add(list);
    const middle = COLUMN_WIDTH / 2;
    const close = (stop: Station | undefined): void => {
      list.destroy();
      onClose(stop);
    };
    const question = this.add
      .text(middle, STOP_LIST_TOP - STOP_LIST_PITCH, texts.homeStopQuestion, { fontFamily: 'sans-serif', fontSize: `${STOP_LIST_FONT_SIZE}px`, color: BLACK })
      .setOrigin(0.5);
    fitTextWidth(question, STOP_LIST_FONT_SIZE, STOP_LIST_WIDTH);
    const sheet = this.add.rectangle(middle, COLUMN_HEIGHT / 2, COLUMN_WIDTH, COLUMN_HEIGHT, WHITE_COLOR).setInteractive();
    list.add([sheet.on('pointerup', () => close(undefined)), question]);
    HOME_STOPS.forEach((stop, index) => {
      const y = STOP_LIST_TOP + index * STOP_LIST_PITCH;
      const button = this.add
        .rectangle(middle, y, STOP_LIST_WIDTH, STOP_LIST_HEIGHT, WHITE_COLOR)
        .setStrokeStyle(stop === chosen ? FRAME_WIDTH : NONE_BORDER_WIDTH, BLACK_COLOR)
        .setInteractive()
        .on('pointerup', () => close(stop));
      const name = this.add
        .text(middle, y, texts.stations[stop], { fontFamily: 'sans-serif', fontSize: `${STOP_LIST_FONT_SIZE}px`, color: BLACK })
        .setOrigin(0.5);
      fitTextWidth(name, STOP_LIST_FONT_SIZE, STOP_LIST_WIDTH * PICTURE_FILL);
      list.add([button, name]);
    });
  }

  private addPersonLayers(
    column: Phaser.GameObjects.Container,
    body: Phaser.GameObjects.Image,
    layers: PersonLayers,
  ): (look: CharacterLook) => void {
    const layer = (key: string): Phaser.GameObjects.Image => {
      const image = this.add.image(body.x, body.y, key);
      column.add(image);
      return image;
    };
    const gi = layer(layers.gi);
    const noGi = layer(layers.noGi);
    const beltWhite = layer(WORN_BELT_WHITE.key);
    const beltGreyWhite = layer(WORN_BELT_GREY_WHITE.key);
    const hair = layer(layers.hair);
    const details = layers.details.map((picture) => ({ ...picture, image: layer(picture.asset.key) }));
    const all = [body, gi, noGi, beltWhite, beltGreyWhite, hair, ...details.map(({ image }) => image)];
    const drawn = { heightShare: 1 };
    let targetShare: number | undefined;
    const resize = (): void => {
      // a shorter person keeps the feet on the ground line: the origin moves up, the position stays at the box center
      const size = PERSON_SIZE * PICTURE_FILL * drawn.heightShare;
      for (const image of all) {
        image.setDisplaySize(size, size).setOrigin(0.5, 1 - 1 / (2 * drawn.heightShare));
      }
    };
    const growTo = (heightShare: number): void => {
      if (heightShare === targetShare) {
        return;
      }
      if (targetShare === undefined) {
        drawn.heightShare = heightShare;
        resize();
      } else {
        this.tweens.killTweensOf(drawn);
        this.tweens.add({
          targets: drawn,
          heightShare,
          duration: GROWTH_MS,
          ease: 'Sine.easeOut',
          // the first update of a tween moves nothing: without this one a drag, with a new tween on each frame, stands still
          onActive: (tween) => tween.update(0),
          onUpdate: resize,
        });
      }
      targetShare = heightShare;
    };
    return (look) => {
      gi.setVisible(look.outfit !== 'none').setTint(KIMONO_COLORS.find((color) => color.key === look.outfit)?.hex ?? WHITE_COLOR);
      noGi.setVisible(look.outfit === 'none');
      beltWhite.setVisible(look.belt === 'white');
      beltGreyWhite.setVisible(look.belt === 'grey-white');
      hair.setTint(look.hairColor);
      for (const { detail, tint, image } of details) {
        image.setVisible(look.details.includes(detail));
        if (tint !== undefined) {
          image.setTint(look[tint]);
        }
      }
      growTo(look.heightShare);
    };
  }

  private addAgePicker(column: Phaser.GameObjects.Container, savedAge: number | undefined, onPick: (age: number) => void): void {
    const trackLeft = AGE_TRACK_X - AGE_TRACK_WIDTH / 2;
    const textStyle = { fontFamily: 'sans-serif', fontSize: `${LABEL_FONT_SIZE}px`, color: BLACK };
    const shownAge = this.add.text(COLUMN_WIDTH - 30, 310, '?', textStyle).setOrigin(1, 0);
    const track = this.add.rectangle(AGE_TRACK_X, AGE_TRACK_Y, AGE_TRACK_WIDTH, AGE_TRACK_HEIGHT, WHITE_COLOR);
    const knob = this.add.circle(trackLeft, AGE_TRACK_Y, AGE_KNOB_RADIUS, BLACK_COLOR).setVisible(false);
    column.add([
      track,
      this.add.rectangle(AGE_TRACK_X, AGE_TRACK_Y, AGE_TRACK_WIDTH, AGE_LINE_HEIGHT, BLACK_COLOR),
      knob,
      shownAge,
      this.add.text(trackLeft, AGE_TRACK_Y + AGE_TRACK_HEIGHT / 2, String(AGE_MIN), textStyle).setOrigin(0.5, 0),
      this.add.text(trackLeft + AGE_TRACK_WIDTH, AGE_TRACK_Y + AGE_TRACK_HEIGHT / 2, String(AGE_MAX), textStyle).setOrigin(0.5, 0),
    ]);
    const show = (age: number): void => {
      shownAge.setText(String(age));
      knob.setPosition(trackLeft + ((age - AGE_MIN) / (AGE_MAX - AGE_MIN)) * AGE_TRACK_WIDTH, AGE_TRACK_Y).setVisible(true);
    };
    if (savedAge !== undefined) {
      show(savedAge);
    }
    const pick = (localX: number): void => {
      const share = Phaser.Math.Clamp(localX / AGE_TRACK_WIDTH, 0, 1);
      const age = Math.round(AGE_MIN + share * (AGE_MAX - AGE_MIN));
      show(age);
      onPick(age);
    };
    track
      .setInteractive()
      .on('pointerdown', (_pointer: Phaser.Input.Pointer, localX: number) => pick(localX))
      .on('pointermove', (pointer: Phaser.Input.Pointer, localX: number) => {
        if (pointer.isDown) {
          pick(localX);
        }
      });
  }

  private addNameInput(savedValue: string | undefined, onInput: (value: string) => void): NameInput {
    const field = document.createElement('input');
    field.type = 'text';
    field.maxLength = NAME_MAX_LENGTH;
    field.value = savedValue ?? '';
    field.autocomplete = 'off';
    // the font size stays above 16 px, so a phone does not zoom the page when the field gets focus
    field.style.cssText = [
      `width: ${INPUT_WIDTH}px`,
      `height: ${INPUT_HEIGHT}px`,
      `font-size: ${INPUT_FONT_SIZE}px`,
      'font-family: sans-serif',
      'box-sizing: border-box',
      'padding: 0 10px',
      `border: ${NONE_BORDER_WIDTH}px solid ${BLACK}`,
      `color: ${BLACK}`,
      'background: #ffffff',
    ].join(';');
    field.addEventListener('input', () => onInput(field.value));
    return { element: this.add.dom(0, 0, field), field };
  }
}
