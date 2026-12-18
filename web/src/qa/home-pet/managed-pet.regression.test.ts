import { describe, expect, it, vi } from 'vitest';

import { HEART } from '../../assets';
import { CHARACTER_REGISTRY_KEY, type Character, type Pet } from '../../character';
import type { AuthorityState, GameplayIntent, OwnerSnapshot, RestKind, SceneGameplay } from '../../meet/gameplay';
import { MEETING_KEY, type GameSession } from '../../meet/meeting';
import { buttonLayout, TrainingScene } from '../../scenes/training';
import { nativeHud } from '../school98/native-hud';

vi.mock('phaser', () => ({ Scene: class {}, Scale: { Events: { RESIZE: 'resize' } } }));

type Handler = (...args: unknown[]) => void;
type Listener = { event: string; handler: Handler; context?: unknown; once: boolean };
type Node = {
  kind: string; key: string; x: number; y: number; originX: number; originY: number;
  displayWidth: number; displayHeight: number; visible: boolean; interactive: boolean;
  alpha: number; depth: number; listeners: Listener[];
};

class Events {
  private listeners: Listener[] = [];
  on(event: string, handler: Handler, context?: unknown): this {
    this.listeners.push({ event, handler, context, once: false });
    return this;
  }
  once(event: string, handler: Handler, context?: unknown): this {
    this.listeners.push({ event, handler, context, once: true });
    return this;
  }
  off(event: string, handler: Handler): this {
    this.listeners = this.listeners.filter((listener) => listener.event !== event || listener.handler !== handler);
    return this;
  }
  emit(event: string, ...args: unknown[]): void {
    const called = this.listeners.filter((listener) => listener.event === event);
    this.listeners = this.listeners.filter((listener) => !listener.once || !called.includes(listener));
    for (const { handler, context } of called) handler.apply(context, args);
  }
}

function fluent<T extends object>(target: T): T {
  const proxy: T = new Proxy(target, {
    get: (own, key) => key in own || key === 'then' ? Reflect.get(own, key) : () => proxy,
  });
  return proxy;
}

function bounds(node: Node) {
  return {
    left: node.x - node.originX * node.displayWidth,
    top: node.y - node.originY * node.displayHeight,
    width: node.displayWidth,
    height: node.displayHeight,
  };
}

function hallSnapshot(overrides: {
  worldX?: number;
  paused?: boolean;
  rest?: RestKind;
  generation?: number;
  room?: string;
} = {}): OwnerSnapshot {
  return {
    generation: overrides.generation ?? 1,
    sequence: 1,
    appliedRequest: 0,
    entry: 1,
    gameTimeMs: 480_000,
    place: {
      room: overrides.room ?? 'hall',
      instance: 'hall-1',
      width: 800,
      floorY: 550,
      minX: 80,
      maxX: 720,
      targets: [
        { id: 'sofa', bounds: { x: 180, y: 320, width: 440, height: 230 }, centerX: 303, centerY: 458, reach: 75, reachKind: 'center', enabled: true },
      ],
      seats: [],
      npcs: [],
    },
    actor: { worldX: overrides.worldX ?? 100, floorY: 550, pose: 'stand', direction: 0, jumpMs: 0, pushUpMs: 0, kimonoOn: false },
    inventory: { slots: [undefined, undefined, undefined, undefined] },
    sources: [],
    activities: [],
    paused: overrides.paused ?? false,
    domains: [],
    profile: { gender: 'girl', age: 30, kimono: 'blue', belt: 'white', homeStop: 'varketili', floor: 3 },
    core: {
      rest: { kind: overrides.rest ?? 'none', preRestX: 400, toiletOpen: false },
      holders: [],
      restaurant: { step: 'none' },
      club: { phase: 'idle', pushUps: 0, repeatMs: 0, warmUpMs: 0, fromX: 0, gatherMs: 0, greetingMs: 0, practice: { phase: 'idle' } },
    },
  };
}

class ManagedHallFixture {
  readonly intents: GameplayIntent[] = [];
  readonly hereCalls: unknown[] = [];
  authorityState: AuthorityState = { kind: 'ready', generation: 1 };
  snapshot: OwnerSnapshot;
  private readonly scene: TrainingScene;
  private readonly events = new Events();
  private readonly textures = new Map<string, { width: number; height: number }>();
  private readonly nodes: Node[] = [];
  private readonly registry = new Map<string, unknown>();
  readonly size = { width: 800, height: 600 };
  private now = 0;
  private active = true;
  private nextRequest = 1;
  private readonly updateHud: () => void;
  player: Character;

  constructor(pet: Pet = 'cat', initialWorldX = 100) {
    this.snapshot = hallSnapshot({ worldX: initialWorldX });
    this.player = pet === 'none'
      ? { gender: 'girl', age: 30, name: 'Nika', belt: 'white', kimono: 'blue', floor: 3, homeStop: 'varketili', pet: 'none' }
      : { gender: 'girl', age: 30, name: 'Nika', belt: 'white', kimono: 'blue', floor: 3, homeStop: 'varketili', pet, petName: 'Home pet' };
    const session: GameSession = {
      start: () => undefined,
      stop: () => undefined,
      destroy: () => undefined,
      session: () => undefined,
      initialize: () => undefined,
      others: () => [],
      here: (...args) => { this.hereCalls.push(args); },
      away: () => undefined,
      giveFive: () => undefined,
      takeFives: () => [],
      takeResults: () => [],
      authority: () => this.authorityState,
      owner: () => this.snapshot,
      sendIntent: (intent) => {
        this.intents.push(intent);
        return this.nextRequest++;
      },
      setName: () => undefined,
      requestRoster: () => undefined,
      roster: () => undefined,
      rosterCursor: () => undefined,
    };
    this.registry.set(CHARACTER_REGISTRY_KEY, this.player);
    this.registry.set(MEETING_KEY, session);
    this.scene = new TrainingScene({ kind: 'managed', session } satisfies SceneGameplay);
    Object.assign(this.scene, {
      scale: fluent(Object.assign(this.size, { on: () => undefined, off: () => undefined })),
      events: this.events,
      game: { events: new Events() },
      input: { keyboard: new Events() },
      registry: { get: (key: string) => this.registry.get(key), has: (key: string) => this.registry.has(key) },
      load: fluent({ svg: (key: string, _url: string, size?: { width: number; height: number }) => {
        if (!this.textures.has(key)) this.textures.set(key, { width: size?.width ?? 1, height: size?.height ?? 1 });
      } }),
      cache: { audio: { exists: () => false } },
      sound: fluent({}),
      tweens: fluent({}),
      add: fluent({
        image: (x: number, y: number, key: string) => {
          const texture = this.textures.get(key);
          return this.draw({ kind: 'image', x, y, key, displayWidth: texture?.width ?? 1, displayHeight: texture?.height ?? 1 });
        },
        circle: (x = 0, y = 0, radius = 1) => this.draw({ kind: 'circle', x, y, displayWidth: radius * 2, displayHeight: radius * 2 }),
        rectangle: (x = 0, y = 0, width = 1, height = 1) => this.draw({ kind: 'rectangle', x, y, displayWidth: width, displayHeight: height }),
        triangle: () => this.draw({ kind: 'triangle' }),
        graphics: () => this.draw({ kind: 'graphics' }),
        text: (x: number, y: number) => this.draw({ kind: 'text', x, y }),
      }),
      scene: fluent({
        sleep: () => { this.active = false; this.events.emit('sleep'); },
        launch: () => undefined,
        restart: () => undefined,
      }),
    });
    const hud = nativeHud(this.scene);
    Object.assign(this.scene, { scene: hud.plugin });
    this.updateHud = hud.update;
    this.scene.init({ room: 'hall' });
    this.scene.preload();
    this.scene.create({ room: 'hall' });
  }

  private draw(own: Partial<Node>): object {
    const node: Node = {
      kind: '', key: '', x: 0, y: 0, originX: 0.5, originY: 0.5,
      displayWidth: 1, displayHeight: 1, visible: true, interactive: false,
      alpha: 1, depth: 0, listeners: [], ...own,
    };
    this.nodes.push(node);
    const width = node.displayWidth;
    const height = node.displayHeight;
    const set = (changes: Partial<Node>): object => Object.assign(node, changes) && object;
    const object: object = fluent(Object.assign(node, {
      setPosition: (x: number, y: number) => set({ x, y }),
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: x * width, displayHeight: y * height }),
      setVisible: (visible: boolean) => set({ visible }),
      setAlpha: (alpha: number) => set({ alpha }),
      setDepth: (depth: number) => set({ depth }),
      setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }),
      setTexture: (key: string) => {
        const old = this.textures.get(node.key);
        const next = this.textures.get(key);
        return set({ key, displayWidth: node.displayWidth * (next?.width ?? 1) / (old?.width ?? 1), displayHeight: node.displayHeight * (next?.height ?? 1) / (old?.height ?? 1) });
      },
      destroy: () => set({ visible: false, interactive: false }),
      on: (event: string, handler: Handler, context?: unknown) => {
        node.listeners.push({ event, handler, context, once: false });
        return object;
      },
    }));
    return object;
  }

  shown(): Node[] {
    return this.nodes.filter(({ visible, alpha }) => visible && alpha > 0).sort((a, b) => a.depth - b.depth);
  }

  pets(): Node[] {
    return this.shown().filter(({ kind, key }) => kind === 'image' && /pet-(cat|dog|rabbit)/.test(key));
  }

  pet(): Node {
    const pets = this.pets();
    expect(pets).toHaveLength(1);
    return pets[0]!;
  }

  hearts(): Node[] {
    return this.shown().filter(({ key }) => key === HEART.key);
  }

  walkingLegs(): Node[] {
    return this.shown().filter((node) => node.kind === 'graphics' && (node.depth === -0.21 || node.depth === -0.19));
  }

  petHand(): Node | undefined {
    const box = bounds(this.pet());
    const centerX = box.left + box.width / 2;
    return this.shown().find((node) => node.kind === 'circle' && node.interactive &&
      Math.abs(node.x - centerX) < 5 && node.y >= box.top && node.y <= box.top + box.height);
  }

  run(ms: number, frameMs = 100): void {
    for (let elapsed = 0; elapsed < ms;) {
      const delta = Math.min(frameMs, ms - elapsed);
      elapsed += delta;
      this.now += delta;
      if (this.active) this.scene.update(this.now, delta);
      this.updateHud();
    }
  }

  tap(point: { x: number; y: number }): void {
    const node = this.shown().filter((candidate) => candidate.interactive && Math.hypot(candidate.x - point.x, candidate.y - point.y) <= candidate.displayWidth / 2).at(-1);
    for (const event of ['pointerdown', 'pointerup']) {
      for (const { handler, context } of node?.listeners.filter((listener) => listener.event === event) ?? []) {
        handler.call(context, { id: 1, pointerId: 11 }, 0, 0, { stopPropagation: () => undefined });
      }
    }
  }

  openSettings(): void {
    this.tap(buttonLayout(this.size.width, this.size.height).settings);
    expect(this.active).toBe(false);
  }

  wake(edit: { readonly pet: 'none' } | { readonly pet: Exclude<Pet, 'none'>; readonly petName: string }): void {
    const base = { gender: this.player.gender, age: this.player.age, name: this.player.name, belt: this.player.belt, kimono: this.player.kimono, floor: this.player.floor, homeStop: this.player.homeStop };
    this.player = edit.pet === 'none' ? { ...base, pet: 'none' } : { ...base, pet: edit.pet, petName: edit.petName };
    this.registry.set(CHARACTER_REGISTRY_KEY, this.player);
    this.active = true;
    this.events.emit('wake');
  }
}

describe('TECH-160 managed-mode hall pet integration', () => {
  it('patrols in managed ready hall, gates live reach on confirmed worldX, and pets with zero intents', () => {
    const fixture = new ManagedHallFixture('cat', 80);
    const start = bounds(fixture.pet());
    fixture.run(3_000);
    const walking = bounds(fixture.pet());
    expect(Math.abs(walking.left - start.left)).toBeGreaterThan(5);
    expect(fixture.hereCalls).toHaveLength(0);
    expect(fixture.intents).toHaveLength(0);
    expect(fixture.petHand(), 'distant confirmed actor cannot see pet hand').toBeUndefined();

    const liveCenterX = walking.left + walking.width / 2;
    fixture.snapshot = hallSnapshot({ worldX: liveCenterX });
    fixture.run(20, 20);
    const hand = fixture.petHand() ?? expect.fail('confirmed nearby actor sees live pet hand');

    const beforeStroke = bounds(fixture.pet()).left;
    fixture.tap(hand);
    fixture.run(300, 100);
    expect(fixture.hearts()).toHaveLength(3);
    expect(bounds(fixture.pet()).left).toBeCloseTo(beforeStroke, 4);
    expect(fixture.intents, 'petting stays decorative with zero gameplay intents').toHaveLength(0);

    fixture.run(1_000, 100);
    expect(fixture.hearts()).toHaveLength(0);

    fixture.snapshot = hallSnapshot({ worldX: liveCenterX, rest: 'sofa' });
    const whenSeated = bounds(fixture.pet()).left;
    fixture.run(400, 100);
    expect(fixture.petHand(), 'seated player sees no pet hand').toBeUndefined();
    expect(Math.abs(bounds(fixture.pet()).left - whenSeated), 'pet keeps walking while player sits').toBeGreaterThan(1);
  });

  it('freezes pet motion on pause or authority loss and applies decorative species edits on wake', () => {
    const fixture = new ManagedHallFixture('cat', 400);
    const control = new ManagedHallFixture('cat', 400);
    fixture.run(3_000);
    control.run(3_000);
    const atWalking = bounds(fixture.pet());

    fixture.snapshot = hallSnapshot({ worldX: 400, paused: true });
    fixture.run(5_000, 250);
    expect(bounds(fixture.pet()), 'paused snapshot freezes pet without catch-up').toEqual(atWalking);
    expect(fixture.petHand()).toBeUndefined();

    fixture.snapshot = hallSnapshot({ worldX: 400, paused: false });
    fixture.authorityState = { kind: 'recovering' };
    fixture.run(5_000, 250);
    expect(bounds(fixture.pet()), 'recovering authority freezes pet without catch-up').toEqual(atWalking);
    expect(fixture.petHand()).toBeUndefined();

    fixture.authorityState = { kind: 'refused', status: 'notReady' };
    fixture.run(2_000, 250);
    expect(bounds(fixture.pet()), 'refused authority freezes pet').toEqual(atWalking);

    fixture.authorityState = { kind: 'ready', generation: 1 };
    fixture.run(200, 100);
    control.run(200, 100);
    expect(bounds(fixture.pet()), 'resuming ready state advances only active step with no catch-up').toEqual(bounds(control.pet()));
    expect(Math.abs(bounds(fixture.pet()).left - atWalking.left)).toBeGreaterThan(1);

    const catCenterX = bounds(fixture.pet()).left + bounds(fixture.pet()).width / 2;
    fixture.snapshot = hallSnapshot({ worldX: catCenterX });
    fixture.run(20, 20);
    fixture.tap(fixture.petHand() ?? expect.fail('live cat hand before species switch'));
    fixture.run(200, 100);
    expect(fixture.hearts()).toHaveLength(3);
    expect(fixture.walkingLegs()).toHaveLength(2);

    fixture.openSettings();
    fixture.wake({ pet: 'dog', petName: 'Buddy' });
    expect(fixture.pet().key).toBe('pet-dog-sitting');
    expect(fixture.hearts()).toHaveLength(0);
    expect(fixture.walkingLegs()).toHaveLength(0);
    const profileEdit = fixture.intents.find((intent) => intent.kind === 'edit-profile');
    expect(profileEdit).toBeDefined();
    expect(JSON.stringify(profileEdit)).not.toContain('dog');
    expect(JSON.stringify(profileEdit)).not.toContain('Buddy');

    fixture.run(3_000);
    const dogCenterX = bounds(fixture.pet()).left + bounds(fixture.pet()).width / 2;
    fixture.snapshot = hallSnapshot({ worldX: dogCenterX });
    fixture.run(20, 20);
    fixture.tap(fixture.petHand() ?? expect.fail('live dog hand before removal'));
    fixture.run(200, 100);
    expect(fixture.hearts()).toHaveLength(3);
    expect(fixture.walkingLegs()).toHaveLength(2);

    fixture.openSettings();
    fixture.wake({ pet: 'none' });
    expect(fixture.pets()).toHaveLength(0);
    expect(fixture.hearts()).toHaveLength(0);
    expect(fixture.walkingLegs()).toHaveLength(0);
  });
});
