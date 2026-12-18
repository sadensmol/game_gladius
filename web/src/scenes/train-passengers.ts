import type * as Phaser from 'phaser';

import { PASSENGERS, PASSENGER_WALKS } from '../assets';
import type { Gender } from '../character';
import type { NpcState } from '../meet/gameplay';
import type { Station } from '../metro';
import { AT_REST, moveOn, type PersonGait, type PersonMotion, personGait, personPose, radians, stepLift } from '../person-motion';
import { FURNITURE_FLOOR_LINE, ROOM_HEIGHT, ROOM_WIDTH, roomScale } from './room-geometry';
import { passengerBox, type TrainSeat, TRAIN_SEATS, trainSeatBox } from './train-seats';

type Picture = { readonly key: string; readonly url: string };

type Look = {
  readonly key: string;
  readonly walking: Picture;
  readonly gender: Gender;
  readonly age: number;
  readonly share: number;
  readonly jacket: number;
  readonly trousers: number;
  readonly skin: number;
  readonly shoes: number;
};

const LOOKS: readonly Look[] = [
  { key: 'passenger-grandmother', walking: PASSENGER_WALKS.grandmother, gender: 'girl', age: 50, share: 1, jacket: 0x8a6ba8, trousers: 0x8c4a5a, skin: 0xe0b48a, shoes: 0x4a3b38 },
  { key: 'passenger-man', walking: PASSENGER_WALKS.man, gender: 'boy', age: 40, share: 1, jacket: 0x4e8a5a, trousers: 0x4d5560, skin: 0xd9a47a, shoes: 0x2b2b2b },
  { key: 'passenger-woman', walking: PASSENGER_WALKS.woman, gender: 'girl', age: 25, share: 1, jacket: 0xc8504b, trousers: 0x354057, skin: 0xe0b48a, shoes: 0x7a2e2e },
  { key: 'passenger-schoolboy', walking: PASSENGER_WALKS.schoolboy, gender: 'boy', age: 12, share: 0.8, jacket: 0xf2c063, trousers: 0x355f8c, skin: 0xd9a47a, shoes: 0xf4f4f4 },
  { key: 'passenger-girl', walking: PASSENGER_WALKS.girl, gender: 'girl', age: 7, share: 0.92, jacket: 0x3fa7a0, trousers: 0x414f5c, skin: 0xe0b48a, shoes: 0xe58fb0 },
];

export const PASSENGER_WALK_SIZE = { width: 132, height: 420 };

const ENTRY_OPPORTUNITY_MS = 10_000;
const WALKING_DEPTH = -1.8;
const SEATED_DEPTH = -2;
const WAITING_OFFSET = -165;

type PassengerState =
  | { readonly kind: 'seated'; readonly seat: TrainSeat }
  | { readonly kind: 'aisle'; readonly motion: PersonMotion; readonly target: TrainSeat | undefined };

type Passenger = {
  readonly id?: number;
  readonly picture: Picture;
  readonly look: Look;
  readonly gait: PersonGait;
  readonly image: Phaser.GameObjects.Image;
  readonly limbs: Phaser.GameObjects.Graphics | undefined;
  state: PassengerState;
};

type BoardingMoment = {
  readonly deltaMs: number;
  readonly stop: Station | undefined;
  readonly playerSeat: TrainSeat | undefined;
};

type Passengers = {
  readonly occupied: (seat: TrainSeat) => boolean;
  readonly move: (moment: BoardingMoment) => void;
  readonly sync: (npcs: readonly NpcState[]) => void;
  readonly show: (width: number, height: number) => void;
};

export function addTrainPassengers(scene: Phaser.Scene, taken: ReadonlyMap<TrainSeat, Picture>): Passengers {
  const passengers: Passenger[] = [...taken].flatMap(([seat, picture]) => {
    const look = LOOKS.find(({ key }) => key === picture.key);
    return look === undefined ? [] : [{ picture, look, gait: personGait(look.gender, look.age), image: scene.add.image(0, 0, picture.key).setOrigin(0).setDepth(SEATED_DEPTH), limbs: undefined, state: { kind: 'seated', seat } }];
  });
  const observed = new Set<Station>();
  let entryMs = 0;
  const occupied = (seat: TrainSeat): boolean => passengers.some(({ state }) => state.kind === 'seated' && state.seat === seat);

  return {
    occupied,
    sync: (npcs) => {
      const keep = new Set(npcs.map(({ id }) => id));
      for (let index = passengers.length - 1; index >= 0; index -= 1) {
        const entry = passengers[index];
        if (entry !== undefined && (entry.id === undefined || !keep.has(entry.id))) {
          entry.image.destroy();
          entry.limbs?.destroy();
          passengers.splice(index, 1);
        }
      }
      for (const npc of npcs) {
        const state: PassengerState = npc.seat !== undefined
          ? { kind: 'seated', seat: npc.seat }
          : { kind: 'aisle', target: undefined, motion: { ...AT_REST, offset: npc.worldX - ROOM_WIDTH / 2, direction: npc.motion === undefined ? 0 : 1, walkedMs: npc.motion?.elapsedMs ?? 0 } };
        const existing = passengers.find((entry) => entry.id === npc.id);
        if (existing !== undefined) {
          existing.state = state;
          continue;
        }
        const look = LOOKS.find(({ key }) => key === npc.picture);
        const picture = PASSENGERS.find(({ key }) => key === npc.picture);
        if (look === undefined || picture === undefined) continue;
        passengers.push({
          id: npc.id,
          picture,
          look,
          gait: personGait(look.gender, look.age),
          image: scene.add.image(0, 0, npc.seat !== undefined ? picture.key : look.walking.key).setOrigin(0).setDepth(npc.seat !== undefined ? SEATED_DEPTH : WALKING_DEPTH),
          limbs: scene.add.graphics().setDepth(WALKING_DEPTH),
          state,
        });
      }
    },
    move: ({ deltaMs, stop, playerSeat }) => {
      entryMs += deltaMs;
      const approached = new Set<TrainSeat>();
      for (const passenger of passengers) {
        const { state, gait } = passenger;
        if (state.kind === 'seated') continue;
        const free = TRAIN_SEATS.filter((seat) => seat !== playerSeat && !occupied(seat) && !approached.has(seat));
        const target = state.target !== undefined && free.includes(state.target) ? state.target : free[0];
        if (target !== undefined) approached.add(target);
        const seat = target === undefined ? undefined : trainSeatBox(target, ROOM_WIDTH, ROOM_HEIGHT);
        const goal = seat === undefined ? WAITING_OFFSET : seat.x + seat.width / 2 - ROOM_WIDTH / 2;
        const direction = Math.sign(goal - state.motion.offset);
        const moved = moveOn(state.motion, { direction: direction < 0 ? -1 : direction > 0 ? 1 : 0, deltaMs: Math.min(deltaMs, 100), gait });
        const offset = direction < 0 ? Math.max(goal, moved.offset) : Math.min(goal, moved.offset);
        passenger.state = target !== undefined && offset === goal && entryMs >= ENTRY_OPPORTUNITY_MS && !occupied(target) && target !== playerSeat
          ? { kind: 'seated', seat: target }
          : { kind: 'aisle', target, motion: { ...moved, offset } };
      }
      if (stop === undefined || observed.has(stop)) return;
      observed.add(stop);
      const free = TRAIN_SEATS.filter((seat) => seat !== playerSeat && !occupied(seat));
      if (free.length <= passengers.filter(({ state }) => state.kind === 'aisle').length) return;
      const available = PASSENGERS.filter(({ key }) => !passengers.some(({ picture }) => picture.key === key));
      const picture = available[Math.floor(Math.random() * available.length)];
      const look = LOOKS.find(({ key }) => key === picture?.key);
      if (picture === undefined || look === undefined) return;
      passengers.push({
        picture, look, gait: personGait(look.gender, look.age),
        image: scene.add.image(0, 0, look.walking.key).setOrigin(0).setDepth(WALKING_DEPTH),
        limbs: scene.add.graphics().setDepth(WALKING_DEPTH),
        state: { kind: 'aisle', target: undefined, motion: AT_REST },
      });
    },
    show: (width, height) => {
      const scale = roomScale(width, height);
      for (const { image, limbs, state, picture, look, gait } of passengers) {
        if (state.kind === 'seated') {
          const box = passengerBox(state.seat, width, height);
          image.setTexture(picture.key).setDepth(SEATED_DEPTH).setPosition(box.x, box.y).setDisplaySize(box.width, box.height);
          limbs?.setVisible(false);
          continue;
        }
        const x = width / 2 + scale * (state.motion.offset - PASSENGER_WALK_SIZE.width / 2);
        const y = height * FURNITURE_FLOOR_LINE / ROOM_HEIGHT - scale * (PASSENGER_WALK_SIZE.height + stepLift(state.motion, gait));
        image.setTexture(look.walking.key).setDepth(WALKING_DEPTH).setPosition(x, y).setDisplaySize(scale * PASSENGER_WALK_SIZE.width, scale * PASSENGER_WALK_SIZE.height);
        if (limbs === undefined) continue;
        const pose = personPose(state.motion, gait);
        limbs.clear().setVisible(true)
          .setPosition(x + scale * (200 * (1 - look.share) - 135) * 132 / 130, y + scale * (420 * (1 - look.share) - 16) * 420 / 414)
          .setScale(scale * look.share * 132 / 130, scale * look.share * 420 / 414);
        for (const side of ['left', 'right'] as const) {
          const hipX = side === 'left' ? 176 : 224;
          const knee = { x: hipX + 78 * Math.sin(radians(0.6 * pose.legs[side].upper)), y: 258 + 78 * Math.cos(radians(0.6 * pose.legs[side].upper)) };
          const foot = { x: knee.x + 78 * Math.sin(radians(0.6 * pose.legs[side].lower)), y: knee.y + 78 * Math.cos(radians(0.6 * pose.legs[side].lower)) };
          limbs.lineStyle(25, look.trousers).lineBetween(hipX, 258, knee.x, knee.y).lineBetween(knee.x, knee.y, foot.x, foot.y);
          limbs.fillStyle(look.shoes).fillEllipse(foot.x, foot.y + 3, 38, 16);
          const shoulderX = side === 'left' ? 157 : 243;
          const elbow = { x: shoulderX + 43 * Math.sin(radians(pose.arms[side].upper)), y: 156 + 43 * Math.cos(radians(pose.arms[side].upper)) };
          const hand = { x: elbow.x + 39 * Math.sin(radians(pose.arms[side].lower)), y: elbow.y + 39 * Math.cos(radians(pose.arms[side].lower)) };
          limbs.lineStyle(20, look.jacket).lineBetween(shoulderX, 156, elbow.x, elbow.y).lineBetween(elbow.x, elbow.y, hand.x, hand.y);
          limbs.fillStyle(look.skin).fillCircle(hand.x, hand.y, 10);
        }
      }
    },
  };
}
