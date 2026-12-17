import { create } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import * as wire from './gen/gladius/meet/v2/meet_pb';
import { toAppOwner, toAppPlayers } from './gameplay-codec';

function makeTargets(count: number): wire.TargetSpec[] {
  return Array.from({ length: count }, (_, index) => create(wire.TargetSpecSchema, {
    id: `t${index}`,
    bounds: { x: 100 + index * 10, y: 200, width: 40, height: 60 },
    centerX: 120 + index * 10,
    centerY: 230,
    reach: 75,
    reachKind: 1,
    enabled: true,
  }));
}

function makeOwnerSnapshot(targetCount: number): wire.OwnerSnapshot {
  return create(wire.OwnerSnapshotSchema, {
    generation: 1n,
    sequence: 1n,
    appliedRequest: 0n,
    entry: 0n,
    gameTimeMs: 480_000,
    profile: create(wire.GameplayProfileSchema, {
      gender: 1,
      age: 20,
      kimono: 'black',
      belt: 1,
      homeStop: 'varketili',
      floor: 1,
    }),
    place: create(wire.PlaceStateSchema, {
      room: 'kitchen',
      instance: 'pr-kitchen',
      width: 800,
      floorY: 580,
      minX: 138,
      maxX: 662,
      targets: makeTargets(targetCount),
    }),
    actor: create(wire.ActorStateSchema, {
      worldX: 390,
      floorY: 580,
      pose: 1,
      direction: 0,
      jumpMs: 0,
      pushUpMs: 0,
      kimonoOn: false,
    }),
    inventory: create(wire.InventoryStateSchema, { slots: [] }),
    core: create(wire.CoreStateSchema, {
      rest: create(wire.RestStateSchema, { kind: 1, preRestX: 0, toiletOpen: false }),
      restaurant: create(wire.RestaurantStateSchema, { step: 1, dishes: [], leftMs: 0 }),
      club: create(wire.ClubStateSchema, {
        phase: 1,
        pushUps: 0,
        repeatMs: 0,
        warmUpMs: 0,
        fromX: 0,
        gatherMs: 0,
        greetingMs: 0,
        practice: create(wire.PracticeStateSchema, { phase: 1, elapsedMs: 0, correctCount: 0, feedback: 0 }),
      }),
    }),
    paused: false,
  });
}

function makePlayersSnapshot(targetCount: number): wire.Players {
  return create(wire.PlayersSchema, {
    generation: 1n,
    sequence: 1n,
    entry: 0n,
    world: create(wire.PlaceStateSchema, {
      room: 'varketiliShop',
      instance: 'varketiliShop',
      width: 800,
      floorY: 580,
      minX: 138,
      maxX: 662,
      targets: makeTargets(targetCount),
    }),
    players: [],
  });
}

describe('gameplay-codec target bounds', () => {
  it('accepts 13 to 24 targets in OwnerSnapshot and Players', () => {
    for (const count of [13, 18, 24]) {
      const owner = toAppOwner(makeOwnerSnapshot(count));
      expect(owner).toBeDefined();
      expect(owner?.place.targets).toHaveLength(count);
      expect(owner?.place.targets[count - 1]?.id).toBe(`t${count - 1}`);

      const players = toAppPlayers(makePlayersSnapshot(count));
      expect(players).toBeDefined();
      expect(players?.world?.targets).toHaveLength(count);
    }
  });

  it('rejects 25 targets in OwnerSnapshot and Players', () => {
    expect(toAppOwner(makeOwnerSnapshot(25))).toBeUndefined();
    expect(toAppPlayers(makePlayersSnapshot(25))).toBeUndefined();
  });
});
