import {
  CITY_SCENERY_BACKDROP,
  CLUB_DOOR,
  EMBLEM,
  HOUSE_DOOR,
  MCDONALDS,
  METRO_FLOOR,
  METRO_STAIRS,
  METRO_WALLPAPER,
  PASSAGE_ARCH,
  SIGHTS,
  SCHOOL_BUILDING,
  SHOP_BUILDING,
  STREET_CORNER,
  STREET_FLOOR,
  TRAIN,
  TRAIN_BENCHES,
  TRAIN_DOORS,
  TRAIN_DOORS_OPEN,
  TRAIN_FLOOR,
  TRAIN_WALLPAPER,
} from '../assets';
import { clockTime, MINUTE_MS, timeText } from '../game-clock';
import {
  CITY_STATIONS,
  type CityStation,
  FULL_TENS,
  isTrainOpen,
  nextTrainMs,
  type Station,
  type Timetable,
  type TrainMoment,
  trainMoment,
  type TrainName,
  trainRide,
  trainStations,
  TRAIN_STOP_MS,
  TRAIN_OPEN_MS,
  WAY_STATIONS,
  type WayStation,
} from '../metro';
import type { Texts } from '../texts';
import { tbilisiPicture } from '../tbilisi-art';
import skyUrl from '../assets/images/tbilisi-sky.svg';
import { streetContext } from './street-world';
import { clockPlace, clockStripHeight } from './clock-place';
import { type Box, DOOR_BOX, doorBox, FLOOR_BOX, leftDoorBox, ROOM_HEIGHT, roomScale, type Size, WALLPAPER_BOX, wallAndFloorTiles } from './room-geometry';
import { schoolBuildingBox, SCHOOL_SIZE } from './school';
import { shopBuildingBox, SHOP_SIZE } from './shop';

// the platform of a station on the way, the two streets over a station, and the trains back
export type StopRoomName = WayStation | `${CityStation}Street` | `${CityStation}Sight` | 'firstTrainBack' | 'secondTrainBack';

export const STOP_ROOMS: readonly StopRoomName[] = [
  ...WAY_STATIONS,
  ...CITY_STATIONS.flatMap((station) => [`${station}Street`, `${station}Sight`] as const),
  'firstTrainBack',
  'secondTrainBack',
];

// the first street over a station, and the second one with its sight
const STREETS: ReadonlyMap<string, CityStation> = new Map(CITY_STATIONS.map((station) => [`${station}Street`, station]));
const SIGHT_STREETS: ReadonlyMap<string, CityStation> = new Map(CITY_STATIONS.map((station) => [`${station}Sight`, station]));

const TRIP_ROOMS = [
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

export type MetroRoomName = (typeof TRIP_ROOMS)[number] | StopRoomName;

// the streets, the platforms, the passage between the two lines and the trains
export const METRO_ROOMS: readonly MetroRoomName[] = [...TRIP_ROOMS, ...STOP_ROOMS];

export type MetroPart = 'wallpaper' | 'frontage' | 'architecture' | 'floor' | 'train' | 'trainDoor' | 'benches' | 'restaurant' | 'school' | 'shop' | 'shopping' | 'sight' | 'leftDoor' | 'door' | 'emblem';

type Picture = { readonly key: string; readonly url: string };

type PlatformTrain = { readonly train: TrainName; readonly timetable: Timetable };

// a train that is at a platform, or on the way in or out
export type SharedTrain = { readonly train: TrainName; readonly originMs: number; readonly rebaseMs?: number };

export type TrainInSight = TrainMoment & { readonly train: TrainName; readonly sharedTrain?: SharedTrain };

type PlacedPicture = { readonly part: MetroPart; readonly asset: Picture };

// the top middle of the words, in window pixels
export type MetroSignPlace = { readonly x: number; readonly y: number; readonly fontSize: number; readonly maxWidth: number };

// in the 800x600 room
export const METRO_SIZES: Readonly<Record<MetroPart, Size>> = {
  frontage: { width: 3200, height: 330 },
  architecture: { width: 800, height: 330 },
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  train: { width: 800, height: 310 },
  trainDoor: { width: 170, height: 280 },
  // with the free place between them, in front of the doors
  benches: { width: 680, height: 250 },
  restaurant: { width: 400, height: 280 },
  school: SCHOOL_SIZE,
  shop: SHOP_SIZE,
  shopping: { width: 104, height: 66 },
  sight: { width: 800, height: 420 },
  leftDoor: DOOR_BOX,
  door: DOOR_BOX,
  // as in the player's room and in the club, which show the same picture
  emblem: { width: 266, height: 266 },
};

// in the picture of the wall of a train, behind its windows; the speed is per millisecond
export const TUNNEL_LIGHT = { pitch: 320, y: 168, width: 90, height: 12, speed: 0.8 };

const RESTAURANT_DOORS: Box = { x: 156, y: 178, width: 88, height: 102 };
const SHOPPING_DOORS: Box = { x: 368, y: 312, width: 104, height: 66 };

// over the glass of the club door, clear of the settings button
const EMBLEM_SIZE = 90;
const EMBLEM_UNDER_DOOR_TOP = 30;

const SIGN_FONT_SIZE = 22;
const TRAIN_BENCH_FLOOR_LINE = 520;
const PLATFORM_TRAIN_SCALE = 0.75;
// between the clock and the sign
const SIGN_GAP = 4;

const PLATFORM_STATIONS: Readonly<Partial<Record<MetroRoomName, Station>>> = {
  varketili: 'varketili',
  samgori: 'samgori',
  isani: 'isani',
  aragveli300: 'aragveli300',
  avlabari: 'avlabari',
  libertySquare: 'libertySquare',
  rustaveli: 'rustaveli',
  marjanishvili: 'marjanishvili',
  stationSquare: 'stationSquare',
  stationSquare2: 'stationSquare',
  tsereteli: 'tsereteli',
  technicalUniversity: 'technicalUniversity',
};

// where trains go both ways, one is gone before the other one comes
const WAY_TRAINS_ON: Timetable = { stopsAtMs: 0, standsMs: 3 * MINUTE_MS };
const WAY_TRAINS_BACK: Timetable = { stopsAtMs: 5 * MINUTE_MS, standsMs: 3 * MINUTE_MS };
const TRAINS_BACK: Timetable = { ...FULL_TENS, stopsAtMs: 5 * MINUTE_MS };

export function isMetroRoom(room: string): room is MetroRoomName {
  return METRO_ROOMS.some((name) => name === room);
}

export function isStopRoom(room: string): room is StopRoomName {
  return STOP_ROOMS.some((name) => name === room);
}

export function isWayStation(room: string): room is WayStation {
  return WAY_STATIONS.some((station) => station === room);
}

// undefined for any other room
export function streetStation(room: string): CityStation | undefined {
  return STREETS.get(room);
}

// undefined for any other room
export function sightStation(room: string): CityStation | undefined {
  return SIGHT_STREETS.get(room);
}

export function isTrain(room: string | undefined): room is TrainName {
  return room === 'firstTrain' || room === 'secondTrain' || room === 'firstTrainBack' || room === 'secondTrainBack';
}

export function isTrainBack(train: TrainName): boolean {
  return train === 'firstTrainBack' || train === 'secondTrainBack';
}

// the trains that the character can board there
export function platformTrains(room: MetroRoomName): readonly PlatformTrain[] {
  if (isWayStation(room)) {
    const [on, back] = trainStations('secondTrain').includes(room) ? (['secondTrain', 'secondTrainBack'] as const) : (['firstTrain', 'firstTrainBack'] as const);
    return [
      { train: on, timetable: WAY_TRAINS_ON },
      { train: back, timetable: WAY_TRAINS_BACK },
    ];
  }
  switch (room) {
    case 'varketili':
      return [{ train: 'firstTrain', timetable: FULL_TENS }];
    case 'stationSquare2':
      return [{ train: 'secondTrain', timetable: FULL_TENS }];
    case 'stationSquare':
      return [{ train: 'firstTrainBack', timetable: TRAINS_BACK }];
    case 'technicalUniversity':
      return [{ train: 'secondTrainBack', timetable: TRAINS_BACK }];
    default:
      return [];
  }
}

// in milliseconds of the game clock since midnight
export function trainInSight(room: MetroRoomName, dayMs: number, arrival?: MetroArrival): TrainInSight | undefined {
  if (arrival !== undefined && platformTrains(room).some(({ train }) => train === arrival.train)
    && trainRide(arrival.rideMs, arrival.train, arrival.boardedAt).station === PLATFORM_STATIONS[room]
    && isArrivalOpen(arrival)) {
    return { train: arrival.train, state: 'standing', share: 0 };
  }
  return platformTrains(room)
    .map(({ train, timetable }) => ({ train, ...trainMoment(timetable, dayMs) }))
    .find(({ state }) => state !== 'away');
}

export function sharedTrainInSight(room: MetroRoomName, totalMs: number, arrival?: MetroArrival): TrainInSight | undefined {
  if (arrival !== undefined && platformTrains(room).some(({ train }) => train === arrival.train) &&
    trainRide(arrival.rideMs, arrival.train, arrival.boardedAt).station === PLATFORM_STATIONS[room] &&
    isArrivalOpen(arrival)) {
    return { train: arrival.train, state: 'standing', share: 0,
      ...(arrival.sharedTrain === undefined ? {} : { sharedTrain: arrival.sharedTrain }) };
  }
  const visible: TrainInSight[] = [];
  for (const { train, timetable } of platformTrains(room)) {
    const index = trainStations(train).findIndex((station) => station === PLATFORM_STATIONS[room]);
    if (index < 0) continue;
    const moment = trainMoment({ ...timetable, standsMs: TRAIN_OPEN_MS, stopsAtMs: timetable.stopsAtMs + index * TRAIN_STOP_MS }, totalMs);
    if (moment.state === 'away') continue;
    const originMs = Math.floor((totalMs - timetable.stopsAtMs - index * TRAIN_STOP_MS) / (10 * MINUTE_MS)) * 10 * MINUTE_MS + timetable.stopsAtMs;
    if (originMs < 0) continue;
    visible.push({ train, ...moment, sharedTrain: { train, originMs } });
  }
  return visible.find(({ state }) => state === 'standing') ?? visible[0];
}

// back to front: a train passes behind the stairs and the arch
export function metroPictures(room: MetroRoomName, homeStop: Station): readonly PlacedPicture[] {
  const platform: readonly PlacedPicture[] = [
    { part: 'wallpaper', asset: METRO_WALLPAPER },
    { part: 'floor', asset: METRO_FLOOR },
    { part: 'architecture', asset: tbilisiPicture('platform', room === 'stationSquare2' ? room : PLATFORM_STATIONS[room] ?? 'stationSquare') },
  ];
  const train: readonly PlacedPicture[] = [
    { part: 'train', asset: TRAIN },
    { part: 'trainDoor', asset: TRAIN_DOORS_OPEN },
  ];
  const city: readonly PlacedPicture[] = [
    { part: 'wallpaper', asset: { key: 'tbilisi-sky', url: skyUrl } },
    { part: 'frontage', asset: tbilisiPicture('frontage', room === 'clubStreet' ? 'clubStreet' : streetContext(room, homeStop) ?? 'technicalUniversity') },
    { part: 'floor', asset: STREET_FLOOR },
    { part: 'door', asset: STREET_CORNER },
  ];
  const sight = sightStation(room);
  if (sight !== undefined) {
    return [
      { part: 'wallpaper', asset: CITY_SCENERY_BACKDROP },
      { part: 'frontage', asset: tbilisiPicture('frontage', `${sight}-sight`) },
      { part: 'floor', asset: STREET_FLOOR },
      { part: 'sight', asset: SIGHTS[sight] },
      { part: 'leftDoor', asset: STREET_CORNER },
    ];
  }
  if (isWayStation(room) || room === 'varketili') {
    return [...platform, ...train, { part: 'leftDoor', asset: METRO_STAIRS }];
  }
  if (isTrain(room)) {
    return [
      { part: 'wallpaper', asset: TRAIN_WALLPAPER },
      { part: 'floor', asset: TRAIN_FLOOR },
      { part: 'trainDoor', asset: TRAIN_DOORS },
      { part: 'benches', asset: TRAIN_BENCHES },
    ];
  }
  switch (room) {
    case 'street':
      return [
        { part: 'wallpaper', asset: { key: 'tbilisi-sky', url: skyUrl } },
        { part: 'frontage', asset: tbilisiPicture('frontage', homeStop) },
        { part: 'floor', asset: STREET_FLOOR },
        { part: 'leftDoor', asset: HOUSE_DOOR },
        { part: 'door', asset: tbilisiPicture('entrance', homeStop) },
        ...(homeStop === 'avlabari' ? [{ part: 'school', asset: SCHOOL_BUILDING } as const] : []),
        ...(homeStop === 'varketili' ? [{ part: 'shop', asset: SHOP_BUILDING } as const] : []),
      ];
    case 'stationSquare':
      return [...platform, ...train, { part: 'leftDoor', asset: METRO_STAIRS }, { part: 'door', asset: PASSAGE_ARCH }];
    case 'passage':
      return [...platform, { part: 'leftDoor', asset: PASSAGE_ARCH }, { part: 'door', asset: PASSAGE_ARCH }];
    case 'stationSquare2':
      return [...platform, ...train, { part: 'leftDoor', asset: PASSAGE_ARCH }];
    case 'technicalUniversity':
      return [
        ...platform,
        ...train,
        ...(homeStop === room ? [{ part: 'leftDoor', asset: METRO_STAIRS } as const] : []),
        { part: 'door', asset: METRO_STAIRS },
      ];
    case 'clubStreet':
      return [...city, { part: 'restaurant', asset: MCDONALDS }, { part: 'leftDoor', asset: CLUB_DOOR }, { part: 'emblem', asset: EMBLEM }];
    // the first streets over the stations
    default:
      return [...city, { part: 'leftDoor', asset: tbilisiPicture('entrance', streetContext(room, homeStop) ?? 'technicalUniversity') }, ...(room === 'avlabariStreet' ? [{ part: 'school', asset: SCHOOL_BUILDING } as const] : []), ...(room === 'varketiliStreet' ? [{ part: 'shop', asset: SHOP_BUILDING } as const] : [])];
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

// the central entrance doors of the Isani shopping centre sight
export function shoppingDoorBox(width: number, height: number): Box {
  const scale = roomScale(width, height);
  const sight = inMiddle(METRO_SIZES.sight, width, height);
  return {
    x: sight.x + scale * SHOPPING_DOORS.x,
    y: sight.y + scale * SHOPPING_DOORS.y,
    width: scale * SHOPPING_DOORS.width,
    height: scale * SHOPPING_DOORS.height,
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
  const scale = roomScale(width, height);
  const floorLine = height * FLOOR_BOX.y / ROOM_HEIGHT;
  const architectureScale = Math.min(scale, Math.max(0, (floorLine - Math.max(clockStripHeight(width, height), height * 0.15)) / METRO_SIZES.architecture.height));
  return {
    ...wallAndFloorTiles(width, height, train ? roomScale(width, height) : height / ROOM_HEIGHT),
    frontage: inMiddle(METRO_SIZES.frontage, width, height),
    architecture: { x: (width - architectureScale * METRO_SIZES.architecture.width) / 2, y: floorLine - architectureScale * METRO_SIZES.architecture.height, width: architectureScale * METRO_SIZES.architecture.width, height: architectureScale * METRO_SIZES.architecture.height },
    train: inMiddle({ width: METRO_SIZES.train.width * PLATFORM_TRAIN_SCALE, height: METRO_SIZES.train.height * PLATFORM_TRAIN_SCALE }, width, height),
    trainDoor: train ? trainDoorBox(width, height) : inMiddle({ width: METRO_SIZES.trainDoor.width * PLATFORM_TRAIN_SCALE, height: METRO_SIZES.trainDoor.height * PLATFORM_TRAIN_SCALE }, width, height),
    benches: { ...benches, y: (height * TRAIN_BENCH_FLOOR_LINE) / ROOM_HEIGHT - benches.height },
    restaurant: inMiddle(METRO_SIZES.restaurant, width, height),
    school: schoolBuildingBox(width, height),
    shop: shopBuildingBox(width, height),
    shopping: shoppingDoorBox(width, height),
    sight: inMiddle(METRO_SIZES.sight, width, height),
    leftDoor: leftDoorBox(width, height),
    door: doorBox(width, height),
    emblem: emblemBox(width, height),
  };
}

// how far right of its stop the train is, in window pixels: it comes from the left, slower and slower, and leaves to the right; a train back the other way
export function trainShift({ train, state, share }: TrainInSight, width: number, height: number): number {
  const way = ((isTrainBack(train) ? -1 : 1) * (width + roomScale(width, height) * METRO_SIZES.train.width * PLATFORM_TRAIN_SCALE)) / 2;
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

export type MetroArrival = {
  readonly train: TrainName;
  readonly rideMs: number;
  readonly boardedAt: Station | undefined;
  readonly sharedTrain?: SharedTrain;
  readonly originStop?: boolean;
};

export function isArrivalOpen(arrival: MetroArrival): boolean {
  return (arrival.originStop === true && arrival.rideMs >= 0 && arrival.rideMs < TRAIN_OPEN_MS) ||
    isTrainOpen(arrival.rideMs, arrival.train, arrival.boardedAt);
}

export type MetroMoment = {
  // of the game clock since the departure of a train
  readonly rideMs: number;
  // in a train: the first station of the train, if not given
  readonly boardedAt?: Station | undefined;
  // of the game clock since midnight; undefined without a clock
  readonly dayMs: number | undefined;
  readonly arrival?: MetroArrival;
  readonly sharedTimeMs?: number;
  readonly sharedTrain?: SharedTrain;
  readonly originStop?: boolean;
};

// undefined where no sign hangs
export function metroSign(room: MetroRoomName, { rideMs, boardedAt, dayMs, arrival, sharedTimeMs, originStop }: MetroMoment, { stations, train: trainWord }: Texts): string | undefined {
  if (isTrain(room)) {
    const { station, next } = trainRide(rideMs, room, boardedAt);
    return stations[isArrivalOpen({ train: room, rideMs, boardedAt, originStop }) ? station : (next ?? station)];
  }
  const station = PLATFORM_STATIONS[room];
  if (station === undefined) {
    return undefined;
  }
  const trains = platformTrains(room);
  const [next] =
    arrival !== undefined && dayMs !== undefined && trains.some(({ train }) => train === arrival.train)
      && trainRide(arrival.rideMs, arrival.train, arrival.boardedAt).station === station
      && isArrivalOpen(arrival)
      ? [{ train: arrival.train, stopMs: (dayMs - arrival.rideMs % TRAIN_STOP_MS + 24 * 60 * MINUTE_MS) % (24 * 60 * MINUTE_MS) }]
      : dayMs === undefined
        ? []
         : trains.map(({ train, timetable }) => ({ train, stopMs: nextTrainMs(sharedTimeMs === undefined ? timetable : {
           ...timetable, standsMs: TRAIN_OPEN_MS, stopsAtMs: (timetable.stopsAtMs + trainStations(train).indexOf(station) * TRAIN_STOP_MS) % (10 * MINUTE_MS),
         }, dayMs) })).sort((a, b) => a.stopMs - b.stopMs);
  if (next === undefined) {
    return stations[station];
  }
  const lastStation = trainStations(next.train).at(-1);
  const words = trains.length > 1 && lastStation !== undefined ? stations[lastStation] : trainWord;
  return `${stations[station]} · ${words} ${timeText(clockTime(next.stopMs))}`;
}

// under the clock and beside the settings button
export function metroSignPlace(width: number, height: number): MetroSignPlace {
  const { x, maxWidth, fontSize } = clockPlace(width, height);
  const scale = roomScale(width, height);
  return { x, y: clockStripHeight(width, height) + SIGN_GAP * scale, fontSize: Math.min(SIGN_FONT_SIZE * scale, fontSize), maxWidth };
}
