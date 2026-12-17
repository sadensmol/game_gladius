import { afterEach, describe, expect, it, vi } from 'vitest';

import { characterLook } from '../../character-look';
import type { PlaceState, TrainSeat } from '../../meet/gameplay';
import { toWireIntent } from '../../meet/gameplay-codec';
import type { Meeting } from '../../meet/meeting';
import type { OtherPlayer } from '../../meet/wire';
import { addOthers, type OthersStage } from '../../scenes/others';
import { personBox, type StandingPerson } from '../../scenes/person-place';
import { roomScale } from '../../scenes/room-geometry';
import type { HandButton, RoomPerson } from '../../scenes/training';
import { client, ready } from './authority-client';

const TRAIN_SEATS: readonly { readonly seat: TrainSeat; readonly wire: number; readonly worldX: number }[] = [
  { seat: 'seat1', wire: 1, worldX: 220 },
  { seat: 'seat2', wire: 2, worldX: 300 },
  { seat: 'seat3', wire: 3, worldX: 500 },
  { seat: 'seat4', wire: 4, worldX: 580 },
];

const TRAIN_PLACE: PlaceState = {
  room: 'firstTrain',
  instance: 'train-first-480000',
  width: 800,
  floorY: 580,
  minX: 140,
  maxX: 660,
  targets: [],
  seats: TRAIN_SEATS.map(({ seat, worldX }) => ({
    seat,
    occupant: seat === 'seat2' ? 'player' : 'empty',
    ...(seat === 'seat2' ? { publicPlayerId: 7 } : {}),
    anchor: { worldX, floorY: 580 },
  })),
  npcs: [],
};

function stubDisplayObject() {
  const object = {
    x: 0,
    y: 0,
    visible: false,
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
    setDisplaySize() { return this; },
    setScale() { return this; },
    setVisible(visible: boolean) { this.visible = visible; return this; },
    setAlpha() { return this; },
    on() { return this; },
    destroy() { return this; },
  };
  return object;
}

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('v2 seated intents, peer decoding, and addOthers projection', () => {
  it('encodes valid v2 sit and stand intents and rejects invalid seats or headers', () => {
    for (const { seat, wire } of TRAIN_SEATS) {
      const encoded = toWireIntent({ kind: 'sit', seat }, { generation: 2, request: 5, entry: 3 });
      expect(encoded?.generation).toBe(2n);
      expect(encoded?.request).toBe(5n);
      expect(encoded?.entry).toBe(3n);
      expect(encoded?.body).toMatchObject({ case: 'sit', value: { seat: wire } });
    }
    const stand = toWireIntent({ kind: 'stand' }, { generation: 2, request: 6, entry: 3 });
    expect(stand?.body).toMatchObject({ case: 'stand', value: {} });
    expect(toWireIntent({ kind: 'sit', seat: 'seat5' as TrainSeat }, { generation: 1, request: 1, entry: 0 })).toBeUndefined();
    expect(toWireIntent({ kind: 'stand' }, { generation: 0, request: 1, entry: 0 })).toBeUndefined();
    expect(toWireIntent({ kind: 'stand' }, { generation: 1, request: 0, entry: 0 })).toBeUndefined();
    expect(toWireIntent({ kind: 'stand' }, { generation: 1, request: 1, entry: -1 })).toBeUndefined();
  });

  it('decodes valid v2 seated peers, school98Cafe seating, and standing transitions through serverMeeting', () => {
    vi.useFakeTimers();
    const { session: meeting, socket } = client();
    try {
      ready(socket);
      const world = {
        room: 'firstTrain',
        instance: 'train-first-480000',
        width: 800,
        floorY: 580,
        minX: 140,
        maxX: 660,
        seats: TRAIN_SEATS.map(({ seat, wire, worldX }) => ({
          seat: wire,
          occupant: seat === 'seat2' ? 1 : 0,
          ...(seat === 'seat2' ? { publicPlayerId: 7 } : {}),
          anchor: { worldX, floorY: 580 },
        })),
      };
      socket.receive({
        players: {
          generation: 1,
          sequence: 1,
          entry: 0,
          world,
          players: [{ id: 7, character: { x: 0.375, pose: 4, seat: 2, gender: 1, age: 30, kimono: 'black', belt: 2, busy: true } }],
        },
      });
      expect(meeting.others()).toEqual([
        { id: 7, x: 0.375, pose: 'sit', seat: 'seat2', gender: 'girl', age: 30, kimono: 'black', belt: 'white', busy: true },
      ]);

      const beforeSeatedFive = socket.sent.length;
      meeting.giveFive(7);
      expect(socket.sent).toHaveLength(beforeSeatedFive);

      socket.receive({
        players: {
          generation: 1,
          sequence: 2,
          entry: 0,
          world: { room: 'school98Cafe', instance: 'school98-cafe', width: 800, floorY: 580, minX: 100, maxX: 700 },
          players: [{ id: 7, character: { x: 0.5, pose: 4, gender: 1, age: 30, kimono: 'black', belt: 2 } }],
        },
      });
      expect(meeting.others()).toEqual([
        { id: 7, x: 0.5, pose: 'sit', gender: 'girl', age: 30, kimono: 'black', belt: 'white' },
      ]);

      socket.receive({
        players: {
          generation: 1,
          sequence: 3,
          entry: 0,
          world: { ...world, seats: world.seats.map((entry) => ({ seat: entry.seat, occupant: 0, anchor: entry.anchor })) },
          players: [{ id: 7, character: { x: 0.375, pose: 1, gender: 1, age: 30, kimono: 'black', belt: 2 } }],
        },
      });
      expect(meeting.others()).toEqual([
        { id: 7, x: 0.375, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' },
      ]);
      meeting.giveFive(7);
      expect(socket.messages().at(-1)?.intent).toMatchObject({ generation: 1, request: 1, giveFive: { to: 7 } });
    } finally {
      meeting.destroy();
    }
  });

  it('projects addOthers using centered placeState.width, passes seat anchors with rest, and clears rest on stand', () => {
    let players: readonly OtherPlayer[] = [
      { id: 7, x: 0.25, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' },
    ];
    const shown: Parameters<RoomPerson['show']>[0][] = [];
    const person: RoomPerson = {
      gait: { walkSpeed: 200, jumpHeight: 80, jumpMs: 400, stepMs: 400, stepSwing: 0.5 },
      show: (place) => { shown.push(place); },
      setDepth: () => undefined,
      destroy: () => undefined,
    };
    const stage: OthersStage = {
      loadPerson: () => true,
      addPerson: () => person,
      addHand: () => ({ circle: stubDisplayObject(), drawing: stubDisplayObject() }) as unknown as HandButton,
      addStar: () => stubDisplayObject() as unknown as ReturnType<OthersStage['addStar']>,
      jump: () => true,
    };
    const meeting: Meeting = {
      others: () => players,
      here: () => undefined,
      away: () => undefined,
      giveFive: () => undefined,
      takeFives: () => [],
    };
    const others = addOthers(meeting, stage);
    const width = 1280;
    const height = 720;
    const scale = roomScale(width, height);
    const left = (width - TRAIN_PLACE.width * scale) / 2;
    const peerLook = characterLook('girl', { age: 30 });
    const box = personBox(width, height, peerLook.heightShare);
    const me: StandingPerson = { width, height, heightShare: peerLook.heightShare, offset: 0 };

    others.move(0, { me, isBusy: false, buttons: [], world: TRAIN_PLACE });
    const standing = shown.at(-1);
    expect(standing).toBeDefined();
    expect(standing?.rest).toBeUndefined();
    expect((standing?.x ?? 0) + (standing?.size ?? 0) / 2).toBeCloseTo(left + 0.25 * TRAIN_PLACE.width * scale, 5);
    expect(standing?.y).toBeCloseTo(box.y, 5);

    players = [{ id: 7, x: 0.375, pose: 'sit', seat: 'seat2', gender: 'girl', age: 30, kimono: 'black', belt: 'white', busy: true }];
    others.move(20, { me, isBusy: false, buttons: [], world: TRAIN_PLACE });
    const seated = shown.at(-1);
    const expectedSeatX = left + 300 * scale - box.width / 2;
    const expectedSeatY = (height * TRAIN_PLACE.floorY) / 600 - (box.width * 262) / 400;
    expect(seated?.rest).toBe('seat2');
    expect(seated?.x).toBeCloseTo(expectedSeatX, 5);
    expect(seated?.y).toBeCloseTo(expectedSeatY, 5);
    expect(others.hand()).toBeUndefined();

    players = [{ id: 7, x: 0.375, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' }];
    others.move(20, { me, isBusy: false, buttons: [], world: TRAIN_PLACE });
    const stoodUp = shown.at(-1);
    expect(stoodUp?.rest).toBeUndefined();
    expect(stoodUp?.y).toBeCloseTo(box.y, 5);
  });
});
