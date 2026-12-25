import { create } from '@bufbuild/protobuf';
import { describe, expect, it, afterEach, vi } from 'vitest';
import { toAppOwner, toAppPlayers, toWireIntent } from './gameplay-codec';
import { decodeServerMessage, encodePlayerMessage, type PlayerMessage } from './wire';
import { CHARACTER, CLIENT, EPOCH, readFrame, serverFrame, encodeServerFixture, decodeClientFixture } from '../test-support/meet-server';
import { canHighFive } from './meeting';
import { POSE_CHARACTER, POSE_CLIENT, poseFrame as frame, readPose as read, POSE_SERVER as SERVER, call, client, PUBLIC_PEER, ready, badPublicSeat } from '../test-support/authority-harness';
import * as wire from './gen/gladius/meet/v2/meet_pb';
import { type CombatPosition, CombatStateSchema, PublicCombatHoldSchema, PublicCombatSchema } from './gen/gladius/meet/v2/combat_pb';
import protobuf from 'protobufjs';
import samples from './wire-samples.json';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe('gameplay-codec', () => {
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

  it('encodes and decodes running move intents and actor state while rejecting still running', () => {
    const header = { generation: 1, request: 1, entry: 0 };
    const runMove = toWireIntent({ kind: 'move', direction: 1, running: true }, header);
    expect(runMove?.body.case).toBe('move');
    if (runMove?.body.case === 'move') {
      expect(runMove.body.value.direction).toBe(1);
      expect(runMove.body.value.running).toBe(true);
    }

    const walkMove = toWireIntent({ kind: 'move', direction: -1 }, header);
    expect(walkMove?.body.case).toBe('move');
    if (walkMove?.body.case === 'move') {
      expect(walkMove.body.value.direction).toBe(-1);
      expect(walkMove.body.value.running).toBe(false);
    }

    expect(toWireIntent({ kind: 'move', direction: 0, running: true }, header)).toBeUndefined();

    const runningSnap = makeOwnerSnapshot(2);
    if (runningSnap.actor !== undefined) {
      runningSnap.actor.direction = 1;
      runningSnap.actor.running = true;
    }
    const decoded = toAppOwner(runningSnap);
    expect(decoded?.actor.direction).toBe(1);
    expect(decoded?.actor.running).toBe(true);

    const invalidSnap = makeOwnerSnapshot(2);
    if (invalidSnap.actor !== undefined) {
      invalidSnap.actor.direction = 0;
      invalidSnap.actor.running = true;
    }
    expect(toAppOwner(invalidSnap)).toBeUndefined();
  });
});

describe('combat binary state', () => {
  it('encodes all six slot choices and distinguishes an omitted target from an explicit target', () => {
    const header = { generation: 1, request: 2, entry: 3 };
    for (const [slot, moves, number, start] of [
      ['attack', ['double-leg', 'single-leg', 'body-lock'], 1, 1],
      ['defense', ['sprawl', 'frame', 'hip-escape'], 2, 4],
    ] as const) {
      for (const [index, move] of moves.entries()) {
        expect(toWireIntent({ kind: 'combat-select', slot, move }, header)).toMatchObject({
          generation: 1n, request: 2n, entry: 3n,
          body: { case: 'combatSelect', value: { slot: number, move: start + index } },
        });
      }
      const untargeted = toWireIntent({ kind: 'combat-use', slot }, header);
      expect(untargeted).toMatchObject({
        body: { case: 'combatUse', value: { slot: number } },
      });
      if (untargeted?.body.case === 'combatUse') expect(untargeted.body.value.targetId).toBeUndefined();
      expect(toWireIntent({ kind: 'combat-use', slot, targetId: Number.MAX_SAFE_INTEGER }, header)).toMatchObject({
        body: { case: 'combatUse', value: { slot: number, targetId: BigInt(Number.MAX_SAFE_INTEGER) } },
      });
    }
  });

  it('decodes private choices and only the visible public action without changing world positions', () => {
    const owner = makeOwnerSnapshot(2);
    expect(owner.core).toBeDefined();
    if (owner.core === undefined) return;
    owner.core.combat = create(CombatStateSchema, { attack: 2, defense: 5,
      active: { id: 7n, opponentId: 8n, role: 1, move: 2, phase: 2, elapsedMs: 900, durationMs: 1950, result: 1 } });
    expect(toAppOwner(owner)).toMatchObject({ core: { combat: {
      attack: 'single-leg', defense: 'frame',
      active: { id: 7, opponentId: 8, role: 'attacker', move: 'single-leg', phase: 'action', elapsedMs: 900, durationMs: 1950, result: 'won' },
    } } });
    const players = makePlayersSnapshot(2);
    players.players = [create(wire.OtherPlayerSchema, { id: 8n, character: { x: 0.42, pose: 1, gender: 1, age: 8,
      kimono: 'black', busy: true, combat: create(PublicCombatSchema, {
        id: 7n, role: 2, move: 5, phase: 2, elapsedMs: 900, durationMs: 1950, result: 4,
      }) } })];
    expect(toAppPlayers(players)?.players).toMatchObject([{ id: 8, x: 0.42,
      combat: { id: 7, role: 'defender', move: 'frame', phase: 'action', elapsedMs: 900, durationMs: 1950, result: 'escaped' } }]);
  });

  it('rejects malformed present combat instead of accepting an idle or partially stripped owner', () => {
    for (const active of [
      { id: 0n, role: 1, phase: 1, elapsedMs: 0, durationMs: 1950 },
      { id: 9007199254740992n, role: 1, phase: 1, elapsedMs: 0, durationMs: 1950 },
      { id: 7n, role: 1, phase: 1, elapsedMs: 900, durationMs: 1950 },
      { id: 7n, role: 1, phase: 2, elapsedMs: 899, durationMs: 1950 },
      { id: 7n, role: 1, phase: 3, elapsedMs: 1950, durationMs: 1950 },
    ]) {
      const owner = makeOwnerSnapshot(2);
      expect(owner.core).toBeDefined();
      if (owner.core === undefined) return;
      owner.core.combat = create(CombatStateSchema, { attack: 1, defense: 4, active });
      expect.soft(toAppOwner(owner)).toBeUndefined();
    }
    const owner = makeOwnerSnapshot(2);
    expect(owner.core).toBeDefined();
    if (owner.core === undefined) return;
    owner.core.combat = create(CombatStateSchema, { attack: 4, defense: 1 });
    expect.soft(toAppOwner(owner)).toBeUndefined();
  });

  it('encodes the choice of every ground move in its own slot', () => {
    const header = { generation: 1, request: 2, entry: 3 };
    const attacks = ['closed-guard', 'knee-cut', 'mount', 'toreando', 'armbar', 'triangle', 'scissor-sweep', 'americana', 'kimura', 'collar-choke'] as const;
    const defenses = ['technical-stand-up', 'knee-shield', 'posture', 'base', 'elbow-tuck', 'bridge'] as const;
    for (const [slot, moves, number, start] of [['attack', attacks, 1, 7], ['defense', defenses, 2, 17]] as const) {
      for (const [index, move] of moves.entries()) {
        expect(toWireIntent({ kind: 'combat-select', slot, move }, header), `${slot} ${move}`).toMatchObject({
          body: { case: 'combatSelect', value: { slot: number, move: start + index } },
        });
      }
    }
    expect(toWireIntent({ kind: 'combat-select', slot: 'attack', move: 'bridge' }, header), 'a defense in the attack slot').toBeUndefined();
    expect(toWireIntent({ kind: 'combat-select', slot: 'defense', move: 'armbar' }, header), 'an attack in the defense slot').toBeUndefined();
  });

  it('decodes the own hold with its selections and a peer hold with only its pair, position and side', () => {
    for (const { hold, expected } of [
      { hold: { id: 41n, partnerId: 7n, position: 4, top: true, attack: 14, idleMs: 1200 },
        expected: { id: 41, partnerId: 7, position: 'mount', top: true, attack: 'americana', idleMs: 1200 } },
      { hold: { id: 41n, partnerId: 8n, position: 2, top: false, attack: 11, defense: 18 },
        expected: { id: 41, partnerId: 8, position: 'guard', top: false, attack: 'armbar', defense: 'knee-shield', idleMs: 0 } },
      { hold: { id: 9n, partnerId: 8n, position: 1, top: false, defense: 6, idleMs: 4999 },
        expected: { id: 9, partnerId: 8, position: 'down', top: false, defense: 'hip-escape', idleMs: 4999 } },
    ]) {
      const owner = makeOwnerSnapshot(2);
      if (owner.core === undefined) return expect.fail('no owner core');
      owner.core.combat = create(CombatStateSchema, { attack: 2, defense: 4, hold });
      expect(toAppOwner(owner)?.core.combat, `the ${expected.position} hold`).toEqual({ attack: 'single-leg', defense: 'sprawl', hold: expected });
    }
    const players = makePlayersSnapshot(2);
    players.players = [create(wire.OtherPlayerSchema, { id: 8n, character: { x: 0.42, pose: 1, gender: 1, age: 8, kimono: 'black', busy: true,
      combatHold: create(PublicCombatHoldSchema, { id: 41n, position: 3, top: false }) } })];
    expect(toAppPlayers(players)?.players[0]?.combatHold).toEqual({ id: 41, position: 'side-control', top: false });
  });

  it('rejects a hold outside its lists or positions and a public hold on a peer that is not busy', () => {
    const UNKNOWN_POSITION = 5 as CombatPosition;
    for (const [name, hold] of [
      ['standing has no hold', { id: 41n, partnerId: 7n, position: 0, top: true, attack: 1 }],
      ['an unknown position', { id: 41n, partnerId: 7n, position: UNKNOWN_POSITION, top: true }],
      ['a guard move in mount', { id: 41n, partnerId: 7n, position: 4, top: true, attack: 7 }],
      ['a bottom attack in opponent down', { id: 41n, partnerId: 7n, position: 1, top: false, attack: 11 }],
      ['a bottom defense for the top in guard', { id: 41n, partnerId: 7n, position: 2, top: true, defense: 18 }],
      ['a standing defense in side control', { id: 41n, partnerId: 7n, position: 3, top: false, defense: 4 }],
    ] as const) {
      const owner = makeOwnerSnapshot(2);
      if (owner.core === undefined) return expect.fail('no owner core');
      owner.core.combat = create(CombatStateSchema, { attack: 1, defense: 4, hold });
      expect(toAppOwner(owner), name).toBeUndefined();
    }
    for (const [name, character] of [
      ['a peer that is not busy', { busy: false, combatHold: create(PublicCombatHoldSchema, { id: 41n, position: 4, top: true }) }],
      ['an unknown public position', { busy: true, combatHold: create(PublicCombatHoldSchema, { id: 41n, position: UNKNOWN_POSITION, top: true }) }],
    ] as const) {
      const players = makePlayersSnapshot(2);
      players.players = [create(wire.OtherPlayerSchema, { id: 8n, character: { x: 0.42, pose: 1, gender: 1, age: 8, kimono: 'black', ...character } })];
      expect(toAppPlayers(players), name).toBeUndefined();
    }
  });
});

describe('facing binary state', () => {
  function peer(id: bigint, facing: wire.Facing): wire.OtherPlayer {
    return create(wire.OtherPlayerSchema, { id, character: { x: 0.5, pose: 1, gender: 1, age: 20, kimono: 'black', facing } });
  }

  it('decodes the facing side of a peer and of the owner', () => {
    const players = makePlayersSnapshot(2);
    players.players = [peer(7n, wire.Facing.LEFT)];
    expect(toAppPlayers(players)?.players[0]?.facing, 'peer').toBe('left');
    const owner = makeOwnerSnapshot(2);
    if (owner.actor === undefined) return expect.fail('no owner actor');
    owner.actor.facing = wire.Facing.LEFT;
    expect(toAppOwner(owner)?.actor.facing, 'owner').toBe('left');
  });

  it('keeps the own facing side of each peer in one frame and reads a missing side as right', () => {
    const players = makePlayersSnapshot(2);
    players.players = [peer(7n, wire.Facing.RIGHT), peer(8n, wire.Facing.LEFT), peer(9n, wire.Facing.UNSPECIFIED)];
    expect(toAppPlayers(players)?.players.map(({ id, facing }) => [id, facing ?? 'right'])).toEqual([[7, 'right'], [8, 'left'], [9, 'right']]);
  });
});

  it('confirmed clothing boundary > decodes uniform owner and peer clothing without repurposing kimono color', () => {
    const owner = makeOwnerSnapshot(2);
    expect(owner.actor).toBeDefined();
    if (owner.actor === undefined) return;
    owner.actor.outfit = wire.Outfit.SCHOOL_UNIFORM;
    expect(toAppOwner(owner)?.actor).toMatchObject({ outfit: 'schoolUniform', kimonoOn: false });
    expect(toAppOwner(owner)?.profile).toMatchObject({ kimono: 'black' });
    const players = makePlayersSnapshot(2);
    players.players = [create(wire.OtherPlayerSchema, { id: 7n,
      character: { x: 0.5, pose: 1, gender: 1, age: 20, kimono: 'black', outfit: wire.Outfit.SCHOOL_UNIFORM } })];
    expect(toAppPlayers(players)?.players).toEqual([
      { id: 7, x: 0.5, pose: 'stand', gender: 'girl', age: 20, kimono: 'black', outfit: 'schoolUniform' },
    ]);
  });

  it('confirmed clothing boundary > decodes a released main peer outfit at field 11 without combat state', async () => {
    // Regression: TECH-173 moved Character.outfit off released field 11, so main-encoded peers lost their outfit.
    const { readAuthorityFrame } = await import('./authority-wire');
    const { toBinary } = await import('@bufbuild/protobuf');
    const released = protobuf.parse(`syntax = "proto3";
      message Character { optional double x = 1; uint32 pose = 2; uint32 gender = 3; uint32 age = 4; string kimono = 5; optional uint32 outfit = 11; }
      message OtherPlayer { uint64 id = 1; Character character = 2; }
      message PlayersPart { repeated OtherPlayer players = 2; }
      message Frame { uint32 version = 1; bytes players = 3; }`).root;
    const peer = released.lookupType('PlayersPart').encode({ players: [{ id: 7, character: {
      x: 0.5, pose: 1, gender: 1, age: 20, kimono: 'black', outfit: wire.Outfit.SCHOOL_UNIFORM } }] }).finish();
    const players = makePlayersSnapshot(2);
    const bytes = released.lookupType('Frame').encode({ version: 2,
      players: Uint8Array.from([...toBinary(wire.PlayersSchema, players), ...peer]) }).finish();
    const frame = readAuthorityFrame(bytes);
    expect(frame?.payload.case).toBe('players');
    if (frame?.payload.case !== 'players') return;
    expect(frame.payload.value.players[0]?.character?.combat).toBeUndefined();
    expect(toAppPlayers(frame.payload.value)?.players).toEqual([
      { id: 7, x: 0.5, pose: 'stand', gender: 'girl', age: 20, kimono: 'black', outfit: 'schoolUniform' },
    ]);
  });

  it('confirmed clothing boundary > rejects contradictory and unknown owner clothing instead of authorizing it', () => {
    for (const [outfit, kimonoOn] of [
      [wire.Outfit.SCHOOL_UNIFORM, true], [wire.Outfit.HOME, true], [wire.Outfit.KIMONO, false], [99, false],
    ] as const) {
      const owner = makeOwnerSnapshot(2);
      expect(owner.actor).toBeDefined();
      if (owner.actor === undefined) return;
      Object.assign(owner.actor, { outfit, kimonoOn });
      expect(toAppOwner(owner), `outfit=${outfit}, kimonoOn=${kimonoOn}`).toBeUndefined();
    }
  });

  it('confirmed clothing boundary > rejects unknown public clothing instead of guessing a drawable outfit', () => {
    const players = makePlayersSnapshot(2);
    const character = create(wire.CharacterSchema, { x: 0.5, pose: 1, gender: 1, age: 20, kimono: 'black' });
    Object.assign(character, { outfit: 99 });
    players.players = [create(wire.OtherPlayerSchema, { id: 7n, character })];
    expect(toAppPlayers(players)).toBeUndefined();
  });

  it('confirmed clothing boundary > keeps confirmed uniform state when malformed binary clothing updates arrive', async () => {
    const { toBinary } = await import('@bufbuild/protobuf');
    const browser = client();
    try {
      ready(browser.socket);
      const owner = makeOwnerSnapshot(2);
      owner.sequence = 2n;
      expect(owner.actor).toBeDefined();
      if (owner.actor === undefined) return;
      owner.actor.outfit = wire.Outfit.SCHOOL_UNIFORM;
      browser.socket.raw(toBinary(wire.ServerFrameSchema, create(wire.ServerFrameSchema, {
        version: 2, payload: { case: 'ownerSnapshot', value: owner },
      })));
      expect(browser.session.owner()?.actor).toMatchObject({ outfit: 'schoolUniform', kimonoOn: false });
      const accepted = browser.session.owner();
      owner.sequence = 3n;
      owner.actor.kimonoOn = true;
      browser.socket.raw(toBinary(wire.ServerFrameSchema, create(wire.ServerFrameSchema, {
        version: 2, payload: { case: 'ownerSnapshot', value: owner },
      })));
      expect(browser.session.owner()).toEqual(accepted);
    } finally {
      browser.session.destroy();
      vi.unstubAllGlobals();
    }
  });
describe('train seat contact bounds', () => {
  function makeTrainPlace(firstAnchor = { worldX: 122.5, floorY: 400 }): wire.PlaceState {
    return create(wire.PlaceStateSchema, {
      room: 'firstTrain',
      instance: 'ft-480000',
      width: 800,
      floorY: 580,
      minX: 100,
      maxX: 700,
      seats: [
        { seat: 1, anchor: firstAnchor },
        { seat: 2, occupant: 2, npc: 1, anchor: { worldX: 247.5, floorY: 400 } },
        { seat: 3, occupant: 2, npc: 2, anchor: { worldX: 552.5, floorY: 400 } },
        { seat: 4, anchor: { worldX: 677.5, floorY: 400 } },
      ],
      npcs: [
        { id: 1, picture: 'passenger-woman', worldX: 247.5, seat: 2 },
        { id: 2, picture: 'passenger-man', worldX: 552.5, seat: 3 },
      ],
    });
  }

  // prevents valid train boarding snapshots from being discarded when cushions sit above the walking floor.
  it('accepts production cushion contacts in owner snapshots without changing the walking floor', () => {
    const owner = toAppOwner(create(wire.OwnerSnapshotSchema, {
      ...makeOwnerSnapshot(0),
      place: makeTrainPlace(),
    }));

    expect(owner).toMatchObject({
      actor: { floorY: 580, pose: 'stand' },
      place: {
        floorY: 580,
        seats: [
          { seat: 'seat1', anchor: { worldX: 122.5, floorY: 400 } },
          { seat: 'seat2', anchor: { worldX: 247.5, floorY: 400 } },
          { seat: 'seat3', anchor: { worldX: 552.5, floorY: 400 } },
          { seat: 'seat4', anchor: { worldX: 677.5, floorY: 400 } },
        ],
      },
    });
  });

  // prevents valid shared train places from being discarded before peers can use their seat contacts.
  it('accepts production cushion contacts in public snapshots without changing the walking floor', () => {
    const players = toAppPlayers(create(wire.PlayersSchema, {
      ...makePlayersSnapshot(0),
      world: makeTrainPlace(),
    }));

    expect(players).toMatchObject({
      world: {
        floorY: 580,
        seats: [
          { seat: 'seat1', anchor: { worldX: 122.5, floorY: 400 } },
          { seat: 'seat2', anchor: { worldX: 247.5, floorY: 400 } },
          { seat: 'seat3', anchor: { worldX: 552.5, floorY: 400 } },
          { seat: 'seat4', anchor: { worldX: 677.5, floorY: 400 } },
        ],
      },
    });
  });

  it('rejects nonfinite and out-of-bounds seat contacts in owner and public snapshots', () => {
    for (const anchor of [
      { worldX: NaN, floorY: 400 },
      { worldX: Infinity, floorY: 400 },
      { worldX: 99, floorY: 400 },
      { worldX: 701, floorY: 400 },
      { worldX: 122.5, floorY: NaN },
      { worldX: 122.5, floorY: Infinity },
      { worldX: 122.5, floorY: -1 },
      { worldX: 122.5, floorY: 601 },
    ]) {
      const place = makeTrainPlace(anchor);
      expect(toAppOwner(create(wire.OwnerSnapshotSchema, {
        ...makeOwnerSnapshot(0), place,
      }))).toBeUndefined();
      expect(toAppPlayers(create(wire.PlayersSchema, {
        ...makePlayersSnapshot(0), world: place,
      }))).toBeUndefined();
    }
  });
});
});

describe('wire-guards', () => {
describe('binary application boundary', () => {
  it('encodes all selected belts as standard protobuf and strips private metadata', () => {
    for (const [belt, number] of [['none', 1], ['white', 2], ['grey-white', 3]] as const) {
      const message = {
        type: 'here', place: 'club', entry: 7, x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black', belt,
        name: 'Private child', petName: 'Private pet', lesson: 'Private lesson',
      } as const;
      const bytes = encodePlayerMessage(message);
      expect(bytes.length).toBeGreaterThan(0);
      expect(bytes.length).toBeLessThanOrEqual(512);
      expect(readFrame(bytes, CLIENT)).toEqual({ version: 1, here: { place: 'club', entry: 7, character: { ...CHARACTER, belt: number } } });
      expect(new TextDecoder().decode(bytes)).not.toContain('Private');
    }
  });

  it('encodes membership controls and decodes a standard independently encoded session', () => {
    const controls: readonly PlayerMessage[] = [
      { type: 'join', soloTimeMs: 480_000 }, { type: 'solo-clock', gameTimeMs: 481_000 }, { type: 'away' }, { type: 'five', to: 7 },
    ];
    const expected = [
      { version: 1, join: { soloTimeMs: 480_000 } }, { version: 1, soloClock: { gameTimeMs: 481_000 } },
      { version: 1, away: {} }, { version: 1, five: { to: 7 } },
    ];
    for (const [index, message] of controls.entries()) {
      const bytes = encodePlayerMessage(message);
      expect(bytes.length).toBeGreaterThan(0);
      expect(readFrame(bytes, CLIENT)).toEqual(expected[index]);
    }
    expect(decodeServerMessage(serverFrame({ session: { epoch: EPOCH, sequence: 1, mode: 2, gameTimeMs: 480_000 } })))
      .toEqual({ type: 'session', epoch: EPOCH, sequence: 1, mode: 'shared', gameTimeMs: 480_000 });
  });

  it('keeps known selections and treats absent unspecified and unknown optional server belts as unknown', () => {
    for (const [wireBelt, selected] of [[1, 'none'], [2, 'white'], [3, 'grey-white'], [undefined, undefined], [0, undefined], [99, undefined]] as const) {
      const character = { ...CHARACTER, ...(wireBelt === undefined ? {} : { belt: wireBelt }) };
      expect(decodeServerMessage(serverFrame({ players: { entry: 7, players: [{ id: 9, character }] } }))).toEqual({
        type: 'players', entry: 7, players: [{ id: 9, x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black', ...(selected === undefined ? {} : { belt: selected }) }],
      });
    }
  });

  it('reads a bounded maximum seven-peer frame with progress and busy metadata', () => {
    const players = Array.from({ length: 7 }, (_, index) => ({
      id: Number.MAX_SAFE_INTEGER - index,
      character: { ...CHARACTER, x: 1, age: 50, pose: 3, pushUpMs: 600, busy: true, belt: 3 },
    }));
    const bytes = serverFrame({ players: { entry: Number.MAX_SAFE_INTEGER, players } });
    expect(bytes.length).toBeLessThanOrEqual(4096);
    const result = decodeServerMessage(bytes);
    expect(result).toMatchObject({ type: 'players', entry: Number.MAX_SAFE_INTEGER });
    if (result?.type !== 'players') return;
    expect(result.players).toHaveLength(7);
    expect(result.players.map(({ id, pushUpMs, busy, belt }) => ({ id, pushUpMs, busy, belt }))).toEqual(
      players.map(({ id }) => ({ id, pushUpMs: 600, busy: true, belt: 'grey-white' })),
    );
  });
});
});

describe('pose-boundary', () => {
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('seated binary boundary', () => {
  it('maps sitting and its exact seat in both binary directions', () => {
    const sent = Reflect.apply(encodePlayerMessage, undefined, [{
      type: 'here', place: 'firstTrain', entry: 3, x: 0.25, pose: 'sit', seat: 'seat1',
      gender: 'girl', age: 8, kimono: 'black', belt: 'white',
    }]);
    expect(sent.length).toBeGreaterThan(0);
    expect(read(sent, POSE_CLIENT).here).toMatchObject({ entry: 3, character: { pose: 4, seat: 1 } });
    expect(decodeServerMessage(frame(SERVER, { players: { entry: 3, players: [{ id: 7, character: { ...POSE_CHARACTER, pose: 4, seat: 1 } }] } })))
      .toMatchObject({ type: 'players', entry: 3, players: [{ id: 7, pose: 'sit', seat: 'seat1' }] });
  });

  it('refuses high fives for sitting even without a busy flag', () => {
    expect(Reflect.apply(canHighFive, undefined, [{ pose: 'sit', seat: 'seat4', busy: false }])).toBe(false);
  });

  it('preserves the accepted browser snapshot after inconsistent and malformed seated updates', () => {
    vi.useFakeTimers();
    const { session: meeting, socket } = client();
    try {
      ready(socket);
      expect(call(meeting, 'authority')).toMatchObject({ kind: 'ready', generation: 1 });
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      const accepted = [{ id: 7, x: 0.25, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' }];
      expect(meeting.others()).toEqual(accepted);
      let sequence = 2;
      for (const character of [
        { ...PUBLIC_PEER.character, pose: 4 }, { ...PUBLIC_PEER.character, pose: 4, seat: 0 },
        { ...PUBLIC_PEER.character, pose: 4, seat: 99 }, { ...PUBLIC_PEER.character, pose: 4, seat: 1, pushUpMs: 1 },
        { ...PUBLIC_PEER.character, x: 0.9, seat: 1 }, { ...PUBLIC_PEER.character, pose: 99, seat: 1 },
      ]) {
        socket.receive({ players: { generation: 1, sequence: sequence++, players: [PUBLIC_PEER] } });
        socket.receive({ players: { generation: 1, sequence: sequence++, players: [{ id: 7, character }] } });
        expect.soft(meeting.others(), JSON.stringify(character)).toEqual(accepted);
      }
      for (const extra of [[72, 1, 72, 1], [74, 1, 1]]) {
        socket.raw(badPublicSeat(sequence++, extra));
        expect.soft(meeting.others(), `seat bytes ${extra.join(',')}`).toEqual(accepted);
      }
    } finally { meeting.destroy(); }
  });
});
});

describe('messages', () => {
const RIGHT = { type: 'players', players: [{ id: 7, x: 0.42, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' }] };
const EIGHTH = 'the eighth player goes';
const UNKNOWN_CHARACTER_FIELD = 'a field that the game does not know goes';
const EXTENDED_SERVER = protobuf.parse(`syntax = "proto3";
  message Character {
    optional double x = 1;
    uint32 pose = 2;
    uint32 gender = 3;
    uint32 age = 4;
    string kimono = 5;
    string name = 20;
  }
  message OtherPlayer { uint64 id = 1; Character character = 2; }
  message Players { uint64 entry = 1; repeated OtherPlayer players = 2; }
  message ServerFrame { uint32 version = 1; Players players = 3; }
`).root.lookupType('ServerFrame');

describe('a message from the server', () => {
  it('is read when it is right (TECH-129 together AC24)', () => {
    for (const { name, message } of samples.fromServer.right) {
      const expected = { ...message, ...('players' in message ? { players: (message.players ?? []).map((player) => {
        if ('busy' in player) {
          const { busy, ...rest } = player;
          return busy === true ? { ...rest, busy } : rest;
        }
        return player;
      }) } : {}) };
      expect(decodeServerMessage(encodeServerFixture(message)), name).toEqual(expected);
    }
  });

  it('loses each wrong player and each unknown field (TECH-129 together AC24)', () => {
    for (const { name, text, message } of samples.fromServer.repaired) {
      if (name !== EIGHTH) {
        const bytes = name === UNKNOWN_CHARACTER_FIELD
          ? EXTENDED_SERVER.encode({ version: 1, players: { players: [{ id: 7,
            character: { x: 0.42, pose: 1, gender: 1, age: 8, kimono: 'black', name: 'Nika' } }] } }).finish()
          : encodeServerFixture(text);
        if (name === UNKNOWN_CHARACTER_FIELD) {
          const extended = EXTENDED_SERVER.toObject(EXTENDED_SERVER.decode(bytes));
          expect(extended.players.players[0].character.name, 'the received bytes contain the nested private field').toBe('Nika');
        }
        const decoded = decodeServerMessage(bytes);
        expect(decoded, name).toEqual(name === UNKNOWN_CHARACTER_FIELD ? RIGHT : bytes[0] === 0 ? undefined : message);
        if (name === UNKNOWN_CHARACTER_FIELD) expect(JSON.stringify(decoded)).not.toContain('Nika');
      }
    }
  });

  it('is refused when it is wrong, and the next right one is read (TECH-129 together AC24)', () => {
    for (const { name, text } of samples.fromServer.wrong) {
      expect(decodeServerMessage(encodeServerFixture(text)), name).toBeUndefined();
      expect(decodeServerMessage(encodeServerFixture(RIGHT)), `after "${name}"`).toEqual(RIGHT);
    }
  });

  it('shows at most seven other players (TECH-129 together AC25)', () => {
    const eight = samples.fromServer.repaired.find(({ name }) => name === EIGHTH);
    expect(eight, EIGHTH).toBeDefined();
    const message = decodeServerMessage(encodeServerFixture(eight?.text ?? ''));
    expect(message, 'the read message').toEqual(eight?.message);
    expect(message?.type === 'players' ? message.players : [], 'the players').toHaveLength(7);
  });
});

describe('a message to the server', () => {
  it('has exactly the allowed fields (TECH-129 together AC24)', () => {
    for (const { name, message } of samples.fromPlayer.right) {
      const bytes = encodePlayerMessage(message as unknown as PlayerMessage);
      expect(bytes, name).toBeInstanceOf(Uint8Array);
      expect(bytes.length, name).toBeGreaterThan(0);
      expect(decodeClientFixture(bytes), name).toEqual(message);
    }
  });
});
});
