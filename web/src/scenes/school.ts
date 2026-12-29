import type * as Phaser from 'phaser';

import { BJJ_MOVE_PICTURES, CLUB_FLOOR, DOOR, SCHOOL_WALLPAPER } from '../assets';
import type { BjjMove, BjjPractice } from '../bjj-training';
import { clockTime, timeText, GAME_CLOCK_KEY, MINUTE_MS } from '../game-clock';
import type { InventoryEntry } from '../inventory';
import type { Language } from '../language';
import type { SchoolDomainState } from '../meet/gameplay';
import { showNotice } from '../notices';
import { arriveAtSchool, completeSchoolLesson, readSchoolTime, SCHOOL_OPEN_MS, schoolDayAt, schoolSlotAt, type SchoolArea, type SchoolClock, type SchoolLessonIndex } from '../school-day';
import { answerSchoolQuestion, continueSchoolLesson, schoolLessonAt, startSchoolLesson, type SchoolAnswerIndex, type SchoolLessonStage } from '../school-lesson';
import { fitTextWidth, TEXTS } from '../texts';
import { type BjjLesson, type BjjLessonParams, startBjjLesson } from './bjj-training';
import { BUTTON_INSET, BUTTON_RADIUS, type ButtonPlace } from './button-place';
import { clockPlace, clockStripHeight } from './clock-place';
import { pushUpButtonPlace } from './club';
import { bjjActorPlace, addBjjCoach } from './bjj-movement';
import { characterLook } from '../character-look';
import { schoolRoomBoxes, addSchoolEnvironment, type SchoolObject } from './school-environment';
import { type Box, DOOR_BOX, FLOOR_BOX, leftDoorBox, ROOM_HEIGHT, roomScale, WALLPAPER_BOX, wallAndFloorTiles } from './room-geometry';

const SCHOOL_DAY_KEY = 'school-day';
const DAY_MS = 1_440 * MINUTE_MS;
const MORNING = { totalMs: 8 * 60 * MINUTE_MS, elapsedMs: 0, mode: 'solo' } as const;
const TEXT_STYLE = { fontFamily: 'sans-serif', color: '#172334', backgroundColor: 'rgba(255,255,255,0.9)', align: 'center', padding: { x: 6, y: 4 } };
const HAND_TARGET_SIZE = 44;
const CAFE_ACTION_GAP = 8;
// in room units, between the middles of two hall doors
const HALL_DOOR_SPACING = 200;
const HALL_DOORS = ['classroomA', 'classroomB', 'cafe'] as const;
type HallDoor = (typeof HALL_DOORS)[number];
// the door labels fit at 12 px in every reference window; only a window smaller than those shrinks a long word further
const SMALLEST_LABEL_FONT_SIZE = 9;
const isHallDoor = (id: SchoolObject): id is HallDoor => (HALL_DOORS as readonly SchoolObject[]).includes(id);

export const SCHOOL_SIZE = { width: 400, height: 280 };
export const SCHOOL_SIZES = { wallpaper: WALLPAPER_BOX, floor: FLOOR_BOX, leftDoor: DOOR_BOX };

// the labels of the hall doors take the door spacing, so a long word keeps 12 px; when the window edge pushes the
// last one aside, the others move with it and stay apart
function hallDoorLabels(width: number, boxes: Readonly<Record<SchoolObject, Box>>, scale: number): Readonly<Record<HallDoor, { readonly x: number; readonly width: number }>> {
  const labelWidth = Math.max(44, Math.min(150, HALL_DOOR_SPACING * scale - CAFE_ACTION_GAP));
  const lefts = HALL_DOORS.map((id) => Math.max(8, Math.min(width - 8 - labelWidth, boxes[id].x + boxes[id].width / 2 - labelWidth / 2)));
  for (let index = lefts.length - 2; index >= 0; index -= 1) {
    lefts[index] = Math.min(lefts[index]!, lefts[index + 1]! - CAFE_ACTION_GAP - labelWidth);
  }
  const label = (index: number): { readonly x: number; readonly width: number } => ({ x: lefts[index]!, width: labelWidth });
  return { classroomA: label(0), classroomB: label(1), cafe: label(2) };
}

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
  // moves a hand off the attack and defense buttons, clear of the other hands
  readonly clearHand?: (place: ButtonPlace, others: readonly ButtonPlace[]) => ButtonPlace;
  readonly acquire?: (entry: InventoryEntry) => boolean;
  readonly itemBusy?: () => boolean;
  readonly onAreaChange?: (area: SchoolArea) => void;
  readonly managed?: {
    readonly useTarget: (targetId: SchoolObject) => void;
    readonly answer: (index: SchoolAnswerIndex) => void;
    readonly cont: () => void;
    readonly choose: (move: BjjMove) => void;
    readonly replay: () => void;
    readonly close: () => void;
    readonly serve: (snack: 'apple' | 'milk') => void;
    readonly review: () => void;
  };
};

export type SchoolVisit = BjjLesson & {
  readonly area: SchoolArea;
  readonly seat: Box | undefined;
  readonly washing: boolean;
  readonly targets: () => readonly SchoolInteractionTarget[];
  readonly syncSchool?: (state: SchoolDomainState, extras: { readonly seated: boolean; readonly washMs?: number; readonly gameTimeMs: number }) => void;
};

export function startSchoolVisit(scene: Phaser.Scene, { language, player, onStart, area = 'hall', near, clearHand, acquire, itemBusy, onAreaChange, managed }: SchoolVisitParams): SchoolVisit {
  const texts = TEXTS[language].school;
  const clock: SchoolClock | undefined = scene.registry.get(GAME_CLOCK_KEY);
  let time = clock === undefined ? MORNING : readSchoolTime(clock);
  let day = arriveAtSchool(schoolDayAt(time, scene.registry.get(SCHOOL_DAY_KEY)), time);
  let stage: SchoolLessonStage = { phase: 'idle' };
  let drill: BjjLesson | undefined;
  let paused = false;
  let suspended = false;
  let retired = false;
  let generation = 0;
  let revision = false;
  let seated = false;
  let serving = false;
  let leaving = false;
  let washMs: number | undefined;
  let refusal: { readonly text: string; readonly ms: number } | undefined;
  let laidOut = '';
  const environment = addSchoolEnvironment(scene, area);
  const questionCoach = addBjjCoach(scene, -0.5);
  const status = scene.add.text(0, 0, '', TEXT_STYLE).setOrigin(0.5, 0).setDepth(2);
  const board = scene.add.text(0, 0, '', TEXT_STYLE).setOrigin(0.5, 0).setDepth(-1.5);
  const prompt = scene.add.text(0, 0, '', { ...TEXT_STYLE, fontSize: '14px' }).setOrigin(0.5, 0).setDepth(4);
  const handDrawing = scene.add.graphics().setDepth(2);
  const command = (words: string, use: () => void) => {
    const hit = scene.add.rectangle(0, 0, 1, 1, 0xfffdf4).setStrokeStyle(2, 0x557f99).setDepth(3).setVisible(false);
    const label = scene.add.text(0, 0, words, { fontFamily: 'sans-serif', color: '#172334', align: 'center', fontSize: '14px' }).setOrigin(0.5).setDepth(4).setVisible(false);
    hit.on('pointerdown', use);
    return { hit, label, use };
  };
  const place = (button: ReturnType<typeof command>, box: Box, visible: boolean, enabled = visible): void => {
    button.hit.setPosition(box.x + box.width / 2, box.y + box.height / 2).setSize(box.width, box.height).setDisplaySize(box.width, box.height).setVisible(visible);
    button.label.setPosition(box.x + box.width / 2, box.y + box.height / 2).setWordWrapWidth(Math.max(1, box.width - 12), true).setVisible(visible);
    if (enabled && visible) button.hit.setInteractive(); else button.hit.disableInteractive();
  };
  const active = (): boolean => stage.phase === 'question' || stage.phase === 'feedback' || (stage.phase === 'drill' && drill?.active === true);
  const synchronize = (): void => {
    if (retired || managed !== undefined) return;
    time = clock === undefined ? MORNING : readSchoolTime(clock);
    const updated = schoolDayAt(time, day);
    day = arriveAtSchool(updated, time);
    if (updated.phase === 'travelling') {
      generation += 1;
      stage = { phase: 'idle' };
      drill?.destroy(); drill = undefined;
      revision = false;
    }
    scene.registry.set?.(SCHOOL_DAY_KEY, day);
    const blocked = paused || time.totalMs % DAY_MS < SCHOOL_OPEN_MS;
    if (blocked !== suspended) {
      suspended = blocked;
      if (suspended) drill?.pause(); else drill?.resume();
    }
  };
  const ready = (): boolean => !retired && !paused && !leaving && scene.scale.width > 0 && scene.scale.height > 0;
  const guard = (id: SchoolObject): boolean => {
    synchronize();
    if (!ready()) return false;
    if (seated && id !== 'seat') { showNotice('getUp'); return false; }
    if (serving && id !== 'counter') { showNotice('closePractice'); return false; }
    if (active()) { showNotice('closePractice'); return false; }
    if (!seated && !near?.(schoolRoomBoxes(scene.scale.width, scene.scale.height)[id])) { showNotice('comeCloser'); return false; }
    return true;
  };
  const beginAt = (lessonIndex: SchoolLessonIndex, review: boolean): void => {
    synchronize();
    if (!ready() || active()) return;
    if (itemBusy?.()) { showNotice('inventoryBusy'); return; }
    if (seated) { showNotice('getUp'); return; }
    if (time.totalMs % DAY_MS < SCHOOL_OPEN_MS) { showNotice('schoolWait'); return; }
    if (area !== schoolLessonAt(lessonIndex).classroom) {
      refusal = { text: `${texts.wrongClassroom}\n${texts.areas[schoolLessonAt(lessonIndex).classroom]} · ${timeText(clockTime(schoolSlotAt(time, lessonIndex).startsAtMs))}`, ms: 0 };
      layOut(); return;
    }
    if (!near?.(schoolRoomBoxes(scene.scale.width, scene.scale.height).teacher)) { showNotice('comeCloser'); return; }
    if (schoolSlotAt(time, lessonIndex).phase === 'before') {
      refusal = { text: `${texts.nextAt} ${timeText(clockTime(schoolSlotAt(time, lessonIndex).startsAtMs))} · ${texts.areas[area]}`, ms: 0 };
      layOut(); return;
    }
    revision = review;
    serving = false;
    generation += 1;
    drill?.destroy(); drill = undefined;
    stage = startSchoolLesson(lessonIndex);
    onStart();
    layOut();
  };
  const begin = (): void => {
    if (managed !== undefined) {
      if (guard('teacher')) managed.useTarget('teacher');
      return;
    }
    synchronize();
    if (day.phase === 'attending') beginAt(day.completed, false);
  };
  const close = command(TEXTS[language].bjj.close, () => {
    if (!ready()) return;
    if (managed !== undefined) { managed.close(); return; }
    generation += 1;
    stage = { phase: 'idle' }; serving = false;
    drill?.destroy(); drill = undefined;
    layOut();
  });
  const advance = command(texts.continue, () => {
    if (managed !== undefined) {
      if (ready() && !suspended && stage.phase === 'feedback') managed.cont();
      return;
    }
    synchronize();
    if (!ready() || suspended || stage.phase !== 'feedback') return;
    stage = continueSchoolLesson(stage);
    if (stage.phase === 'drill') {
      const index = stage.lessonIndex;
      const token = generation;
      drill = startBjjLesson(scene, {
        language, player, onStart: () => undefined, ready: () => stage.phase === 'drill', sequence: schoolLessonAt(index).sequence,
        lessonLabel: () => `${texts.lesson} ${index + 1} / 5`,
        onComplete: () => {
          synchronize();
          if (token !== generation || stage.phase !== 'drill') return;
          stage = { phase: 'complete', lessonIndex: index };
          if (!revision) day = completeSchoolLesson(day, index);
          scene.registry.set?.(SCHOOL_DAY_KEY, day);
        },
      });
      drill.begin();
    }
    layOut();
  });
  const choices = ([0, 1, 2] as const).map((index) => ({
    ...command('', () => {
      if (managed !== undefined) {
        if (ready() && !suspended && stage.phase === 'question') managed.answer(index);
        return;
      }
      synchronize();
      if (!ready() || suspended || stage.phase !== 'question') return;
      stage = answerSchoolQuestion(stage, index);
      layOut();
    }),
    picture: scene.add.image(0, 0, BJJ_MOVE_PICTURES.frame.key).setDepth(4).setVisible(false),
  }));
  const go = (destination: SchoolArea, id: SchoolObject): void => {
    if (!guard(id)) return;
    if (managed !== undefined) { managed.useTarget(id); return; }
    serving = false;
    leaving = true;
    onAreaChange?.(destination);
    layOut();
  };
  const objects: readonly { readonly id: SchoolObject; readonly button: ReturnType<typeof command> }[] = area === 'hall'
    ? (['classroomA', 'classroomB', 'cafe'] as const).map((id) => ({ id, button: command(texts.areas[id], () => go(id, id)) }))
    : [
      { id: 'hall', button: command(texts.areas.hall, () => go('hall', 'hall')) },
      ...(area === 'cafe' ? [
        { id: 'counter' as const, button: command(texts.takeSnack, () => { if (guard('counter')) { if (managed !== undefined) managed.useTarget('counter'); else { serving = true; layOut(); } } }) },
        { id: 'seat' as const, button: command(texts.sit, () => { if (guard('seat')) { if (managed !== undefined) managed.useTarget('seat'); else { seated = !seated; serving = false; layOut(); } } }) },
        { id: 'sink' as const, button: command(texts.washHands, () => { if (guard('sink') && washMs === undefined) { if (managed !== undefined) managed.useTarget('sink'); else { washMs = 0; layOut(); } } }) },
      ] : [{ id: 'teacher' as const, button: command(texts.teacher, begin) }]),
    ];
  const snacks = (['apple', 'milk'] as const).map((item) => command(TEXTS[language].inventory.items[item], () => {
    if (!serving || !guard('counter')) return;
    if (itemBusy?.()) { showNotice('inventoryBusy'); return; }
    if (managed !== undefined) { managed.serve(item); return; }
    if (acquire?.({ item })) serving = false;
    layOut();
  }));
  const review = command(texts.review, () => {
    if (managed !== undefined) { managed.review(); return; }
    const completed = day.phase === 'travelling' ? 0 : day.completed;
    const previous = ([4, 3, 2, 1, 0] as const).find((index) => index < completed && schoolLessonAt(index).classroom === area);
    if (previous !== undefined) beginAt(previous, true);
  });
  const worldHits = objects.map(({ id, button }) => ({
    id, button, hit: scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.001).setDepth(-0.9).on('pointerdown', button.use),
    handHit: scene.add.rectangle(0, 0, HAND_TARGET_SIZE, HAND_TARGET_SIZE, 0xffffff, 0.001).setDepth(2).on('pointerdown', button.use),
  }));
  const targets = (): readonly SchoolInteractionTarget[] => {
    if (!ready() || active() || serving || (managed !== undefined && stage.phase === 'complete')) return [];
    const boxes = schoolRoomBoxes(scene.scale.width, scene.scale.height);
    return objects.filter(({ id }) => seated ? id === 'seat' : near?.(boxes[id])).map(({ id, button }) => ({
      id, box: boxes[id], use: button.use,
    }));
  };
  const layOut = (): void => {
    const { width, height } = scene.scale;
    const visible = !retired && width > 0 && height > 0;
    const top = Math.max(clockStripHeight(width, height) + 8, height < 420 ? 70 : 0);
    const boxes = schoolRoomBoxes(width, height);
    const completed = day.phase === 'travelling' ? 0 : day.completed;
    const next = schoolSlotAt(time, day.phase === 'attending' ? day.completed : 4);
    const currentSlot = ([4, 3, 2, 1, 0] as const).map((index) => schoolSlotAt(time, index)).find((slot) => slot.phase !== 'before');
    const question = stage.phase === 'question' || stage.phase === 'feedback';
    const completeClose = managed !== undefined && stage.phase === 'complete';
    const overlay = serving || completeClose;
    const normal = visible && !active();
    const wanted = JSON.stringify([width, height, stage.phase, stage.phase === 'feedback' ? stage.answerIndex : '', 'lessonIndex' in stage ? stage.lessonIndex : '',
      day.day, day.phase, completed, Math.floor(time.totalMs / MINUTE_MS), paused, suspended, seated, serving, leaving, washMs !== undefined, refusal?.text,
      objects.map(({ id }) => near?.(boxes[id]) === true)]);
    if (wanted === laidOut) { if (washMs !== undefined) environment.show(normal, washMs); return; }
    laidOut = wanted;
    environment.show(normal, washMs);
    const scale = roomScale(width, height);
    const settingsBottom = (BUTTON_INSET + BUTTON_RADIUS) * scale + CAFE_ACTION_GAP;
    const hallLabelWidth = Math.max(44, Math.min(140, boxes.hall.width));
    const hallRight = Math.max(8, Math.min(width - 8 - hallLabelWidth, boxes.hall.x + boxes.hall.width / 2 - hallLabelWidth / 2)) + hallLabelWidth;
    const compact = width < 600 || height < 420;
    const arrival = day.phase === 'travelling' ? texts.arriveBy : texts[day.arrival];
    const landscapeStatusLeft = area === 'hall' ? (top < settingsBottom ? settingsBottom : 8) : hallRight + CAFE_ACTION_GAP;
    const landscapeStatusMaxW = Math.max(80, width - 168 - CAFE_ACTION_GAP - landscapeStatusLeft);
    status.setText(refusal?.text ?? (day.phase === 'complete' ? texts.complete : `${compact ? arrival : `${texts.areas[area]} · ${arrival} · ${currentSlot?.phase === 'break' ? texts.break : texts.lessons}`} ${completed} / 5\n${time.totalMs % DAY_MS >= SCHOOL_OPEN_MS + 250 * MINUTE_MS ? texts.catchUp : `${texts.nextAt} ${timeText(clockTime(next.startsAtMs))} · ${compact ? texts.areas[next.classroom].split(' ').at(-1) : texts.areas[next.classroom]}`}`))
      .setBackgroundColor(refusal === undefined ? 'rgba(255,255,255,0.9)' : '#fff1a8')
      .setPosition(height < 420 ? landscapeStatusLeft + landscapeStatusMaxW / 2 : width / 2, top)
      .setFontSize(height < 420 ? 12 : 14)
      .setWordWrapWidth(Math.max(1, height < 420 ? landscapeStatusMaxW - 12 : width - 24), true)
      .setVisible(normal && !serving);
    if (height < 420) fitTextWidth(status, 12, Math.max(1, landscapeStatusMaxW - 1));
    const portraitRowY = clockStripHeight(width, height) + 76 + Math.max(44, Math.min(56, width / 10)) + 27;
    const doorLabels = hallDoorLabels(width, boxes, scale);
    const landscapeBoardMaxW = Math.max(60, doorLabels.classroomA.x - CAFE_ACTION_GAP - 8);
    board.setText(`${texts.timetable}${width < 600 || height < 420 ? ' · ' : '\n'}${([0, 1, 2, 3, 4] as const).map((index) => {
      const slot = schoolSlotAt(time, index);
      return width < 600 || height < 420 ? `${timeText(clockTime(slot.startsAtMs))} ${texts.areas[slot.classroom].split(' ').at(-1)}`
        : `${index < completed ? '✓' : index + 1} · ${timeText(clockTime(slot.startsAtMs))} · ${texts.areas[slot.classroom]}`;
    }).join(width < 600 || height < 420 ? ' · ' : '\n')}`)
      .setPosition(height < 420 ? 8 + landscapeBoardMaxW / 2 : width / 2, height < 420 ? top + 46 : width < 600 ? portraitRowY : top + 50)
      .setFontSize(compact ? 12 : 14)
      .setWordWrapWidth(Math.max(1, height < 420 ? landscapeBoardMaxW - 12 : width < 600 ? width - 24 : width - 130), true)
      .setVisible(normal && area === 'hall');
    handDrawing.clear().setVisible(normal && !paused);
    for (const { id, hit } of worldHits) {
      const box = boxes[id];
      hit.setPosition(box.x + box.width / 2, box.y + box.height / 2).setSize(Math.max(44, box.width), Math.max(44, box.height)).setDisplaySize(Math.max(44, box.width), Math.max(44, box.height)).setVisible(normal && !overlay);
      if (normal && !overlay && ready()) hit.setInteractive(); else hit.disableInteractive();
    }
    // the hand square fits in the disc
    const handHome = (id: SchoolObject): ButtonPlace => ({
      x: boxes[id].x + boxes[id].width / 2,
      y: boxes[id].y + boxes[id].height * (height < 420 && id === 'seat' ? 0.15 : height < 420 && area === 'hall' ? 0.8 : 0.65),
      radius: HAND_TARGET_SIZE / Math.SQRT2,
    });
    for (const { id, button, handHit } of worldHits) {
      const box = boxes[id];
      const home = handHome(id);
      const { x, y } = clearHand?.(home, worldHits.filter((other) => other.id !== id).map((other) => handHome(other.id))) ?? home;
      if (id === 'seat') button.label.setText(seated ? texts.getUp : texts.sit);
      const labelHeight = compact ? 44 : 52;
      const doorLabel = area === 'hall' && isHallDoor(id) ? doorLabels[id] : undefined;
      const labelWidth = doorLabel !== undefined
        ? doorLabel.width
        : id === 'hall' ? Math.max(44, Math.min(140, box.width))
        : id === 'teacher' ? Math.max(72, Math.min(160, box.width))
        : id === 'counter' ? Math.max(64, Math.min(150, box.width + 16))
        : id === 'seat' ? Math.max(60, Math.min(120, box.width + 20))
        : Math.max(60, Math.min(140, box.width + 20));
      const labelX = doorLabel?.x ?? Math.max(8, Math.min(width - 8 - labelWidth, box.x + box.width / 2 - labelWidth / 2));
      const targetMidTop = box.y + box.height / 2 - labelHeight;
      const landscapeCafeTop = height - 115 - labelHeight;
      let labelTop = id === 'hall'
        ? Math.min(targetMidTop, Math.max(settingsBottom, box.y + 8 * scale))
        : id === 'counter' || id === 'sink'
          ? (height < 420 ? Math.min(targetMidTop, landscapeCafeTop) : box.y - labelHeight)
          : id === 'seat'
            ? (height < 420 ? Math.min(targetMidTop, landscapeCafeTop) : targetMidTop)
            : height < 420
              ? targetMidTop
              : Math.min(targetMidTop, box.y + 8 * scale);
      labelTop = Math.max(0, Math.min(height - labelHeight, labelTop));
      if (area === 'cafe' && id === 'seat') {
        const food = pushUpButtonPlace(width, height);
        const nearestX = Math.max(labelX, Math.min(food.x, labelX + labelWidth));
        const nearestY = Math.max(labelTop, Math.min(food.y, labelTop + labelHeight));
        if (Math.hypot(food.x - nearestX, food.y - nearestY) < food.radius + CAFE_ACTION_GAP) {
          const dx = food.x - nearestX;
          const dy = Math.sqrt(Math.max(0, (food.radius + CAFE_ACTION_GAP) ** 2 - dx * dx));
          labelTop = Math.max(0, Math.min(labelTop, food.y - dy - labelHeight));
        }
        if (height < 420) labelTop = Math.max(0, Math.min(labelTop, y - HAND_TARGET_SIZE / 2 - CAFE_ACTION_GAP - labelHeight));
      }
      place(button, { x: labelX, y: labelTop, width: labelWidth, height: labelHeight }, normal && !overlay, ready());
      let fontSize = compact ? 12 : 14;
      button.label.setFontSize(fontSize).setWordWrapWidth(Math.max(1, labelWidth - 8), true);
      // the label with its padding may fill its button
      while (fontSize > SMALLEST_LABEL_FONT_SIZE && (button.label.displayWidth > labelWidth || button.label.displayHeight > labelHeight - 4)) {
        fontSize -= 1;
        button.label.setFontSize(fontSize).setWordWrapWidth(Math.max(1, labelWidth - 8), true);
      }
      const showHand = normal && !overlay && ready() && (seated ? id === 'seat' : near?.(box) === true);
      handHit.setPosition(x, y).setVisible(showHand);
      if (showHand) handHit.setInteractive(); else handHit.disableInteractive();
      if (showHand) {
        handDrawing.fillStyle(0xffffff, 0.55).fillCircle(x, y, 15).lineStyle(2, 0x172334, 0.55).strokeCircle(x, y, 15)
          .strokeRoundedRect(x - 5, y - 4, 10, 13, 3).lineBetween(x - 4, y - 4, x - 4, y - 10).lineBetween(x, y - 4, x, y - 11).lineBetween(x + 4, y - 4, x + 4, y - 8);
      }
    }
    const showReview = normal && !overlay && !suspended && refusal === undefined && completed > 0 && area !== 'hall' && area !== 'cafe' && near?.(boxes.teacher) === true;
    place(review, { x: height < 420 ? hallRight + CAFE_ACTION_GAP : width / 2 - 70,
      y: height < 420 ? top + 50 : width < 600 ? portraitRowY : top + 52, width: 140, height: 44 }, showReview, ready());
    const commandWidth = Math.min(160, width - 140);
    place(close, { x: width / 2 - commandWidth / 2, y: overlay ? height - 60 : top, width: commandWidth, height: 44 }, visible && (question || overlay), ready());
    place(advance, { x: width / 2 - 90, y: height - 60, width: 180, height: 48 }, visible && stage.phase === 'feedback', ready() && !suspended);
    if (stage.phase === 'feedback') advance.label.setText(stage.correct ? texts.continue : texts.tryAgain);
    const shortQuestion = height < 420 && stage.phase === 'question';
    prompt.setText(stage.phase === 'question' ? `${texts.lesson} ${stage.lessonIndex + 1} / 5\n${texts.activities[stage.lessonIndex].question}` : stage.phase === 'feedback' ? `${texts.lesson} ${stage.lessonIndex + 1} / 5\n${texts.activities[stage.lessonIndex].feedback[stage.answerIndex]}` : '')
      .setPosition(shortQuestion ? width * 0.25 : width / 2, top + 52).setWordWrapWidth(Math.max(1, shortQuestion ? width * 0.48 - 16 : width - 24), true).setVisible(visible && question);
    const cardHeight = Math.min(132, Math.max(96, height * 0.22));
    choices.forEach((choice, index) => {
      const shown = visible && stage.phase === 'question';
      const cardWidth = shortQuestion ? width * 0.49 - 8 : (width - 32) / 3;
      const x = shortQuestion ? width * 0.51 : 8 + index * (cardWidth + 8);
      const y = shortQuestion ? height - 180 + index * 60 : height - cardHeight - 8;
      place(choice, { x, y, width: cardWidth, height: shortQuestion ? 52 : cardHeight }, shown, ready() && !suspended);
      if (stage.phase === 'question') {
        const move = schoolLessonAt(stage.lessonIndex).answers[index as SchoolAnswerIndex];
        choice.label.setText(TEXTS[language].bjj.moves[move]);
        choice.label.setPosition(shortQuestion ? x + 64 + (cardWidth - 64) / 2 : x + cardWidth / 2, shortQuestion ? y + 26 : height - 35);
        choice.label.setWordWrapWidth(Math.max(1, cardWidth - (shortQuestion ? 76 : 12)), true);
        choice.picture.setTexture(BJJ_MOVE_PICTURES[move].key);
      }
      const pictureWidth = shortQuestion ? 60 : Math.min(132, cardWidth - 8, (cardHeight - 54) * 240 / 140);
      choice.picture.setVisible(shown).setPosition(shortQuestion ? x + 34 : x + cardWidth / 2, shortQuestion ? y + 26 : height - cardHeight - 4 + pictureWidth * 140 / 240 / 2).setDisplaySize(Math.max(1, pictureWidth), Math.max(1, pictureWidth * 140 / 240));
    });
    snacks.forEach((button, index) => place(button, { x: width / 2 - 154 + index * 158, y: height - 160, width: 150, height: 52 }, visible && serving, ready()));
    const qFloor = shortQuestion ? height - 8 : height - (stage.phase === 'question' ? cardHeight + 20 : 82);
    const size = Math.max(1, Math.min(width * (shortQuestion ? 0.24 : 0.42), (qFloor - prompt.y - prompt.displayHeight - 12) / 0.9));
    questionCoach.show(bjjActorPlace({ move: 'frame', progress: 0 }, { middleX: width * (shortQuestion ? 0.13 : 0.28), floorY: qFloor, size }), visible && question);
    drill?.layOut();
  };
  synchronize(); layOut();
  return {
    area,
    get seat() { return seated ? schoolRoomBoxes(scene.scale.width, scene.scale.height).seat : undefined; },
    get washing() { return washMs !== undefined; },
    targets,
    get active() { return active(); },
    get shown() { return active() || serving || (managed !== undefined && stage.phase === 'complete'); },
    get summaryTop() { return status.y; },
    get itemActionPlace() {
      const { width, height } = scene.scale;
      const scale = roomScale(width, height);
      return height < 420
        ? { x: width - 88, y: Math.max(clockStripHeight(width, height) + 36, height >= 360 ? (BUTTON_INSET + BUTTON_RADIUS) * scale + CAFE_ACTION_GAP + 22 : 0) }
        : width < 600 ? { x: width / 2, y: clockStripHeight(width, height) + 76 + Math.max(44, Math.min(56, width / 10)) + 101 } : { x: width / 2, y: height - 144 };
    },
    get state() { return drill?.state ?? { phase: 'idle' }; },
    syncSchool: (schoolState, extras) => {
      if (retired) return;
      time = { totalMs: extras.gameTimeMs, elapsedMs: Math.max(0, extras.gameTimeMs - MORNING.totalMs), mode: 'shared' };
      const programmeDay = schoolState.programmeDay ?? Math.floor(extras.gameTimeMs / DAY_MS);
      const completed = Math.min(5, Math.max(0, schoolState.completed ?? 0));
      day = schoolState.arrival === 'unrecorded'
        ? { day: programmeDay, checkpoint: time, phase: 'travelling' }
        : completed >= 5
          ? { day: programmeDay, checkpoint: time, phase: 'complete', arrival: schoolState.arrival, completed: 5 }
          : { day: programmeDay, checkpoint: time, phase: 'attending', arrival: schoolState.arrival, completed: completed as 0 | 1 | 2 | 3 | 4 };
      seated = extras.seated;
      serving = schoolState.serving;
      washMs = extras.washMs;
      revision = schoolState.revisionMode;
      suspended = paused || time.totalMs % DAY_MS < SCHOOL_OPEN_MS;
      const lessonIndex = Math.min(4, Math.max(0, schoolState.lessonIndex ?? 0)) as SchoolLessonIndex;
      if (schoolState.phase === 'idle') {
        stage = { phase: 'idle' };
        drill?.destroy(); drill = undefined;
      } else if (schoolState.phase === 'question') {
        stage = { phase: 'question', lessonIndex };
        drill?.destroy(); drill = undefined;
      } else if (schoolState.phase === 'feedback') {
        const answerIndex = Math.min(2, Math.max(0, schoolState.answerIndex ?? 0)) as SchoolAnswerIndex;
        stage = { phase: 'feedback', lessonIndex, answerIndex, correct: answerIndex === schoolLessonAt(lessonIndex).correctAnswer };
        drill?.destroy(); drill = undefined;
      } else if (schoolState.phase === 'demonstrating' || schoolState.phase === 'choosing' || schoolState.phase === 'moving') {
        const practice: BjjPractice = schoolState.phase === 'demonstrating'
          ? { phase: 'demonstrating', elapsedMs: schoolState.elapsedMs ?? 0 }
          : schoolState.phase === 'choosing'
            ? { phase: 'choosing', correctCount: Math.min(2, Math.max(0, schoolState.correctCount ?? 0)) as 0 | 1 | 2, feedback: 'ready' }
            : { phase: 'moving', correctCount: Math.min(2, Math.max(0, schoolState.correctCount ?? 0)) as 0 | 1 | 2, move: schoolState.move ?? 'frame', elapsedMs: schoolState.elapsedMs ?? 0 };
        if (stage.phase !== 'drill' || stage.lessonIndex !== lessonIndex || drill === undefined) {
          drill?.destroy();
          drill = startBjjLesson(scene, {
            language, player, onStart: () => undefined, ready: () => stage.phase === 'drill', sequence: schoolLessonAt(lessonIndex).sequence,
            lessonLabel: () => `${texts.lesson} ${lessonIndex + 1} / 5`,
            onComplete: () => undefined,
            ...(managed === undefined ? {} : { managed: { begin: () => undefined, replay: managed.replay, close: managed.close, choose: managed.choose } }),
          });
        }
        stage = { phase: 'drill', lessonIndex, practice };
        drill.sync?.(practice);
      } else if (schoolState.phase === 'complete') {
        stage = { phase: 'complete', lessonIndex };
        drill?.destroy(); drill = undefined;
      }
      layOut();
    },
    begin,
    passTime: (ms) => {
      synchronize();
      if (!ready() || !Number.isFinite(ms) || ms < 0) return;
      if (refusal !== undefined) { refusal = { ...refusal, ms: refusal.ms + Math.max(0, ms) }; if (refusal.ms >= 5_000) refusal = undefined; }
      if (washMs !== undefined && Number.isFinite(ms) && ms > 0) { washMs += ms; if (washMs >= 2_000) washMs = undefined; }
      if (!suspended && stage.phase === 'drill') drill?.passTime(ms);
      if (stage.phase === 'drill' && drill?.state.phase === 'idle') { stage = { phase: 'idle' }; drill.destroy(); drill = undefined; }
      layOut();
    },
    layOut: () => { synchronize(); layOut(); },
    playerPlace: () => {
      if (drill?.active) return drill.playerPlace();
      if (stage.phase !== 'question' && stage.phase !== 'feedback') return undefined;
      const { width, height } = scene.scale;
      const shortQuestion = height < 420 && stage.phase === 'question';
      const floorY = shortQuestion ? height - 8 : height - (stage.phase === 'question' ? Math.min(132, Math.max(96, height * 0.22)) + 20 : 82);
      const size = Math.max(1, Math.min(width * (shortQuestion ? 0.24 : 0.42), (floorY - prompt.y - prompt.displayHeight - 12) / 0.9));
      const character = player();
      return bjjActorPlace({ move: 'frame', progress: 0 }, { middleX: width * (shortQuestion ? 0.36 : 0.68), floorY, size: size * 0.85 * characterLook(character.gender, character).heightShare });
    },
    pause: () => { paused = true; suspended = true; drill?.pause(); layOut(); },
    resume: () => { paused = false; synchronize(); layOut(); },
    destroy: () => {
      retired = true; generation += 1; drill?.destroy(); environment.destroy(); questionCoach.destroy(); status.destroy(); board.destroy(); prompt.destroy(); handDrawing.destroy();
      for (const button of [close, advance, review, ...choices, ...snacks, ...objects.map(({ button }) => button)]) { button.hit.destroy(); button.label.destroy(); }
      choices.forEach(({ picture }) => picture.destroy());
      worldHits.forEach(({ hit, handHit }) => { hit.destroy(); handHit.destroy(); });
    },
  };
}
