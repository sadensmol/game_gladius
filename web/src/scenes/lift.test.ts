import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGHTS } from '../assets';
import type { Floor } from '../character';
import { type Station } from '../metro';
import { FakeGame, clockAtMinute, expectPicture, goThrough, goThroughTrainDoors, jump, jumpToMinute, LEG_MS, MINUTE_MS } from '../test-support/fake-game';
import { PublicFixture } from '../test-support/meet-server';
import { approach, attachBrowser, commonArea, frames, intent, onlyPeer, open, publicOpen, resume, SEED, send, snapshot, state, through, tick, until, useTarget } from '../test-support/authority-harness';
import { buttonLayout } from './training';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe('home-way', () => {
const STOPS: readonly Station[] = [
  'varketili',
  'samgori',
  'isani',
  'aragveli300',
  'avlabari',
  'libertySquare',
  'rustaveli',
  'marjanishvili',
  'stationSquare',
  'tsereteli',
  'technicalUniversity',
];

describe('the street of the house', () => {
  it('leads down to the platform of the home stop, and its stairs lead up to the street, for each stop (TECH-129 home AC11)', () => {
    for (const homeStop of STOPS) {
      const game = new FakeGame({ room: 'street', from: 'ground' }, { player: { homeStop } });
      goThrough(game, 'right', homeStop, false);
      goThrough(game, 'left', 'street', false);
    }
  });

  it('is the start and the end of a ride to Technical University and back (TECH-129 home AC11)', () => {
    const clock = clockAtMinute(1);
    const game = new FakeGame({ room: 'street', from: 'ground' }, { clock, player: { homeStop: 'isani' } });
    goThrough(game, 'right', 'isani');
    goThroughTrainDoors(game, 'firstTrain');
    jump(game, clock, 6 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'stationSquare');
    goThrough(game, 'right', 'passage');
    goThrough(game, 'right', 'stationSquare2');
    jumpToMinute(game, clock, 1);
    goThroughTrainDoors(game, 'secondTrain');
    jump(game, clock, 2 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'technicalUniversity');

    jumpToMinute(game, clock, 6);
    goThroughTrainDoors(game, 'secondTrainBack');
    jump(game, clock, 2 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'stationSquare2');
    goThrough(game, 'left', 'passage');
    goThrough(game, 'left', 'stationSquare');
    jumpToMinute(game, clock, 6);
    goThroughTrainDoors(game, 'firstTrainBack');
    jump(game, clock, 6 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'isani');
    goThrough(game, 'left', 'street');
  });

  it('is not over another stop: there the stairs lead to the city, and at Technical University only to the club (TECH-129 home AC11)', () => {
    const varketili = new FakeGame({ room: 'varketili', from: 'firstTrainBack' }, { player: { homeStop: 'isani' } });
    goThrough(varketili, 'left', 'varketiliStreet');
    goThrough(varketili, 'right', 'varketiliSight');
    expectPicture(varketili, SIGHTS.varketili);

    const university = new FakeGame({ room: 'technicalUniversity', from: 'secondTrain' }, { player: { homeStop: 'isani' } });
    university.walk('left');
    expect(university.isHandShown('left'), 'a hand at the left end of Technical University').toBe(false);
    goThrough(university, 'right', 'universityStreet');

    const home = new FakeGame({ room: 'technicalUniversity', from: 'street' }, { player: { homeStop: 'technicalUniversity' } });
    goThrough(home, 'right', 'universityStreet');
  });

  it('rides the lift down from the player floor to ground floor 0 and back up to the corridor', () => {
    const game = new FakeGame({ room: 'corridor', from: 'kitchen', kimonoOn: true }, { player: { floor: 3 } });
    goThrough(game, 'right', 'lift');
    game.run(10_000, 200);
    expect(game.room).toBe('ground');
    goThrough(game, 'right', 'lift');
    game.run(10_000, 200);
    expect(game.room).toBe('corridor');
  });

  it('finds the corridor surprise from the kitchen and still completes the one-floor ride', async () => {
    const { TrainingScene } = await import('./training');
    type Shown = ReturnType<FakeGame['shown']>[number];
    const strokes = new Map<Shown['listeners'], string[]>();
    const create = TrainingScene.prototype.create;
    const drawPaths = vi.spyOn(TrainingScene.prototype, 'create');
    try {
      drawPaths.mockImplementation(function (this: InstanceType<typeof TrainingScene>, ...args) {
        const addGraphics = this.add.graphics.bind(this.add);
        this.add.graphics = (...params) => {
          const graphics = addGraphics(...params);
          const { listeners } = graphics as unknown as Shown;
          const clear = graphics.clear.bind(graphics);
          let points: string[] = [];
          graphics.clear = () => { strokes.delete(listeners); return clear(); };
          graphics.beginPath = () => { points = []; return graphics; };
          graphics.moveTo = (x, y) => { points.push(`${x},${y}`); return graphics; };
          graphics.lineTo = graphics.moveTo;
          graphics.strokePath = () => {
            strokes.set(listeners, [...(strokes.get(listeners) ?? []), points.join(' ')]);
            return graphics;
          };
          return graphics;
        };
        return create.apply(this, args);
      });
      vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null });
      const game = new FakeGame({ room: 'kitchen', from: 'hall', kimonoOn: true }, { player: { floor: 1 } });
      goThrough(game, 'right', 'corridor');
      const center = game.window.width / 2;
      for (let step = 0; step < 160 && game.bodyMiddle().x < center - 8; step += 1) game.holdButton('right', 20);
      const hand = game.shown().find((node) => node.kind === 'circle' && node.interactive && Math.abs(node.x - center) < 55)
        ?? expect.fail('the corridor discovery offers a hand after entry from the kitchen');
      game.tap(hand);
      game.run(20);
      expect(game.shown().map(({ text }) => text)).toContainEqual(expect.stringMatching(/very small neighbors[.!]?$/i));
      game.approach('right');
      expect(game.isHandShown('right')).toBe(true);
      game.tapHand('right');
      for (let frame = 0; frame < 50 && game.room !== 'lift'; frame += 1) game.run(20, 20);
      expect(game.room).toBe('lift');
      const starOutline = '0,-11 3,-4 11,-3 5,2 7,10 0,5 -7,10 -5,2 -11,-3 -3,-4 0,-11';
      expect(game.shown().flatMap(({ listeners }) => strokes.get(listeners) ?? []), 'the first occupied frame draws the cabin star')
        .toContain(starOutline);
      expect(game.shown().some(({ name }) => name === 'discovery-hand')).toBe(false);
      expect(game.isHandShown('right')).toBe(false);
      game.run(1_600, 20);
      expect(game.opened).toEqual(['corridor', 'lift', 'ground']);
    } finally {
      drawPaths.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('offers the corridor surprise on the short return trip without replaying it on arrival', () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null });
    try {
      const game = new FakeGame({ room: 'ground', from: 'street', kimonoOn: true }, { player: { floor: 1 } });
      goThrough(game, 'right', 'lift');
      game.run(1_600, 20);
      expect(game.room).toBe('corridor');
      const caption = expect.stringMatching(/very small neighbors[.!]?$/i);
      expect(game.shown().map(({ text }) => text)).not.toContainEqual(caption);
      const center = game.window.width / 2;
      for (let step = 0; step < 160 && game.bodyMiddle().x > center + 8; step += 1) game.holdButton('left', 20);
      const hand = game.shown().find((node) => node.kind === 'circle' && node.interactive && Math.abs(node.x - center) < 55)
        ?? expect.fail('the corridor discovery offers a hand after automatic lift exit');
      game.tap(hand);
      game.run(20);
      expect(game.shown().map(({ text }) => text)).toContainEqual(caption);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
});

describe('managed lift journey', () => {
  const production = new PublicFixture();
  beforeAll(() => production.start(), 120_000);
  afterAll(() => production.stop());
  beforeEach(() => production.reset());
  afterEach(async () => {
    vi.unstubAllGlobals();
    await production.clear();
  });

  async function rideHome(floor: Floor, nextFloor: Floor): Promise<void> {
    // fails when managed boarding skips the playable cabin or loses the captured trip on recovery.
    const observer = floor === 1 ? await publicOpen(production, { floor: nextFloor }) : undefined;
    if (observer !== undefined) await commonArea(production, observer);
    const peer = await open(production, { ...SEED, profile: { ...SEED.profile, floor } });
    production.requireClock();
    const inventory = state(peer).inventory;
    await through(production, peer, 'toiletDoor', 'toilet');
    await useTarget(production, peer, 'wardrobe');
    await useTarget(production, peer, 'kimono');
    await through(production, peer, 'leftDoor', 'bedroom');
    await through(production, peer, 'door', 'hall');
    await through(production, peer, 'door', 'kitchen');
    await through(production, peer, 'door', 'corridor');
    const ownedSources = state(peer).sources?.filter((source) => source.owned).map((source) => source.sourceId).sort();
    if (floor === 1) {
      expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 2, refusal: 3 });
      expect(await intent(peer, { pause: {} }, 1)).toMatchObject({ status: 1 });
      expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 2, refusal: 4 });
      expect(await intent(peer, { resume: {} }, 1)).toMatchObject({ status: 1 });
      expect(state(peer).place.room).toBe('corridor');
      expect(state(peer).inventory).toEqual(inventory);
    }
    await approach(production, peer, 'door');
    if (!state(peer).place.lift?.doorsOpen || (state(peer).place.lift?.currentFloor ?? 0) !== floor) {
      expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
      await until(production, [peer], {
        ready: () => state(peer).place.lift?.doorsOpen === true && state(peer).place.lift?.currentFloor === floor,
        budgetMs: 6_000, stepMs: 250, why: 'the empty lift reaches the requested landing before boarding',
      });
    }
    const corridorEntry = state(peer).entry ?? 0;
    if (floor === 1) {
      const before = state(peer);
      const request = (before.appliedRequest ?? 0) + 1;
      send(peer, { intent: { generation: before.generation, request, entry: corridorEntry - 1, useTarget: { targetId: 'door' } } });
      await expect.poll(() => frames(peer).find((frame) => frame.intentResult?.request === request)?.intentResult,
        { timeout: 2_000, interval: 1 }).toMatchObject({ status: 3, refusal: 10 });
      expect(state(peer).place.room).toBe('corridor');
    }
    const browser = await attachBrowser(production, peer);
    try {
      const game = new FakeGame({ room: 'corridor', from: 'kitchen' }, {
        clock: browser.clock, player: { floor, kimono: 'black' }, gameplay: { kind: 'managed', session: browser.session },
      });
      game.run(120);
      game.tapHand('right');
      await expect.poll(() => state(browser.observation).core.transition?.target, { timeout: 2_000, interval: 1 }).toBe('door');
      game.run(20);
      game.tapHand('right');
      game.tapHand('right');
      await tick(production, [browser.observation], 500);
      await expect.poll(() => {
        game.run(20);
        return { server: state(browser.observation).place.room, scene: game.room };
      }, { timeout: 2_000, interval: 1 }).toEqual({ server: 'lift', scene: 'lift' });
      expect(state(browser.observation).entry).toBe(corridorEntry + 1);
      expect(state(browser.observation).place.instance).toBe('lift-varketili');
      expect(state(browser.observation).inventory).toEqual(inventory);
      const trip = state(browser.observation).place.lift?.trip;
      expect(trip).toBeGreaterThan(0);
      expect({
        from: state(browser.observation).place.lift?.fromFloor ?? 0,
        to: state(browser.observation).place.lift?.toFloor ?? 0,
      }).toEqual({ from: floor, to: 0 });
      const position = state(browser.observation).actor.worldX;
      await browser.intent({ kind: 'move', direction: -1 });
      await production.advance(100);
      await browser.intent({ kind: 'move', direction: 0 });
      expect(state(browser.observation).actor.worldX).toBeLessThan(position);
      game.run(120);
      game.tap(buttonLayout(game.window.width, game.window.height).up);
      await expect.poll(() => state(browser.observation).actor.pose, { timeout: 2_000, interval: 1 }).toBe(2);
      await tick(production, [browser.observation], 150);
      await browser.intent({ kind: 'pause' });
      const paused = state(browser.observation);
      expect(paused.paused).toBe(true);
      if (observer !== undefined) {
        await tick(production, [observer, browser.observation], 6_000);
        await expect.poll(() => state(browser.observation).sequence, { timeout: 2_000, interval: 1 }).toBeGreaterThan(paused.sequence);
        expect(observer.socket.readyState).toBe(WebSocket.OPEN);
        expect(frames(observer).filter((frame) => frame.session !== undefined).at(-1)?.session?.mode).toBe(2);
        expect(state(browser.observation).gameTimeMs).toBeGreaterThanOrEqual(paused.gameTimeMs + 2_000 - 1);
        expect(state(browser.observation).paused).toBe(true);
        expect(state(browser.observation).place).toEqual(paused.place);
        expect(state(browser.observation).actor).toEqual(paused.actor);
        expect(state(browser.observation).inventory).toEqual(paused.inventory);
        expect(state(browser.observation).sources).toEqual(paused.sources);
      }
      game.resize({ width: 0, height: 0 });
      game.run(60_000, 1_000);
      game.resize({ width: 820, height: 1180 });
      await browser.intent({ kind: 'edit-profile', profile: { gender: 'girl', age: 30, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: nextFloor } });
      expect(state(browser.observation).place.lift).toEqual(paused.place.lift);
      expect(state(browser.observation).inventory).toEqual(inventory);
      expect(browser.session.owner()?.place.room).toBe('lift');
      await browser.close();
      vi.unstubAllGlobals();
      let recovered = await resume(production, browser.observation);
      expect(state(recovered).place.lift).toEqual(paused.place.lift);
      expect(state(recovered).place.room).toBe('lift');
      expect(await intent(recovered, { move: { direction: 1 } }, 1)).toMatchObject({ status: 2, refusal: 4 });
      expect(await intent(recovered, { resume: {} }, 1)).toMatchObject({ status: 1 });
      if (observer !== undefined) {
        const observerSession = () => frames(observer).filter((frame) => frame.session !== undefined).at(-1)?.session;
        await expect.poll(() => observerSession()?.mode, { timeout: 2_000, interval: 1 }).toBe(2);
        const active = state(recovered);
        expect(active.paused ?? false).toBe(false);
        const sessionSequence = observerSession()?.sequence ?? 0;
        const detached = recovered;
        detached.socket.close();
        await expect.poll(() => ({
          closed: detached.socket.readyState === WebSocket.CLOSED,
          mode: observerSession()?.mode,
          fresh: (observerSession()?.sequence ?? 0) > sessionSequence,
        }), { timeout: 2_000, interval: 1 }).toEqual({ closed: true, mode: 1, fresh: true });
        await tick(production, [observer], 6_000);
        expect(observer.socket.readyState).toBe(WebSocket.OPEN);
        recovered = await resume(production, detached);
        expect(state(recovered).gameTimeMs).toBeGreaterThanOrEqual(active.gameTimeMs + 2_000 - 1);
        expect(state(recovered).paused ?? false).toBe(false);
        expect(state(recovered).place).toEqual(active.place);
        expect(state(recovered).actor).toEqual(active.actor);
        expect(state(recovered).inventory).toEqual(active.inventory);
        expect(state(recovered).sources).toEqual(active.sources);
        expect(state(recovered).profile).toEqual(active.profile);
      }
      const resumedEntry = state(recovered).entry ?? 0;
      if (floor === 1) {
        expect(await intent(recovered, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 2, refusal: 3 });
        expect(state(recovered).place.lift?.trip).toBe(trip);
      }
      await tick(production, [recovered], 750);
      await expect.poll(() => ({ room: state(recovered).place.room, floor: state(recovered).place.lift?.currentFloor ?? 0 }),
        { timeout: 2_000, interval: 1 }).toEqual({ room: 'lift', floor: floor - 1 });
      if (floor > 1) {
        await tick(production, [recovered], (floor - 1) * 1_000 - 1);
        expect(state(recovered).place.room, 'no landing before all real travel seconds').toBe('lift');
      }
      if (observer !== undefined) {
        await tick(production, [observer, recovered], 499);
        expect(state(recovered).place.room, 'excluded pause and detach time cannot shorten the final exit phase').toBe('lift');
        await tick(production, [observer, recovered], 1);
        await expect.poll(() => state(recovered).place.room, { timeout: 2_000, interval: 1 }).toBe('ground');
      }
      await until(production, [recovered], {
        ready: () => state(recovered).place.room === 'ground',
        budgetMs: 1_000, stepMs: 100, why: 'the cabin automatically opens at the captured ground landing',
      });
      const arrived = state(recovered);
      expect(arrived.entry).toBe(resumedEntry + 1);
      const door = arrived.place.targets?.find((target) => target.id === 'door');
      expect(door).toBeDefined();
      expect(Math.abs(arrived.actor.worldX - (door?.centerX ?? Infinity))).toBeGreaterThanOrEqual(door?.reach ?? Infinity);
      expect(await intent(recovered, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 2, refusal: 3 });
      if (observer !== undefined) {
        await expect.poll(() => snapshot(observer)?.players?.length, { timeout: 2_000, interval: 1 }).toBe(1);
        expect(Object.keys(onlyPeer(observer).character).sort()).toEqual(['age', 'belt', 'gender', 'kimono', 'pose', 'x']);
      }
      await tick(production, [recovered], 500);
      expect(state(recovered).entry).toBe(arrived.entry);
      await through(production, recovered, 'leftDoor', 'street');
      expect(state(recovered).place.instance).toBe('street-varketili');
      await through(production, recovered, 'leftDoor', 'ground');
      await useTarget(production, recovered, 'door');
      await tick(production, [recovered], 500);
      await expect.poll(() => ({ room: state(recovered).place.room, floor: state(recovered).place.lift?.toFloor }),
        { timeout: 2_000, interval: 1 }).toEqual({ room: 'lift', floor: nextFloor });
      await until(production, [recovered], {
        ready: () => state(recovered).place.room === 'corridor',
        budgetMs: nextFloor * 1_000 + 1_000, stepMs: 250, why: 'the return cabin reaches the currently chosen home floor',
      });
      expect(state(recovered).place.instance).toBe(`corridor-varketili-${nextFloor}`);
      await through(production, recovered, 'leftDoor', 'kitchen');
      expect(state(recovered).inventory).toEqual(inventory);
      expect(state(recovered).actor.kimonoOn).toBe(true);
      expect(state(recovered).profile.belt).toBe(SEED.profile.belt);
      expect(state(recovered).sources?.filter((source) => source.owned).map((source) => source.sourceId).sort()).toEqual(ownedSources);
      await expect.poll(() => snapshot(recovered)?.players, { timeout: 2_000, interval: 1 }).toEqual([]);
      if (observer !== undefined) {
        await expect.poll(() => snapshot(observer)?.players, { timeout: 2_000, interval: 1 }).toEqual([]);
      }
    } finally {
      await browser.close();
    }
  }

  it('floor 3 round trip', () => rideHome(3, 3));
  it('floor 1 guarded trip', () => rideHome(1, 5));
});
