import {
  CITY_WALLPAPER,
  CLUB_DOOR,
  EMBLEM,
  HOUSE_DOOR,
  MCDONALDS,
  METRO_ENTRANCE,
  METRO_FLOOR,
  METRO_STAIRS,
  METRO_WALLPAPER,
  PASSAGE_ARCH,
  STREET_CORNER,
  STREET_FLOOR,
  STREET_WALLPAPER,
  TRAIN,
  TRAIN_BENCHES,
  TRAIN_DOORS,
  TRAIN_DOORS_OPEN,
  TRAIN_FLOOR,
  TRAIN_WALLPAPER,
} from '../assets';
import { timeText } from '../game-clock';
import { nextTrainTime, type Station, type TrainMoment, type TrainName, trainRide } from '../metro';
import type { Texts } from '../texts';
import { clockPlace, clockStripHeight } from './clock-place';
import { type Box, DOOR_BOX, doorBox, FLOOR_BOX, FURNITURE_FLOOR_LINE, leftDoorBox, ROOM_HEIGHT, roomScale, type Size, WALLPAPER_BOX, wallAndFloorTiles } from './room-geometry';

// the streets, the platforms, the passage between the two lines and the trains
export const METRO_ROOMS = [
  'street',
  'varketili',
  'firstTrain',
  'stationSquare',
  'passage',
  'stationSquare2',
  'secondTrain',
  'technicalUniversity',
  'universityStreet',
  'clubStreet',
] as const;

export type MetroRoomName = (typeof METRO_ROOMS)[number];

export type MetroPart = 'wallpaper' | 'floor' | 'train' | 'trainDoor' | 'benches' | 'restaurant' | 'leftDoor' | 'door' | 'emblem';

type Picture = { readonly key: string; readonly url: string };

type PlacedPicture = { readonly part: MetroPart; readonly asset: Picture };

// the top middle of the words, in window pixels
export type MetroSignPlace = { readonly x: number; readonly y: number; readonly fontSize: number; readonly maxWidth: number };

// in the 800x600 room
export const METRO_SIZES: Readonly<Record<MetroPart, Size>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  train: { width: 800, height: 310 },
  trainDoor: { width: 170, height: 280 },
  // with the free place between them, in front of the doors
  benches: { width: 680, height: 250 },
  restaurant: { width: 400, height: 280 },
  leftDoor: DOOR_BOX,
  door: DOOR_BOX,
  // as in the player's room and in the club, which show the same picture
  emblem: { width: 266, height: 266 },
};

// in the picture of the wall of a train, behind its windows; the speed is per millisecond
export const TUNNEL_LIGHT = { pitch: 320, y: 168, width: 90, height: 12, speed: 0.8 };

const RESTAURANT_DOORS: Box = { x: 156, y: 178, width: 88, height: 102 };

// over the glass of the club door, clear of the settings button
const EMBLEM_SIZE = 90;
const EMBLEM_UNDER_DOOR_TOP = 30;

const SIGN_FONT_SIZE = 22;
// between the clock and the sign
const SIGN_GAP = 4;

const PLATFORM_STATIONS: Readonly<Partial<Record<MetroRoomName, Station>>> = {
  varketili: 'varketili',
  stationSquare: 'stationSquare',
  stationSquare2: 'stationSquare',
  technicalUniversity: 'technicalUniversity',
};

export function isMetroRoom(room: string): room is MetroRoomName {
  return METRO_ROOMS.some((name) => name === room);
}

export function isTrain(room: string | undefined): room is TrainName {
  return room === 'firstTrain' || room === 'secondTrain';
}

// back to front: a train passes behind the stairs and the arch
export function metroPictures(room: MetroRoomName): readonly PlacedPicture[] {
  const platform: readonly PlacedPicture[] = [
    { part: 'wallpaper', asset: METRO_WALLPAPER },
    { part: 'floor', asset: METRO_FLOOR },
  ];
  const train: readonly PlacedPicture[] = [
    { part: 'train', asset: TRAIN },
    { part: 'trainDoor', asset: TRAIN_DOORS_OPEN },
  ];
  const city: readonly PlacedPicture[] = [
    { part: 'wallpaper', asset: CITY_WALLPAPER },
    { part: 'floor', asset: STREET_FLOOR },
    { part: 'door', asset: STREET_CORNER },
  ];
  switch (room) {
    case 'street':
      return [
        { part: 'wallpaper', asset: STREET_WALLPAPER },
        { part: 'floor', asset: STREET_FLOOR },
        { part: 'leftDoor', asset: HOUSE_DOOR },
        { part: 'door', asset: METRO_ENTRANCE },
      ];
    case 'varketili':
      return [...platform, ...train, { part: 'leftDoor', asset: METRO_STAIRS }];
    case 'stationSquare':
      return [...platform, { part: 'door', asset: PASSAGE_ARCH }];
    case 'passage':
      return [...platform, { part: 'leftDoor', asset: PASSAGE_ARCH }, { part: 'door', asset: PASSAGE_ARCH }];
    case 'stationSquare2':
      return [...platform, ...train, { part: 'leftDoor', asset: PASSAGE_ARCH }];
    case 'technicalUniversity':
      return [...platform, { part: 'door', asset: METRO_STAIRS }];
    case 'universityStreet':
      return [...city, { part: 'leftDoor', asset: METRO_ENTRANCE }];
    case 'clubStreet':
      return [...city, { part: 'restaurant', asset: MCDONALDS }, { part: 'leftDoor', asset: CLUB_DOOR }, { part: 'emblem', asset: EMBLEM }];
    case 'firstTrain':
    case 'secondTrain':
      return [
        { part: 'wallpaper', asset: TRAIN_WALLPAPER },
        { part: 'floor', asset: TRAIN_FLOOR },
        { part: 'trainDoor', asset: TRAIN_DOORS },
        { part: 'benches', asset: TRAIN_BENCHES },
      ];
  }
}

// in the middle of the window, on the line where the floor starts
function inMiddle(size: Size, width: number, height: number): Box {
  const scale = roomScale(width, height);
  return {
    x: (width - scale * size.width) / 2,
    y: (height * FLOOR_BOX.y) / ROOM_HEIGHT - scale * size.height,
    width: scale * size.width,
    height: scale * size.height,
  };
}

// the doors of a train at a platform and in the train
export function trainDoorBox(width: number, height: number): Box {
  return inMiddle(METRO_SIZES.trainDoor, width, height);
}

// the doors of the McDonald's, in the picture of the house
export function restaurantDoorBox(width: number, height: number): Box {
  const scale = roomScale(width, height);
  const house = inMiddle(METRO_SIZES.restaurant, width, height);
  return {
    x: house.x + scale * RESTAURANT_DOORS.x,
    y: house.y + scale * RESTAURANT_DOORS.y,
    width: scale * RESTAURANT_DOORS.width,
    height: scale * RESTAURANT_DOORS.height,
  };
}

// on the house of the club, in the middle over its door
function emblemBox(width: number, height: number): Box {
  const scale = roomScale(width, height);
  const door = leftDoorBox(width, height);
  const size = scale * EMBLEM_SIZE;
  return { x: door.x + (door.width - size) / 2, y: door.y + scale * EMBLEM_UNDER_DOOR_TOP, width: size, height: size };
}

export function metroLayout(width: number, height: number, train = false): Readonly<Record<MetroPart, Box>> {
  const benches = inMiddle(METRO_SIZES.benches, width, height);
  return {
    ...wallAndFloorTiles(width, height, train ? roomScale(width, height) : height / ROOM_HEIGHT),
    train: inMiddle(METRO_SIZES.train, width, height),
    trainDoor: trainDoorBox(width, height),
    benches: { ...benches, y: (height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT - benches.height },
    restaurant: inMiddle(METRO_SIZES.restaurant, width, height),
    leftDoor: leftDoorBox(width, height),
    door: doorBox(width, height),
    emblem: emblemBox(width, height),
  };
}

// how far right of its stop the train is, in window pixels: it comes from the left, slower and slower, and leaves to the right
export function trainShift({ state, share }: TrainMoment, width: number, height: number): number {
  const way = (width + roomScale(width, height) * METRO_SIZES.train.width) / 2;
  switch (state) {
    case 'arriving':
      return -way * (1 - share) ** 2;
    case 'leaving':
      return way * share ** 2;
    case 'standing':
    case 'away':
      return 0;
  }
}

export type MetroMoment = {
  // of the game clock since the departure of a train
  readonly rideMs: number;
  // of the game clock since midnight; undefined without a clock
  readonly dayMs: number | undefined;
};

// undefined where no sign hangs
export function metroSign(room: MetroRoomName, { rideMs, dayMs }: MetroMoment, { stations, train }: Texts): string | undefined {
  if (isTrain(room)) {
    const { station, next } = trainRide(rideMs, room);
    return stations[next ?? station];
  }
  const station = PLATFORM_STATIONS[room];
  if (station === undefined) {
    return undefined;
  }
  const isDeparture = metroPictures(room).some(({ part }) => part === 'train');
  return isDeparture && dayMs !== undefined ? `${stations[station]} · ${train} ${timeText(nextTrainTime(dayMs))}` : stations[station];
}

// under the clock and beside the settings button
export function metroSignPlace(width: number, height: number): MetroSignPlace {
  const { x, maxWidth, fontSize } = clockPlace(width, height);
  const scale = roomScale(width, height);
  return { x, y: clockStripHeight(width, height) + SIGN_GAP * scale, fontSize: Math.min(SIGN_FONT_SIZE * scale, fontSize), maxWidth };
}
