import type * as Phaser from 'phaser';

import { characterLook } from '../character-look';
import { canHighFive, type Meeting } from '../meet/meeting';
import type { OtherPlayer } from '../meet/wire';
import type { PlaceState } from '../meet/gameplay';
import { AT_REST, moveOn, PERSON_FRAME, type PersonMotion, startJump } from '../person-motion';
import { addPeerSample, peerPlace, type PeerTrack } from '../peer-motion';
import { pushUpDepth } from '../push-ups';
import { BUTTON_RADIUS, type ButtonPlace, handRadius } from './button-place';
import { pushUpButtonPlace } from './club';
import { isTrain, metroLayout } from './metro-rooms';
import { HAND_REACH, personBox, personMiddle, type StandingPerson, walkLimits, worldViewOf } from './person-place';
import { pushUpPlace, pushUpPose } from './person-push-up';
import { ROOM_HEIGHT, ROOM_WIDTH, roomScale } from './room-geometry';
import { type CombatFigure, type CombatFighter, combatFigures, type Facing } from './combat-movement';
import type { HandButton, PersonLook, RoomPerson } from './training';

export type OthersStage = {
  // false until the pictures of the person are there
  readonly loadPerson: (look: PersonLook) => boolean;
  readonly addPerson: (look: PersonLook) => RoomPerson;
  readonly addHand: () => HandButton;
  // moves a hand off the attack and defense buttons
  readonly clearHand?: (place: ButtonPlace) => ButtonPlace;
  readonly addStar: () => Phaser.GameObjects.Image;
  // of this player's character
  readonly jump: () => boolean;
  readonly requestFive?: (id: number) => void;
};

export type OthersMoment = {
  readonly me: StandingPerson;
  // this player's character lies, sits or does push-ups
  readonly isBusy: boolean;
  // the other buttons of the screen
  readonly buttons: readonly ButtonPlace[];
  readonly world?: PlaceState;
  // in window pixels, while this player's character is in a BJJ exchange
  readonly fighter?: CombatFighter;
  // the frame time on the performance.now() clock
  readonly nowMs?: number;
};

export type Others = {
  // moves all the others and shows them; no time puts each one at its place at once
  readonly move: (deltaMs: number, moment: OthersMoment) => void;
  readonly hand: () => (ButtonPlace & { readonly use: () => void }) | undefined;
  // in window pixels, the others in a BJJ exchange at the last move
  readonly fighters: () => readonly CombatFighter[];
};

type Other = {
  readonly player: OtherPlayer;
  readonly person: RoomPerson;
  readonly heightShare: number;
  readonly motion: PersonMotion;
  readonly track: PeerTrack;
};

type HighFive = {
  readonly ms: number;
  readonly x: number;
  readonly y: number;
  readonly world: boolean;
  readonly heightShare: number;
  readonly stars: readonly Phaser.GameObjects.Image[];
};

// between the furniture and this player's character, also one that sits
const OTHERS_DEPTH = -1.5;
// a farther way than this share of the room is no walk
const JUMP_SHARE = 0.5;
// the chest, and the head and the belt for when another button is in front of the chest, in the frame of a person
const HAND_LINES: readonly number[] = [195, 80, 265];
const HIGH_FIVE_MS = 1200;
const STAR_SIZE = 40;
const STAR_RISE = 110;
// from the line of the shoulders, between the two
const STARS: readonly (readonly [number, number])[] = [
  [-38, 0],
  [0, 24],
  [38, 0],
];
const STARS_LINE = 154;

// a new look is another person
function personKey({ id, gender, age, kimono, belt, outfit }: OtherPlayer): string {
  return [id, gender, age, kimono, belt, outfit].join(' ');
}

function offsetOf({ x }: OtherPlayer, heightShare: number, person: StandingPerson, placeState?: PlaceState): number {
  const { width, height } = person;
  const world = worldViewOf(person);
  if (world !== undefined) return x * (placeState?.width ?? world.width);
  if (placeState !== undefined) {
    const scale = roomScale(width, height);
    if (scale === 0) return 0;
    const left = (width - placeState.width * scale) / 2;
    const base = personMiddle({ width, height, heightShare, offset: 0 });
    return (left + x * placeState.width * scale - base) / scale;
  }
  const { min, max } = walkLimits(width, height, heightShare);
  return min + x * (max - min);
}

function spanOf(size: StandingPerson, heightShare: number, placeState?: PlaceState): number {
  const world = worldViewOf(size);
  if (world !== undefined) return placeState?.width ?? world.width;
  if (placeState !== undefined) return placeState.width;
  const { min, max } = walkLimits(size.width, size.height, heightShare);
  return max - min;
}

// a way over half the place is no walk: the track starts again there
function tracked(other: Pick<Other, 'track' | 'motion' | 'heightShare'>, player: OtherPlayer, atMs: number, size: StandingPerson, placeState?: PlaceState): PeerTrack {
  const far = Math.abs(offsetOf(player, other.heightShare, size, placeState) - other.motion.offset) > JUMP_SHARE * spanOf(size, other.heightShare, placeState);
  return addPeerSample(far ? undefined : other.track, { x: player.x, atMs });
}

function moved(other: Other, deltaMs: number, nowMs: number, size: StandingPerson, placeState?: PlaceState): Other {
  const { player, person, heightShare, motion, track } = other;
  if (player.pose === 'pushUp') {
    return { ...other, motion: { ...AT_REST, offset: offsetOf(player, heightShare, size, placeState) } };
  }
  const place = peerPlace(track, nowMs);
  const offset = offsetOf({ ...player, x: place.x }, heightShare, size, placeState);
  // a layout without time passing keeps the walk and its track; it only fits the place to the new size
  if (deltaMs === 0) return { ...other, motion: { ...motion, offset } };
  return { ...other, motion: { ...moveOn(motion, { direction: place.direction, deltaMs, gait: person.gait }), offset } };
}

function sideOf({ facing }: OtherPlayer): Facing {
  return facing === 'left' ? -1 : 1;
}

function fighterOf({ player, heightShare, motion }: Other, view: StandingPerson): CombatFighter | undefined {
  if (player.combat === undefined && player.combatHold === undefined) return undefined;
  const box = personBox(view.width, view.height, heightShare);
  return { ...(player.combat === undefined ? {} : { combat: player.combat }), ...(player.combatHold === undefined ? {} : { hold: player.combatHold }),
    middleX: personMiddle({ ...view, heightShare, offset: motion.offset }), floorY: box.y + box.height, size: box.width, facing: sideOf(player) };
}

function show({ player, person, heightShare, motion }: Other, view: StandingPerson, placeState: PlaceState | undefined, figure: CombatFigure | undefined): void {
  const { width, height } = view;
  const world = worldViewOf(view);
  const box = personBox(width, height, heightShare);
  const scale = roomScale(width, height);
  const depth = player.pose === 'pushUp' ? pushUpDepth({ movedMs: player.pushUpMs ?? 0 }) : undefined;
  const standing = { x: personMiddle({ ...view, heightShare, offset: motion.offset }) - box.width / 2, y: box.y, angle: 0 };
  const button = pushUpButtonPlace(width, height);
  let place =
    depth === undefined
      ? standing
      : pushUpPlace({ depth, size: box.width, middleX: world === undefined ? standing.x + box.width / 2 : motion.offset * scale, floorY: box.y + box.height,
        rightEnd: world === undefined ? button.x - button.radius : world.width * scale });
  if (depth !== undefined && world !== undefined) {
    place = { ...place, x: place.x - world.offset };
  }
  const anchor = player.seat === undefined ? undefined : placeState?.seats.find(({ seat }) => seat === player.seat)?.anchor;
  if (player.pose === 'sit' && anchor !== undefined && placeState !== undefined) {
    const left = world === undefined ? (width - placeState.width * scale) / 2 : -world.offset;
    place = { x: left + anchor.worldX * scale - box.width / 2,
      y: (isTrain(placeState.room)
        ? metroLayout(width, height).benches.y + (anchor.floorY - metroLayout(ROOM_WIDTH, ROOM_HEIGHT).benches.y) * scale
        : height * placeState.floorY / ROOM_HEIGHT + (anchor.floorY - placeState.floorY) * scale) - box.width * 262 / 400, angle: 0 };
  }
  person.show(
    {
      ...place,
      size: box.width,
      rest: player.pose === 'sit' ? player.seat ?? 'chair1' : undefined,
      floorPose: depth === undefined ? undefined : pushUpPose(depth),
      carried: undefined,
      eating: undefined,
      kimonoOn: player.outfit === undefined || player.outfit === 'kimono',
      outfit: player.outfit,
      facing: sideOf(player),
    },
    motion,
    scale,
  );
  if (figure !== undefined) {
    person.show({ ...figure, rest: undefined, floorPose: figure.pose, carried: undefined, kimonoOn: true }, AT_REST, scale);
  }
}

// from its edge to the edge of the nearest button; below 0 they lie on each other
function clearance(place: ButtonPlace, buttons: readonly ButtonPlace[]): number {
  return Math.min(...buttons.map(({ x, y, radius }) => Math.hypot(x - place.x, y - place.y) - radius - place.radius));
}

export function addOthers(meeting: Meeting, stage: OthersStage): Others {
  let others: ReadonlyMap<string, Other> = new Map();
  let fighters: readonly CombatFighter[] = [];
  // the one with the hand
  let near: OtherPlayer | undefined;
  let highFive: HighFive | undefined;
  const hand = stage.addHand();

  // the own clock of the drawn motion, in ms
  let clockMs = 0;
  let lastPlayers: readonly OtherPlayer[] | undefined;
  let lastSampledMs: number | undefined;
  const watch = (size: StandingPerson, placeState: PlaceState | undefined, nowMs: number | undefined): void => {
    const here = new Map<string, Other>();
    const players = meeting.others();
    const sampledMs = meeting.othersSampledMs?.();
    const isNew = players !== lastPlayers || sampledMs !== lastSampledMs;
    lastPlayers = players;
    lastSampledMs = sampledMs;
    const atMs = sampledMs === undefined || nowMs === undefined ? clockMs : Math.min(clockMs, clockMs - (nowMs - sampledMs));
    for (const player of players) {
      const key = personKey(player);
      const known = others.get(key);
      if (known !== undefined) {
        const isJump = player.pose === 'jump' && known.player.pose !== 'jump';
        here.set(key, {
          ...known,
          player,
          motion: isJump ? startJump(known.motion) : known.motion,
          track: isNew ? tracked(known, player, atMs, size, placeState) : known.track,
        });
      } else if (stage.loadPerson(player)) {
        const person = stage.addPerson(player);
        person.setDepth(OTHERS_DEPTH);
        const { heightShare } = characterLook(player.gender, player);
        const motion = { ...AT_REST, offset: offsetOf(player, heightShare, size, placeState) };
        here.set(key, { player, person, heightShare, motion, track: addPeerSample(undefined, { x: player.x, atMs }) });
      } else {
        const waiting = [...others].find(([, other]) => other.player.id === player.id);
        if (waiting !== undefined) {
          const [previousKey, previous] = waiting;
          here.set(previousKey, { ...previous,
            player: { ...previous.player, x: player.x, pose: player.pose, seat: player.seat, busy: player.busy, combat: player.combat, combatHold: player.combatHold },
            track: isNew ? tracked(previous, player, atMs, size, placeState) : previous.track });
        }
      }
    }
    for (const [key, { person }] of others) {
      if (!here.has(key)) {
        person.destroy();
      }
    }
    others = here;
  };
  // both jump, and the stars rise between them
  const celebrate = (id: number, me: StandingPerson): boolean => {
    const found = [...others].find(([, { player }]) => player.id === id);
    const current = meeting.others().find((player) => player.id === id);
    if (highFive !== undefined || lastMoment?.isBusy || found === undefined || current === undefined || !canHighFive(current) || !stage.jump()) {
      return false;
    }
    const [key, other] = found;
    if (other.player.pose !== 'pushUp') {
      others = new Map(others).set(key, { ...other, motion: startJump(other.motion) });
    }
    const { heightShare, motion } = other;
    const box = personBox(me.width, me.height, Math.min(heightShare, me.heightShare));
    highFive = {
      ms: 0,
      x: worldViewOf(me) === undefined ? (personMiddle(me) + personMiddle({ ...me, heightShare, offset: motion.offset })) / 2 : (me.offset + motion.offset) / 2,
      y: box.y + (box.height * STARS_LINE) / PERSON_FRAME,
      world: worldViewOf(me) !== undefined,
      heightShare: Math.min(heightShare, me.heightShare),
      stars: STARS.map(() => stage.addStar()),
    };
    return true;
  };
  const placeStars = (deltaMs: number, view: StandingPerson): void => {
    const { width, height } = view;
    if (highFive === undefined) {
      return;
    }
    const { x, y, stars, world, heightShare } = highFive;
    const ms = highFive.ms + deltaMs;
    if (ms >= HIGH_FIVE_MS) {
      stars.forEach((star) => star.destroy());
      highFive = undefined;
      return;
    }
    highFive = { ...highFive, ms };
    const scale = roomScale(width, height);
    const box = personBox(width, height, heightShare);
    const centerX = world ? x * scale - (worldViewOf(view)?.offset ?? 0) : x;
    const centerY = world ? box.y + box.height * STARS_LINE / PERSON_FRAME : y;
    const share = ms / HIGH_FIVE_MS;
    STARS.forEach(([right, up], index) => {
      stars[index]
        ?.setPosition(centerX + scale * right, centerY - scale * (up + STAR_RISE * share))
        .setDisplaySize(scale * STAR_SIZE, scale * STAR_SIZE)
        .setAlpha(1 - share ** 2);
    });
  };
  const placeHand = ({ me, isBusy, buttons }: OthersMoment): void => {
    const { width, height } = me;
    const reach = roomScale(width, height) * HAND_REACH;
    const [nearest] = [...others.values()]
      .filter(({ player }) => !isBusy && canHighFive(player))
      .map(({ player, heightShare, motion }) => ({ player, heightShare, worldX: motion.offset, x: personMiddle({ ...me, heightShare, offset: motion.offset }) }))
      .map((other) => ({ ...other, far: worldViewOf(me) === undefined ? Math.abs(other.x - personMiddle(me)) : Math.abs(other.worldX - me.offset) * roomScale(width, height) }))
      .filter(({ far }) => far < reach)
      .filter(({ x }) => worldViewOf(me) === undefined || (x >= handRadius(width, height) && x <= width - handRadius(width, height)))
      .sort((a, b) => a.far - b.far);
    near = nearest?.player;
    hand.circle.setVisible(nearest !== undefined);
    hand.drawing.setVisible(nearest !== undefined);
    if (nearest === undefined) {
      return;
    }
    const box = personBox(width, height, nearest.heightShare);
    const radius = handRadius(width, height);
    const places = HAND_LINES.map((line) => ({ x: nearest.x, y: box.y + (box.height * line) / PERSON_FRAME, radius }))
      .filter(({ y }) => worldViewOf(me) === undefined || (y >= radius && y <= height - radius));
    if (places.length === 0) {
      near = undefined;
      hand.circle.setVisible(false);
      hand.drawing.setVisible(false);
      return;
    }
    const chosen = places.reduce((best, place) => (clearance(best, buttons) < Math.min(clearance(place, buttons), 0) ? place : best));
    const freest = stage.clearHand?.(chosen) ?? chosen;
    hand.circle.setPosition(freest.x, freest.y).setDisplaySize(2 * radius, 2 * radius);
    hand.drawing.setPosition(freest.x, freest.y).setScale(radius / BUTTON_RADIUS);
  };

  let lastMoment: OthersMoment | undefined;
  const giveFive = (): void => {
    if (near !== undefined && lastMoment !== undefined && !lastMoment.isBusy && stage.requestFive !== undefined) { stage.requestFive(near.id); return; }
    if (near !== undefined && lastMoment !== undefined && celebrate(near.id, lastMoment.me)) {
      meeting.giveFive(near.id);
    }
  };
  hand.circle.on('pointerdown', giveFive);

  return {
    hand: () => near === undefined || lastMoment === undefined || lastMoment.isBusy || !hand.circle.visible
      ? undefined
      : { x: hand.circle.x, y: hand.circle.y, radius: handRadius(lastMoment.me.width, lastMoment.me.height), use: giveFive },
    fighters: () => fighters,
    move: (deltaMs, moment) => {
      const { me, world } = moment;
      lastMoment = moment;
      clockMs += Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
      watch(me, world, moment.nowMs);
      others = new Map([...others].map(([key, other]) => [key, moved(other, deltaMs, clockMs, me, world)]));
      for (const id of meeting.takeFives()) {
        celebrate(id, me);
      }
      const fighting = [...others.values()].flatMap((other) => {
        const fighter = fighterOf(other, me);
        return fighter === undefined ? [] : [{ other, fighter }];
      });
      fighters = fighting.map(({ fighter }) => fighter);
      const own = moment.fighter === undefined ? [] : [moment.fighter];
      const figures = combatFigures([...own, ...fighters]);
      const shown = new Map(fighting.map(({ other }, index) => [other, figures[own.length + index]]));
      for (const other of others.values()) {
        show(other, me, moment.world, shown.get(other));
      }
      placeHand(moment);
      placeStars(deltaMs, me);
    },
  };
}
