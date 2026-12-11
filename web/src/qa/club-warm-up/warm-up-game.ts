import { BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE, GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE } from '../../assets';
import type { Character } from '../../character';
import { clockAt } from '../club-entrance/clock-at';
import { FakeGame, type Point, type Shown, type WindowSize } from '../club-entrance/fake-game';

export const HELLO_KA = 'გამარჯობა! მოდი ვარჯიშზე!';
export const START_TRAINING = {
  ka: 'ვიწყებთ ვარჯიშს!',
  ru: 'Начинаем тренировку!',
  uk: 'Починаємо тренування!',
  en: "Let's start the training!",
} as const;
export const EVERYBODY = 5;

// in the square frame in which a person is drawn
export const PERSON_FRAME = 400;

const FRAME_MS = 40;
// longer than the warm-up of the slowest player in the widest window
const LONGEST_WARM_UP_MS = 120_000;
// nobody comes in: no warm-up to wait for
const NOBODY_COMES_MS = 20_000;

const BODIES = [GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE];

type Options = { readonly late?: boolean; readonly player?: Partial<Character>; readonly size?: WindowSize; readonly hasSounds?: boolean };

// the player comes into the club on a Tuesday, at 11:00 when late, else at 9:00
export function comeIn({ late = false, player, size, hasSounds }: Options = {}): FakeGame {
  return new FakeGame(
    { room: 'club', from: 'clubStreet', kimonoOn: true, ...(late ? { late } : {}) },
    { clock: clockAt('tuesday', late ? 11 : 9), player, size, hasSounds },
  );
}

// of the player's character and of the other people; not of the trainer
export function people(game: FakeGame): readonly Shown[] {
  return BODIES.flatMap((picture) => game.pictures(picture));
}

export function isTrainingStarted(game: FakeGame): boolean {
  return Object.values(START_TRAINING).some((words) => game.texts().includes(words));
}

// up to the phrase that ends the warm-up
export function runWarmUp(game: FakeGame, onFrame: () => void = () => undefined, frameMs = FRAME_MS): void {
  for (let passed = 0; passed < LONGEST_WARM_UP_MS && !isTrainingStarted(game); passed += frameMs) {
    if (passed > NOBODY_COMES_MS && people(game).length < 2) {
      return;
    }
    game.run(frameMs, frameMs);
    onFrame();
  }
}

// a point of the frame of a person, also of a turned one, in the window
export function inWindow({ x, y, angle, displayWidth }: Pick<Shown, 'x' | 'y' | 'angle' | 'displayWidth'>, point: Point): Point {
  const unit = displayWidth / PERSON_FRAME;
  const turn = (angle * Math.PI) / 180;
  return {
    x: x + unit * (point.x * Math.cos(turn) - point.y * Math.sin(turn)),
    y: y + unit * (point.x * Math.sin(turn) + point.y * Math.cos(turn)),
  };
}

// the shortest way from one angle to the next, where a full turn is the same angle again
export function turnBetween(from: number, to: number, fullTurn: number): number {
  const way = (((to - from) % fullTurn) + fullTurn) % fullTurn;
  return way > fullTurn / 2 ? way - fullTurn : way;
}

// how many times a path goes around the middle of its extent: clockwise on the screen is positive
export function roundsOf(path: readonly Point[]): number {
  const xs = path.map(({ x }) => x);
  const ys = path.map(({ y }) => y);
  const radiusX = (Math.max(...xs) - Math.min(...xs)) / 2;
  const radiusY = (Math.max(...ys) - Math.min(...ys)) / 2;
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const angles = path.map(({ x, y }) => Math.atan2((y - top) / radiusY - 1, (x - left) / radiusX - 1));
  return angles.reduce((sum, angle, index) => sum + turnBetween(angles[index - 1] ?? angle, angle, 2 * Math.PI), 0) / (2 * Math.PI);
}
