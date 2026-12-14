import type * as Phaser from 'phaser';

import { CLUB_FLOOR, DOOR, SCHOOL_WALLPAPER } from '../assets';
import type { BjjSequence } from '../bjj-training';
import { GAME_CLOCK_KEY, MINUTE_MS } from '../game-clock';
import type { InventoryEntry } from '../inventory';
import type { Language } from '../language';
import { showNotice } from '../notices';
import { arriveAtSchool, completeSchoolLesson, readSchoolTime, SCHOOL_OPEN_MS, SCHOOL_PLACE, schoolDayAt, type SchoolArea, type SchoolClock, type SchoolDay } from '../school-day';
import { fitTextWidth, TEXTS } from '../texts';
import { bjjStage, type BjjLesson, type BjjLessonParams, startBjjLesson } from './bjj-training';
import { clockPlace, clockStripHeight } from './clock-place';
import { inventoryLayout } from './inventory-bar';
import { type Box, DOOR_BOX, FLOOR_BOX, leftDoorBox, ROOM_HEIGHT, roomScale, WALLPAPER_BOX, wallAndFloorTiles } from './room-geometry';

const SCHOOL_DAY_KEY = 'school-day';
const DAY_MS = 1_440 * MINUTE_MS;
const MORNING = { totalMs: 8 * 60 * MINUTE_MS, elapsedMs: 0, mode: 'solo' } as const;
const TEXT_STYLE = { fontFamily: 'sans-serif', color: '#172334', backgroundColor: 'rgba(255,255,255,0.9)', align: 'center', padding: { x: 6, y: 4 } };

const SEQUENCES: readonly BjjSequence[] = [
  ['frame', 'hip-escape', 'technical-stand-up'],
  ['bridge', 'hip-escape', 'technical-stand-up'],
  ['frame', 'bridge', 'hip-switch'],
  ['hip-switch', 'frame', 'hip-escape'],
  ['bridge', 'hip-switch', 'technical-stand-up'],
];

export const SCHOOL_SIZE = { width: 400, height: 280 };
export const SCHOOL_SIZES = { wallpaper: WALLPAPER_BOX, floor: FLOOR_BOX, leftDoor: DOOR_BOX };

export function schoolBuildingBox(width: number, height: number): Box {
  const scale = roomScale(width, height);
  return { x: (width - SCHOOL_SIZE.width * scale) / 2, y: height * FLOOR_BOX.y / ROOM_HEIGHT - SCHOOL_SIZE.height * scale, width: SCHOOL_SIZE.width * scale, height: SCHOOL_SIZE.height * scale };
}

export function schoolDoorBox(width: number, height: number): Box {
  const scale = roomScale(width, height);
  const building = schoolBuildingBox(width, height);
  return { x: building.x + 158 * scale, y: building.y + 168 * scale, width: 84 * scale, height: 112 * scale };
}

export function schoolPictures(): readonly { readonly part: keyof typeof SCHOOL_SIZES; readonly asset: { readonly key: string; readonly url: string } }[] {
  return [{ part: 'wallpaper', asset: SCHOOL_WALLPAPER }, { part: 'floor', asset: CLUB_FLOOR }, { part: 'leftDoor', asset: DOOR }];
}

export function schoolLayout(width: number, height: number): Readonly<Record<keyof typeof SCHOOL_SIZES, Box>> {
  return { ...wallAndFloorTiles(width, height), leftDoor: leftDoorBox(width, height) };
}

export function addSchoolGoal(scene: Phaser.Scene, language: Language): { readonly show: (visible: boolean) => void; readonly destroy: () => void } {
  const texts = TEXTS[language].school;
  const label = scene.add.text(0, 0, `${texts.name} · ${texts.arriveBy}`, TEXT_STYLE).setOrigin(0.5).setDepth(1);
  let laidOut = '';
  return {
    show: (visible) => {
      const { width, height } = scene.scale;
      label.setVisible(visible && width > 0 && height > 0);
      if (width <= 0 || height <= 0) {
        laidOut = '';
        return;
      }
      const size = `${width}x${height}`;
      if (size === laidOut) return;
      laidOut = size;
      const fontSize = Math.min(Math.max(18 * roomScale(width, height), 12), 18);
      label.setPosition(width / 2, clockStripHeight(width, height) - 4 - 1.25 * fontSize / 2);
      fitTextWidth(label, fontSize, clockPlace(width, height).maxWidth);
    },
    destroy: () => label.destroy(),
  };
}

export type SchoolInteractionTarget = {
  readonly id: string;
  readonly box: Box;
  readonly use: () => void;
};

export type SchoolVisitParams = Pick<BjjLessonParams, 'language' | 'player' | 'onStart'> & {
  readonly area?: SchoolArea;
  readonly near?: (box: Box) => boolean;
  readonly acquire?: (entry: InventoryEntry) => boolean;
  readonly itemBusy?: () => boolean;
  readonly onAreaChange?: (area: SchoolArea) => void;
};

export type SchoolVisit = BjjLesson & {
  readonly area: SchoolArea;
  readonly seat: Box | undefined;
  readonly targets: () => readonly SchoolInteractionTarget[];
};

export function startSchoolVisit(scene: Phaser.Scene, { language, player, onStart }: SchoolVisitParams): SchoolVisit {
  const texts = TEXTS[language].school;
  const clock: SchoolClock | undefined = scene.registry.get(GAME_CLOCK_KEY);
  const firstTime = clock === undefined ? MORNING : readSchoolTime(clock);
  let day = arriveAtSchool(schoolDayAt(firstTime, scene.registry.get(SCHOOL_DAY_KEY)), firstTime);
  let index: 0 | 1 | 2 | 3 | 4 = day.phase === 'attending' ? day.completed : 0;
  let credited = day.phase === 'complete';
  let generation = 0;
  let settingsPaused = false;
  let suspended = false;
  let lesson: BjjLesson;
  const label = scene.add.text(0, 0, '', TEXT_STYLE).setOrigin(0.5).setDepth(2).setData('place', SCHOOL_PLACE);
  const next = scene.add.rectangle(0, 0, 1, 1, 0xffffff).setStrokeStyle(2, 0x172334).setDepth(3).setVisible(false);
  const nextLabel = scene.add.text(0, 0, texts.next, TEXT_STYLE).setOrigin(0.5).setDepth(4).setVisible(false);
  const controls = (): { readonly command: Box; readonly action: { readonly x: number; readonly y: number }; readonly summaryY: number } => {
    const { width, height } = scene.scale;
    const actionWidth = Math.min(160, width - 16);
    const commandWidth = Math.min(300, Math.max(44, width - 24 - actionWidth));
    const left = (width - commandWidth - 8 - actionWidth) / 2;
    const summaryHeight = label.displayHeight + 8;
    const y = Math.max(clockStripHeight(width, height) + 8 + summaryHeight + 8 + 22,
      Math.min(bjjStage(width, height).commandY, (inventoryLayout(width, height)[0]?.y ?? height) - 5 - 24 - 8 - 22));
    return {
      command: { x: left, y: y - 22, width: commandWidth, height: 44 },
      action: { x: left + commandWidth + 8 + actionWidth / 2, y },
      summaryY: y - 22 - 8 - summaryHeight / 2,
    };
  };

  const synchronize = (): boolean => {
    const time = clock === undefined ? MORNING : readSchoolTime(clock);
    const updated = schoolDayAt(time, day);
    day = arriveAtSchool(updated, time);
    scene.registry.set?.(SCHOOL_DAY_KEY, day);
    if (updated.phase === 'travelling') {
      generation += 1;
      index = 0;
      credited = false;
      lesson.destroy();
      lesson = makeLesson();
    }
    const open = time.totalMs % DAY_MS >= SCHOOL_OPEN_MS;
    const mustSuspend = settingsPaused || (!open && lesson.active);
    if (mustSuspend !== suspended) {
      suspended = mustSuspend;
      if (suspended) { lesson.pause(); lesson.layOut(); }
      else lesson.resume();
    }
    return open;
  };
  const makeLesson = (): BjjLesson => {
    const token = generation;
    const lessonIndex = index;
    return startBjjLesson(scene, {
      language, player, onStart,
      ready: () => !credited && day.phase === 'attending',
      sequence: SEQUENCES[lessonIndex],
      lessonLabel: () => `${texts.lessons} ${day.phase === 'travelling' ? 0 : day.completed} / 5 · ${texts.lesson} ${lessonIndex + 1} / 5`,
      startPlace: () => controls().command,
      beforeStart: () => {
        const open = synchronize();
        if (token !== generation) {
          if (open) lesson.begin();
          else showNotice('schoolWait');
          return false;
        }
        if (open) return true;
        showNotice('schoolWait');
        return false;
      },
      onComplete: () => {
        synchronize();
        if (token !== generation) return;
        day = completeSchoolLesson(day, lessonIndex);
        credited = true;
        scene.registry.set?.(SCHOOL_DAY_KEY, day);
      },
    });
  };
  const layOut = (): void => {
    const { width, height } = scene.scale;
    const scale = roomScale(width, height);
    const completed = day.phase === 'travelling' ? 0 : day.completed;
    const arrival = day.phase === 'travelling' ? '' : texts[day.arrival];
    label.setText(day.phase === 'complete'
      ? `${texts.name} · ${texts.complete}`
      : `${texts.name} · ${arrival}\n${texts.lessons} ${completed} / 5 · ${texts.lesson} ${index + 1} / 5`)
      .setVisible(scale > 0 && !lesson.active);
    if (scale > 0) fitTextWidth(label, Math.min(20, 18 * scale), Math.max(1, width - 24 * scale));
    const { command, summaryY } = controls();
    label.setPosition(width / 2, summaryY);
    const showNext = credited && day.phase === 'attending' && scale > 0;
    next.setPosition(command.x + command.width / 2, command.y + command.height / 2).setDisplaySize(command.width, command.height).setVisible(showNext);
    nextLabel.setPosition(command.x + command.width / 2, command.y + command.height / 2).setVisible(showNext);
    if (showNext && !settingsPaused) next.setInteractive();
    else next.disableInteractive();
    if (scale > 0) fitTextWidth(nextLabel, 18, command.width - 16);
    lesson.layOut();
  };
  lesson = makeLesson();
  next.on('pointerdown', () => {
    if (settingsPaused || !credited) return;
    if (!synchronize()) { showNotice('schoolWait'); return; }
    if (day.phase !== 'attending') return;
    index = day.completed;
    generation += 1;
    credited = false;
    lesson.destroy();
    lesson = makeLesson();
    lesson.begin();
    layOut();
  });
  scene.registry.set?.(SCHOOL_DAY_KEY, day);
  layOut();
  return {
    area: 'hall',
    seat: undefined,
    targets: () => [],
    get active() { return lesson.active; },
    get shown() { return lesson.shown; },
    get summaryTop() { return label.y - label.displayHeight / 2; },
    get itemActionPlace() { return controls().action; },
    get state() { return lesson.state; },
    begin: () => { lesson.begin(); layOut(); },
    passTime: (ms) => { synchronize(); lesson.passTime(ms); layOut(); },
    layOut: () => { synchronize(); layOut(); },
    playerPlace: () => lesson.playerPlace(),
    pause: () => { settingsPaused = true; suspended = true; lesson.pause(); lesson.layOut(); next.disableInteractive(); },
    resume: () => { settingsPaused = false; synchronize(); layOut(); },
    destroy: () => { generation += 1; lesson.destroy(); label.destroy(); next.destroy(); nextLabel.destroy(); },
  };
}
