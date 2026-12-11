import type { Character } from './character';
import { AT_REST, PERSON_FLOOR_LINE, type PersonGait, personGait, type PersonMotion } from './person-motion';

export type Classmate = Pick<Character, 'gender' | 'age' | 'kimono'>;

const STAGES = ['arriving', 'running', 'liningUp', 'rolling', 'rollingBack'] as const;

type MovingStage = (typeof STAGES)[number];

export type WarmUpStage = MovingStage | 'over';

// in units of the 800x600 room: the middles of the player's character and of a person at the door, when the warm-up starts
export type WarmUpStart = {
  readonly player: Pick<Character, 'gender' | 'age'>;
  readonly playerX: number;
  readonly doorX: number;
};

// the middle of a person and the line under its feet, in units of the 800x600 room
type Place = { readonly x: number; readonly floorLine: number };

export type WarmUpPerson = Place & {
  // 1 at the front of the mats, smaller farther away
  readonly sizeShare: number;
  readonly motion: PersonMotion;
  // whole turns of a roll, positive head first; undefined on the feet
  readonly roll: number | undefined;
};

export type WarmUp = {
  readonly stage: WarmUpStage;
  readonly player: WarmUpPerson;
  // in the order of CLASSMATES; undefined before the person comes in
  readonly classmates: readonly (WarmUpPerson | undefined)[];
};

// what one person does in one stage: how long it takes, and where the person is
type Course = { readonly ms: number; readonly at: (ms: number) => WarmUpPerson };

// in the order they come in: the last one is first in the row for the rolls
export const CLASSMATES: readonly Classmate[] = [
  { gender: 'girl', age: 7, kimono: 'pink' },
  { gender: 'boy', age: 12, kimono: 'blue' },
  { gender: 'girl', age: 25, kimono: 'white' },
  { gender: 'boy', age: 40, kimono: 'black' },
];

// forward, and as many back
export const ROLLS = 2;

const FIRST_ENTERS_MS = 1_000;
const ENTER_PITCH_MS = 800;
const FAR_LINE = 480;
const FAR_SIZE_SHARE = 0.6;
// the circle on the mats, as the player sees it, and one round on it
const CIRCLE = { x: 400, floorLine: 525, radiusX: 250, radiusLine: 45 };
const ROUND_LENGTH = 1_040;
const ROUNDS = 2;
// on the front half of the circle: the player, who is at the door, and clockwise from there the last to come in up to the first
const FIRST_ANGLE = Math.PI / 10;
const ANGLE_PITCH = Math.PI / 5;
// of the speed of a walk and of its steps
const RUN_SHARE = 1.5;
const ROLL_SHARE = 0.8;
// in the row for the rolls the player is the last and the nearest
const ROW_X = 170;
const ROW_PITCH_X = 45;
const ROW_PITCH_LINE = 7;
const ROLLED_WAY = 300;
const ROLL_PITCH_MS = 500;

function standing({ x, floorLine }: Place): WarmUpPerson {
  const farShare = (PERSON_FLOOR_LINE - floorLine) / (PERSON_FLOOR_LINE - FAR_LINE);
  return { x, floorLine, sizeShare: 1 - (1 - FAR_SIZE_SHARE) * farShare, motion: AT_REST, roll: undefined };
}

function between(from: Place, to: Place, share: number): Place {
  return { x: from.x + (to.x - from.x) * share, floorLine: from.floorLine + (to.floorLine - from.floorLine) * share };
}

type Way = { readonly from: Place; readonly to: Place; readonly gait: PersonGait; readonly delayMs?: number };

function walk({ from, to, gait, delayMs = 0 }: Way): Course {
  const walkMs = (1_000 * Math.hypot(to.x - from.x, to.floorLine - from.floorLine)) / gait.walkSpeed;
  return {
    ms: delayMs + walkMs,
    at: (ms) => {
      const walkedMs = ms - delayMs;
      if (walkedMs <= 0 || walkedMs >= walkMs) {
        return standing(walkedMs <= 0 ? from : to);
      }
      return { ...standing(between(from, to, walkedMs / walkMs)), motion: { ...AT_REST, walkedMs, direction: to.x < from.x ? -1 : 1 } };
    },
  };
}

// clockwise; 0 is the right end
function onCircle(angle: number): Place {
  return { x: CIRCLE.x + CIRCLE.radiusX * Math.cos(angle), floorLine: CIRCLE.floorLine + CIRCLE.radiusLine * Math.sin(angle) };
}

function run(startAngle: number, { walkSpeed }: PersonGait): Course {
  const runMs = (1_000 * ROUNDS * ROUND_LENGTH) / (RUN_SHARE * walkSpeed);
  return {
    ms: runMs,
    at: (ms) => {
      if (ms >= runMs) {
        return standing(onCircle(startAngle));
      }
      const angle = startAngle + (2 * Math.PI * ROUNDS * ms) / runMs;
      return { ...standing(onCircle(angle)), motion: { ...AT_REST, walkedMs: RUN_SHARE * ms, direction: Math.sin(angle) > 0 ? -1 : 1 } };
    },
  };
}

// forward to the right, back to the left
function roll({ from, to, gait, delayMs = 0 }: Way): Course {
  const rollMs = (1_000 * ROLLED_WAY) / (ROLL_SHARE * gait.walkSpeed);
  return {
    ms: delayMs + rollMs,
    at: (ms) => {
      const share = (ms - delayMs) / rollMs;
      if (share <= 0 || share >= 1) {
        return standing(share <= 0 ? from : to);
      }
      return { ...standing(between(from, to, share)), roll: Math.sign(to.x - from.x) * ROLLS * share };
    },
  };
}

// the number of a person: 0 is the player, the others follow in the order of CLASSMATES
type Member = { readonly number: number; readonly person: Pick<Character, 'gender' | 'age'>; readonly from: Place };

function entersMs(number: number): number {
  return number === 0 ? 0 : FIRST_ENTERS_MS + (number - 1) * ENTER_PITCH_MS;
}

function rowPlace(number: number): Place {
  return { x: ROW_X + ROW_PITCH_X * number, floorLine: PERSON_FLOOR_LINE - ROW_PITCH_LINE * number };
}

function courses({ number, person, from }: Member): Readonly<Record<MovingStage, Course>> {
  const gait = personGait(person.gender, person.age);
  const angle = FIRST_ANGLE + ANGLE_PITCH * (number === 0 ? 0 : CLASSMATES.length + 1 - number);
  const row = rowPlace(number);
  const rolled = { ...row, x: row.x + ROLLED_WAY };
  return {
    arriving: walk({ from, to: onCircle(angle), gait, delayMs: entersMs(number) }),
    running: run(angle, gait),
    liningUp: walk({ from: onCircle(angle), to: row, gait }),
    // the one ahead starts first
    rolling: roll({ from: row, to: rolled, gait, delayMs: (CLASSMATES.length - number) * ROLL_PITCH_MS }),
    rollingBack: roll({ from: rolled, to: row, gait, delayMs: number * ROLL_PITCH_MS }),
  };
}

// the time is since the trainer's hello
export function warmUpAt(elapsedMs: number, { player, playerX, doorX }: WarmUpStart): WarmUp {
  const playerCourses = courses({ number: 0, person: player, from: { x: playerX, floorLine: PERSON_FLOOR_LINE } });
  const classmateCourses = CLASSMATES.map((person, index) => courses({ number: index + 1, person, from: { x: doorX, floorLine: CIRCLE.floorLine } }));
  let ms = elapsedMs;
  for (const stage of STAGES) {
    const stageMs = Math.max(...[playerCourses, ...classmateCourses].map((course) => course[stage].ms));
    if (ms < stageMs) {
      const stageTime = ms;
      return {
        stage,
        player: playerCourses[stage].at(stageTime),
        classmates: classmateCourses.map((course, index) => (elapsedMs < entersMs(index + 1) ? undefined : course[stage].at(stageTime))),
      };
    }
    ms -= stageMs;
  }
  return { stage: 'over', player: standing(rowPlace(0)), classmates: CLASSMATES.map((_, index) => standing(rowPlace(index + 1))) };
}
