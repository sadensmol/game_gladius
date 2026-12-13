import { describe, expect, it, vi } from 'vitest';

import { CHARACTER_REGISTRY_KEY, type Character } from '../character';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { type ButtonName, buttonLayout, handPlace, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown', SLEEP: 'sleep', WAKE: 'wake' } },
  Scene: class {},
}));

const WINDOW = { width: 1180, height: 820 };
const FINGER = { id: 1, pointerId: 11 };
const FRAME_MS = 50;
// longer than a walk through the window
const WALK_FRAMES = 600;
// longer than the door takes to open
const ACTION_MS = 2_500;
const TOLERANCE = 0.5;
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 1, kimono: 'white', pet: 'cat', petName: 'Мурка' };
// of real time: a game minute takes three seconds
const MINUTE_MS = 3_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
// from the start, Monday 8:00
const TO_13_20_MS = 5 * HOUR_MS + 20 * MINUTE_MS;
const TO_SUNDAY_23_30_MS = 6 * DAY_MS + 15 * HOUR_MS + 30 * MINUTE_MS;
// longer than any night
const NIGHT_MS = 10_000;
const IN_KIMONO: RoomData = { kimonoOn: true };

type Point = { readonly x: number; readonly y: number };
type PointerEvent = 'pointerdown' | 'pointerup';
type Handler = (...args: unknown[]) => void;
type Circle = { x: number; y: number; visible: boolean; readonly handlers: { readonly event: string; readonly handler: Handler }[] };
type RoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
type HandPart = Parameters<typeof handPlace>[0];

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

class Room {
  readonly clock = new GameClock();
  private readonly scene = new TrainingScene();
  private readonly registry = new Map<string, unknown>([
    [CHARACTER_REGISTRY_KEY, PLAYER],
    [GAME_CLOCK_KEY, this.clock],
  ]);
  private circles: Circle[] = [];
  private leaving: Handler[] = [];
  private next: RoomData | undefined;
  private isLeaving = false;
  private sleeping = false;
  private waking: Handler[] = [];

  constructor(data: RoomData) {
    this.open(data);
  }

  private open(data: RoomData): void {
    this.leave();
    this.circles = [];
    const listen = (event: string, handler: Handler): unknown => event === 'shutdown' ? this.leaving.push(handler) : event === 'wake' && this.waking.push(handler);
    Object.assign(this.scene, {
      scale: withFallback({ ...WINDOW }),
      events: withFallback({ on: listen, once: listen }),
      input: withFallback({}),
      add: withFallback({ circle: () => this.addCircle() }),
      registry: { get: (key: string) => this.registry.get(key), has: (key: string) => this.registry.has(key) },
      scene: withFallback({
        restart: (next?: RoomData) => {
          this.next = next ?? {};
        },
        start: () => {
          this.isLeaving = true;
        },
        sleep: () => { this.isLeaving = true; this.sleeping = true; },
        launch: () => undefined,
      }),
    });
    this.scene.create(data);
  }

  // as Phaser closes a screen
  private leave(): void {
    const handlers = this.leaving;
    this.leaving = [];
    for (const handler of handlers) {
      handler();
    }
  }

  private addCircle(): object {
    const circle: Circle = { x: 0, y: 0, visible: true, handlers: [] };
    this.circles.push(circle);
    const self: object = withFallback({
      setPosition: (x: number, y: number) => Object.assign(circle, { x, y }) && self,
      setVisible: (visible: boolean) => Object.assign(circle, { visible }) && self,
      on: (event: string, handler: Handler) => circle.handlers.push({ event, handler }) && self,
      destroy: () => {
        this.circles = this.circles.filter((other) => other !== circle);
      },
    });
    return self;
  }

  private circleAt({ x, y }: Point): Circle | undefined {
    return this.circles.find((circle) => circle.visible && Math.hypot(circle.x - x, circle.y - y) <= TOLERANCE);
  }

  private hand(part: HandPart): Circle | undefined {
    return this.circleAt(handPlace(part, WINDOW.width, WINDOW.height));
  }

  private touch(circle: Circle | undefined, event: PointerEvent, name: string): void {
    expect(circle, `a button to tap: ${name}`).toBeDefined();
    for (const { handler } of circle?.handlers.filter((own) => own.event === event) ?? []) {
      handler(FINGER);
    }
  }

  run(ms: number): void {
    for (let passed = 0; passed < ms; passed += FRAME_MS) {
      if (!this.sleeping) this.scene.update(passed, FRAME_MS);
      if (this.next !== undefined) {
        const data = this.next;
        this.next = undefined;
        this.open(data);
      }
    }
  }

  // walks to the thing until its hand shows, and taps the hand
  use(part: HandPart, side: Exclude<ButtonName, 'up'>): void {
    const button = this.circleAt(buttonLayout(WINDOW.width, WINDOW.height)[side]);
    this.touch(button, 'pointerdown', side);
    for (let frame = 0; frame < WALK_FRAMES && this.hand(part) === undefined; frame += 1) {
      this.run(FRAME_MS);
    }
    this.touch(button, 'pointerup', side);
    this.tapHand(part);
  }

  tapHand(part: HandPart): void {
    this.touch(this.hand(part), 'pointerdown', `the hand on ${part}`);
  }

  // from the player's room to the wardrobe and back: puts the kimono on, or takes it off
  useWardrobeKimono(): void {
    this.use('toiletDoor', 'right');
    this.run(ACTION_MS);
    this.use('wardrobe', 'right');
    this.tapHand('kimono');
    this.use('leftDoor', 'left');
    this.run(ACTION_MS);
  }

  // the screen closes after the frame, and then the setup screen is open
  openSettings(): void {
    this.touch(this.circleAt(buttonLayout(WINDOW.width, WINDOW.height).settings), 'pointerdown', 'settings');
    this.run(FRAME_MS);
    expect(this.isLeaving, 'the player leaves the room').toBe(true);
    if (!this.sleeping) this.leave();
  }

  resume(): void {
    this.sleeping = false;
    for (const handler of this.waking) handler();
  }

  moment(): string {
    const { hour, minute } = this.clock.time();
    return `${this.clock.weekday()} ${hour}:${String(minute).padStart(2, '0')}`;
  }
}

describe('TrainingScene, the bed in the kimono', () => {
  it('runs the clock fast for one hour when the character lies down, and not on to the next morning', () => {
    const room = new Room(IN_KIMONO);
    room.clock.run(TO_13_20_MS);

    room.use('bed', 'left');
    expect(room.moment(), 'right after lying down').toBe('monday 13:20');

    room.clock.run(500);
    expect(room.moment(), 'half a second later').toBe('monday 13:50');

    room.clock.run(500);
    expect(room.moment(), 'a second later').toBe('monday 14:20');

    room.clock.run(NIGHT_MS);
    expect(room.moment(), 'ten seconds later').toBe('monday 14:23');
  });

  it('stays in the bed after the hour while the time runs as usual, and getting up keeps the time', () => {
    const room = new Room(IN_KIMONO);
    room.clock.run(TO_13_20_MS);
    room.use('bed', 'left');
    room.clock.run(1_000);

    room.clock.run(MINUTE_MS);
    room.run(ACTION_MS);
    expect(room.moment(), 'in the bed after the hour').toBe('monday 14:21');

    room.tapHand('bed');
    expect(room.moment(), 'after getting up').toBe('monday 14:21');

    // a character that the tap lays down again would pass an hour in this minute
    room.clock.run(MINUTE_MS);
    expect(room.moment(), 'a minute after getting up').toBe('monday 14:22');
  });

  it('passes the whole hour at once when the character gets up early', () => {
    const room = new Room(IN_KIMONO);
    room.clock.run(TO_13_20_MS);
    room.use('bed', 'left');

    room.tapHand('bed');

    expect(room.moment()).toBe('monday 14:20');
  });

  it('passes the whole hour at once when the player opens the settings early', () => {
    const room = new Room(IN_KIMONO);
    room.clock.run(TO_13_20_MS);
    room.use('bed', 'left');
    room.clock.run(500);

    room.openSettings();
    expect(room.moment(), 'settings preserve the unfinished nap').toBe('monday 13:50');
    room.resume();
    room.clock.run(250);
    expect(room.moment(), 'the same nap resumes at its previous speed').toBe('monday 14:05');
  });

  it('passes one more hour each time the character lies down, also over midnight from Sunday to Monday', () => {
    const room = new Room(IN_KIMONO);
    room.clock.run(TO_SUNDAY_23_30_MS);
    expect(room.moment(), 'before the first time').toBe('sunday 23:30');

    room.use('bed', 'left');
    room.clock.run(1_000);
    room.tapHand('bed');
    expect(room.moment(), 'after the first time').toBe('monday 0:30');

    room.tapHand('bed');
    room.clock.run(1_000);
    expect(room.moment(), 'after the second time').toBe('monday 1:30');
  });

  it('passes the night again after the character took the kimono off', () => {
    const room = new Room(IN_KIMONO);
    room.clock.run(TO_13_20_MS);
    room.use('bed', 'left');
    room.tapHand('bed');
    expect(room.moment(), 'after the hour in the kimono').toBe('monday 14:20');

    room.useWardrobeKimono();
    room.use('bed', 'right');
    room.clock.run(1_000);
    expect(room.moment(), 'a second later, without the kimono').toBe('monday 20:20');

    room.clock.run(NIGHT_MS);
    expect(room.moment(), 'after the night').toBe('tuesday 8:00');
  });

  it('passes the night while the character only carries a plate, and one hour once it also wears the kimono', () => {
    const room = new Room({ carried: 'plate' });
    room.clock.run(TO_13_20_MS);
    room.use('bed', 'left');
    room.clock.run(NIGHT_MS);
    room.tapHand('bed');
    expect(room.moment(), 'with the plate in the hand').toBe('tuesday 8:00');

    room.useWardrobeKimono();
    room.use('bed', 'right');
    room.clock.run(1_000);
    expect(room.moment(), 'a second later, in the kimono').toBe('tuesday 9:00');
  });
});
