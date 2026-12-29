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
import { type Orientation, windowOrientation } from './window-orientation';

const MAX_SCALE = 1.5;
// pictures are rasterised at twice their column size, so they stay sharp when the column scales up
const RASTER_SCALE = 2;
const BLACK = '#000000';
const BLACK_COLOR = 0x000000;
const WHITE_COLOR = 0xffffff;
const CAPTION_FONT_SIZE = 26;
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
const KIMONO_SIZE = 48;
const KIMONO_PITCH = 54;

const INPUT_WIDTH = 320;
const INPUT_HEIGHT = 56;
const INPUT_FONT_SIZE = 28;

const AGE_TRACK_WIDTH = 270;
const AGE_TRACK_HEIGHT = 44;
const AGE_LINE_HEIGHT = 6;
const AGE_KNOB_RADIUS = 16;

const READY_FONT_SIZE = 32;
const STOP_BUTTON_HEIGHT = 70;
const STOP_LIST_HEIGHT = 76;
const STOP_LIST_FONT_SIZE = 32;

const MISSING_NOTICES: Readonly<Record<MissingAnswer, Notice>> = {
  gender: 'missingGender',
  name: 'missingName',
  pet: 'missingPet',
  petName: 'missingPetName',
};

const KIMONOS: readonly { readonly value: Kimono; readonly tint?: number }[] = [
  { value: 'none' },
  ...KIMONO_COLORS.map((color) => ({ value: color.key, tint: color.hex })),
];

type Spot = { readonly x: number; readonly y: number };
// placed by its middle
type Area = Spot & { readonly width: number; readonly height: number };
// placed by its top left; the question may take this much width before it reaches the next item
type LabelSpot = Spot & { readonly maxWidth: number };
type Question = 'name' | 'age' | 'belt' | 'floor' | 'homeStop' | 'pet' | 'kimono' | 'petName';

// every place in units of the arrangement's own content, which scales as a whole to fit the window
type Arrangement = {
  readonly width: number;
  readonly height: number;
  readonly labelFontSize: number;
  readonly labels: Readonly<Record<Question, LabelSpot>>;
  readonly persons: Readonly<Record<Gender, Spot>>;
  readonly nameInput: Spot;
  readonly petNameInput: Spot;
  readonly ageTrack: Spot;
  // the top right of the chosen age
  readonly shownAge: Spot;
  readonly belts: Readonly<Record<Belt, Spot>>;
  // floor 1, the step to the next floor and the size of each button
  readonly floors: Area & { readonly stepX: number; readonly stepY: number };
  readonly pets: Readonly<Record<Pet, Spot>>;
  // the middle of the first kimono
  readonly kimonos: Spot & { readonly columns: number };
  readonly stop: Spot & { readonly width: number };
  readonly ready: Area & { readonly textWidth: number };
  // the stops go down each column, then on to the next one
  readonly stopList: Spot & { readonly questionY: number; readonly rows: number; readonly stepX: number; readonly stepY: number; readonly width: number };
};

const ARRANGEMENTS: Readonly<Record<Orientation, Arrangement>> = {
  // a column laid out like the owner's drawing
  portrait: {
    width: 720,
    height: 1280,
    labelFontSize: 26,
    labels: {
      name: { x: 40, y: 310, maxWidth: 340 },
      age: { x: 400, y: 310, maxWidth: 240 },
      belt: { x: 40, y: 490, maxWidth: 460 },
      floor: { x: 500, y: 490, maxWidth: 215 },
      homeStop: { x: 40, y: 685, maxWidth: 440 },
      pet: { x: 40, y: 830, maxWidth: 440 },
      kimono: { x: 500, y: 830, maxWidth: 210 },
      petName: { x: 40, y: 1110, maxWidth: 640 },
    },
    persons: { girl: { x: 190, y: 150 }, boy: { x: 530, y: 150 } },
    nameInput: { x: 200, y: 390 },
    petNameInput: { x: 200, y: 1190 },
    ageTrack: { x: 545, y: 400 },
    shownAge: { x: 690, y: 310 },
    belts: { none: { x: 80, y: 620 }, white: { x: 220, y: 620 }, 'grey-white': { x: 400, y: 620 } },
    floors: { x: 615, y: 776, width: 150, height: 50, stepX: 0, stepY: -56 },
    pets: { cat: { x: 90, y: 950 }, dog: { x: 205, y: 950 }, rabbit: { x: 320, y: 950 }, none: { x: 430, y: 950 } },
    kimonos: { x: 527, y: 900, columns: 4 },
    stop: { x: 260, y: 765, width: 440 },
    ready: { x: 560, y: 1190, width: 240, height: 90, textWidth: 220 },
    stopList: { x: 360, y: 180, questionY: 84, rows: 11, stepX: 0, stepY: 96, width: 600 },
  },
  // the pictures on the left, then two columns of questions, so the card fills a wide window
  landscape: {
    width: 1440,
    height: 560,
    labelFontSize: 28,
    labels: {
      name: { x: 310, y: 20, maxWidth: 470 },
      age: { x: 310, y: 150, maxWidth: 380 },
      belt: { x: 310, y: 290, maxWidth: 470 },
      homeStop: { x: 310, y: 430, maxWidth: 470 },
      floor: { x: 810, y: 20, maxWidth: 600 },
      pet: { x: 810, y: 140, maxWidth: 600 },
      petName: { x: 810, y: 290, maxWidth: 600 },
      kimono: { x: 810, y: 410, maxWidth: 600 },
    },
    persons: { girl: { x: 150, y: 145 }, boy: { x: 150, y: 415 } },
    nameInput: { x: 470, y: 100 },
    petNameInput: { x: 970, y: 365 },
    ageTrack: { x: 480, y: 230 },
    shownAge: { x: 780, y: 150 },
    belts: { none: { x: 350, y: 375 }, white: { x: 480, y: 375 }, 'grey-white': { x: 660, y: 375 } },
    floors: { x: 850, y: 90, width: 80, height: 50, stepX: 90, stepY: 0 },
    pets: { cat: { x: 860, y: 232 }, dog: { x: 975, y: 232 }, rabbit: { x: 1090, y: 232 }, none: { x: 1200, y: 232 } },
    kimonos: { x: 834, y: 474, columns: 7 },
    stop: { x: 530, y: 505, width: 440 },
    ready: { x: 1320, y: 497, width: 200, height: 90, textWidth: 180 },
    stopList: { x: 260, y: 150, questionY: 60, rows: 4, stepX: 460, stepY: 110, width: 420 },
  },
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

function floorArea({ floors }: Arrangement, floor: Floor): Area {
  return { ...floors, x: floors.x + (floor - 1) * floors.stepX, y: floors.y + (floor - 1) * floors.stepY };
}

function kimonoArea({ kimonos }: Arrangement, index: number): Area {
  return {
    x: kimonos.x + (index % kimonos.columns) * KIMONO_PITCH,
    y: kimonos.y + Math.floor(index / kimonos.columns) * KIMONO_PITCH,
    width: KIMONO_SIZE,
    height: KIMONO_SIZE,
  };
}

// the hit box of every control, in units of the arrangement
function unitParts(arrangement: Arrangement): readonly (readonly [SetupPart, Area])[] {
  const { persons, nameInput, petNameInput, ageTrack, belts, pets, stop, ready } = arrangement;
  return [
    ...GENDERS.map((gender) => [gender, { ...persons[gender], width: PERSON_SIZE, height: PERSON_SIZE }] as const),
    ['name', { ...nameInput, width: INPUT_WIDTH, height: INPUT_HEIGHT }],
    ['age', { ...ageTrack, width: AGE_TRACK_WIDTH, height: AGE_TRACK_HEIGHT }],
    ...BELTS.map((belt) => [`belt-${belt}`, belt === 'none'
      ? { ...belts[belt], width: NONE_SIZE, height: NONE_SIZE }
      : { ...belts[belt], width: BELT_WIDTH, height: BELT_HEIGHT }] as const),
    ...FLOORS.map((floor) => [`floor-${floor}`, floorArea(arrangement, floor)] as const),
    ['stop', { ...stop, height: STOP_BUTTON_HEIGHT }],
    ...PETS.map((pet) => [`pet-${pet}`, { ...pets[pet], width: pet === 'none' ? NONE_SIZE : PET_SIZE, height: pet === 'none' ? NONE_SIZE : PET_SIZE }] as const),
    ['petName', { ...petNameInput, width: INPUT_WIDTH, height: INPUT_HEIGHT }],
    ...KIMONOS.map(({ value }, index) => [`kimono-${value}`, kimonoArea(arrangement, index)] as const),
    ['ready', ready],
  ];
}

type Placement = { readonly orientation: Orientation; readonly arrangement: Arrangement; readonly scale: number; readonly left: number; readonly top: number };

// the arrangement of the window's orientation, scaled as a whole to fit below the clock strip and centred
function placement(width: number, height: number): Placement {
  const orientation = windowOrientation(width, height);
  const arrangement = ARRANGEMENTS[orientation];
  const clockStrip = clockStripHeight(width, height);
  const usableHeight = height - clockStrip;
  const scale = Math.max(0, Math.min(width / arrangement.width, usableHeight / arrangement.height, MAX_SCALE));
  return {
    orientation,
    arrangement,
    scale,
    left: (width - arrangement.width * scale) / 2,
    top: clockStrip + (usableHeight - arrangement.height * scale) / 2,
  };
}

export function characterSetupLayout(width: number, height: number): CharacterSetupLayout {
  const { orientation, arrangement, scale, left, top } = placement(width, height);
  const toWindow = (area: Area): Box => ({
    x: left + scale * (area.x - area.width / 2),
    y: top + scale * (area.y - area.height / 2),
    width: scale * area.width,
    height: scale * area.height,
  });
  const parts = unitParts(arrangement).map(([part, area]) => [part, toWindow(area)] as const);
  return {
    orientation,
    scale,
    content: { x: left, y: top, width: scale * arrangement.width, height: scale * arrangement.height },
    // unitParts lists every part once
    parts: Object.fromEntries(parts) as Record<SetupPart, Box>,
  };
}

type Choice<T> = {
  readonly value: T;
  // no picture → the choice is the "no …" box with Ø, as in the drawing
  readonly picture?: string;
  readonly tint?: number;
  readonly caption?: string;
};

type ChoiceRow<T> = {
  readonly mark: (value: T | undefined) => void;
  readonly place: (areaOf: (value: T) => Area) => void;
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

type Person = { readonly draw: (look: CharacterLook) => void; readonly follow: () => void };

type AgePicker = { readonly place: (track: Spot, shownAge: Spot, labelFontSize: number) => void };

type NameInput = { readonly element: Phaser.GameObjects.DOMElement; readonly field: HTMLInputElement };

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
    let arrangement = placement(this.scale.width, this.scale.height).arrangement;
    const question = (text: string): Phaser.GameObjects.Text => {
      const shown = this.add.text(0, 0, text, { fontFamily: 'sans-serif', fontSize: `${arrangement.labelFontSize}px`, color: BLACK });
      column.add(shown);
      return shown;
    };

    const ready = [
      this.add.rectangle(0, 0, 1, 1, WHITE_COLOR).setStrokeStyle(NONE_BORDER_WIDTH, BLACK_COLOR),
      this.add.text(0, 0, texts.ready, { fontFamily: 'sans-serif', fontSize: `${READY_FONT_SIZE}px`, color: BLACK }).setOrigin(0.5),
    ] as const;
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
        { value: 'girl', picture: GIRL.key },
        { value: 'boy', picture: BOY.key },
      ],
      (gender) => update({ gender }),
    );
    genderRow.mark(draft.gender);
    const persons = GENDERS.flatMap((gender) => {
      const body = genderRow.pictures.get(gender);
      return body === undefined ? [] : [{ gender, ...this.addPersonLayers(column, body, PERSON_LAYERS[gender]) }];
    });

    const labels: Readonly<Record<Question, Phaser.GameObjects.Text>> = {
      name: question(texts.nameQuestion),
      age: question(texts.ageQuestion),
      belt: question(texts.beltQuestion),
      floor: question(texts.floorQuestion),
      pet: question(texts.petQuestion),
      petName: question(texts.petNameQuestion),
      kimono: question(texts.kimonoQuestion),
      homeStop: question(texts.homeStopQuestion),
    };
    const nameInput = this.addNameInput(draft.name, (name) => update({ name }));
    const agePicker = this.addAgePicker(column, draft.age, (age) => update({ age }));

    const beltRow = this.addChoiceRow<Belt>(
      column,
      [
        { value: 'none' },
        { value: 'white', picture: BELT_WHITE.key },
        { value: 'grey-white', picture: BELT_GREY_WHITE.key },
      ],
      (belt) => update({ belt }),
    );
    beltRow.mark(draft.belt);

    const floorRow = this.addChoiceRow<Floor>(
      column,
      FLOORS.map((floor) => ({ value: floor, caption: String(floor) })),
      (floor) => update({ floor }),
    );
    floorRow.mark(draft.floor);

    const petNameInput = this.addNameInput(draft.petName, (petName) => update({ petName }));
    const showPetName = (pet: Pet): void => {
      const shown = pet !== 'none';
      labels.petName.setVisible(shown);
      petNameInput.element.setVisible(shown);
      if (!shown) {
        petNameInput.field.value = '';
      }
    };
    showPetName(draft.pet ?? 'none');
    const petRow = this.addChoiceRow<Pet>(
      column,
      [
        { value: 'cat', picture: PET_CAT.key },
        { value: 'dog', picture: PET_DOG.key },
        { value: 'rabbit', picture: PET_RABBIT.key },
        { value: 'none' },
      ],
      (pet) => {
        showPetName(pet);
        update(pet === 'none' ? { pet, petName: undefined } : { pet });
      },
    );
    petRow.mark(draft.pet);

    const kimonoRow = this.addChoiceRow<Kimono>(
      column,
      KIMONOS.map(({ value, tint }) => ({ value, picture: tint === undefined ? undefined : KIMONO.key, tint })),
      (kimono) => {
        update({ kimono });
        if (kimono === 'none') {
          showNotice('noKimono');
        }
      },
    );
    kimonoRow.mark(draft.kimono);

    const stopButton = this.add.rectangle(0, 0, 1, 1, WHITE_COLOR).setStrokeStyle(NONE_BORDER_WIDTH, BLACK_COLOR);
    const shownStop = this.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: `${arrangement.labelFontSize}px`, color: BLACK }).setOrigin(0.5);
    column.add([stopButton, shownStop]);
    const showStop = (): void => {
      shownStop.setText(texts.stations[homeStopOf(draft)]);
      fitTextWidth(shownStop, arrangement.labelFontSize, arrangement.stop.width * PICTURE_FILL);
    };
    // a page field always lies over the canvas
    const showInputs = (shown: boolean): void => {
      nameInput.element.setVisible(shown);
      petNameInput.element.setVisible(shown && (draft.pet ?? 'none') !== 'none');
    };
    let stopList: Phaser.GameObjects.Container | undefined;
    const openStopList = (): void => {
      stopList = this.addStopList(column, { texts, chosen: homeStopOf(draft), arrangement }, (homeStop) => {
        stopList = undefined;
        if (homeStop !== undefined) {
          update({ homeStop });
          showStop();
        }
        showInputs(true);
      });
    };
    // the finger that opens or closes the list must not touch what lies under it, so both wait until it lifts
    stopButton.setInteractive().on('pointerup', () => {
      showInputs(false);
      openStopList();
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

    // every object stays; a turn of the window only moves and resizes them, so the answers and the typed names stay
    const arrange = (): void => {
      const parts = new Map(unitParts(arrangement));
      const areaOf = (part: SetupPart): Area => parts.get(part) ?? { x: 0, y: 0, width: 0, height: 0 };
      genderRow.place(areaOf);
      for (const person of persons) {
        person.follow();
      }
      for (const [name, label] of Object.entries(labels) as [Question, Phaser.GameObjects.Text][]) {
        const spot = arrangement.labels[name];
        label.setPosition(spot.x, spot.y);
        fitTextWidth(label, arrangement.labelFontSize, spot.maxWidth);
      }
      agePicker.place(arrangement.ageTrack, arrangement.shownAge, arrangement.labelFontSize);
      beltRow.place((belt) => areaOf(`belt-${belt}`));
      floorRow.place((floor) => areaOf(`floor-${floor}`));
      petRow.place((pet) => areaOf(`pet-${pet}`));
      kimonoRow.place((kimono) => areaOf(`kimono-${kimono}`));
      const stop = areaOf('stop');
      stopButton.setPosition(stop.x, stop.y).setSize(stop.width, stop.height);
      shownStop.setPosition(stop.x, stop.y);
      showStop();
      const { x, y, width, height, textWidth } = arrangement.ready;
      ready[0].setPosition(x, y).setSize(width, height);
      ready[1].setPosition(x, y);
      fitTextWidth(ready[1], READY_FONT_SIZE, textWidth);
    };
    let arrangedFor: Orientation | undefined;
    const layOut = (width: number, height: number): void => {
      const place = placement(width, height);
      arrangement = place.arrangement;
      if (place.orientation !== arrangedFor) {
        arrangedFor = place.orientation;
        arrange();
        if (stopList !== undefined) {
          stopList.destroy();
          openStopList();
        }
      }
      const { scale, left, top } = place;
      column.setPosition(left, top).setScale(scale);
      backdrop.layOut(width, height, cardAround({ x: left, y: top, width: arrangement.width * scale, height: arrangement.height * scale }, width, height));
      for (const [element, spot] of [[nameInput.element, arrangement.nameInput], [petNameInput.element, arrangement.petNameInput]] as const) {
        element.setPosition(left + scale * spot.x, top + scale * spot.y).setScale(scale);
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
    const shown: {
      readonly value: T;
      readonly hit: Phaser.GameObjects.Rectangle;
      readonly image?: Phaser.GameObjects.Image;
      readonly mark?: Phaser.GameObjects.Text;
      readonly frame: Phaser.GameObjects.Rectangle;
    }[] = [];
    const pictures = new Map<T, Phaser.GameObjects.Image>();
    const mark = (value: T | undefined): void => {
      for (const other of shown) {
        other.frame.setVisible(other.value === value);
      }
    };
    for (const choice of choices) {
      const hit = this.add.rectangle(0, 0, 1, 1, WHITE_COLOR);
      column.add(hit);
      let image: Phaser.GameObjects.Image | undefined;
      let sign: Phaser.GameObjects.Text | undefined;
      if (choice.picture !== undefined) {
        image = this.add.image(0, 0, choice.picture);
        if (choice.tint !== undefined) {
          image.setTint(choice.tint);
        }
        column.add(image);
        pictures.set(choice.value, image);
      } else {
        hit.setStrokeStyle(NONE_BORDER_WIDTH, BLACK_COLOR);
        const fontSize = choice.caption === undefined ? NONE_FONT_SIZE : CAPTION_FONT_SIZE;
        sign = this.add.text(0, 0, choice.caption ?? NONE_MARK, { fontFamily: 'sans-serif', fontSize: `${fontSize}px`, color: BLACK }).setOrigin(0.5);
        column.add(sign);
      }
      const frame = this.add.rectangle(0, 0, 1, 1).setStrokeStyle(FRAME_WIDTH, BLACK_COLOR).setVisible(false);
      column.add(frame);
      shown.push({ value: choice.value, hit, image, mark: sign, frame });
      hit.setInteractive().on('pointerdown', () => {
        mark(choice.value);
        onPick(choice.value);
      });
    }
    const place = (areaOf: (value: T) => Area): void => {
      for (const { value, hit, image, mark: sign, frame } of shown) {
        const { x, y, width, height } = areaOf(value);
        hit.setPosition(x, y).setSize(width, height);
        image?.setPosition(x, y).setDisplaySize(width * PICTURE_FILL, height * PICTURE_FILL);
        sign?.setPosition(x, y);
        frame.setPosition(x, y).setSize(width + FRAME_WIDTH, height + FRAME_WIDTH);
      }
    };
    return { mark, place, pictures };
  }

  // over the whole content, until the player taps a stop, or beside them to keep the old one
  private addStopList(
    column: Phaser.GameObjects.Container,
    { texts, chosen, arrangement }: { readonly texts: Texts; readonly chosen: Station; readonly arrangement: Arrangement },
    onClose: (stop: Station | undefined) => void,
  ): Phaser.GameObjects.Container {
    const list = this.add.container(0, 0);
    column.add(list);
    const { width, height, stopList } = arrangement;
    const close = (stop: Station | undefined): void => {
      list.destroy();
      onClose(stop);
    };
    const question = this.add
      .text(width / 2, stopList.questionY, texts.homeStopQuestion, { fontFamily: 'sans-serif', fontSize: `${STOP_LIST_FONT_SIZE}px`, color: BLACK })
      .setOrigin(0.5);
    fitTextWidth(question, STOP_LIST_FONT_SIZE, width * PICTURE_FILL);
    const sheet = this.add.rectangle(width / 2, height / 2, width, height, WHITE_COLOR).setInteractive();
    list.add([sheet.on('pointerup', () => close(undefined)), question]);
    HOME_STOPS.forEach((stop, index) => {
      const x = stopList.x + Math.floor(index / stopList.rows) * stopList.stepX;
      const y = stopList.y + (index % stopList.rows) * stopList.stepY;
      const button = this.add
        .rectangle(x, y, stopList.width, STOP_LIST_HEIGHT, WHITE_COLOR)
        .setStrokeStyle(stop === chosen ? FRAME_WIDTH : NONE_BORDER_WIDTH, BLACK_COLOR)
        .setInteractive()
        .on('pointerup', () => close(stop));
      const name = this.add
        .text(x, y, texts.stations[stop], { fontFamily: 'sans-serif', fontSize: `${STOP_LIST_FONT_SIZE}px`, color: BLACK })
        .setOrigin(0.5);
      fitTextWidth(name, STOP_LIST_FONT_SIZE, stopList.width * PICTURE_FILL);
      list.add([button, name]);
    });
    return list;
  }

  private addPersonLayers(
    column: Phaser.GameObjects.Container,
    body: Phaser.GameObjects.Image,
    layers: PersonLayers,
  ): Person {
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
    const draw = (look: CharacterLook): void => {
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
    // the choice row sizes the body as a full-size picture when it places it, so the age size goes back on after it
    const follow = (): void => {
      for (const image of all) {
        image.setPosition(body.x, body.y);
      }
      resize();
    };
    return { draw, follow };
  }

  private addAgePicker(column: Phaser.GameObjects.Container, savedAge: number | undefined, onPick: (age: number) => void): AgePicker {
    const textStyle = { fontFamily: 'sans-serif', color: BLACK };
    const shownAge = this.add.text(0, 0, '?', textStyle).setOrigin(1, 0);
    const track = this.add.rectangle(0, 0, AGE_TRACK_WIDTH, AGE_TRACK_HEIGHT, WHITE_COLOR);
    const line = this.add.rectangle(0, 0, AGE_TRACK_WIDTH, AGE_LINE_HEIGHT, BLACK_COLOR);
    const knob = this.add.circle(0, 0, AGE_KNOB_RADIUS, BLACK_COLOR).setVisible(false);
    const youngest = this.add.text(0, 0, String(AGE_MIN), textStyle).setOrigin(0.5, 0);
    const oldest = this.add.text(0, 0, String(AGE_MAX), textStyle).setOrigin(0.5, 0);
    column.add([track, line, knob, shownAge, youngest, oldest]);
    let age = savedAge;
    const show = (): void => {
      if (age === undefined) {
        return;
      }
      shownAge.setText(String(age));
      knob.setPosition(track.x - AGE_TRACK_WIDTH / 2 + ((age - AGE_MIN) / (AGE_MAX - AGE_MIN)) * AGE_TRACK_WIDTH, track.y).setVisible(true);
    };
    const pick = (localX: number): void => {
      const share = Phaser.Math.Clamp(localX / AGE_TRACK_WIDTH, 0, 1);
      age = Math.round(AGE_MIN + share * (AGE_MAX - AGE_MIN));
      show();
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
    return {
      place: (spot, shownAgeSpot, fontSize) => {
        const trackLeft = spot.x - AGE_TRACK_WIDTH / 2;
        track.setPosition(spot.x, spot.y);
        line.setPosition(spot.x, spot.y);
        shownAge.setPosition(shownAgeSpot.x, shownAgeSpot.y).setFontSize(`${fontSize}px`);
        youngest.setPosition(trackLeft, spot.y + AGE_TRACK_HEIGHT / 2).setFontSize(`${fontSize}px`);
        oldest.setPosition(trackLeft + AGE_TRACK_WIDTH, spot.y + AGE_TRACK_HEIGHT / 2).setFontSize(`${fontSize}px`);
        show();
      },
    };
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
