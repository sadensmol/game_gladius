import { describe, expect, it } from 'vitest';
import type { OwnerSnapshot } from './meet/gameplay';
import { advanceOwnerMotion } from './owner-motion';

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
