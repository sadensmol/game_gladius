import type * as Phaser from 'phaser';
import { DOOR } from '../assets';
import { PERSON_FLOOR_LINE, PERSON_SIZE } from '../person-motion';
import { addBjjCoach, STAND, toPose } from './bjj-movement';
import { PERSON_DRAWN_SHARE } from './person-place';
import type { SchoolArea } from '../school-day';
import { type Box, leftDoorBox, ROOM_HEIGHT, ROOM_WIDTH, roomScale } from './room-geometry';
import { drawFoodIcon } from './food-icons';
import { drawWash } from './washing';

export type SchoolObject = 'classroomA' | 'classroomB' | 'cafe' | 'hall' | 'teacher' | 'counter' | 'seat' | 'sink';

// the middle of the teacher, in room units
const TEACHER_X = 580;

// the square picture of the grown-up teacher, standing on the floor line of the player
function teacherFrame(width: number, height: number): Box {
  const scale = roomScale(width, height);
  const size = PERSON_SIZE * scale;
  return { x: (width - ROOM_WIDTH * scale) / 2 + TEACHER_X * scale - size / 2, y: (height * PERSON_FLOOR_LINE) / ROOM_HEIGHT - size, width: size, height: size };
}

export function schoolRoomBoxes(width: number, height: number): Readonly<Record<SchoolObject, Box>> {
  const scale = roomScale(width, height);
  const left = (width - 800 * scale) / 2;
  const floor = height * 0.7;
  const at = (x: number, up: number, w: number, h: number): Box => ({ x: left + x * scale, y: floor - up * scale, width: w * scale, height: h * scale });
  const teacher = teacherFrame(width, height);
  return {
    hall: { ...leftDoorBox(width, height), x: left + 10 * scale }, classroomA: at(245, 220, 110, 220), classroomB: at(445, 220, 110, 220), cafe: at(645, 220, 110, 220),
    teacher: { ...teacher, x: teacher.x + ((1 - PERSON_DRAWN_SHARE) / 2) * teacher.width, width: PERSON_DRAWN_SHARE * teacher.width },
    counter: at(250, 100, 190, 140), seat: at(510, 15, 90, 150), sink: at(670, 100, 100, 140),
  };
}

// the teacher stands turned to the class, which comes in from the left
const TEACHER_POSE = { ...toPose(STAND), turn: -1 } as const;

export function addSchoolEnvironment(scene: Phaser.Scene, area: SchoolArea): {
  readonly show: (visible: boolean, washMs: number | undefined) => void;
  readonly destroy: () => void;
} {
  const drawing = scene.add.graphics().setDepth(-1.8);
  const water = scene.add.graphics().setDepth(0.5);
  const doors = area === 'hall' ? ['classroomA', 'classroomB', 'cafe'].map((id) => ({ id: id as SchoolObject, image: scene.add.image(0, 0, DOOR.key).setOrigin(0).setDepth(-2) })) : [];
  const coach = area === 'classroomA' || area === 'classroomB' ? addBjjCoach(scene, -1) : undefined;
  const foods = area === 'cafe' ? [scene.add.graphics().setDepth(-1), scene.add.graphics().setDepth(-1)] : [];
  foods.forEach((food, index) => drawFoodIcon(food, index === 0 ? 'apple' : 'milk'));
  return {
    show: (visible, washMs) => {
      const { width, height } = scene.scale;
      const scale = roomScale(width, height);
      const boxes = schoolRoomBoxes(width, height);
      drawing.clear().setVisible(visible && scale > 0);
      water.setVisible(visible && scale > 0 && washMs !== undefined);
      for (const { id, image } of doors) {
        const box = boxes[id];
        image.setVisible(visible && scale > 0).setPosition(box.x, box.y).setDisplaySize(box.width, box.height);
      }
      const teacher = teacherFrame(width, height);
      coach?.show({ x: teacher.x, y: teacher.y, size: teacher.width, angle: 0, pose: TEACHER_POSE }, visible && scale > 0);
      foods.forEach((food, index) => food.setVisible(visible && scale > 0).setPosition(boxes.counter.x + (55 + 80 * index) * scale, boxes.counter.y - 18 * scale).setScale(0.65 * scale));
      if (!visible || scale <= 0) return;
      if (area === 'classroomA' || area === 'classroomB') {
        drawing.fillStyle(area === 'classroomA' ? 0x9dc7e2 : 0xf5d779).fillRoundedRect(width * 0.24, height * 0.7, width * 0.70, 72 * scale, 8 * scale);
        drawing.lineStyle(2 * scale, 0x557f99).strokeRoundedRect(width * 0.24, height * 0.7, width * 0.70, 72 * scale, 8 * scale);
        drawing.fillStyle(0xfffdf4).fillRoundedRect(width * 0.32, height * 0.40, 95 * scale, 65 * scale, 5 * scale);
        drawing.lineStyle(3 * scale, 0x425d77).strokeRect(width * 0.32 + 10 * scale, height * 0.40 + 10 * scale, 32 * scale, 42 * scale)
          .strokeRect(width * 0.32 + 42 * scale, height * 0.40 + 10 * scale, 32 * scale, 42 * scale);
      }
      if (area === 'cafe') {
        const { counter, sink, seat } = boxes;
        drawing.fillStyle(0xf5d779).fillRoundedRect(counter.x, counter.y, counter.width, counter.height, 6 * scale);
        drawing.fillStyle(0x9a623f).fillRect(counter.x - 8 * scale, counter.y, counter.width + 16 * scale, 12 * scale);
        drawing.fillStyle(0x6e9cae).fillRoundedRect(sink.x, sink.y, sink.width, sink.height, 6 * scale);
        drawing.fillStyle(0xffffff).fillEllipse(sink.x + sink.width / 2, sink.y + 12 * scale, sink.width * 0.8, 25 * scale);
        drawing.lineStyle(7 * scale, 0x425d77).lineBetween(sink.x + sink.width / 2, sink.y, sink.x + sink.width / 2, sink.y - 30 * scale)
          .lineBetween(sink.x + sink.width / 2, sink.y - 30 * scale, sink.x + sink.width / 2 + 18 * scale, sink.y - 30 * scale);
        drawing.fillStyle(0xa8734b).fillRoundedRect(seat.x, seat.y, seat.width, seat.height * 0.55, 6 * scale)
          .fillRect(seat.x + 5 * scale, seat.y + seat.height * 0.5, 8 * scale, seat.height * 0.5)
          .fillRect(seat.x + seat.width - 13 * scale, seat.y + seat.height * 0.5, 8 * scale, seat.height * 0.5);
        if (washMs !== undefined) {
          drawWash(water, washMs);
          water.setPosition(sink.x + sink.width / 2 + 18 * scale, sink.y - 26 * scale).setScale(scale);
        }
      }
    },
    destroy: () => { drawing.destroy(); water.destroy(); coach?.destroy(); doors.forEach(({ image }) => image.destroy()); foods.forEach((food) => food.destroy()); },
  };
}
