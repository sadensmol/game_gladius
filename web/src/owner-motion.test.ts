import { describe, expect, it } from 'vitest';
import type { Direction, OwnerSnapshot } from './meet/gameplay';
import { advanceOwnerMotion, OWNER_ROUND_TRIP_MS, OWNER_UNCONFIRMED_MS, type OwnerInput, type OwnerMotion } from './owner-motion';

function sample(overrides: Partial<OwnerSnapshot> = {}): OwnerSnapshot {
  return {
    generation: 1, entry: 1, sequence: 1, appliedRequest: 0, gameTimeMs: 480_000,
    place: { room: 'ground', instance: 'varketili.ground', width: 800, floorY: 580,
      minX: 100, maxX: 700, targets: [], seats: [], npcs: [] },
    actor: { worldX: 200, floorY: 580, pose: 'stand', direction: 1, jumpMs: 0, pushUpMs: 0, kimonoOn: true },
    inventory: { slots: [undefined, undefined, undefined, undefined] },
    sources: [], activities: [], domains: [], paused: false,
    profile: { gender: 'girl', age: 30, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
    core: { rest: { kind: 'none', preRestX: 200, toiletOpen: false }, holders: [],
      restaurant: { step: 'none' },
      club: { phase: 'idle', pushUps: 0, repeatMs: 0, warmUpMs: 0, fromX: 200,
        gatherMs: 0, greetingMs: 0, practice: { phase: 'idle' } } },
    ...overrides,
  };
}

describe('owner-motion', () => {
  it('advances repeated confirmed samples between frames and settles within 100 ms without changing ownership', () => {
    // fails when every render copies the latest server position instead of advancing a display blend.
    const initial = sample();
    const next = sample({ sequence: 2, actor: { ...initial.actor, worldX: 240 } });
    const unchanged = structuredClone(next);
    let display = advanceOwnerMotion(undefined, { snapshot: initial, deltaMs: 0, enabled: true });
    display = advanceOwnerMotion(display, { snapshot: next, deltaMs: 0, enabled: true });
    display = advanceOwnerMotion(display, { snapshot: next, deltaMs: 25, enabled: true });
    expect(display.motion.offset).toBeGreaterThan(200);
    expect(display.motion.offset).toBeLessThan(240);
    const quarter = display.motion.offset;
    display = advanceOwnerMotion(display, { snapshot: next, deltaMs: 25, enabled: true });
    expect(display.motion.offset).toBeGreaterThan(quarter);
    expect(display.motion.offset).toBeLessThanOrEqual(240);
    expect(display.motion.direction).toBe(1);
    expect(display.motion.walkedMs).toBeGreaterThan(0);
    display = advanceOwnerMotion(display, { snapshot: next, deltaMs: 50, enabled: true });
    expect(display.motion.offset).toBe(240);
    display = advanceOwnerMotion(display, { snapshot: next, deltaMs: 1000, enabled: true });
    expect(display.motion.offset).toBe(240);
    expect(next).toEqual(unchanged);

    // Replacing an unfinished blend must start at the displayed center, not the previous endpoint.
    for (const [delivery, steps] of [
      ['regular 50 ms samples', [
        [2, 240, 1, 0, 200],
        [2, 240, 1, 50, 220],
        [3, 280, 1, 0, 220],
        [3, 280, 1, 50, 250],
        [4, 210, -1, 0, 250],
        [4, 210, -1, 50, 230],
        [4, 210, -1, 49, 210.4],
        [4, 210, -1, 1, 210],
        [4, 210, -1, 1000, 210],
      ]],
      ['uneven samples and mid-blend reversal', [
        [2, 240, 1, 0, 200],
        [2, 240, 1, 25, 210],
        [3, 280, 1, 0, 210],
        [3, 280, 1, 50, 245],
        [4, 205, -1, 0, 245],
        [4, 205, -1, 25, 235],
        [4, 205, -1, 74, 205.4],
        [4, 205, -1, 1, 205],
        [4, 205, -1, 1000, 205],
      ]],
    ] as const) {
      let overlapping = advanceOwnerMotion(undefined, { snapshot: initial, deltaMs: 0, enabled: true });
      for (const [sequence, worldX, direction, deltaMs, expectedX] of steps) {
        const snapshot = sample({ sequence, actor: { ...initial.actor, worldX, direction } });
        const before = overlapping.motion.offset;
        overlapping = advanceOwnerMotion(overlapping, { snapshot, deltaMs, enabled: true });
        expect(overlapping.motion.offset, delivery).toBeCloseTo(expectedX, 10);
        if (deltaMs === 0) expect(overlapping.motion.offset, delivery).toBe(before);
        expect(overlapping.motion.offset, delivery).toBeGreaterThanOrEqual(Math.min(before, worldX));
        expect(overlapping.motion.offset, delivery).toBeLessThanOrEqual(Math.max(before, worldX));
      }
    }
  });

  it('clamps uneven samples reversals and long frames to confirmed endpoints', () => {
    // fails when smoothing overshoots, restarts on duplicates, or multiplies confirmed running displacement.
    const initial = sample();
    let display = advanceOwnerMotion(undefined, { snapshot: initial, deltaMs: 0, enabled: true });
    for (const [sequence, worldX, direction, running] of [
      [2, 230, 1, false], [3, 270, 1, true], [4, 210, -1, false], [5, 210, 0, false],
    ] as const) {
      const snapshot = sample({ sequence, actor: { ...initial.actor, worldX, direction, running } });
      const from = display.motion.offset;
      display = advanceOwnerMotion(display, { snapshot, deltaMs: 0, enabled: true });
      display = advanceOwnerMotion(display, { snapshot, deltaMs: 1000, enabled: true });
      expect(display.motion.offset).toBe(worldX);
      expect(display.motion.offset).toBeGreaterThanOrEqual(Math.min(from, worldX));
      expect(display.motion.offset).toBeLessThanOrEqual(Math.max(from, worldX));
      expect(display.running).toBe(running);
    }
    expect(display.motion.direction).toBe(0);
    expect(display.motion.walkedMs).toBe(0);
  });

  it('attaches fresh identity and anchored activity samples without blending obsolete movement', () => {
    // fails when a previous room, connection, profile or automatic activity supplies the next display origin.
    const initial = sample();
    const next = sample({ sequence: 2, actor: { ...initial.actor, worldX: 280 } });
    const attached = advanceOwnerMotion(undefined, { snapshot: initial, deltaMs: 0, enabled: true });
    const moving = advanceOwnerMotion(attached, { snapshot: next, deltaMs: 25, enabled: true });
    const fresh = sample({ sequence: 3, actor: { ...initial.actor, worldX: 560 } });
    for (const snapshot of [
      { ...fresh, generation: 2 },
      { ...fresh, entry: 2 },
      { ...fresh, place: { ...fresh.place, room: 'hall', instance: 'private.hall' } },
      { ...fresh, profile: { ...fresh.profile, age: 8 } },
      { ...fresh, actor: { ...fresh.actor, pose: 'sit' as const, seat: 'seat1' as const, direction: 0 as const } },
      { ...fresh, core: { ...fresh.core, rest: { ...fresh.core.rest, kind: 'bed' as const } } },
      { ...fresh, core: { ...fresh.core, transition: { kind: 'door' as const, target: 'door',
        destination: 'hall', elapsedMs: 100, fromFloor: 1, toFloor: 1, late: false,
        arrival: { worldX: 560, floorY: 580 } } } },
      { ...fresh, core: { ...fresh.core, club: { ...fresh.core.club, phase: 'warmup' as const } } },
    ]) {
      const reset = advanceOwnerMotion(moving, { snapshot, deltaMs: 16, enabled: true });
      expect(reset.motion.offset).toBe(560);
      expect(snapshot.actor.worldX).toBe(560);
    }
  });

  it('discards paused and unavailable presentation time until a fresh enabled sample arrives', () => {
    // fails when settings, missing authority or zero-size presentation advances a blocked actor on return.
    const initial = sample();
    const next = sample({ sequence: 2, actor: { ...initial.actor, worldX: 280 } });
    for (const blocked of [{ paused: true, enabled: true }, { paused: false, enabled: false }]) {
      const attached = advanceOwnerMotion(undefined, { snapshot: initial, deltaMs: 0, enabled: true });
      const moving = advanceOwnerMotion(attached, { snapshot: next, deltaMs: 25, enabled: true });
      const snapshot = { ...next, sequence: 3, paused: blocked.paused };
      let display = advanceOwnerMotion(moving, { snapshot, deltaMs: 10_000, enabled: blocked.enabled });
      expect(display.motion.offset).toBe(280);
      expect(display.motion.direction).toBe(0);
      display = advanceOwnerMotion(display, { snapshot, deltaMs: 10_000, enabled: blocked.enabled });
      expect(display.motion.offset).toBe(280);
      const resumed = sample({ sequence: 4, actor: { ...initial.actor, worldX: 320 } });
      display = advanceOwnerMotion(display, { snapshot: resumed, deltaMs: 10_000, enabled: true });
      expect(display.motion.offset).toBe(320);
    }
  });
});

// the server's walking speed in units per ms (internal/gameplay/runtime.go walkSpeed): 240 for a grown man, 1.15 times that for a woman
const WOMAN_WALK = 276 / 1000;
// an 8-year-old boy: 240 * (0.5 + 0.5 * 5 / 15)
const BOY_8_WALK = 160 / 1000;
const RUN = 7;
const FRAME = 10;
const TICK = 50;
const START_X = 200;
const HELD: OwnerInput = { direction: 1, running: false };
const FREE: OwnerInput = { direction: 0, running: false };

function standing(overrides: Partial<OwnerSnapshot> = {}): OwnerSnapshot {
  const base = sample();
  return sample({ ...overrides, actor: { ...base.actor, direction: 0, ...overrides.actor } });
}

type Frame = Readonly<{ t: number; offset: number }>;
type Served = Readonly<{ frames: readonly Frame[]; finalX: number }>;
type ServerRun = Readonly<{
  roundTripMs: number;
  passRoundTrip: boolean;
  releaseAtMs: number;
  endMs: number;
  serverStopAtMs?: number;
  refuses?: boolean;
}>;

// a server that applies the held direction one way after the press, publishes every 50 ms and delivers one way later
function serve({ roundTripMs, passRoundTrip, releaseAtMs, endMs, serverStopAtMs, refuses = false }: ServerRun): Served {
  const oneWay = roundTripMs / 2;
  const stopAt = serverStopAtMs ?? releaseAtMs + oneWay;
  const at = (tick: number): number => refuses ? START_X : START_X + WOMAN_WALK * Math.max(0, Math.min(tick, stopAt) - oneWay);
  const heading = (tick: number): Direction => !refuses && tick >= oneWay && tick < stopAt ? 1 : 0;
  const measured = passRoundTrip ? { roundTripMs } : {};
  const initial = standing();
  let display: OwnerMotion = advanceOwnerMotion(undefined, { snapshot: initial, deltaMs: 0, enabled: true, input: FREE, ...measured });
  const frames: Frame[] = [];
  for (let t = FRAME; t <= endMs; t += FRAME) {
    const tick = Math.floor((t - oneWay) / TICK) * TICK;
    const snapshot = tick < 0 ? initial
      : standing({ sequence: 2 + tick / TICK, actor: { ...initial.actor, worldX: at(tick), direction: heading(tick) } });
    display = advanceOwnerMotion(display, { snapshot, deltaMs: FRAME, enabled: true, input: t <= releaseAtMs ? HELD : FREE, ...measured });
    frames.push({ t, offset: display.motion.offset });
  }
  return { frames, finalX: at(Number.MAX_SAFE_INTEGER) };
}

function offsetAt({ frames }: Served, t: number): number {
  const frame = frames.find((each) => each.t === t);
  if (frame === undefined) throw new Error(`no frame at ${t} ms`);
  return frame.offset;
}

function expectEvenWalkAndStop(served: Served, releaseAtMs: number): void {
  const { frames, finalX } = served;
  for (const [index, frame] of frames.entries()) {
    const step = frame.offset - (frames[index - 1]?.offset ?? START_X);
    expect(step, `never steps back at ${frame.t} ms`).toBeGreaterThanOrEqual(-1e-9);
    if (frame.t <= releaseAtMs) {
      expect(step, `even speed at ${frame.t} ms`).toBeGreaterThanOrEqual(0.8 * WOMAN_WALK * FRAME);
      expect(step, `even speed at ${frame.t} ms`).toBeLessThanOrEqual(1.2 * WOMAN_WALK * FRAME);
    }
  }
  const released = offsetAt(served, releaseAtMs);
  for (const frame of frames.filter(({ t }) => t > releaseAtMs)) {
    expect(frame.offset, `stops at the release, ${frame.t} ms`).toBeLessThanOrEqual(released + 2);
  }
  expect(Math.abs((frames.at(-1)?.offset ?? 0) - finalX), 'ends at the server position').toBeLessThanOrEqual(2);
}

describe('owner-motion prediction', () => {
  const expectFirstFrameMove = (profile: Partial<OwnerSnapshot['profile']>, input: OwnerInput, speed: number): void => {
    const base = standing();
    const snapshot = { ...base, profile: { ...base.profile, ...profile }, actor: { ...base.actor, worldX: 400 } };
    const attached = advanceOwnerMotion(undefined, { snapshot, deltaMs: 0, enabled: true, input: FREE });
    const pressed = advanceOwnerMotion(attached, { snapshot, deltaMs: 16, enabled: true, input });
    expect(pressed.motion.offset).toBeCloseTo(400 + input.direction * speed * 16, 6);
    expect(pressed.motion.direction).toBe(input.direction);
    expect(pressed.running).toBe(input.running);
  };

  it('moves a woman walking right on the first frame after the press at the server speed, before any answer', () => {
    expectFirstFrameMove({}, HELD, WOMAN_WALK);
  });

  it('moves a woman running right on the first frame after the press at the server speed, before any answer', () => {
    expectFirstFrameMove({}, { direction: 1, running: true }, RUN * WOMAN_WALK);
  });

  it('moves a boy of 8 walking left on the first frame after the press at the server speed, before any answer', () => {
    expectFirstFrameMove({ gender: 'boy', age: 8 }, { direction: -1, running: false }, BOY_8_WALK);
  });

  it('follows confirmations one assumed 100 ms round trip late at an even speed and stops at the server end', () => {
    const served = serve({ roundTripMs: OWNER_ROUND_TRIP_MS, passRoundTrip: false, releaseAtMs: 1000, endMs: 1600 });
    expectEvenWalkAndStop(served, 1000);
  });

  it('uses the measured round trip to compare confirmations with the earlier display', () => {
    const served = serve({ roundTripMs: 200, passRoundTrip: true, releaseAtMs: 1000, endMs: 1800 });
    expectEvenWalkAndStop(served, 1000);
  });

  it('glides back to a character that the server does not move and walks no further ahead', () => {
    const served = serve({ roundTripMs: OWNER_ROUND_TRIP_MS, passRoundTrip: false, releaseAtMs: 2000, endMs: 2000, refuses: true });
    expect(offsetAt(served, 100), 'predicted before the first confirmation').toBeGreaterThan(START_X + WOMAN_WALK * 50);
    const peak = Math.max(...served.frames.map(({ offset }) => offset));
    expect(peak).toBeLessThanOrEqual(START_X + WOMAN_WALK * (OWNER_ROUND_TRIP_MS + OWNER_UNCONFIRMED_MS + 2 * FRAME) + 1);
    const peakAt = served.frames.findIndex(({ offset }) => offset === peak);
    expect(served.frames.slice(peakAt).some(({ offset }) => offset > START_X + 1 && offset < peak - 1), 'glides, not a jump').toBe(true);
    for (const frame of served.frames.filter(({ t }) => t >= 600)) {
      expect(Math.abs(frame.offset - START_X), `held at the confirmed position at ${frame.t} ms`).toBeLessThanOrEqual(1);
    }
  });

  it('glides on to a server that takes up the release late, without overshoot', () => {
    const served = serve({ roundTripMs: OWNER_ROUND_TRIP_MS, passRoundTrip: false, releaseAtMs: 1000, endMs: 2000, serverStopAtMs: 1200 });
    expect(Math.abs(offsetAt(served, 1000) - (START_X + WOMAN_WALK * 1000)), 'stopped at the release').toBeLessThanOrEqual(2);
    for (const frame of served.frames) {
      expect(frame.offset, `no overshoot at ${frame.t} ms`).toBeLessThanOrEqual(served.finalX + 1);
    }
    for (const frame of served.frames.filter(({ t }) => t >= 1550)) {
      expect(Math.abs(frame.offset - served.finalX), `at the late server stop at ${frame.t} ms`).toBeLessThanOrEqual(1);
    }
  });

  it('puts a difference over 400 units at once and glides over a smaller one', () => {
    for (const [worldX, atOnce] of [[650, true], [590, false]] as const) {
      const initial = standing();
      let display = advanceOwnerMotion(undefined, { snapshot: initial, deltaMs: 0, enabled: true, input: FREE });
      for (let t = 0; t < 200; t += 16) display = advanceOwnerMotion(display, { snapshot: initial, deltaMs: 16, enabled: true, input: FREE });
      const moved = standing({ sequence: 2, actor: { ...initial.actor, worldX } });
      display = advanceOwnerMotion(display, { snapshot: moved, deltaMs: 16, enabled: true, input: FREE });
      if (atOnce) {
        expect(display.motion.offset, `${worldX - START_X} units`).toBeCloseTo(worldX, 9);
        continue;
      }
      expect(display.motion.offset, `${worldX - START_X} units: not at once`).toBeLessThan(worldX - 1);
      for (let t = 16; t < 300; t += 16) display = advanceOwnerMotion(display, { snapshot: moved, deltaMs: 16, enabled: true, input: FREE });
      expect(Math.abs(display.motion.offset - worldX), `${worldX - START_X} units: glided`).toBeLessThanOrEqual(1);
    }
  });

  it('predicts nothing while the server holds the character or the game is paused or disconnected', () => {
    const base = standing();
    const club = { ...base.place, room: 'club' as const, instance: 'club' };
    const clubIn = (phase: OwnerSnapshot['core']['club']['phase']): OwnerSnapshot =>
      ({ ...base, place: club, core: { ...base.core, club: { ...base.core.club, phase } } });
    const exchange = { id: 1, role: 'attacker', move: 'double-leg', phase: 'windup', elapsedMs: 0, durationMs: 1950 } as const;
    const door = { kind: 'door', target: 'door', destination: 'hall', elapsedMs: 100, fromFloor: 1, toFloor: 1, late: false,
      arrival: { worldX: 560, floorY: 580 } } as const;
    const hold = (snapshot: OwnerSnapshot, enabled: boolean): readonly number[] => {
      let display = advanceOwnerMotion(undefined, { snapshot, deltaMs: 0, enabled, input: FREE });
      const offsets: number[] = [];
      for (let t = 0; t < 320; t += 16) {
        display = advanceOwnerMotion(display, { snapshot, deltaMs: 16, enabled, input: HELD });
        offsets.push(display.motion.offset);
      }
      return offsets;
    };
    for (const [name, snapshot] of [['free', base], ['club idle', clubIn('idle')], ['club ready', clubIn('ready')]] as const) {
      expect(hold(snapshot, true).at(-1), `${name}: predicted`).toBeGreaterThan(START_X + 1);
    }
    for (const [name, snapshot, enabled] of [
      ['settings pause', { ...base, paused: true }, true],
      ['lost connection', base, false],
      ['seat', { ...base, actor: { ...base.actor, pose: 'sit', seat: 'seat1' } }, true],
      ['bed', { ...base, core: { ...base.core, rest: { ...base.core.rest, kind: 'bed' } } }, true],
      ['push-ups', { ...base, actor: { ...base.actor, pose: 'pushUp' } }, true],
      ['door', { ...base, core: { ...base.core, transition: door } }, true],
      ['lift', { ...base, core: { ...base.core, transition: { ...door, kind: 'lift' } } }, true],
      ['item use', { ...base, inventory: { ...base.inventory, using: { slot: 0, elapsedMs: 100 } } }, true],
      ['BJJ exchange', { ...base, core: { ...base.core, combat: { attack: 'double-leg', defense: 'sprawl', active: exchange } } }, true],
      ['McDonald\'s menu', { ...base, core: { ...base.core, restaurant: { step: 'choosing', dishes: [] } } }, true],
      ['club greeting', clubIn('greeting'), true],
      ['club push-up penalty', clubIn('penalty'), true],
      ['club warm-up', clubIn('warmup'), true],
      ['club gathering', clubIn('gathering'), true],
      ['club practice', clubIn('practice'), true],
    ] as const satisfies readonly (readonly [string, OwnerSnapshot, boolean])[]) {
      for (const offset of hold(snapshot, enabled)) expect(offset, `${name}: not predicted`).toBeCloseTo(START_X, 9);
    }
  });

  it('puts a room change, a new connection or a new place entry at once at the confirmed position', () => {
    const base = standing({ actor: { ...standing().actor, direction: 1 } });
    for (const fresh of [
      { ...base, generation: 2 },
      { ...base, entry: 2 },
      { ...base, place: { ...base.place, room: 'hall' as const, instance: 'private.hall' } },
    ]) {
      let display = advanceOwnerMotion(undefined, { snapshot: base, deltaMs: 0, enabled: true, input: FREE });
      for (let t = 0; t < 96; t += 16) display = advanceOwnerMotion(display, { snapshot: base, deltaMs: 16, enabled: true, input: HELD });
      expect(display.motion.offset, 'predicted ahead').toBeGreaterThan(START_X + 20);
      const entered = { ...fresh, sequence: 2, actor: { ...fresh.actor, worldX: 500 } };
      display = advanceOwnerMotion(display, { snapshot: entered, deltaMs: 0, enabled: true, input: HELD });
      expect(display.motion.offset).toBeCloseTo(500, 9);
    }
  });

  const expectInsideWall = (worldX: number, direction: 1 | -1, wall: number): void => {
    const initial = standing({ actor: { ...standing().actor, worldX } });
    const input = { direction, running: true } as const;
    let display = advanceOwnerMotion(undefined, { snapshot: initial, deltaMs: 0, enabled: true, input: FREE });
    for (let t = 0; t < 80; t += 16) {
      display = advanceOwnerMotion(display, { snapshot: initial, deltaMs: 16, enabled: true, input });
      expect(direction * (display.motion.offset - wall), `inside the wall at ${wall}`).toBeLessThanOrEqual(1e-9);
    }
    expect(display.motion.offset, `reaches the wall at ${wall}`).toBeCloseTo(wall, 9);
    const atWall = standing({ sequence: 2, actor: { ...initial.actor, worldX: wall, direction } });
    for (let t = 0; t < 1000; t += 16) {
      display = advanceOwnerMotion(display, { snapshot: atWall, deltaMs: 16, enabled: true, input });
      expect(direction * (display.motion.offset - wall), `held at the wall at ${wall}`).toBeLessThanOrEqual(1e-9);
    }
  };

  it('keeps a predicted run inside the right walking limit of its place', () => {
    expectInsideWall(690, 1, 700);
  });

  it('keeps a predicted run inside the left walking limit of its place', () => {
    expectInsideWall(110, -1, 100);
  });
});
