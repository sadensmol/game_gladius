import { describe, expect, it, vi } from 'vitest';

import { GIRL, HEART, PET_CAT_SITTING } from '../assets';
import { CHARACTER_REGISTRY_KEY, type Character } from '../character';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { type ButtonName, buttonLayout, type HandPart, handPlace, type RoomName, TrainingScene } from './training';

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
// longer than the door takes to open, and than the pet is stroked
const ACTION_MS = 2_500;
const TOLERANCE = 0.5;
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 1, kimono: 'white', pet: 'cat', petName: 'Мурка' };
// of real time: a game minute takes three seconds
const MINUTE_MS = 3_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const TUESDAY_MORNING = 'tuesday 8:00';
// longer than any night
const NIGHT_MS = 10_000;

type Point = { readonly x: number; readonly y: number };
type PointerEvent = 'pointerdown' | 'pointerup';
type Handler = (...args: unknown[]) => void;
type Circle = { x: number; y: number; visible: boolean; readonly handlers: { readonly event: string; readonly handler: Handler }[] };
type Image = { key: string; x: number; y: number; originX: number; originY: number; width: number; height: number; visible: boolean };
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
  private images: Image[] = [];
  private petImage: Image | undefined;
  private playerImage: Image | undefined;
  private petHand: Circle | undefined;
  private leaving: Handler[] = [];
  private next: RoomData | undefined;
  private isLeaving = false;
  private sleeping = false;
  private waking: Handler[] = [];

  constructor() {
    this.open({});
  }

  private open(data: RoomData): void {
    this.leave();
    this.circles = [];
    this.images = [];
    this.petImage = undefined;
    this.playerImage = undefined;
    this.petHand = undefined;
    const listen = (event: string, handler: Handler): unknown => event === 'shutdown' ? this.leaving.push(handler) : event === 'wake' && this.waking.push(handler);
    Object.assign(this.scene, {
      scale: withFallback({ ...WINDOW }),
      events: withFallback({ on: listen, once: listen }),
      input: withFallback({}),
      add: withFallback({
        circle: () => this.addCircle(),
        image: (x = 0, y = 0, key = '') => this.addImage(x, y, key),
      }),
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
    this.playerImage = this.images.find(({ key }) => key === `room-${GIRL.key}`);
    if (data.room === 'hall') {
      this.petImage = this.images.find(({ key }) => key === PET_CAT_SITTING.key);
      const petPlace = handPlace('pet', WINDOW.width, WINDOW.height);
      this.petHand = this.circles.find((circle) => Math.hypot(circle.x - petPlace.x, circle.y - petPlace.y) <= TOLERANCE);
    }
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
      setX: (x: number) => Object.assign(circle, { x }) && self,
      setY: (y: number) => Object.assign(circle, { y }) && self,
      setVisible: (visible: boolean) => Object.assign(circle, { visible }) && self,
      on: (event: string, handler: Handler) => circle.handlers.push({ event, handler }) && self,
      destroy: () => {
        this.circles = this.circles.filter((other) => other !== circle);
        if (this.petHand === circle) {
          this.petHand = undefined;
        }
      },
    });
    return self;
  }

  private addImage(x: number, y: number, key: string): object {
    const image: Image = { key, x, y, originX: 0.5, originY: 0.5, width: 0, height: 0, visible: true };
    this.images.push(image);
    const self: object = withFallback({
      setPosition: (nextX = 0, nextY = nextX) => Object.assign(image, { x: nextX, y: nextY }) && self,
      setX: (nextX = 0) => Object.assign(image, { x: nextX }) && self,
      setY: (nextY = 0) => Object.assign(image, { y: nextY }) && self,
      setOrigin: (originX = 0.5, originY = originX) => Object.assign(image, { originX, originY }) && self,
      setDisplaySize: (width: number, height: number) => Object.assign(image, { width, height }) && self,
      setVisible: (visible: boolean) => Object.assign(image, { visible }) && self,
      setTexture: (nextKey: string) => Object.assign(image, { key: nextKey }) && self,
      destroy: () => {
        this.images = this.images.filter((other) => other !== image);
        if (this.petImage === image) {
          this.petImage = undefined;
        }
        if (this.playerImage === image) {
          this.playerImage = undefined;
        }
      },
    });
    return self;
  }

  private centerX(image: Image): number {
    return image.x - image.originX * image.width + image.width / 2;
  }

  private hearts(): readonly Image[] {
    return this.images.filter(({ key, visible }) => key === HEART.key && visible);
  }

  private circleAt({ x, y }: Point): Circle | undefined {
    return this.circles.find((circle) => circle.visible && Math.hypot(circle.x - x, circle.y - y) <= TOLERANCE);
  }

  private hand(part: HandPart): Circle | undefined {
    if (part === 'pet') {
      if (this.petHand === undefined || !this.petHand.visible) {
        return undefined;
      }
      if (this.petImage !== undefined && Math.abs(this.petHand.x - this.centerX(this.petImage)) > TOLERANCE) {
        return undefined;
      }
      return this.petHand;
    }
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
    if (part === 'pet') {
      let heldSide: Exclude<ButtonName, 'up'> | undefined;
      const pressSide = (nextSide: Exclude<ButtonName, 'up'>): void => {
        if (heldSide === nextSide) {
          return;
        }
        if (heldSide !== undefined) {
          this.touch(this.circleAt(buttonLayout(WINDOW.width, WINDOW.height)[heldSide]), 'pointerup', heldSide);
        }
        heldSide = nextSide;
        this.touch(this.circleAt(buttonLayout(WINDOW.width, WINDOW.height)[nextSide]), 'pointerdown', nextSide);
      };
      for (let frame = 0; frame < WALK_FRAMES && this.hand('pet') === undefined; frame += 1) {
        const nextSide =
          this.petImage !== undefined && this.playerImage !== undefined
            ? this.centerX(this.petImage) < this.centerX(this.playerImage)
              ? 'left'
              : 'right'
            : side;
        pressSide(nextSide);
        this.run(FRAME_MS);
      }
      if (heldSide !== undefined) {
        this.touch(this.circleAt(buttonLayout(WINDOW.width, WINDOW.height)[heldSide]), 'pointerup', heldSide);
      }
      this.tapHand('pet');
      expect(this.hearts().length, 'hearts from stroking the pet').toBeGreaterThan(0);
      return;
    }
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

  // a night that has begun passes many hours in this minute
  momentAMinuteLater(): string {
    this.clock.run(MINUTE_MS);
    return this.moment();
  }

  moment(): string {
    const { hour, minute } = this.clock.time();
    return `${this.clock.weekday()} ${hour}:${String(minute).padStart(2, '0')}`;
  }
}

describe('TrainingScene, the bed and the time', () => {
  // the red proof keeps this name: the character that lies down and at once gets up again makes the clock jump
  it('jumps to 8:00 of the next day at once when the character lies down, and keeps the time when it gets up', () => {
    const room = new Room();
    room.clock.run(5 * HOUR_MS);
    expect(room.moment(), 'before the night').toBe('monday 13:00');

    room.use('bed', 'left');
    room.tapHand('bed');
    expect(room.moment(), 'up before the night has ended').toBe(TUESDAY_MORNING);

    room.tapHand('bed');
    room.clock.run(NIGHT_MS);
    room.tapHand('bed');
    expect(room.moment(), 'up after the night has ended').toBe('wednesday 8:00');
  });

  it('runs the clock fast from the moment the character lies down, until 8:00 of the next day, and as usual while it lies on', () => {
    const room = new Room();
    room.clock.run(5 * HOUR_MS);
    expect(room.moment(), 'before the night').toBe('monday 13:00');

    room.use('bed', 'left');
    expect(room.moment(), 'right after lying down').toBe('monday 13:00');

    room.clock.run(1_000);
    expect(room.moment(), 'a second later').toBe('monday 19:00');

    room.clock.run(1_000);
    expect(room.moment(), 'another second later').toBe('tuesday 1:00');

    room.clock.run(NIGHT_MS);
    expect(room.moment(), 'at the end of the night').toBe(TUESDAY_MORNING);

    room.clock.run(MINUTE_MS);
    room.run(ACTION_MS);
    expect(room.moment(), 'in the bed in the morning').toBe('tuesday 8:01');

    room.tapHand('bed');
    expect(room.moment(), 'after getting up').toBe('tuesday 8:01');
  });

  it('passes one night each time the character lies down, also from Sunday to Monday', () => {
    const room = new Room();
    room.clock.run(5 * DAY_MS);
    expect(room.moment(), 'before the first night').toBe('saturday 8:00');

    room.use('bed', 'left');
    room.clock.run(NIGHT_MS);
    room.tapHand('bed');
    expect(room.moment(), 'after the first night').toBe('sunday 8:00');

    room.tapHand('bed');
    room.clock.run(NIGHT_MS);
    expect(room.moment(), 'after the second night').toBe('monday 8:00');
  });

  it('ends the night at 8:00 of the next day at once when the player opens the settings', () => {
    const room = new Room();
    room.clock.run(5 * HOUR_MS);
    expect(room.moment(), 'before the night').toBe('monday 13:00');
    room.use('bed', 'left');
    room.clock.run(1_000);
    expect(room.moment(), 'in the night').toBe('monday 19:00');

    room.openSettings();

    expect(room.moment(), 'settings preserve the unfinished night').toBe('monday 19:00');
    room.resume();
    room.clock.run(1_000);
    expect(room.moment(), 'the same night resumes at its previous speed').toBe('tuesday 1:00');
  });

  it('keeps the time when the player opens the settings after the night, in the bed or out of it', () => {
    for (const place of ['in the bed', 'out of it']) {
      const room = new Room();
      expect(room.moment(), `${place}: before the night`).toBe('monday 8:00');
      room.use('bed', 'left');
      room.clock.run(NIGHT_MS);
      room.clock.run(5 * MINUTE_MS);
      if (place === 'out of it') {
        room.tapHand('bed');
      }

      room.openSettings();

      expect(room.moment(), `${place}: on the setup screen`).toBe('tuesday 8:05');
    }
  });

  it('keeps the time at the bedside table and the doors', () => {
    const room = new Room();
    room.use('bed', 'left');
    room.tapHand('bed');
    expect(room.moment(), 'after the night').toBe(TUESDAY_MORNING);

    room.use('bedsideTable', 'left');
    expect(room.momentAMinuteLater(), 'the bedside table is open').toBe('tuesday 8:01');
    room.tapHand('bedsideTable');
    expect(room.momentAMinuteLater(), 'the bedside table is closed').toBe('tuesday 8:02');

    room.use('door', 'right');
    room.run(ACTION_MS);
    expect(room.momentAMinuteLater(), 'through the door to the hall').toBe('tuesday 8:03');

    room.use('leftDoor', 'left');
    room.run(ACTION_MS);
    expect(room.momentAMinuteLater(), 'through the door back').toBe('tuesday 8:04');
  });

  it('keeps the time on the sofa and with the pet', () => {
    const room = new Room();
    room.use('bed', 'left');
    room.tapHand('bed');
    expect(room.moment(), 'after the night').toBe(TUESDAY_MORNING);
    room.use('door', 'right');
    room.run(ACTION_MS);

    expect(room.momentAMinuteLater(), 'in the hall').toBe('tuesday 8:01');

    room.use('sofa', 'right');
    expect(room.momentAMinuteLater(), 'on the sofa').toBe('tuesday 8:02');
    room.tapHand('sofa');
    expect(room.momentAMinuteLater(), 'up from the sofa').toBe('tuesday 8:03');

    room.use('pet', 'right');
    room.run(ACTION_MS);
    expect(room.momentAMinuteLater(), 'after stroking the pet').toBe('tuesday 8:04');
  });
});
