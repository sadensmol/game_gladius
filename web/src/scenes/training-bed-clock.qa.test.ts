import { describe, expect, it, vi } from 'vitest';

import { CHARACTER_REGISTRY_KEY, type Character } from '../character';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { type ButtonName, buttonLayout, type HandPart, handPlace, type RoomName, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const WINDOW = { width: 1180, height: 820 };
const FINGER = { id: 1, pointerId: 11 };
const FRAME_MS = 50;
// longer than a walk through the window
const WALK_FRAMES = 600;
// longer than the door takes to open, and than the pet is stroked
const ACTION_MS = 2_500;
const TOLERANCE = 0.5;
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 1, kimono: 'white', pet: 'cat', petName: 'Мурка' };
// one real second is one game minute
const HOUR_MS = 60_000;
const DAY_MS = 24 * HOUR_MS;
const TUESDAY_MORNING = 'tuesday 8:00';

type Point = { readonly x: number; readonly y: number };
type PointerEvent = 'pointerdown' | 'pointerup';
type Handler = (...args: unknown[]) => void;
type Circle = { x: number; y: number; visible: boolean; readonly handlers: { readonly event: string; readonly handler: Handler }[] };
type RoomData = { readonly room?: RoomName };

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
  private next: RoomData | undefined;

  constructor() {
    this.open({});
  }

  private open(data: RoomData): void {
    this.circles = [];
    Object.assign(this.scene, {
      scale: withFallback({ ...WINDOW }),
      events: withFallback({}),
      input: withFallback({}),
      add: withFallback({ circle: () => this.addCircle() }),
      registry: { get: (key: string) => this.registry.get(key), has: (key: string) => this.registry.has(key) },
      scene: withFallback({
        restart: (next?: RoomData) => {
          this.next = next ?? {};
        },
      }),
    });
    this.scene.create(data);
  }

  private addCircle(): object {
    const circle: Circle = { x: 0, y: 0, visible: true, handlers: [] };
    this.circles.push(circle);
    const self: object = withFallback({
      setPosition: (x: number, y: number) => Object.assign(circle, { x, y }) && self,
      setVisible: (visible: boolean) => Object.assign(circle, { visible }) && self,
      on: (event: string, handler: Handler) => circle.handlers.push({ event, handler }) && self,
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
      this.scene.update(passed, FRAME_MS);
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

  moment(): string {
    const { hour, minute } = this.clock.time();
    return `${this.clock.weekday()} ${hour}:${String(minute).padStart(2, '0')}`;
  }
}

describe('TrainingScene, the bed and the time', () => {
  it('jumps to 8:00 of the next day at once when the character lies down, and keeps the time when it gets up', () => {
    const room = new Room();
    room.clock.run(5 * HOUR_MS);

    room.use('bed', 'left');
    expect(room.moment(), 'in the bed').toBe(TUESDAY_MORNING);

    room.run(ACTION_MS);
    expect(room.moment(), 'some time later in the bed').toBe(TUESDAY_MORNING);

    room.tapHand('bed');
    expect(room.moment(), 'after getting up').toBe(TUESDAY_MORNING);
  });

  it('passes one night each time the character lies down, also from Sunday to Monday', () => {
    const room = new Room();
    room.clock.run(5 * DAY_MS);

    room.use('bed', 'left');
    expect(room.moment(), 'the first night').toBe('sunday 8:00');

    room.tapHand('bed');
    room.tapHand('bed');
    expect(room.moment(), 'the second night').toBe('monday 8:00');
  });

  it('keeps the time at the bedside table and the doors', () => {
    const room = new Room();
    room.use('bed', 'left');
    room.tapHand('bed');
    expect(room.moment(), 'after the night').toBe(TUESDAY_MORNING);

    room.use('bedsideTable', 'left');
    expect(room.moment(), 'the bedside table is open').toBe(TUESDAY_MORNING);
    room.tapHand('bedsideTable');
    expect(room.moment(), 'the bedside table is closed').toBe(TUESDAY_MORNING);

    room.use('door', 'right');
    room.run(ACTION_MS);
    expect(room.moment(), 'through the door to the hall').toBe(TUESDAY_MORNING);

    room.use('leftDoor', 'left');
    room.run(ACTION_MS);
    expect(room.moment(), 'through the door back').toBe(TUESDAY_MORNING);
  });

  it('keeps the time on the sofa and with the pet', () => {
    const room = new Room();
    room.use('bed', 'left');
    room.tapHand('bed');
    expect(room.moment(), 'after the night').toBe(TUESDAY_MORNING);
    room.use('door', 'right');
    room.run(ACTION_MS);

    room.use('sofa', 'right');
    expect(room.moment(), 'on the sofa').toBe(TUESDAY_MORNING);
    room.tapHand('sofa');
    expect(room.moment(), 'up from the sofa').toBe(TUESDAY_MORNING);

    room.use('pet', 'right');
    room.run(ACTION_MS);
    expect(room.moment(), 'after stroking the pet').toBe(TUESDAY_MORNING);
  });
});
