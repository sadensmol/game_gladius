import { afterEach, describe, expect, it, vi } from 'vitest';

import { BEDSIDE_TABLE_OPEN, HEART, KIMONO, PET_CAT_SITTING, PET_DOG_SITTING, PET_RABBIT, SOFA, WARDROBE_OPEN } from '../assets';
import { CHARACTER_REGISTRY_KEY, type Character, type Pet } from '../character';
import { GameClock } from '../game-clock';
import type { AuthorityState, GameplayIntent, OwnerSnapshot, RestKind, SceneGameplay } from '../meet/gameplay';
import { MEETING_KEY, type GameSession } from '../meet/meeting';
import { TEXTS } from '../texts';
import { DOOR_TIME_MS, expectPicture, FakeGame, goThrough, isHandAt, tapHand, use, walkTo } from '../test-support/fake-game';
import { nativeHud } from '../test-support/native-hud';
import { BUTTON_INSET, BUTTON_PITCH, BUTTON_RADIUS } from './button-place';
import { hallLayout, hallPetPose } from './hall';
import { roomScale } from './room-geometry';
import { buttonLayout, TrainingScene } from './training';
import { isCombatButton } from '../test-support/combat-buttons';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe('hall, wardrobe, bedside table, and bedroom rest', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lets the character sit on and stand up from the hall sofa and stroke the chosen pet', () => {
    const game = new FakeGame({ room: 'hall', from: 'bedroom' }, { player: { pet: 'cat', petName: 'Milo' } });
    expectPicture(game, SOFA);
    expectPicture(game, PET_CAT_SITTING);

    use(game, 'sofa');
    expect(isHandAt(game, 'sofa')).toBe(true);
    tapHand(game, 'sofa');

    use(game, 'pet');
    expect(game.pictures(HEART).length).toBeGreaterThan(0);
    // stroke completes after the animation duration and clears the hearts
    game.run(3_000, 100);
    expect(game.pictures(HEART)).toHaveLength(0);

    // leaving the hall mid-stroke cleans up active heart sprites
    const leaving = new FakeGame({ room: 'hall', from: 'bedroom' }, { player: { pet: 'cat', petName: 'Milo' } });
    use(leaving, 'pet');
    expect(leaving.pictures(HEART).length).toBeGreaterThan(0);
    goThrough(leaving, 'right', 'kitchen');
    expect(leaving.room).toBe('kitchen');

    const dogHall = new FakeGame({ room: 'hall', from: 'bedroom' }, { player: { pet: 'dog', petName: 'Rex' } });
    expectPicture(dogHall, PET_DOG_SITTING);
    const rabbitHall = new FakeGame({ room: 'hall', from: 'bedroom' }, { player: { pet: 'rabbit', petName: 'Bun' } });
    expectPicture(rabbitHall, PET_RABBIT);
  });

  it('opens the wardrobe in the toilet room to wear and remove the kimono and blocks the kitchen exit without it', () => {
    const game = new FakeGame({ room: 'toilet', from: 'bedroom' }, { player: { kimono: 'blue', belt: 'white', age: 30 } });
    use(game, 'wardrobe');
    expectPicture(game, WARDROBE_OPEN);
    expectPicture(game, KIMONO);

    use(game, 'kimono');
    expect(game.pictures(KIMONO)).toHaveLength(0);

    // hang the kimono back inside the wardrobe
    use(game, 'kimono');
    expectPicture(game, KIMONO);
    // put it back on and close wardrobe
    use(game, 'kimono');
    tapHand(game, 'wardrobe');
    expect(game.pictures(WARDROBE_OPEN)).toHaveLength(0);

    const dressed = new FakeGame({ room: 'kitchen', from: 'hall', kimonoOn: true });
    walkTo(dressed, 'door');
    expect(dressed.isHandCrossedOut('right')).toBe(false);
    goThrough(dressed, 'right', 'corridor');
    expect(dressed.room).toBe('corridor');

    const bare = new FakeGame({ room: 'kitchen', from: 'hall', kimonoOn: false });
    walkTo(bare, 'door');
    expect(bare.isHandCrossedOut('right')).toBe(true);
  });

  it('opens and closes the bedside table and sleeps overnight or naps in kimono in the bedroom', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'bedroom', kimonoOn: false }, { clock, player: { age: 30 } });
    use(game, 'bedsideTable');
    expectPicture(game, BEDSIDE_TABLE_OPEN);
    tapHand(game, 'bedsideTable');
    expect(game.pictures(BEDSIDE_TABLE_OPEN)).toHaveLength(0);

    // sleep overnight without kimono fast-forwards to next day 8:00
    use(game, 'bed');
    clock.run(30_000);
    game.run(30_000, 500);
    expect(clock.weekday()).toBe('tuesday');
    expect(clock.time()).toMatchObject({ hour: 8 });
    tapHand(game, 'bed');

    // rest in kimono fast-forwards one hour
    const napClock = new GameClock();
    const napGame = new FakeGame({ room: 'bedroom', kimonoOn: true }, { clock: napClock, player: { age: 30 } });
    use(napGame, 'bed');
    napClock.run(10_000);
    napGame.run(10_000, 500);
    expect(napClock.time().hour).toBeGreaterThanOrEqual(9);
    tapHand(napGame, 'bed');
    use(napGame, 'toiletDoor');
    napGame.run(DOOR_TIME_MS);
    expect(napGame.room).toBe('toilet');
  });

  it('refills a partially used water bottle at the kitchen sink', () => {
    const game = new FakeGame({
      room: 'kitchen',
      from: 'hall',
      inventory: {
        slots: [{ item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 1 }, undefined, undefined, undefined],
        selected: 0,
      },
    });
    walkTo(game, 'sink');
    const refill = game.shown().find((node) => node.text === TEXTS.ka.inventory.refill);
    expect(refill).toBeDefined();
    if (refill !== undefined) game.tap(refill);
    game.run(100);
    expect(game.shown().find((node) => node.text === TEXTS.ka.inventory.refill)).toBeUndefined();
  });
});

describe('walking hall pet (solo, managed, and resize continuity)', () => {
  type Handler = (...args: unknown[]) => void;
  type Listener = { event: string; handler: Handler; context?: unknown; once: boolean };
  type Size = { width: number; height: number };
  type PetNode = {
    kind: string; key: string; x: number; y: number; originX: number; originY: number;
    displayWidth: number; displayHeight: number; visible: boolean; interactive: boolean;
    alpha: number; depth: number; flipX: boolean; angle: number; text: string; name?: string;
    listeners: Listener[];
  };

  class LocalEvents {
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
      this.listeners = this.listeners.filter((l) => l.event !== event || l.handler !== handler);
      return this;
    }
    emit(event: string, ...args: unknown[]): void {
      const called = this.listeners.filter((l) => l.event === event);
      this.listeners = this.listeners.filter((l) => !l.once || !called.includes(l));
      for (const { handler, context } of called) handler.apply(context, args);
    }
  }

  function fluent<T extends object>(target: T): T {
    const proxy: T = new Proxy(target, {
      get: (own, key) => (key in own || key === 'then' ? Reflect.get(own, key) : () => proxy),
    });
    return proxy;
  }

  function nodeBounds(node: PetNode) {
    return {
      left: node.x - node.originX * node.displayWidth,
      top: node.y - node.originY * node.displayHeight,
      width: node.displayWidth,
      height: node.displayHeight,
    };
  }

  function hallSnapshot(overrides: { worldX?: number; paused?: boolean; rest?: RestKind } = {}): OwnerSnapshot {
    return {
      generation: 1,
      sequence: 1,
      appliedRequest: 0,
      entry: 1,
      gameTimeMs: 480_000,
      place: {
        room: 'hall',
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

  class HallHarness {
    readonly intents: GameplayIntent[] = [];
    readonly hereCalls: unknown[] = [];
    readonly launches: string[] = [];
    readonly size: Size;
    authorityState: AuthorityState = { kind: 'ready', generation: 1 };
    snapshot: OwnerSnapshot;
    player: Character;
    private readonly scene: TrainingScene;
    private readonly events = new LocalEvents();
    private readonly keyboard = new LocalEvents();
    private readonly resizeEvents = new LocalEvents();
    private readonly textures = new Map<string, { width: number; height: number }>();
    private readonly nodes: PetNode[] = [];
    private readonly registry = new Map<string, unknown>();
    private readonly updateHud: () => void;
    private now = 0;
    private active = true;
    private nextRequest = 1;

    constructor(
      pet: Pet = 'cat',
      options: { readonly size?: Size; readonly managed?: boolean; readonly worldX?: number } = {},
    ) {
      this.size = { ...(options.size ?? { width: 800, height: 600 }) };
      this.snapshot = hallSnapshot({ worldX: options.worldX ?? 100 });
      this.player = pet === 'none'
        ? { gender: 'girl', age: 30, name: 'Nika', belt: 'white', kimono: 'blue', floor: 3, homeStop: 'varketili', pet: 'none' }
        : { gender: 'girl', age: 30, name: 'Nika', belt: 'white', kimono: 'blue', floor: 3, homeStop: 'varketili', pet, petName: 'Home pet' };
      this.registry.set(CHARACTER_REGISTRY_KEY, this.player);
      if (options.managed) {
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
        this.registry.set(MEETING_KEY, session);
        this.scene = new TrainingScene({ kind: 'managed', session } satisfies SceneGameplay);
      } else {
        this.scene = new TrainingScene();
      }
      Object.assign(this.scene, {
        scale: fluent(Object.assign(this.size, {
          on: this.resizeEvents.on.bind(this.resizeEvents),
          off: this.resizeEvents.off.bind(this.resizeEvents),
        })),
        events: this.events,
        game: { events: new LocalEvents() },
        input: { keyboard: this.keyboard },
        registry: { get: (key: string) => this.registry.get(key), has: (key: string) => this.registry.has(key) },
        load: fluent({ svg: (key: string, _url: string, size?: Size) => {
          if (!this.textures.has(key)) this.textures.set(key, { width: size?.width ?? 1, height: size?.height ?? 1 });
        } }),
        cache: { audio: { exists: () => false } },
        sound: fluent({}),
        tweens: fluent({}),
        add: fluent({
          image: (x: number, y: number, key: string) => {
            const texture = this.textures.get(key);
            expect(texture, `preloaded image ${key}`).toBeDefined();
            return this.draw({ kind: 'image', x, y, key, displayWidth: texture?.width ?? 1, displayHeight: texture?.height ?? 1 });
          },
          circle: (x = 0, y = 0, radius = 1) => this.draw({ kind: 'circle', x, y, displayWidth: radius * 2, displayHeight: radius * 2 }),
          rectangle: (x = 0, y = 0, width = 1, height = 1) => this.draw({ kind: 'rectangle', x, y, displayWidth: width, displayHeight: height }),
          triangle: () => this.draw({ kind: 'triangle' }),
          graphics: () => this.draw({ kind: 'graphics' }),
          text: (x: number, y: number, text = '') => this.draw({ kind: 'text', x, y, text }),
        }),
        scene: fluent({
          sleep: () => { this.active = false; this.events.emit('sleep'); },
          launch: (key: string) => { this.launches.push(key); },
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

    private draw(own: Partial<PetNode>): object {
      const node: PetNode = {
        kind: '', key: '', x: 0, y: 0, originX: 0.5, originY: 0.5,
        displayWidth: 1, displayHeight: 1, visible: true, interactive: false,
        alpha: 1, depth: 0, flipX: false, angle: 0, text: '', listeners: [], ...own,
      };
      this.nodes.push(node);
      const width = node.displayWidth;
      const height = node.displayHeight;
      const set = (changes: Partial<PetNode>): object => Object.assign(node, changes) && object;
      const object: object = fluent(Object.assign(node, {
        setPosition: (x: number, y: number) => set({ x, y }),
        setX: (x: number) => set({ x }),
        setY: (y: number) => set({ y }),
        setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
        setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
        setScale: (x: number, y = x) => set({ displayWidth: x * width, displayHeight: y * height }),
        setVisible: (visible: boolean) => set({ visible }),
        setAlpha: (alpha: number) => set({ alpha }),
        setName: (name: string) => set({ name }),
        setDepth: (depth: number) => set({ depth }),
        setFlipX: (flipX: boolean) => set({ flipX }),
        setAngle: (angle: number) => set({ angle }),
        setRotation: (radians: number) => set({ angle: (radians * 180) / Math.PI }),
        setInteractive: () => set({ interactive: true }),
        disableInteractive: () => set({ interactive: false }),
        setTexture: (key: string) => {
          expect(this.textures.has(key), `preloaded replacement ${key}`).toBe(true);
          const old = this.textures.get(node.key);
          const next = this.textures.get(key);
          return set({
            key,
            displayWidth: (node.displayWidth * (next?.width ?? 1)) / (old?.width ?? 1),
            displayHeight: (node.displayHeight * (next?.height ?? 1)) / (old?.height ?? 1),
          });
        },
        setText: (text: string) => set({ text }),
        destroy: () => set({ visible: false, interactive: false }),
        on: (event: string, handler: Handler, context?: unknown) => {
          node.listeners.push({ event, handler, context, once: false });
          return object;
        },
      }));
      Object.defineProperties(node, {
        width: { get: () => (node.kind === 'text' ? node.text.length * 10 : node.displayWidth) },
        height: { get: () => node.displayHeight },
      });
      return object;
    }

    shown(): PetNode[] {
      return this.nodes.filter(({ visible, alpha }) => visible && alpha > 0).sort((a, b) => a.depth - b.depth);
    }
    pets(): PetNode[] {
      return this.shown().filter(({ kind, key }) => kind === 'image' && /pet-(cat|dog|rabbit)/.test(key));
    }
    pet(): PetNode {
      const pets = this.pets();
      expect(pets).toHaveLength(1);
      return pets[0] ?? expect.fail('missing household pet');
    }
    hearts(): PetNode[] {
      return this.shown().filter(({ key }) => key === HEART.key);
    }
    walkingLegs(): PetNode[] {
      return this.shown().filter((node) => node.kind === 'graphics' && (node.depth === -0.21 || node.depth === -0.19));
    }
    petHand(): PetNode | undefined {
      const box = nodeBounds(this.pet());
      return this.shown().find((node) => node.kind === 'circle' && node.interactive && !isCombatButton(node) &&
        node.x >= box.left && node.x <= box.left + box.width && node.y >= box.top && node.y <= box.top + box.height);
    }
    run(ms: number, frameMs = 20): void {
      for (let elapsed = 0; elapsed < ms;) {
        const delta = Math.min(frameMs, ms - elapsed);
        elapsed += delta;
        this.now += delta;
        if (this.active) this.scene.update(this.now, delta);
        this.updateHud();
      }
    }
    tap(point: { x: number; y: number }): void {
      const node = this.shown().filter((n) => n.interactive && Math.hypot(n.x - point.x, n.y - point.y) <= n.displayWidth / 2).at(-1);
      for (const event of ['pointerdown', 'pointerup']) {
        for (const { handler, context } of node?.listeners.filter((l) => l.event === event) ?? []) {
          handler.call(context, { id: 1, pointerId: 11 }, 0, 0, { stopPropagation: () => undefined });
        }
      }
    }
    key(code: string, tagName?: string): void {
      for (const type of ['keydown', 'keyup']) {
        this.keyboard.emit(type, {
          type, code, key: code === 'Space' ? ' ' : code, repeat: false,
          altKey: false, ctrlKey: false, metaKey: false, target: tagName === undefined ? null : { tagName },
        });
      }
    }
    approach(): void {
      for (let frame = 0; frame < 500; frame += 1) {
        const body = this.shown().find(({ key }) => /^room-girl(-moving-(front|side))?$/.test(key)) ?? expect.fail('missing player');
        const middle = body.x + (0.5 - body.originX) * body.displayWidth;
        const pet = nodeBounds(this.pet());
        const destination = pet.left + pet.width / 2;
        if (Math.abs(middle - destination) <= 8 && this.petHand() !== undefined) return;
        const code = middle < destination ? 'ArrowRight' : 'ArrowLeft';
        this.keyboard.emit('keydown', { type: 'keydown', code, key: code, repeat: false, target: null });
        this.run(20);
        this.keyboard.emit('keyup', { type: 'keyup', code, key: code, target: null });
      }
      expect.fail('player never reached the live pet');
    }
    settings(name: 'settings' | 'gameSettings'): void {
      this.tap(buttonLayout(this.size.width, this.size.height)[name]);
      expect(this.active).toBe(false);
    }
    wake(edit: Partial<Character> = {}): void {
      this.player = { ...this.player, ...edit } as Character;
      this.registry.set(CHARACTER_REGISTRY_KEY, this.player);
      this.active = true;
      this.events.emit('wake');
    }
    resize(size: Size): void {
      Object.assign(this.size, size);
      this.resizeEvents.emit('resize', size);
    }
  }

  const SPECIES = ['cat', 'dog', 'rabbit'] as const;
  const SITTING_KEYS = { cat: 'pet-cat-sitting', dog: 'pet-dog-sitting', rabbit: 'room-pet-rabbit' } as const;
  const WINDOWS: readonly Size[] = [
    { width: 800, height: 600 }, { width: 390, height: 844 },
    { width: 1180, height: 820 }, { width: 820, height: 1180 },
    { width: 3840, height: 480 }, { width: 320, height: 2160 },
  ];

  function expectWalking(game: HallHarness): void {
    const start = nodeBounds(game.pet());
    for (let elapsed = 0; elapsed < 5_000; elapsed += 100) {
      game.run(100);
      const current = nodeBounds(game.pet());
      if (Math.abs(current.left - start.left) > 5 && current.top + current.height > start.top + start.height + 5) break;
    }
    const current = nodeBounds(game.pet());
    expect(Math.abs(current.left - start.left)).toBeGreaterThan(5);
    expect(current.top + current.height).toBeGreaterThan(start.top + start.height + 5);
  }

  function expectSafe(game: HallHarness): void {
    const { width, height } = game.size;
    const box = nodeBounds(game.pet());
    const scale = Math.min(width / 800, height / 600);
    for (const value of Object.values(box)) expect(Number.isFinite(value)).toBe(true);
    expect(box.left).toBeGreaterThanOrEqual(160 * scale - 0.5);
    expect(box.left + box.width).toBeLessThanOrEqual(width - 160 * scale + 0.5);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.top + box.height).toBeLessThanOrEqual(height + 0.5);
    expect(box.top + box.height).toBeGreaterThan((height * 550) / 600 - 40 * scale);
    for (const button of Object.values(buttonLayout(width, height))) {
      const x = Math.max(box.left, Math.min(button.x, box.left + box.width));
      const y = Math.max(box.top, Math.min(button.y, box.top + box.height));
      expect(Math.hypot(x - button.x, y - button.y)).toBeGreaterThanOrEqual(button.radius);
    }
  }

  function patrolBounds({ width, height }: Size) {
    const { pet, sofa, door, leftDoor } = hallLayout(width, height);
    const scale = roomScale(width, height);
    const min = Math.max(leftDoor.x + leftDoor.width + 8 * scale, sofa.x, (BUTTON_INSET + BUTTON_PITCH + BUTTON_RADIUS + 8) * scale);
    const max = Math.max(min, Math.min(door.x - 8 * scale, sofa.x + sofa.width, width - (BUTTON_INSET + BUTTON_RADIUS + 8) * scale) - pet.width);
    return { min, max };
  }

  function relativeShare(left: number, size: Size): number {
    const { min, max } = patrolBounds(size);
    return (left - min) / (max - min);
  }

  it.each(SPECIES)('%s starts floor travel without input and patrols safely in both directions', (species) => {
    const game = new HallHarness(species);
    expect(game.pet().key).toBe(SITTING_KEYS[species]);
    expect(game.walkingLegs()).toHaveLength(0);
    expectWalking(game);
    expect(game.pet().key).toBe(`pet-${species}-walking`);
    expect(game.walkingLegs()).toHaveLength(2);
    let previous = nodeBounds(game.pet()).left;
    let lastDirection = 0;
    let rightChecks = 0;
    let leftChecks = 0;
    const directions = new Set<number>();
    const bottoms: number[] = [];
    for (let frame = 0; frame < 120; frame += 1) {
      game.run(250, 250);
      expectSafe(game);
      const box = nodeBounds(game.pet());
      if (frame >= 2) bottoms.push(box.top + box.height);
      const next = box.left;
      if (Math.abs(next - previous) > 0.1) {
        const direction = Math.sign(next - previous);
        directions.add(direction);
        if (direction === lastDirection) {
          expect(game.pet().flipX).toBe(direction < 0);
          if (direction > 0) rightChecks += 1; else leftChecks += 1;
        }
        lastDirection = direction;
      }
      previous = next;
    }
    expect(directions).toEqual(new Set([-1, 1]));
    expect(rightChecks).toBeGreaterThan(0);
    expect(leftChecks).toBeGreaterThan(0);
    const verticalSpan = Math.max(...bottoms) - Math.min(...bottoms);
    if (species === 'rabbit') expect(verticalSpan).toBeGreaterThan(5);
    else expect(verticalSpan).toBeLessThan(0.01);
  });

  it('recovers from zero size and preserves normalized patrol share across aspect-ratio resizes and long frames', () => {
    const PORTRAIT: Size = { width: 820, height: 1180 };
    const LANDSCAPE: Size = { width: 1180, height: 820 };
    const DESKTOP: Size = { width: 1280, height: 720 };

    for (const elapsedMs of [4_000, 12_000, 30_000, 47_500]) {
      const portrait = hallPetPose(PORTRAIT.width, PORTRAIT.height, elapsedMs);
      const landscape = hallPetPose(LANDSCAPE.width, LANDSCAPE.height, elapsedMs);
      const desktop = hallPetPose(DESKTOP.width, DESKTOP.height, elapsedMs);
      const pShare = relativeShare(portrait.box.x, PORTRAIT);
      expect(pShare).toBeGreaterThanOrEqual(0);
      expect(pShare).toBeLessThanOrEqual(1);
      expect(relativeShare(landscape.box.x, LANDSCAPE)).toBeCloseTo(pShare, 6);
      expect(relativeShare(desktop.box.x, DESKTOP)).toBeCloseTo(pShare, 6);
      expect(landscape.direction).toBe(portrait.direction);
      expect(desktop.direction).toBe(portrait.direction);
    }

    const zero = new HallHarness('rabbit', { size: { width: 0, height: 0 } });
    const fresh = new HallHarness('rabbit', { size: WINDOWS[0]! });
    zero.run(30_000, 1_000);
    zero.resize(WINDOWS[0]!);
    expect(zero.pet().key).toBe(SITTING_KEYS.rabbit);
    expect(nodeBounds(zero.pet()).top + nodeBounds(zero.pet()).height).toBeCloseTo(
      nodeBounds(fresh.pet()).top + nodeBounds(fresh.pet()).height,
      4,
    );
    expectWalking(zero);
    for (const size of [...WINDOWS, ...[...WINDOWS].reverse()]) {
      zero.resize(size);
      zero.run(250, 250);
      expectSafe(zero);
      zero.run(123_456, 123_456);
      expectSafe(zero);
    }

    const rotated = new HallHarness('cat', { size: PORTRAIT });
    rotated.run(30_000, 250);
    const shareBefore = relativeShare(nodeBounds(rotated.pet()).left, PORTRAIT);
    const flipBefore = rotated.pet().flipX;
    for (const nextSize of [LANDSCAPE, DESKTOP, PORTRAIT]) {
      rotated.resize(nextSize);
      expect(relativeShare(nodeBounds(rotated.pet()).left, nextSize)).toBeCloseTo(shareBefore, 4);
      expect(rotated.pet().flipX).toBe(flipBefore);
    }
    rotated.settings('settings');
    rotated.resize(LANDSCAPE);
    rotated.run(60_000, 1_000);
    rotated.wake({ name: 'Renamed during hidden rotate', petName: 'Same cat' });
    expect(relativeShare(nodeBounds(rotated.pet()).left, LANDSCAPE)).toBeCloseTo(shareBefore, 4);
    expect(rotated.pet().flipX).toBe(flipBefore);

    rotated.resize(PORTRAIT);
    rotated.approach();
    const petBox = nodeBounds(rotated.pet());
    const liveHand = rotated.shown().find((n) => n.kind === 'circle' && n.interactive && Math.abs(n.x - (petBox.left + petBox.width / 2)) < 2)
      ?? expect.fail('live pet hand before mid-stroke rotation');
    const strokeShare = relativeShare(petBox.left, PORTRAIT);
    const strokeFlip = rotated.pet().flipX;
    rotated.tap(liveHand);
    rotated.run(300, 100);
    expect(rotated.hearts()).toHaveLength(3);
    rotated.resize(LANDSCAPE);
    const rotatedBox = nodeBounds(rotated.pet());
    expect(relativeShare(rotatedBox.left, LANDSCAPE)).toBeCloseTo(strokeShare, 4);
    expect(rotated.pet().flipX).toBe(strokeFlip);
    expect(rotated.hearts()).toHaveLength(3);
    expect(rotated.shown().find((n) => n.kind === 'circle' && n.interactive && Math.abs(n.x - (rotatedBox.left + rotatedBox.width / 2)) < 2)).toBeDefined();
  });

  it('pets the live walking pet via pointer and Space, refuses text-field or repeated input, and retains state across settings', () => {
    const game = new HallHarness();
    const control = new HallHarness();
    expectWalking(game);
    expectWalking(control);
    for (const name of ['settings', 'gameSettings'] as const) {
      const before = nodeBounds(game.pet());
      game.settings(name);
      game.run(60_000, 1_000);
      expect(nodeBounds(game.pet())).toEqual(before);
      game.wake({ name: 'Renamed player', petName: 'Renamed pet' });
      expect(nodeBounds(game.pet())).toEqual(before);
      game.run(300);
      control.run(300);
      expect(nodeBounds(game.pet())).toEqual(nodeBounds(control.pet()));
    }
    expect(game.launches).toEqual(['character-setup', 'game-settings']);

    game.approach();
    game.key('Space', 'INPUT');
    expect(game.hearts()).toHaveLength(0);
    game.key('Space');
    const at = nodeBounds(game.pet()).left;
    const hearts = game.hearts();
    expect(hearts).toHaveLength(3);
    for (let frame = 0; frame < 5; frame += 1) {
      game.run(100);
      game.key('Space');
      game.tap(game.petHand() ?? expect.fail('live pet hand during stroke'));
      expect(game.hearts()).toEqual(hearts);
      expect(nodeBounds(game.pet()).left).toBeCloseTo(at, 4);
    }
    game.settings('settings');
    game.run(60_000, 1_000);
    game.wake({ name: 'Renamed during stroke', petName: 'Same pet' });
    expect(game.hearts()).toHaveLength(3);
    expect(nodeBounds(game.pet()).left).toBeCloseTo(at, 4);
    game.run(800);
    expect(game.hearts()).toHaveLength(0);
    const resumed = nodeBounds(game.pet()).left;
    game.run(300);
    expect(Math.abs(nodeBounds(game.pet()).left - resumed)).toBeGreaterThan(1);
  });

  it('handles none-to-pet edits, species switching, and mid-stroke removal cleanly', () => {
    const game = new HallHarness('none');
    expect(game.pets()).toHaveLength(0);
    expect(game.walkingLegs()).toHaveLength(0);
    for (const species of SPECIES) {
      game.settings('settings');
      game.wake({ pet: species, petName: 'Edited pet' });
      expect(game.pet().key).toBe(SITTING_KEYS[species]);
      expect(game.walkingLegs()).toHaveLength(0);
      expectWalking(game);
      expect(game.walkingLegs()).toHaveLength(2);
      expect(game.pets()).toHaveLength(1);
      expect(game.hearts()).toHaveLength(0);
    }

    game.approach();
    const hand = game.petHand() ?? expect.fail('live pet hand before stroke removal');
    game.tap(hand);
    game.run(300);
    const hearts = game.hearts();
    expect(hearts).toHaveLength(3);
    game.settings('settings');
    game.wake({ pet: 'none' });
    expect(game.pets()).toHaveLength(0);
    expect(game.walkingLegs()).toHaveLength(0);
    expect(game.hearts()).toHaveLength(0);
    expect(hand.visible).toBe(false);
    expect(hand.interactive).toBe(false);
    expect(hearts.every((h) => !h.visible)).toBe(true);
    game.run(5_000);
    expect(game.pets()).toHaveLength(0);

    game.settings('settings');
    game.wake({ pet: 'dog', petName: 'New dog' });
    expect(game.pet().key).toBe(SITTING_KEYS.dog);
    expectWalking(game);
    expect(game.walkingLegs()).toHaveLength(2);
  });

  it('patrols in managed ready hall, freezes on pause or authority loss, and pets or edits decoratively', () => {
    const fixture = new HallHarness('cat', { managed: true, worldX: 80 });
    const start = nodeBounds(fixture.pet());
    fixture.run(3_000, 100);
    const walking = nodeBounds(fixture.pet());
    expect(Math.abs(walking.left - start.left)).toBeGreaterThan(5);
    expect(fixture.hereCalls).toHaveLength(0);
    expect(fixture.intents).toHaveLength(0);
    expect(fixture.petHand()).toBeUndefined();

    const liveCenterX = walking.left + walking.width / 2;
    fixture.snapshot = hallSnapshot({ worldX: liveCenterX });
    fixture.run(100, 20);
    const hand = fixture.petHand() ?? expect.fail('confirmed nearby actor sees live pet hand');
    const beforeStroke = nodeBounds(fixture.pet()).left;
    fixture.tap(hand);
    fixture.run(300, 100);
    expect(fixture.hearts()).toHaveLength(3);
    expect(nodeBounds(fixture.pet()).left).toBeCloseTo(beforeStroke, 4);
    expect(fixture.intents).toHaveLength(0);
    fixture.run(1_000, 100);
    expect(fixture.hearts()).toHaveLength(0);

    fixture.snapshot = hallSnapshot({ worldX: liveCenterX, rest: 'sofa' });
    const whenSeated = nodeBounds(fixture.pet()).left;
    fixture.run(400, 100);
    expect(fixture.petHand()).toBeUndefined();
    expect(Math.abs(nodeBounds(fixture.pet()).left - whenSeated)).toBeGreaterThan(1);

    const paused = new HallHarness('cat', { managed: true, worldX: 400 });
    const control = new HallHarness('cat', { managed: true, worldX: 400 });
    paused.run(3_000, 100);
    control.run(3_000, 100);
    const atWalking = nodeBounds(paused.pet());
    paused.snapshot = hallSnapshot({ worldX: 400, paused: true });
    paused.run(5_000, 250);
    expect(nodeBounds(paused.pet())).toEqual(atWalking);
    expect(paused.petHand()).toBeUndefined();

    paused.snapshot = hallSnapshot({ worldX: 400, paused: false });
    paused.authorityState = { kind: 'recovering' };
    paused.run(5_000, 250);
    expect(nodeBounds(paused.pet())).toEqual(atWalking);
    paused.authorityState = { kind: 'refused', status: 'notReady' };
    paused.run(2_000, 250);
    expect(nodeBounds(paused.pet())).toEqual(atWalking);

    paused.authorityState = { kind: 'ready', generation: 1 };
    paused.run(200, 100);
    control.run(200, 100);
    expect(nodeBounds(paused.pet())).toEqual(nodeBounds(control.pet()));

    paused.snapshot = hallSnapshot({ worldX: nodeBounds(paused.pet()).left + nodeBounds(paused.pet()).width / 2 });
    paused.run(100, 20);
    paused.tap(paused.petHand() ?? expect.fail('live cat hand before species switch'));
    paused.run(200, 100);
    expect(paused.hearts()).toHaveLength(3);
    paused.settings('settings');
    paused.wake({ pet: 'dog', petName: 'Buddy' });
    expect(paused.pet().key).toBe('pet-dog-sitting');
    expect(paused.hearts()).toHaveLength(0);
    expect(paused.walkingLegs()).toHaveLength(0);
    const profileEdit = paused.intents.find((intent) => intent.kind === 'edit-profile');
    expect(profileEdit).toBeDefined();
    expect(JSON.stringify(profileEdit)).not.toContain('dog');
    expect(JSON.stringify(profileEdit)).not.toContain('Buddy');

    paused.settings('settings');
    paused.wake({ pet: 'none' });
    expect(paused.pets()).toHaveLength(0);
    expect(paused.hearts()).toHaveLength(0);
    expect(paused.walkingLegs()).toHaveLength(0);
  });
});
