import * as Phaser from 'phaser';
import { clothingEligibility, outfitOf, type Outfit } from '../clothing';
import { UNIFORM_FRONT, UNIFORM_SITTING, UNIFORM_MOVING_FRONT, UNIFORM_MOVING_SIDE } from '../assets';

import {
  BATH_FRONT,
  BED,
  BED_BLANKET,
  BED_BOY,
  BED_BOY_BLANKET,
  BED_GIRL,
  BED_GIRL_BLANKET,
  BEDSIDE_TABLE,
  BEDSIDE_TABLE_OPEN,
  BJJ_COACH,
  BJJ_MOVE_PICTURES,
  BJJ_SPEECH,
  BOY,
  BOY_GI,
  BOY_GI_MOVING_FRONT,
  BOY_GI_MOVING_SIDE,
  BOY_GI_SITTING,
  BOY_HAIR,
  BOY_HOME_CLOTHES,
  BOY_HOME_CLOTHES_SITTING,
  BOY_MOVING_FRONT,
  BOY_MOVING_SIDE,
  BOY_SITTING,
  CLUB_DOOR,
  CLUB_DOOR_OPEN,
  DOOR,
  DOOR_OPEN,
  EMBLEM,
  GIRL,
  GIRL_GI,
  GIRL_GI_MOVING_FRONT,
  GIRL_GI_MOVING_SIDE,
  GIRL_GI_SITTING,
  GIRL_HAIR,
  GIRL_HOME_CLOTHES,
  GIRL_HOME_CLOTHES_SITTING,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
  GIRL_SITTING,
  HEART,
  HOUSE_DOOR,
  HOUSE_DOOR_OPEN,
  KNOCK,
  LIFT_DOORS,
  LIFT_DOORS_OPEN,
  LIFT_LANDING,
  MCDONALDS,
  MCDONALDS_DOOR,
  MCDONALDS_DOOR_OPEN,
  MCDONALDS_OPEN,
  PASSENGERS,
  PASSENGER_WALKS,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  ROOM_WALLPAPER_BLUE,
  SCHOOL_BUILDING,
  SCHOOL_BUILDING_OPEN,
  SHOP_BUILDING,
  SHOP_BUILDING_OPEN,
  type Sound,
  STAR,
  TOILET_DOOR,
  TOILET_DOOR_OPEN,
  TOILET_OPEN,
  TRAIN_DOORS,
  TRAIN_DOORS_OPEN,
  TRAINER_HELLO,
  TRAINER_LATE,
  TRAINER_START,
  WARDROBE,
  WARDROBE_OPEN,
  WORN_BELT_WHITE,
  WORN_BELT_GREY_WHITE,
  WORN_BELT_WHITE_SIDE,
  WORN_BELT_GREY_WHITE_SIDE,
} from '../assets';
import { ADULT_AGE, type Character, CHARACTER_REGISTRY_KEY, type Gender, GENDERS, homeStopOf, KIMONO_COLORS, PETS } from '../character';
import { type AgeDetail, characterLook } from '../character-look';
import { DETAIL_PICTURES } from '../character-pictures';
import { clubDoorState, PUSH_UPS } from '../club';
import { BJJ_CHOICES, type BjjMove } from '../bjj-training';
import { GAME_CLOCK_KEY, type GameClock, MINUTE_MS } from '../game-clock';
import { advanceTrainingHydration, HYDRATION_INTERVAL_MS, newTrainingHydration, recordTrainingSip, type TrainingHydration } from '../hydration';
import { advanceItemUse, drinkWater, emptyInventory, type HouseholdActivity, type Inventory, type InventoryEntry, type InventoryItem, type InventorySlot, refillWaterBottle, returnItem, selectInventorySlot, startHouseholdUse, startItemUse, takeItem, WATER_BOTTLE_SIPS } from '../inventory';
import { saveInventory } from '../inventory-memory';
import { ITEM_SOURCES } from '../item-sources';
import { BACKGROUND_MUSIC, GAME_AUDIO_KEY, type GameAudio, LOCATION_SOUNDS } from '../game-audio';
import { loadLanguage } from '../language';
import { NO_ORDER, type Order, passTime as passOrderTime } from '../mcdonalds-order';
import { type Meeting, type GameSession, MEETING_KEY } from '../meet/meeting';
import { DEFAULT_COMBAT, advancePractice, combatCaption, combatList, practiceCombat } from '../combat';
import { COMBAT_TEXTS } from '../combat-texts';
import type { CombatSlot, CombatState, Direction } from '../meet/gameplay';
import { addCombatControls, type CombatButtonPlaces, combatButtonPlaces } from './combat-controls';
import { type CombatFighter, combatFigures, combatTargetOnSide, type Facing } from './combat-movement';
import { SCENE_GAMEPLAY_KEY, type GameplayIntent, type OwnerSnapshot, type SceneGameplay, type ShopSource } from '../meet/gameplay';
import { toInventoryView } from '../meet/gameplay-codec';
import type { MeetingPose, SharedAppearance } from '../meet/wire';
import { type Station, type TrainName, trainRide, trainStations } from '../metro';
import { type SchoolArea, SCHOOL_ROOM } from '../school-day';
import { hideNotice, type Notice, showNotice } from '../notices';
import { advanceOwnerMotion, type OwnerMotion } from '../owner-motion';
import {
  AT_REST,
  heightAboveFloor,
  jumpPoseShare,
  keepInside,
  moveOn,
  PERSON_FRAME,
  PERSON_SIZE,
  PERSON_FLOOR_LINE,
  type PersonGait,
  personGait,
  type PersonMotion,
  type PersonPose,
  personPose,
  radians,
  runningGait,
  sideStanding,
  startJump,
  stepLift,
} from '../person-motion';
import { addPushUp, arePushUpsOver, movePushUps, NO_PUSH_UPS, PUSH_UP_MS, pushUpDepth, type PushUps } from '../push-ups';
import { fitTextWidth, TEXTS } from '../texts';
import { CLASSMATES, type Classmate, type WarmUp, warmUpAt, type WarmUpPerson, type WarmUpStart } from '../warm-up';
import { BUTTON_ALPHA, BUTTON_BORDER_WIDTH, BUTTON_INSET, BUTTON_PITCH, BUTTON_RADIUS, type ButtonPlace, handRadius } from './button-place';
import { bjjStage, type BjjLesson, startBjjLesson } from './bjj-training';
import { clockStripHeight } from './clock-place';
import { addSpeech, CLUB_SIZES, CLUB_TRAINING_X, CLUB_WORLD_WIDTH, clubLayout, type ClubPart, clubPictures, pushUpButtonPlace } from './club';
import { type Cooking, COOKING_MS } from './cooking';
import { CORRIDOR_SIZES, corridorLayout, type CorridorPart, corridorPictures, type LiftRoomName, signPlace } from './corridor';
import { CAPTIONS, discoveryAt, drawDiscovery } from './discoveries';
import { type Food, isFood, leftShare } from './eating';
import { drawFoodIcon } from './food-icons';
import { addInventoryBar, drawObject, type ContextualItemAction, inventoryButtonPlace, inventoryLayout } from './inventory-bar';
import { AUTHORITY_UNAVAILABLE, ITEM_CUE_TEXTS } from './item-cue-texts';
import { gameKey, type GameKey, isControlKey, isGameKeyPress, isTypingTarget } from './game-keys';
import { HALL_SIZES, HALL_WALKING_PETS, hallLayout, type HallPart, hallPictures, hallPetPose } from './hall';
import { KITCHEN_SIZES, kitchenLayout, type KitchenPart, kitchenPictures, type KitchenThing, kitchenThingBox } from './kitchen';
import { GROUND_FLOOR, LANDING_SIZE, landings, type LiftRide, liftRide, type LiftTrip } from './lift';
import { DISH_PICTURES, MCDONALDS_SIZES, type McDonaldsHandPart, mcdonaldsLayout, type McDonaldsPart, mcdonaldsPictures, startMcDonaldsVisit, TABLE_DEPTH } from './mcdonalds';
import {
  isMetroRoom,
  isArrivalOpen,
  isStopRoom,
  isTrain,
  isTrainBack,
  isWayStation,
  METRO_ROOMS,
  METRO_SIZES,
  metroLayout,
  type MetroMoment,
  type MetroPart,
  metroPictures,
  type MetroRoomName,
  metroSign,
  metroSignPlace,
  platformTrains,
  restaurantDoorBox,
  shoppingDoorBox,
  sightStation,
  type StopRoomName,
  streetStation,
  trainDoorBox,
  trainInSight,
  sharedTrainInSight,
  type SharedTrain,
  trainShift,
  TUNNEL_LIGHT,
} from './metro-rooms';
import { addOthers } from './others';
import { addPhone, phoneLayout, type PhoneView } from './phone';
import { carriedPoint, drawLimbs, FOREARM, type Point, SHOULDER_Y, turnedExtent, UPPER_ARM } from './person-limbs';
import { drawnPerson, HAND_REACH, PERSON_DRAWN_SHARE, personBox, personMiddle, type StandingPerson, walkedShare, walkLimits } from './person-place';
import { pushUpPlace, pushUpPose } from './person-push-up';
import { rollPlace, rollPose } from './person-roll';
import { isCovered, isSitting, NECK, type RestPart, type RestPlace, restPlace } from './person-rest';
import { petStroke, STROKE_MS } from './pet-stroke';
import {
  BED_BOX,
  type Box,
  DOOR_BOX,
  doorBox,
  FLOOR_BOX,
  FURNITURE_FLOOR_LINE,
  leftDoorBox,
  ROOM_HEIGHT,
  ROOM_WIDTH,
  roomScale,
  sideTiles,
  type Size,
  TOILET_DOOR_BOX,
  toiletDoorBox,
  WALLPAPER_BOX,
  wallAndFloorTiles,
  wallpaperAndFloor,
} from './room-geometry';
import { CHARACTER_SETUP_SCENE_KEY, GAME_SETTINGS_SCENE_KEY, SCHOOL_GOAL_SCENE_KEY, TRAINING_SCENE_KEY } from './scene-keys';
import { schoolDoorBox, schoolLayout, schoolPictures, SCHOOL_SIZE, SCHOOL_SIZES, startSchoolVisit, type SchoolVisit } from './school';
import { schoolRoomBoxes } from './school-environment';
import { type SchoolGoalData, SchoolGoalScene } from './school-goal';
import { shopDoorBox, shopLayout, shopPictures, SHOP_APERTURE, SHOP_GOODS, SHOP_SIZE, SHOP_SIZES, type ShopPart, type ShopSku } from './shop';
import { addShopCatalogue } from './shop-menu';
import { SHOP_SIZES as SHOPPING_SIZES, shopLayout as shoppingLayout, type ShopPart as ShoppingPart, shopPictures as shoppingPictures, startShopVisit } from './shopping';
import { BUILT_IN, type HolderPart, isBuiltIn, type ItemPart, STORED, STORED_PARTS, type StoredPart } from './storage';
import { addStreetDogs, STREET_DOGS, STREET_DOG_SIZE } from './street-dogs';
import { projectStreet, STREET_WIDTH, streetBox, streetContext } from './street-world';
import { TOILET_SIZES, toiletLayout, type ToiletPart, toiletPictures, type ToiletThing, toiletThingBox } from './toilet';
import { boardPassengers, isTrainSeat, PASSENGER_SIZE, SEATED_PACE, TRAIN_SEATS, type TrainSeat, trainSeatBox } from './train-seats';
import { addTrainPassengers, PASSENGER_WALK_SIZE } from './train-passengers';
import { drawWash, TAPS, WASHING_MS, type WashPart } from './washing';

export { TRAINING_SCENE_KEY };

export type { Box, ButtonPlace };

export type RoomName = 'bedroom' | 'hall' | 'kitchen' | 'toilet' | 'mcdonalds' | 'isaniShopping' | 'club' | 'school98' | 'varketiliShop' | LiftRoomName | MetroRoomName;

export type RoomLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly bedsideTable: Box;
  readonly bed: Box;
  readonly emblem: Box;
  readonly door: Box;
  readonly toiletDoor: Box;
};

export type ButtonName = 'left' | 'right' | 'up';

export type HandPart = RoomDoorPart | 'bedsideTable' | 'bed' | 'sofa' | 'pet';

type HandName = HandPart | DoorPart | HolderPart | StoredPart | McDonaldsHandPart | KitchenThing | ToiletThing | TrainSeat | 'bath' | 'bedsideCookies' | 'streetApple' | 'shopCounter';

type RoomButtonName = ButtonName | 'settings' | 'gameSettings';

type RoomPart = Exclude<keyof RoomLayout, 'room'>;

type PicturePart = RoomPart | HallPart | KitchenPart | CorridorPart | ToiletPart | MetroPart | ClubPart | McDonaldsPart | ShopPart | ShoppingPart;

type RoomDoorPart = 'door' | 'leftDoor' | 'toiletDoor';

type DoorPart = RoomDoorPart | 'trainDoor' | 'restaurant' | 'school' | 'shop' | 'shopping';

type RoomDoor = { readonly part: DoorPart; readonly leadsTo: RoomName; readonly needsOutdoor?: boolean };

// the room to show, the room the character comes from, the thing in its hand, whether it wears the kimono, whether it comes
// late to the training in the club, and what is on the stove
type RoomData = {
  readonly room?: RoomName;
  readonly from?: RoomName;
  readonly carried?: InventoryItem;
  readonly inventory?: Inventory;
  readonly hydration?: TrainingHydration;
  readonly kimonoOn?: boolean;
  readonly outfit?: Outfit;
  readonly late?: boolean;
  readonly cooking?: Cooking;
  readonly order?: Order;
  readonly arrival?: { readonly train: TrainName; readonly boardedAt: Station | undefined; readonly startedMs: number; readonly rebaseMs?: number; readonly sharedTrain?: SharedTrain; readonly originStop?: boolean };
  readonly sharedTrain?: SharedTrain;
  readonly schoolFrom?: 'street' | 'avlabariStreet';
  readonly shopFrom?: 'street' | 'varketiliStreet';
  readonly schoolArea?: SchoolArea;
  readonly schoolEntry?: SchoolArea;
};

type Button = { readonly circle: Phaser.GameObjects.Arc; readonly icon: Phaser.GameObjects.Triangle | Phaser.GameObjects.Graphics };

type Picture = { readonly key: string; readonly url: string };

type Hand = HandButton & { readonly part: HandName };

type StoredItem = { readonly item: StoredPart; readonly image: Phaser.GameObjects.Image; readonly hand: Hand };

type OpenHolder = {
  // over the closed one in the picture of the furniture
  readonly picture: Phaser.GameObjects.Image | undefined;
  readonly items: readonly StoredItem[];
};

// the number of the floor over the doors of the lift, and the floors that pass behind their windows
type RoomLift = { readonly show: (ride: LiftRide & LiftTrip, width: number, height: number) => void };

// the name of the station, the time of the next train
type RoomSign = { readonly show: (words: string, width: number, height: number) => void };

// the dark behind the windows of a train, and the lights in it
type RoomTunnel = { readonly show: (rideMs: number, width: number, height: number) => void };

type RoomPicture = {
  readonly part: PicturePart;
  readonly asset: Picture;
  // in the 800x600 room
  readonly size: Size;
  readonly place: (width: number, height: number) => Box;
};

// rasterised at twice the room size, so the pictures stay sharp when the room scales up
const RASTER_SCALE = 2;
// the doors and the emblem are behind the furniture, in front of the wall
const DEPTHS: Readonly<Record<PicturePart, number>> = {
  frontage: -3.7,
  architecture: -3.6,
  wallpaper: -4,
  floor: -4,
  door: -3,
  leftDoor: -3,
  toiletDoor: -3,
  train: -3.3,
  trainDoor: -3,
  restaurant: -3,
  school: -3,
  shop: -3,
  shelves: -2,
  shopping: -3,
  sight: -3.5,
  bedsideTable: -2,
  bed: -2,
  emblem: -3,
  sofa: -2,
  benches: -2,
  furniture: -2,
  trainer: -2,
  wardrobe: -2,
  counter: -2,
  shopCounter: -2,
  bath: -2,
  chairs: -2,
  // in front of a person on a chair, behind one that walks past
  kitchenTable: -0.5,
  table: TABLE_DEPTH,
  pet: 0,
};
const SIGN_DEPTH = -2;
// behind the windows of a train
const TUNNEL_DEPTH = -5;
// a person between the furniture and the pet, and the blanket
const BEHIND_PET_DEPTH = -1;
// the water and the foam, in front of the character that washes its hands
const WASH_DEPTH = 0.5;
// in front of a thing that the character takes later
const BUTTON_DEPTH = 1;
// of the item action right of the phone inventory button, clear of the defense button in the smallest phone
const PHONE_ACTION_WIDTH = 144;

// the things with a hand in the picture of the furniture
const FURNITURE_HANDS: Readonly<Partial<Record<RoomName, readonly HandName[]>>> = {
  kitchen: ['fridge', 'stove', 'sink', 'wallCabinet', 'baseCabinet', 'chair1', 'chair2', 'chair3'],
  toilet: ['toilet', 'washbasin', 'washCabinet'],
};

const ROOMS: readonly RoomName[] = [
  'bedroom',
  'hall',
  'kitchen',
  'toilet',
  'mcdonalds',
  'isaniShopping',
  'corridor',
  'lift',
  'ground',
  ...METRO_ROOMS,
  'school98',
  'varketiliShop',
  'club',
];

// the rooms whose doors are the same for every home stop
const DOORS: Readonly<Record<Exclude<RoomName, StopRoomName | 'street' | 'varketili' | 'stationSquare' | 'technicalUniversity' | 'school98' | 'varketiliShop'>, readonly RoomDoor[]>> = {
  bedroom: [
    { part: 'door', leadsTo: 'hall' },
    { part: 'toiletDoor', leadsTo: 'toilet' },
  ],
  hall: [
    { part: 'leftDoor', leadsTo: 'bedroom' },
    { part: 'door', leadsTo: 'kitchen' },
  ],
  kitchen: [
    { part: 'leftDoor', leadsTo: 'hall' },
    { part: 'door', leadsTo: 'corridor', needsOutdoor: true },
  ],
  toilet: [{ part: 'leftDoor', leadsTo: 'bedroom' }],
  mcdonalds: [{ part: 'leftDoor', leadsTo: 'clubStreet' }],
  isaniShopping: [{ part: 'leftDoor', leadsTo: 'isaniSight' }],
  corridor: [
    { part: 'leftDoor', leadsTo: 'kitchen' },
    { part: 'door', leadsTo: 'lift' },
  ],
  // the same doors, at the two ends of the ride
  lift: [
    { part: 'door', leadsTo: 'corridor' },
    { part: 'door', leadsTo: 'ground' },
  ],
  ground: [
    { part: 'leftDoor', leadsTo: 'street' },
    { part: 'door', leadsTo: 'lift' },
  ],
  firstTrain: [{ part: 'trainDoor', leadsTo: 'stationSquare' }],
  passage: [
    { part: 'leftDoor', leadsTo: 'stationSquare' },
    { part: 'door', leadsTo: 'stationSquare2' },
  ],
  stationSquare2: [
    { part: 'leftDoor', leadsTo: 'passage' },
    { part: 'trainDoor', leadsTo: 'secondTrain' },
  ],
  secondTrain: [{ part: 'trainDoor', leadsTo: 'technicalUniversity' }],
  universityStreet: [
    { part: 'leftDoor', leadsTo: 'technicalUniversity' },
    { part: 'door', leadsTo: 'clubStreet' },
  ],
  clubStreet: [
    { part: 'leftDoor', leadsTo: 'club' },
    { part: 'door', leadsTo: 'universityStreet' },
    { part: 'restaurant', leadsTo: 'mcdonalds' },
  ],
  club: [{ part: 'door', leadsTo: 'clubStreet' }],
};

// another train can stand there too: platformTrains
function boardingDoors(room: MetroRoomName): readonly RoomDoor[] {
  return platformTrains(room)
    .slice(0, 1)
    .map(({ train }) => ({ part: 'trainDoor', leadsTo: train }));
}

function stopDoors(room: StopRoomName, homeStop: Station): readonly RoomDoor[] {
  if (isWayStation(room)) {
    return [{ part: 'leftDoor', leadsTo: homeStop === room ? 'street' : `${room}Street` }, ...boardingDoors(room)];
  }
  // the train decides the station
  if (isTrain(room)) {
    return [{ part: 'trainDoor', leadsTo: 'stationSquare' }];
  }
  const street = streetStation(room);
  if (street !== undefined) {
    return [
      { part: 'leftDoor', leadsTo: street },
      { part: 'door', leadsTo: `${street}Sight` },
      ...(street === 'avlabari' ? [{ part: 'school', leadsTo: SCHOOL_ROOM } as const] : []),
      ...(street === 'varketili' ? [{ part: 'shop', leadsTo: 'varketiliShop' } as const] : []),
    ];
  }
  const sight = sightStation(room);
  if (sight === undefined) return [];
  return [
    { part: 'leftDoor', leadsTo: `${sight}Street` },
    ...(sight === 'isani' ? [{ part: 'shopping', leadsTo: 'isaniShopping' } as const] : []),
  ];
}

// the home street is over the platform of the home stop
function doorsOf(room: RoomName, homeStop: Station, origins: Pick<RoomData, 'schoolFrom' | 'shopFrom'> = {}): readonly RoomDoor[] {
  if (isStopRoom(room)) {
    return stopDoors(room, homeStop);
  }
  switch (room) {
    case 'school98':
      return [{ part: 'leftDoor', leadsTo: origins.schoolFrom ?? 'avlabariStreet' }];
    case 'varketiliShop':
      return [{ part: 'leftDoor', leadsTo: origins.shopFrom ?? 'varketiliStreet' }];
    case 'street':
      return [
        { part: 'leftDoor', leadsTo: 'ground' },
        { part: 'door', leadsTo: homeStop },
        ...(homeStop === 'avlabari' ? [{ part: 'school', leadsTo: SCHOOL_ROOM } as const] : []),
        ...(homeStop === 'varketili' ? [{ part: 'shop', leadsTo: 'varketiliShop' } as const] : []),
      ];
    case 'varketili':
      return [{ part: 'leftDoor', leadsTo: homeStop === room ? 'street' : 'varketiliStreet' }, ...boardingDoors(room)];
    case 'stationSquare':
      return [{ part: 'leftDoor', leadsTo: homeStop === room ? 'street' : 'stationSquareStreet' }, { part: 'door', leadsTo: 'passage' }, ...boardingDoors(room)];
    case 'technicalUniversity':
      return [
        ...(homeStop === room ? [{ part: 'leftDoor', leadsTo: 'street' } as const] : []),
        { part: 'door', leadsTo: 'universityStreet' },
        ...boardingDoors(room),
      ];
    default:
      return DOORS[room];
  }
}

const DOOR_PLACES: Readonly<Record<DoorPart, (width: number, height: number) => Box>> = {
  door: doorBox,
  leftDoor: leftDoorBox,
  toiletDoor: toiletDoorBox,
  trainDoor: trainDoorBox,
  restaurant: restaurantDoorBox,
  school: schoolDoorBox,
  shop: shopDoorBox,
  shopping: shoppingDoorBox,
};

// by the key of the closed door
const OPEN_DOORS: ReadonlyMap<string, Picture> = new Map([
  [DOOR.key, DOOR_OPEN],
  [TOILET_DOOR.key, TOILET_DOOR_OPEN],
  [LIFT_DOORS.key, LIFT_DOORS_OPEN],
  [HOUSE_DOOR.key, HOUSE_DOOR_OPEN],
  [TRAIN_DOORS.key, TRAIN_DOORS_OPEN],
  [CLUB_DOOR.key, CLUB_DOOR_OPEN],
  [MCDONALDS.key, MCDONALDS_OPEN],
  [MCDONALDS_DOOR.key, MCDONALDS_DOOR_OPEN],
  [SCHOOL_BUILDING.key, SCHOOL_BUILDING_OPEN],
  [SHOP_BUILDING.key, SHOP_BUILDING_OPEN],
]);

const OPENING_FURNITURE: ReadonlyMap<HolderPart, { readonly closed: Picture; readonly open: Picture }> = new Map([
  ['bedsideTable', { closed: BEDSIDE_TABLE, open: BEDSIDE_TABLE_OPEN }],
  ['wardrobe', { closed: WARDROBE, open: WARDROBE_OPEN }],
]);

const ROOM_BOXES: Readonly<Record<RoomPart, Box>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  bedsideTable: { x: 24, y: 370, width: 165, height: 180 },
  bed: BED_BOX,
  emblem: { x: 267, y: 57, width: 266, height: 266 },
  door: DOOR_BOX,
  toiletDoor: TOILET_DOOR_BOX,
};

// the top of a bed picture is mostly empty: the wall shows this share of its height, down to the mattress
const WALL_OVER_BED_SHARE = 0.37;
const EMBLEM_WALL_SHARE = 0.7;
const EMBLEM_MAX_WIDTH_SHARE = 0.5;
const EMBLEM_DOOR_GAP = 10;
// between a door and the person that came through it
const BESIDE_DOOR_GAP = 10;
// between a moved hand and the attack or defense button it left
const HAND_GAP = 4;
// how far a moved hand looks for a free place, in steps of this many pixels
const HAND_MOVE_STEP = 2;
const HAND_MOVE_ANGLES = 24;

const HAND_ALPHA = 0.5;
const TOUCH_TAP_MAX_MS = 300;
const TOUCH_GAP_MAX_MS = 300;
const ARROW_WIDTH = 48;
const ARROW_HEIGHT = 40;
// from the tap on the hand to the next room
const DOOR_OPENS_MS = 500;
// from the tap on the closed door of the club until it opens
const KNOCK_MS = 900;
const KNOCK_SHAKE = 4;
const KNOCK_SHAKE_MS = 80;
const WHITE_COLOR = 0xffffff;
const BLACK_COLOR = 0x000000;
export const CROSSED_HAND_COLOR = 0xd0021b;
// the arrow is drawn pointing up
const ARROW_ANGLES: Readonly<Record<ButtonName, number>> = { left: -90, right: 90, up: 0 };
// the middle of each hand, as a share of the width and the height of its thing; a thing that the character can take has it on itself
const HAND_SHARES: Readonly<Record<Exclude<HandName, StoredPart>, { readonly x: number; readonly y: number }>> = {
  bedsideCookies: { x: 0.65, y: 0.5 },
  streetApple: { x: 0.5, y: 0.5 },
  door: { x: 0.15, y: 0.5 },
  leftDoor: { x: 0.5, y: 0.5 },
  toiletDoor: { x: 0.5, y: 0.5 },
  trainDoor: { x: 0.5, y: 0.5 },
  restaurant: { x: 0.5, y: 0.5 },
  school: { x: 0.5, y: 0.5 },
  shop: { x: 0.5, y: 0.5 },
  shopping: { x: 0.5, y: 0.5 },
  shopCounter: { x: 0.5, y: 0.5 },
  bedsideTable: { x: 0.5, y: 0.15 },
  bed: { x: 0.6, y: 0.62 },
  sofa: { x: 0.8, y: 0.65 },
  pet: { x: 0.5, y: 0.5 },
  wallCabinet: { x: 0.25, y: 0.5 },
  baseCabinet: { x: 0.25, y: 0.5 },
  wardrobe: { x: 0.15, y: 0.63 },
  seat1: { x: 0.5, y: 0.5 },
  seat2: { x: 0.5, y: 0.5 },
  seat3: { x: 0.5, y: 0.5 },
  seat4: { x: 0.5, y: 0.5 },
  counter: { x: 0.5, y: 0.5 },
  // under the food, and clear of the button in the corner
  table: { x: 0.3, y: 0.5 },
  // over the food
  fridge: { x: 0.5, y: 0.155 },
  stove: { x: 0.5, y: 0.66 },
  sink: { x: 0.5, y: 0.36 },
  // a tall person does not come closer to the edge of the window
  chair1: { x: 0.44, y: 0.28 },
  chair2: { x: 0.34, y: 0.28 },
  chair3: { x: 0.215, y: 0.28 },
  toilet: { x: 0.52, y: 0.44 },
  washbasin: { x: 0.5, y: 0.3 },
  washCabinet: { x: 0.12, y: 0.05 },
  bath: { x: 0.52, y: 0.2 },
};
const SIGN_FONT_SIZE = 36;
const SIGN_COLOR = '#f2c063';
const METRO_SIGN_STYLE = { fontFamily: 'sans-serif', fontStyle: 'bold', color: '#ffffff', backgroundColor: '#2f4a6b', padding: { x: 10, y: 4 } };
const TUNNEL_COLOR = 0x1d2530;
const TUNNEL_LIGHT_COLOR = 0xf2c063;
const HEART_SIZE = 40;
// the largest one, in the menu of the McDonald's
const DISH_SIZE = 100;
// where each heart starts: right of the middle of the pet, and above its ears
const HEART_STARTS: readonly (readonly [number, number])[] = [
  [-38, 0],
  [0, 24],
  [38, 0],
];
// the left edge and the tip of each finger on the hand button, from its middle
const HAND_FINGERS: readonly (readonly [number, number])[] = [
  [-17, -24],
  [-7.7, -30],
  [1.6, -28],
  [11, -20],
];
const HAND_PALM_TOP = -2;
const COUNTER_STYLE = { fontFamily: 'sans-serif', fontStyle: 'bold', color: '#000000', backgroundColor: 'rgba(255, 255, 255, 0.8)', padding: { x: 8, y: 3 } };
// the middle of the number of minutes over the stove, in the picture of the kitchen furniture
const COOKING_COUNT = { x: 180, y: 92 };
const COOKING_FONT_SIZE = 40;
const COUNTER_FONT_SIZE = 28;
const COUNTER_WIDTH = 160;
// between the push-up button and the counter over it
const COUNTER_GAP = 6;
const BUTTON_NAMES: readonly RoomButtonName[] = ['left', 'right', 'up', 'settings', 'gameSettings'];

// the person of the settings icon, from the middle of its button
const ICON_PERSON_X = -6;
const ICON_HEAD_Y = -17;
const ICON_HEAD_RADIUS = 13;
const ICON_SHOULDERS_Y = 22;
const ICON_SHOULDERS_RADIUS = 23;
// the gear at the shoulder of the person, on a white disc that keeps the two apart
const GEAR_X = 17;
const GEAR_Y = 15;
const GEAR_DISC_RADIUS = 17;
const GEAR_RADIUS = 10;
const GEAR_TOOTH_RADIUS = 14;
const GEAR_HOLE_RADIUS = 4;
const GEAR_TEETH = 8;

const WALLPAPERS: Readonly<Record<Gender, Picture>> = { girl: ROOM_WALLPAPER, boy: ROOM_WALLPAPER_BLUE };

type BedPictures = { readonly bed: Picture; readonly blanket: Picture };

const ADULT_BED: BedPictures = { bed: BED, blanket: BED_BLANKET };
const CHILD_BEDS: Readonly<Record<Gender, BedPictures>> = {
  girl: { bed: BED_GIRL, blanket: BED_GIRL_BLANKET },
  boy: { bed: BED_BOY, blanket: BED_BOY_BLANKET },
};

function bedPictures(character: Character | undefined): BedPictures {
  return character === undefined || character.age >= ADULT_AGE ? ADULT_BED : CHILD_BEDS[character.gender];
}

type PersonPictures = {
  readonly body: Picture;
  readonly clothes: Picture;
  readonly hair: Picture;
  readonly bodySitting: Picture;
  readonly clothesSitting: Picture;
  // the body in its clothes without arms and legs, facing the player and turned to the right
  readonly movingFront: Picture;
  readonly movingSide: Picture;
  // over the body, in any kimono color
  readonly kimono: Picture;
  readonly kimonoSitting: Picture;
  // only the jacket without sleeves
  readonly kimonoMovingFront: Picture;
  readonly kimonoMovingSide: Picture;
};

const PERSONS: Readonly<Record<Gender, PersonPictures>> = {
  girl: {
    body: GIRL,
    clothes: GIRL_HOME_CLOTHES,
    hair: GIRL_HAIR,
    bodySitting: GIRL_SITTING,
    clothesSitting: GIRL_HOME_CLOTHES_SITTING,
    movingFront: GIRL_MOVING_FRONT,
    movingSide: GIRL_MOVING_SIDE,
    kimono: GIRL_GI,
    kimonoSitting: GIRL_GI_SITTING,
    kimonoMovingFront: GIRL_GI_MOVING_FRONT,
    kimonoMovingSide: GIRL_GI_MOVING_SIDE,
  },
  boy: {
    body: BOY,
    clothes: BOY_HOME_CLOTHES,
    hair: BOY_HAIR,
    bodySitting: BOY_SITTING,
    clothesSitting: BOY_HOME_CLOTHES_SITTING,
    movingFront: BOY_MOVING_FRONT,
    movingSide: BOY_MOVING_SIDE,
    kimono: BOY_GI,
    kimonoSitting: BOY_GI_SITTING,
    kimonoMovingFront: BOY_GI_MOVING_FRONT,
    kimonoMovingSide: BOY_GI_MOVING_SIDE,
  },
};

// the eyes and the mouth of a person turned aside are this far from the middle, in units of the person's frame
const FACE_SHIFT = 12;
// the middle of the mouth, as a share of the height of the frame
const MOUTH_SHARE = 118 / 400;
const FACE_DETAILS: readonly AgeDetail[] = ['cheeks', 'smile', 'laugh-lines', 'stubble', 'beard'];

// a moving person has a clothes layer only in the kimono, and the layers of its head turn with it
type LayerPlace = 'clothes' | 'face' | 'back-of-head' | 'head';

type PersonLayer = { readonly picture: Picture; readonly tint?: number; readonly place: LayerPlace };

// where the frame of a person is: a standing one stands there, and a jump lifts it
type PersonPlace = RestPlace & {
  readonly size: number;
  readonly rest: RestPart | undefined;
  readonly floorPose: PersonPose | undefined;
  readonly carried: InventoryItem | undefined;
  // only while the person eats the thing in its hand
  readonly eating?: { readonly leftShare: number; readonly mouth: Point } | undefined;
  readonly household?: { readonly kind: HouseholdActivity; readonly elapsedMs: number };
  readonly kimonoOn: boolean;
  readonly running?: boolean;
  readonly outfit?: Outfit;
  // the side a person in a kimono turns to when it stands; absent is right
  readonly facing?: Facing;
};

// what the pictures of a person need to know
export type PersonLook = Pick<Character, 'gender' | 'age' | 'kimono'>;

type RoomWarmUp = {
  readonly ms: number;
  readonly fromOffset: number;
  readonly start: WarmUpStart | undefined;
  readonly isOver: boolean;
};

export type RoomPerson = {
  readonly gait: PersonGait;
  readonly show: (place: PersonPlace, motion: PersonMotion, scale: number) => void;
  readonly setDepth: (depth: number) => void;
  readonly destroy: () => void;
};

export type HandButton = { readonly circle: Phaser.GameObjects.Arc; readonly drawing: Phaser.GameObjects.Graphics };

// back to front: the furniture stands in front of the wall and the floor
function bedroomPictures(character: Character | undefined): readonly { readonly part: RoomPart; readonly asset: Picture }[] {
  return [
    { part: 'wallpaper', asset: character === undefined ? ROOM_WALLPAPER : WALLPAPERS[character.gender] },
    { part: 'floor', asset: ROOM_FLOOR },
    { part: 'bedsideTable', asset: BEDSIDE_TABLE },
    { part: 'bed', asset: bedPictures(character).bed },
    { part: 'emblem', asset: EMBLEM },
    { part: 'door', asset: DOOR },
    { part: 'toiletDoor', asset: TOILET_DOOR },
  ];
}

function placedPictures<Part extends PicturePart>(
  pictures: readonly { readonly part: Part; readonly asset: Picture }[],
  sizes: Readonly<Record<Part, Size>>,
  layout: (width: number, height: number) => Readonly<Record<Part, Box>>,
): readonly RoomPicture[] {
  return pictures.map(({ part, asset }) => ({ part, asset, size: sizes[part], place: (width, height) => layout(width, height)[part] }));
}

function roomPictures(room: RoomName, character: Character | undefined): readonly RoomPicture[] {
  if (isMetroRoom(room)) {
    return placedPictures(metroPictures(room, homeStopOf(character ?? {})), METRO_SIZES, (width, height) => metroLayout(width, height, isTrain(room)))
      .map((picture) => picture.asset.key.startsWith('tbilisi-entrance-') ? { ...picture, size: { width: 600, height: 330 } } : picture);
  }
  switch (room) {
    case 'bedroom':
      return placedPictures(bedroomPictures(character), ROOM_BOXES, roomLayout);
    case 'hall':
      return placedPictures(hallPictures(character?.pet ?? 'none'), HALL_SIZES, hallLayout);
    case 'kitchen':
      return placedPictures(kitchenPictures(), KITCHEN_SIZES, kitchenLayout);
    case 'toilet':
      return placedPictures(toiletPictures(), TOILET_SIZES, toiletLayout);
    case 'mcdonalds':
      return placedPictures(mcdonaldsPictures(), MCDONALDS_SIZES, mcdonaldsLayout);
    case 'isaniShopping':
      return placedPictures(shoppingPictures(), SHOPPING_SIZES, shoppingLayout);
    case 'school98':
      return placedPictures(schoolPictures(), SCHOOL_SIZES, schoolLayout);
    case 'varketiliShop':
      return placedPictures(shopPictures(), SHOP_SIZES, shopLayout);
    case 'corridor':
    case 'lift':
    case 'ground':
      return placedPictures(corridorPictures(room), CORRIDOR_SIZES, corridorLayout);
    case 'club':
      return placedPictures(clubPictures(), CLUB_SIZES, clubLayout);
  }
}

// the corridor is on the floor that the player chose
function liftTrip(room: RoomName, from: RoomName | undefined, floor: number): LiftTrip | undefined {
  switch (room) {
    case 'corridor':
      return { from: floor, to: floor };
    case 'ground':
      return { from: GROUND_FLOOR, to: GROUND_FLOOR };
    case 'lift':
      return from === 'ground' ? { from: GROUND_FLOOR, to: floor } : { from: floor, to: GROUND_FLOOR };
    default:
      return undefined;
  }
}

// own keys: the setup screen has loaded the same pictures smaller, and Phaser never loads a key twice
function roomKey({ key }: Picture): string {
  return `room-${key}`;
}

// white for "no kimono"
function kimonoHex(kimono: Character['kimono']): number {
  return KIMONO_COLORS.find(({ key }) => key === kimono)?.hex ?? WHITE_COLOR;
}

function itemTint(item: StoredPart, kimono: Character['kimono']): number {
  return item === 'kimono' ? kimonoHex(kimono) : WHITE_COLOR;
}

function clothesPicture(pictures: PersonPictures, { moving, turn }: PersonPose, { rest, kimonoOn, outfit }: PersonPlace): Picture {
  if (outfit === 'schoolUniform') {
    if (moving) return turn === 0 ? UNIFORM_MOVING_FRONT : UNIFORM_MOVING_SIDE;
    return isSitting(rest) ? UNIFORM_SITTING : UNIFORM_FRONT;
  }
  if (!kimonoOn) {
    return isSitting(rest) ? pictures.clothesSitting : pictures.clothes;
  }
  if (moving) {
    return turn === 0 ? pictures.kimonoMovingFront : pictures.kimonoMovingSide;
  }
  return isSitting(rest) ? pictures.kimonoSitting : pictures.kimono;
}

// the blanket and the foam are flat, so the body under them must not show around them
function cropCovered(image: Phaser.GameObjects.Image, rest: RestPart | undefined): void {
  if (isCovered(rest)) {
    image.setCrop(0, 0, RASTER_SCALE * PERSON_SIZE, RASTER_SCALE * PERSON_SIZE * NECK);
  } else {
    image.setCrop();
  }
}

function detailPlace(detail: AgeDetail): LayerPlace {
  if (detail === 'ponytail' || detail === 'headband') {
    return 'back-of-head';
  }
  return FACE_DETAILS.includes(detail) ? 'face' : 'head';
}

// over the body, back to front, all in the same square frame
function personLayers(character: PersonLook): readonly PersonLayer[] {
  const { clothes, hair } = PERSONS[character.gender];
  const look = characterLook(character.gender, character);
  return [
    { picture: clothes, place: 'clothes' },
    { picture: hair, tint: look.hairColor, place: 'head' },
    ...DETAIL_PICTURES[character.gender]
      .filter(({ detail }) => look.details.includes(detail))
      .map(({ detail, asset, tint }) => ({ picture: asset, tint: tint && look[tint], place: detailPlace(detail) })),
  ];
}

function personPictures(character: PersonLook): readonly Picture[] {
  const { body, bodySitting, clothesSitting, movingFront, movingSide, kimono, kimonoSitting, kimonoMovingFront, kimonoMovingSide } =
    PERSONS[character.gender];
  const worn = [kimono, kimonoSitting, kimonoMovingFront, kimonoMovingSide, UNIFORM_FRONT, UNIFORM_SITTING, UNIFORM_MOVING_FRONT, UNIFORM_MOVING_SIDE];
  return [body, bodySitting, clothesSitting, movingFront, movingSide, ...worn, ...personLayers(character).map(({ picture }) => picture)];
}

function toLocalRoom(serverRoom: string): { readonly room: RoomName; readonly schoolArea?: SchoolArea } | undefined {
  switch (serverRoom) {
    case 'school98': return { room: 'school98', schoolArea: 'hall' };
    case 'school98A': return { room: 'school98', schoolArea: 'classroomA' };
    case 'school98B': return { room: 'school98', schoolArea: 'classroomB' };
    case 'school98Cafe': return { room: 'school98', schoolArea: 'cafe' };
    default: {
      const found = ROOMS.find((candidate) => candidate === serverRoom);
      return found === undefined ? undefined : { room: found };
    }
  }
}

function toOrder(state: OwnerSnapshot['core']['restaurant']): Order {
  switch (state.step) {
    case 'none': return NO_ORDER;
    case 'choosing': return { step: 'choosing', dishes: state.dishes };
    case 'cooking': return { step: 'cooking', dishes: state.dishes, leftMs: state.leftMs };
    case 'served': return {
      step: 'served',
      tray: state.eating === undefined ? state.tray : state.tray.slice(1),
      eating: state.eating === undefined ? undefined : { dish: state.eating.dish, ms: state.eating.elapsedMs },
    };
  }
}

function isMeetingPlace(room: RoomName, isManaged = false): boolean {
  return room !== 'bedroom' && room !== 'toilet' && room !== 'hall' && room !== 'kitchen' && room !== 'isaniShopping' && (isManaged || room !== 'varketiliShop');
}

// the left edge of the 800x600 room in the middle of the window
function roomLeft(width: number, height: number): number {
  return (width - roomScale(width, height) * ROOM_WIDTH) / 2;
}

// behind the feet of the trainer, or in front of them
function warmUpDepth(floorLine: number): number {
  return floorLine < FURNITURE_FLOOR_LINE
    ? DEPTHS.trainer - (FURNITURE_FLOOR_LINE - floorLine) / ROOM_HEIGHT
    : (DEPTHS.trainer * (PERSON_FLOOR_LINE - floorLine)) / (PERSON_FLOOR_LINE - FURNITURE_FLOOR_LINE);
}

function handDistance(part: HandName, person: StandingPerson, room?: RoomName): number {
  return Math.abs(personMiddle(person) - handPlace(part, person.width, person.height, room).x);
}

function isAtHand(part: HandName, person: StandingPerson, room?: RoomName): boolean {
  const { width, height } = person;
  return handDistance(part, person, room) < roomScale(width, height) * HAND_REACH;
}

// beside the door, on the side of the middle of the room
function offsetBesideDoor(width: number, height: number, heightShare: number, part: DoorPart): number {
  const scale = roomScale(width, height);
  const drawn = drawnPerson(width, height, heightShare);
  const door = DOOR_PLACES[part](width, height);
  const gap = scale * BESIDE_DOOR_GAP;
  const left = part === 'leftDoor' ? door.x + door.width + gap : door.x - gap - drawn.width;
  return (left - drawn.x) / scale;
}

// in front of the doors of a train, in the middle of the window
function offsetAtTrain(width: number, height: number, heightShare: number): number {
  const drawn = drawnPerson(width, height, heightShare);
  return ((width - drawn.width) / 2 - drawn.x) / roomScale(width, height);
}

// from where a person comes into a room
function startOffset(width: number, height: number, { heightShare, room, from, homeStop, schoolFrom, shopFrom }: RoomData & { readonly heightShare: number; readonly room: RoomName; readonly homeStop: Station }): number {
  if (roomScale(width, height) === 0) {
    return 0;
  }
  // beside the doors of a train that the character can board again, so a fast tapper does not fall straight back
  if (isTrain(from) && doorsOf(room, homeStop).some(({ part }) => part === 'trainDoor')) {
    const scale = roomScale(width, height);
    const drawn = drawnPerson(width, height, heightShare);
    const door = metroLayout(width, height).trainDoor;
    return (door.x - scale * BESIDE_DOOR_GAP - drawn.width - drawn.x) / scale;
  }
  if (isTrain(room) || isTrain(from)) {
    return offsetAtTrain(width, height, heightShare);
  }
  // "Готово" names no room the character comes from, and then the player's room has no door to come out of
  const entry = doorsOf(room, homeStop, { schoolFrom, shopFrom }).find(({ part, leadsTo }) => (from === undefined ? part === 'leftDoor' : leadsTo === from));
  return entry === undefined ? 0 : offsetBesideDoor(width, height, heightShare, entry.part);
}

export function roomLayout(width: number, height: number): RoomLayout {
  // the furniture fits the window, so the table and the bed are never cut off
  const scale = roomScale(width, height);
  const floorLine = (height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT;
  const stand = (box: Box): Box => ({
    x: scale * box.x,
    y: floorLine - scale * box.height,
    width: scale * box.width,
    height: scale * box.height,
  });
  const bed = stand(ROOM_BOXES.bed);
  const freeWallHeight = bed.y + WALL_OVER_BED_SHARE * bed.height;
  // the emblem keeps clear of the toilet door: beside it, or between it and the clock in a tall window
  const toiletDoor = toiletDoorBox(width, height);
  const doorGap = scale * EMBLEM_DOOR_GAP;
  const besideDoor = 2 * (toiletDoor.x - doorGap - width / 2);
  const beddingTop = bed.y + (46 / 180) * bed.height;
  const clockBottom = Math.min(clockStripHeight(width, height), beddingTop / 2);
  const aboveDoor = toiletDoor.y - 2 * doorGap - clockBottom;
  const emblemSize = Math.max(0, Math.min(EMBLEM_WALL_SHARE * freeWallHeight, EMBLEM_MAX_WIDTH_SHARE * width, Math.max(besideDoor, aboveDoor), beddingTop - clockBottom));
  const inMiddle = Math.max(Math.min(clockBottom, freeWallHeight), (freeWallHeight - emblemSize) / 2);
  const emblemY = emblemSize > besideDoor ? Math.min(inMiddle, toiletDoor.y - doorGap - emblemSize) : inMiddle;
  return {
    room: { x: 0, y: 0, width, height },
    ...wallpaperAndFloor(width, height),
    bedsideTable: stand(ROOM_BOXES.bedsideTable),
    bed,
    emblem: { x: (width - emblemSize) / 2, y: emblemY, width: emblemSize, height: emblemSize },
    door: doorBox(width, height),
    toiletDoor,
  };
}

export function buttonLayout(width: number, height: number): Readonly<Record<RoomButtonName, ButtonPlace>> {
  const scale = roomScale(width, height);
  const inset = BUTTON_INSET * scale;
  const place = (x: number, y = height - inset): ButtonPlace => ({ x, y, radius: BUTTON_RADIUS * scale });
  return {
    left: place(inset),
    right: place((BUTTON_INSET + BUTTON_PITCH) * scale),
    up: place(width - inset),
    settings: place(inset, inset),
    gameSettings: place(width - inset, inset),
  };
}

function isHandPart(part: PicturePart): part is Extract<PicturePart, HandName> {
  return part in HAND_SHARES;
}

function isStored(part: HandName): part is StoredPart {
  return part in STORED;
}

// of a thing that the character can take: the furniture that holds it
function handPartBox(part: HandName, width: number, height: number, room?: RoomName): Box {
  if (isStored(part)) {
    return handPartBox(STORED[part].holder, width, height, room);
  }
  switch (part) {
    case 'door':
    case 'leftDoor':
    case 'toiletDoor':
    case 'trainDoor':
    case 'restaurant':
    case 'school':
    case 'shop':
    case 'shopping':
      return DOOR_PLACES[part](width, height);
    case 'shopCounter':
      return room === 'varketiliShop' ? shopLayout(width, height).shopCounter : shoppingLayout(width, height).shopCounter;
    case 'bedsideTable':
    case 'bedsideCookies':
      return roomLayout(width, height).bedsideTable;
    case 'bed':
      return roomLayout(width, height)[part];
    case 'streetApple': {
      const scale = roomScale(width, height);
      return { x: width / 2 - 30 * scale, y: height * FURNITURE_FLOOR_LINE / ROOM_HEIGHT - 60 * scale, width: 60 * scale, height: 60 * scale };
    }
    case 'sofa':
    case 'pet':
      return hallLayout(width, height)[part];
    case 'wardrobe':
    case 'bath':
      return toiletLayout(width, height)[part];
    case 'seat1':
    case 'seat2':
    case 'seat3':
    case 'seat4':
      return trainSeatBox(part, width, height);
    case 'counter':
    case 'table':
      return mcdonaldsLayout(width, height)[part];
    case 'fridge':
    case 'stove':
    case 'sink':
    case 'wallCabinet':
    case 'baseCabinet':
    case 'chair1':
    case 'chair2':
    case 'chair3':
      return kitchenThingBox(part, width, height);
    case 'toilet':
    case 'washbasin':
    case 'washCabinet':
      return toiletThingBox(part, width, height);
  }
}

function discsOverlap(one: ButtonPlace, two: ButtonPlace, gap = 0): boolean {
  return Math.hypot(one.x - two.x, one.y - two.y) < one.radius + two.radius + gap;
}

// straight up or down first, so that the hand stays over its thing; else the nearest free place around it
function freeHandPlace(home: ButtonPlace, covers: readonly ButtonPlace[], others: readonly ButtonPlace[], width: number, height: number): ButtonPlace {
  const isFree = (place: ButtonPlace): boolean => place.x >= place.radius && place.x <= width - place.radius &&
    place.y >= place.radius && place.y <= height - place.radius &&
    covers.every((cover) => !discsOverlap(place, cover, HAND_GAP)) && others.every((other) => !discsOverlap(place, other));
  const reach = Math.max(width, height);
  for (let distance = HAND_MOVE_STEP; distance <= reach; distance += HAND_MOVE_STEP) {
    for (const dy of [-distance, distance]) {
      if (isFree({ ...home, y: home.y + dy })) return { ...home, y: home.y + dy };
    }
  }
  for (let distance = HAND_MOVE_STEP; distance <= reach; distance += HAND_MOVE_STEP) {
    for (let step = 0; step < HAND_MOVE_ANGLES; step += 1) {
      const angle = (2 * Math.PI * step) / HAND_MOVE_ANGLES;
      const place = { ...home, x: home.x + distance * Math.sin(angle), y: home.y - distance * Math.cos(angle) };
      if (isFree(place)) return place;
    }
  }
  return home;
}

// the name of the hand of a thing, so that a test finds a hand that moved off the attack and defense buttons
export function handButtonName(part: HandName): string {
  return `hand ${part}`;
}

export function handPlace(part: HandName, width: number, height: number, room?: RoomName): ButtonPlace {
  const box = handPartBox(part, width, height, room);
  const share = isStored(part) ? STORED[part].place : HAND_SHARES[part];
  return { x: box.x + (part === 'kimono' ? HAND_SHARES.wardrobe.x : share.x) * box.width, y: box.y + share.y * box.height, radius: handRadius(width, height) };
}


function drawHand(drawing: Phaser.GameObjects.Graphics, isCrossedOut: boolean): void {
  // the palm, the fingers and the thumb lie side by side: where two of them overlap, the hand would be darker
  drawing.fillStyle(BLACK_COLOR).fillRoundedRect(-17, HAND_PALM_TOP, 36, 32, { tl: 0, tr: 0, bl: 12, br: 12 });
  for (const [x, y] of HAND_FINGERS) {
    drawing.fillRoundedRect(x, y, 8, HAND_PALM_TOP - y, { tl: 4, tr: 4, bl: 0, br: 0 });
  }
  drawing.beginPath().moveTo(-17, 5.5).arc(-26, 2, 4.5, -0.72, -0.72 - Math.PI, true).lineTo(-17, 18).closePath().fillPath();
  if (isCrossedOut) {
    for (const [lineWidth, color] of [
      [14, WHITE_COLOR],
      [8, CROSSED_HAND_COLOR],
    ] as const) {
      drawing.lineStyle(lineWidth, color).lineBetween(-30, -30, 30, 30);
    }
  }
}

type WarmUpPersonParams = Size & Pick<PersonPlace, 'carried' | 'kimonoOn'> & { readonly heightShare: number; readonly viewOffset: number };

function showWarmUpPerson(
  person: RoomPerson,
  { x, floorLine, sizeShare, motion, roll }: WarmUpPerson,
  { width, height, heightShare, carried, kimonoOn, viewOffset }: WarmUpPersonParams,
): void {
  const scale = sizeShare * roomScale(width, height);
  const size = scale * heightShare * PERSON_SIZE;
  const middleX = (CLUB_TRAINING_X + x) * roomScale(width, height) - viewOffset;
  const floorY = (height * floorLine) / ROOM_HEIGHT;
  const onFeet = { x: middleX - size / 2, y: floorY - size, angle: 0 };
  const place = roll === undefined ? onFeet : rollPlace({ turns: roll, size, middleX, floorY });
  person.setDepth(warmUpDepth(floorLine));
  person.show({ ...place, size, rest: undefined, floorPose: roll === undefined ? undefined : rollPose(roll), carried, kimonoOn }, motion, scale);
}

export class TrainingScene extends Phaser.Scene {
  private onFrame: (delta: number) => void = () => undefined;
  private readonly heldKeys = new Set<GameKey>();
  private readonly heldControls = new Set<string>();
  private heldKeyCtrl = false;
  private readonly heardKeyEvents = new WeakSet<KeyboardEvent>();
  private onKeyPress: (key: GameKey) => void = () => undefined;

  constructor(private readonly gameplay?: SceneGameplay) {
    super(TRAINING_SCENE_KEY);
  }

  private clearHeldKeys(): void {
    this.heldKeys.clear();
    this.heldControls.clear();
    this.heldKeyCtrl = false;
  }

  private isCtrlHeld(): boolean {
    return this.heldControls.size > 0 || this.heldKeyCtrl;
  }

  // Phaser's key captures stay out: they also hold in the setup screen, and would keep a space out of its name fields
  init({ from }: RoomData = {}): void {
    // a key held through a door stays held; one let go on another screen was never heard
    if (from === undefined) {
      this.clearHeldKeys();
    }
    // the things of the room before are gone, and those of this one load first
    this.onKeyPress = () => undefined;
    const letGo = (): void => this.clearHeldKeys();
    const onKey = (event: KeyboardEvent): void => {
      // with several events in one frame, Phaser gives the earlier ones again
      if (this.heardKeyEvents.has(event)) {
        return;
      }
      this.heardKeyEvents.add(event);
      // macOS tells nothing of a key let go while Cmd is down
      if (event.key === 'Meta') {
        letGo();
        return;
      }
      if (isControlKey(event)) {
        const controlId = event.code || 'Control';
        if (event.type === 'keyup') {
          this.heldControls.delete(controlId);
          if (!event.ctrlKey) {
            this.heldControls.clear();
            this.heldKeyCtrl = false;
          }
        } else if (!event.repeat && !event.altKey && !event.metaKey && !isTypingTarget(event.target)) {
          this.heldControls.add(controlId);
        }
        return;
      }
      const key = gameKey(event);
      if (key === undefined) {
        return;
      }
      if (event.type === 'keyup') {
        this.heldKeys.delete(key);
        if (!event.ctrlKey) {
          this.heldKeyCtrl = false;
        }
      } else if (isGameKeyPress(event)) {
        if (!event.repeat) {
          this.heldKeys.add(key);
          if (key === 'left' || key === 'right') {
            this.heldKeyCtrl = event.ctrlKey;
          }
          this.onKeyPress(key);
        } else if ((key === 'left' || key === 'right') && this.heldKeys.has(key)) {
          this.heldKeyCtrl = event.ctrlKey;
        }
      }
    };
    this.input.keyboard?.on('keydown', onKey).on('keyup', onKey);
    this.game.events.on('blur', letGo);
    this.events.once('shutdown', () => this.game.events.off('blur', letGo));
  }

  preload(): void {
    const character: Character | undefined = this.registry.get(CHARACTER_REGISTRY_KEY);
    const variants = character === undefined ? [] : GENDERS.flatMap((gender) => [3, 8, 15, 20, 35, 50].map((age) => ({ ...character, gender, age })));
    // the pictures of all rooms, each once: the floor of the player's room is also in the hall
    const pictures = new Map(ROOMS.flatMap((room) => (variants.length === 0 ? [character] : variants).flatMap((variant) => roomPictures(room, variant))).map((picture) => [picture.asset.key, picture]));
    const loaded = new Set<string>();
    const loadAt = ({ key, url }: Picture, { width, height }: Size): void => {
      if (!loaded.has(key)) {
        loaded.add(key);
        this.load.svg(key, url, { width: (width > 2000 ? 1 : RASTER_SCALE) * width, height: (width > 2000 ? 1 : RASTER_SCALE) * height });
      }
    };
    for (const { asset, size } of pictures.values()) {
      loadAt(asset, size);
    }
    for (const pet of PETS) {
      for (const { part, asset } of hallPictures(pet)) {
        loadAt(asset, HALL_SIZES[part]);
      }
    }
    for (const { picture } of Object.values(HALL_WALKING_PETS)) {
      loadAt(picture, HALL_SIZES.pet);
    }
    for (const person of [...variants, ...CLASSMATES]) {
      for (const picture of [...Object.values(PERSONS[person.gender]), ...personLayers(person).map(({ picture }) => picture)]) {
        loadAt({ key: roomKey(picture), url: picture.url }, { width: PERSON_SIZE, height: PERSON_SIZE });
      }
    }
    for (const gender of GENDERS) {
      for (const picture of [...Object.values(PERSONS[gender]), ...DETAIL_PICTURES[gender].map(({ asset }) => asset), WORN_BELT_WHITE, WORN_BELT_GREY_WHITE, UNIFORM_FRONT, UNIFORM_SITTING, UNIFORM_MOVING_FRONT, UNIFORM_MOVING_SIDE]) {
        loadAt({ key: roomKey(picture), url: picture.url }, { width: PERSON_SIZE, height: PERSON_SIZE });
      }
    }
    for (const [front, side] of [[WORN_BELT_WHITE, WORN_BELT_WHITE_SIDE], [WORN_BELT_GREY_WHITE, WORN_BELT_GREY_WHITE_SIDE]] as const) {
      loadAt({ key: roomKey(side), url: side.url }, { width: PERSON_SIZE, height: PERSON_SIZE });
      this.events.once('create', () => {
        const texture = this.textures.get(roomKey(front));
        if (!texture.has('side')) {
          const source = new Phaser.Textures.TextureSource(texture, this.textures.get(roomKey(side)).getSourceImage());
          texture.source.push(source);
          texture.add('side', texture.source.length - 1, 0, 0, source.width, source.height);
        }
      });
    }
    for (const variant of variants) {
      loadAt(bedPictures(variant).blanket, ROOM_BOXES.bed);
    }
    loadAt(BJJ_COACH, { width: PERSON_FRAME, height: PERSON_FRAME });
    for (const picture of Object.values(BJJ_MOVE_PICTURES)) {
      loadAt(picture, { width: 240, height: 140 });
    }
    const language = loadLanguage();
    for (const { key, url } of [KNOCK, TRAINER_HELLO[language], TRAINER_START[language], ...GENDERS.map((gender) => TRAINER_LATE[language][gender]), BACKGROUND_MUSIC, ...Object.values(LOCATION_SOUNDS), ...Object.values(BJJ_SPEECH[language])]) {
      this.load.audio(key, url);
    }
    for (const picture of PASSENGERS) {
      loadAt(picture, PASSENGER_SIZE);
    }
    for (const picture of Object.values(PASSENGER_WALKS)) {
      loadAt(picture, PASSENGER_WALK_SIZE);
    }
    for (const { picture } of STREET_DOGS) {
      loadAt(picture, STREET_DOG_SIZE);
    }
    loadAt(DOOR_OPEN, DOOR_BOX);
    loadAt(TOILET_DOOR_OPEN, TOILET_DOOR_BOX);
    loadAt(LIFT_DOORS_OPEN, DOOR_BOX);
    loadAt(HOUSE_DOOR_OPEN, DOOR_BOX);
    loadAt(CLUB_DOOR_OPEN, DOOR_BOX);
    loadAt(MCDONALDS_OPEN, METRO_SIZES.restaurant);
    loadAt(MCDONALDS_DOOR_OPEN, DOOR_BOX);
    loadAt(SCHOOL_BUILDING_OPEN, SCHOOL_SIZE);
    loadAt(SHOP_BUILDING_OPEN, SHOP_SIZE);
    for (const { picture } of SHOP_GOODS) loadAt(picture, { width: DISH_SIZE, height: DISH_SIZE });
    for (const picture of Object.values(DISH_PICTURES)) {
      loadAt(picture, { width: DISH_SIZE, height: DISH_SIZE });
    }
    loadAt(WARDROBE_OPEN, TOILET_SIZES.wardrobe);
    loadAt(LIFT_LANDING, LANDING_SIZE);
    loadAt(BEDSIDE_TABLE_OPEN, ROOM_BOXES.bedsideTable);
    loadAt(bedPictures(character).blanket, ROOM_BOXES.bed);
    loadAt(HEART, { width: HEART_SIZE, height: HEART_SIZE });
    loadAt(STAR, { width: HEART_SIZE, height: HEART_SIZE });
    loadAt(TOILET_OPEN, { width: 100, height: 140 });
    loadAt(BATH_FRONT, TOILET_SIZES.bath);
    for (const { openPicture, size } of Object.values(BUILT_IN)) {
      loadAt(openPicture, size);
    }
    for (const { picture, size } of Object.values(STORED)) {
      loadAt({ key: roomKey(picture), url: picture.url }, { width: size, height: size });
    }
  }

  create({ room = 'bedroom', from, carried: broughtItem, inventory: broughtInventory, hydration: broughtHydration, kimonoOn: wornKimono = false, outfit: wornOutfit, late = false, cooking: startedCooking, order: startedOrder, arrival: startedArrival, schoolFrom: enteredSchoolFrom, shopFrom: enteredShopFrom, sharedTrain: enteredTrain, schoolArea = 'hall', schoolEntry }: RoomData = {}): void {
    const schoolFrom = enteredSchoolFrom ?? (from === 'street' ? 'street' : 'avlabariStreet');
    const shopFrom = enteredShopFrom ?? (from === 'street' ? 'street' : 'varketiliStreet');
    let character: Character | undefined = this.registry.get(CHARACTER_REGISTRY_KEY);
    const configured: SceneGameplay | undefined = this.gameplay ?? this.registry.get(SCENE_GAMEPLAY_KEY);
    const managed = configured?.kind === 'managed' ? configured.session : undefined;
    let managedOwner: OwnerSnapshot | undefined;
    let localCombat: CombatState = this.registry.get('combat-loadout') ?? DEFAULT_COMBAT;
    let practiceID = 0;
    let heldCombatTarget: number | undefined;
    const combatTargetMark = managed === undefined ? undefined : this.add.graphics().setDepth(-1);
    let combatControls: ReturnType<typeof addCombatControls> | undefined;
    const combatRequests = new Set<number>();
    const currentCombat = (): CombatState => {
      if (managed === undefined) return localCombat;
      const combat = managed.owner()?.core.combat ?? DEFAULT_COMBAT;
      const authority = managed.authority();
      return authority.kind === 'ready' ? combat : { attack: combat.attack, defense: combat.defense };
    };
    // a position between exchanges keeps the fighter busy as an exchange does
    const combatActive = (): boolean => { const { active, hold } = currentCombat(); return active !== undefined || hold !== undefined; };
    let ownerMotion: OwnerMotion | undefined;
    const pendingActions = new Set<number>();
    const pendingIntents = new Map<number, GameplayIntent>();
    let lastMoveMs = 0;
    let inputMs = 0;
    let lastDirection = 0;
    let lastRunning = false;
    let lastAuthority: string | undefined;
    let pendingResume = false;
    let resumeRequest: number | undefined;
    let pendingProfileEdit: OwnerSnapshot['profile'] | undefined;
    let editProfileRequest: number | undefined;
    let managedHousehold: { readonly slot: InventorySlot; readonly kind: HouseholdActivity; readonly elapsedMs: number } | undefined;
    let managedHydrationSuspended = false;
    let hydrationContinueRequest: number | undefined;
    let isaniShopRequest: number | undefined;
    let lastIllnessSequence = -1;
    let lastClubPhase: OwnerSnapshot['core']['club']['phase'] | undefined;
    const managedReady = (): boolean => {
      if (managed === undefined) return true;
      const authority = managed.authority();
      const owner = managed.owner();
      return authority.kind === 'ready' && owner !== undefined && authority.generation === owner.generation && !owner.paused;
    };
    const submit = (intent: GameplayIntent, movement = false): number | undefined => {
      if (managed === undefined || (!movement && pendingActions.size > 0)) return undefined;
      const request = managed.sendIntent(intent);
      if (request !== undefined && !movement) { pendingActions.add(request); pendingIntents.set(request, intent); }
      return request;
    };
    if (managed !== undefined && character !== undefined) {
      managed.initialize({ soloTimeMs: this.registry.get(GAME_CLOCK_KEY)?.totalMs() ?? 480000,
        profile: { gender: character.gender, age: character.age, kimono: character.kimono, belt: character.belt, homeStop: homeStopOf(character), floor: character.floor },
        inventory: broughtInventory ?? emptyInventory() });
      managed.start();
    }
    const audio: GameAudio | undefined = this.registry.get(GAME_AUDIO_KEY);
    audio?.enterRoom(room);
    let inSettings = false;
    const pictures = roomPictures(room, character).map(({ part, asset, place }) => {
      const tiles: Phaser.GameObjects.Image[] = [];
      return {
        part,
        asset,
        place,
        image: this.add.image(0, 0, asset.key).setOrigin(0).setDepth(DEPTHS[part]),
        tiles,
      };
    });
    const streetEnds = sightStation(room) === undefined ? undefined : this.add.graphics().setDepth(DEPTHS.frontage);
    let heightShare = character === undefined ? 1 : characterLook(character.gender, character).heightShare;
    let person = character === undefined ? undefined : this.addPerson(character);
    let homeStop = homeStopOf(character ?? {});
    let streetDogs = addStreetDogs(this, room === 'street' ? homeStop : streetStation(room) ?? sightStation(room));
    let streetElapsedMs = 0;
    const buttons = character === undefined ? [] : BUTTON_NAMES.map((name) => ({ name, ...this.addButton(name) }));
    const passengers = isTrain(room) ? addTrainPassengers(this, managed === undefined ? boardPassengers(Math.random) : new Map()) : undefined;
    // nothing in the cabin takes a tap: its doors open at the end of the ride
    const hasHands = character !== undefined && room !== 'lift';
    const handParts: readonly HandName[] = hasHands
      ? [
          ...pictures.map(({ part }) => part).filter(isHandPart).filter(() => room !== 'school98' || schoolArea === 'hall'),
          ...(room === 'isaniSight' ? ['shopping' as const] : []),
          ...(FURNITURE_HANDS[room] ?? []),
          ...(isTrain(room) ? TRAIN_SEATS : []),
        ]
      : [];
    let outfit = outfitOf({ kimonoOn: wornKimono, outfit: wornOutfit });
    let kimonoOn = outfit === 'kimono';
    // only until a late player has done all of them
    let pushUps: PushUps | undefined = room === 'club' && late ? NO_PUSH_UPS : undefined;
    let lesson: BjjLesson | undefined;
    let phoneMove: BjjMove | undefined;
    let phone: PhoneView | undefined;
    let school: SchoolVisit | undefined;
    let schoolTransition: { readonly area: SchoolArea; readonly ms: number } | undefined;
    let meetingSuspended = false;
    let greetingMs: number | undefined;
    let greetingVoice: Phaser.Sound.BaseSound | undefined;
    const trainerVoices: Phaser.Sound.BaseSound[] = [];
    let practiceReady = false;
    let warmUp: RoomWarmUp | undefined;
    let gatheringMs = 0;
    let lessonPresentationMs = 0;
    let viewOffset = 0;
    const isWarmingUp = (): boolean => warmUp !== undefined && !warmUp.isOver;
    // those who have come in, in the order of CLASSMATES
    const classmates: RoomPerson[] = [];
    const gameClock = (): GameClock | undefined => this.registry.get(GAME_CLOCK_KEY);
    const membership: Meeting & Partial<Pick<GameSession, 'start' | 'setName'>> | undefined = this.registry.get(MEETING_KEY);
    let hydration = broughtHydration ?? newTrainingHydration();
    let hydrationSample = gameClock()?.worldTime().elapsedMs;
    let hydrationViewVisible = this.scale.width > 0 && this.scale.height > 0;
    const trainingActivity = (): boolean => room === 'club' && (lesson?.active === true || hydration.phase === 'recovering');
    const synchronizeHydration = (): boolean => {
      if (managed !== undefined) return false;
      if (room !== 'club' || inSettings || meetingSuspended || !hydrationViewVisible) return false;
      const now = gameClock()?.worldTime().elapsedMs;
      const elapsed = now === undefined || hydrationSample === undefined ? 0 : Math.max(0, now - hydrationSample);
      hydrationSample = now;
      if (!trainingActivity()) return false;
      const advanced = advanceTrainingHydration(hydration,
        hydration.phase === 'recovering' && !lesson?.active ? Math.min(elapsed, hydration.remainingMs) : elapsed);
      hydration = advanced.state;
      if (advanced.becameUnwell) {
        showNotice('dehydrated');
        clearAllMotion();
        motion = { ...AT_REST, offset: motion.offset };
      }
      return advanced.missedMs > 0 || advanced.becameUnwell;
    };
    const waterStatus = character === undefined || room !== 'club' ? undefined : this.add.text(0, 0, '', {
      fontFamily: 'sans-serif', color: '#000000', backgroundColor: '#ffffff', align: 'center',
    }).setOrigin(0.5, 0).setDepth(2).setVisible(false);
    let waterStatusLayout = '';
    let doors = doorsOf(room, homeStop, { schoolFrom, shopFrom });
    const shopBlocked = (): boolean => managed === undefined && membership !== undefined;
    const shopSourceOf = (sku: ShopSku): ShopSource => sku === 'waterBottle' ? 'varketiliShop.water' : `varketiliShop.${sku}`;
    const barredBy = ({ leadsTo, needsOutdoor = false }: RoomDoor): Notice | undefined => {
      if (shopBlocked() && (room === 'varketiliShop' || leadsTo === 'varketiliShop')) return 'shopUnavailable';
      if (school?.seat !== undefined) return 'getUp';
      if (school?.shown) return 'closePractice';
      if (pushUps !== undefined) {
        return 'doPushUps';
      }
      if (isWarmingUp()) {
        return 'finishWarmUp';
      }
      if (lesson?.active) {
        return 'closePractice';
      }
      if (needsOutdoor && !clothingEligibility(outfit).outdoor) return 'outdoorClothes';
      if (leadsTo === 'school98' && !clothingEligibility(outfit).school) return 'schoolUniform';
      if (leadsTo === 'club' && !clothingEligibility(outfit).training) return 'putOnKimono';
      return leadsTo === 'club' && clubDoorState(gameClock()) === 'barred' ? 'noTraining' : undefined;
    };
    const isPartBarred = (part: HandName): boolean => doors.some((door) => door.part === part && barredBy(door) !== undefined);
    const crossedParts = new Set(handParts.filter(isPartBarred));
    const hands: Hand[] = handParts.map((part) => ({ part, ...this.addHandButton(part, crossedParts.has(part)) }));
    const language = loadLanguage();
    const authorityNotice = managed === undefined ? undefined : this.add.text(0, 0, AUTHORITY_UNAVAILABLE[language], { fontFamily: 'sans-serif', fontSize: '16px', color: '#000000', backgroundColor: '#ffffff' }).setOrigin(0.5, 0).setDepth(10).setVisible(false);
    let authorityNoticeMs = 0;
    const showAuthorityUnavailable = (): void => { authorityNoticeMs = 5000; authorityNotice?.setVisible(true); };
    const held = { left: new Set<unknown>(), right: new Set<unknown>() };
    const activePointers = new Map<unknown, { direction: 'left' | 'right'; downAtMs: number; running: boolean; invalidated: boolean }>();
    let lastTap: { readonly direction: 'left' | 'right'; readonly upAtMs: number } | undefined;
    let isRunning = false;
    let sceneElapsedMs = 0;
    const pointerNow = (pointer?: Phaser.Input.Pointer): number => {
      if (typeof this.time?.now === 'number') return this.time.now;
      if (typeof pointer?.time === 'number') return pointer.time;
      if (typeof pointer?.event?.timeStamp === 'number') return pointer.event.timeStamp;
      return sceneElapsedMs;
    };
    const clearPointerMotion = (): void => {
      held.left.clear();
      held.right.clear();
      activePointers.clear();
      lastTap = undefined;
      isRunning = false;
    };
    const clearAllMotion = (): void => {
      clearPointerMotion();
      this.clearHeldKeys();
    };
    const exterior = streetContext(room, homeStop) !== undefined;
    // the side of the last walk
    let facing: Facing = 1;
    // this player's character while it is in a BJJ exchange, in window pixels
    let fighter: CombatFighter | undefined;
    let motion: PersonMotion = { ...AT_REST, offset: room === 'club'
      ? CLUB_TRAINING_X + DOOR_BOX.x - BESIDE_DOOR_GAP - PERSON_SIZE * heightShare * PERSON_DRAWN_SHARE / 2
      : startOffset(this.scale.width, this.scale.height, { heightShare, room, from, homeStop, schoolFrom, shopFrom }) };
    if (room === 'school98' && from === 'school98') {
      const { width, height } = this.scale;
      const scale = roomScale(width, height);
      if (scale > 0) {
        const boxes = schoolRoomBoxes(width, height);
        const entry = schoolArea === 'hall' && schoolEntry !== undefined && schoolEntry !== 'hall' ? boxes[schoolEntry] : boxes.hall;
        const center = entry.x + entry.width / 2 > width / 2 ? entry.x - 40 * scale : entry.x + entry.width + 40 * scale;
        const playerBox = personBox(width, height, heightShare);
        motion = { ...motion, offset: (center - playerBox.x - playerBox.width / 2) / scale };
      }
    }
    // undefined while the person stands
    let rest: RestPart | undefined;
    // the blanket or the foam, only while the person lies under it
    let cover: Phaser.GameObjects.Image | undefined;
    const openHolders = new Map<HolderPart, OpenHolder>();
    const itemCues = new Map<HandName, { readonly card: Phaser.GameObjects.Rectangle; readonly icon: Phaser.GameObjects.Graphics; readonly text: Phaser.GameObjects.Text; readonly link: Phaser.GameObjects.Graphics; place: ButtonPlace }>();
    let inventory = broughtInventory ?? (broughtItem === undefined || broughtItem === 'waterBottle' ? emptyInventory() : takeItem(emptyInventory(), { item: broughtItem, ...((broughtItem in ITEM_SOURCES) ? { sourceId: ITEM_SOURCES[broughtItem as ItemPart] } : {}) }).inventory);
    let carried = inventory.selected === undefined ? undefined : inventory.slots[inventory.selected]?.item;
    // only while the character eats the thing in its hand
    let eatenMs = inventory.using?.kind === undefined ? inventory.using?.elapsedMs : undefined;
    // a dish is on the stove, or in the hand, until the character has eaten it
    const ownedDish = inventory.slots.find((entry) => entry?.sourceId === ITEM_SOURCES.pie || entry?.sourceId === ITEM_SOURCES.cookedPasta)?.item;
    let cooking = startedCooking ?? (ownedDish === 'pie' || ownedDish === 'cookedPasta'
      ? { dish: ownedDish, startedMs: (gameClock()?.totalMs() ?? 0) - COOKING_MS, rebaseMs: gameClock()?.rebaseMs() ?? 0 }
      : undefined);
    const retainedRide = isTrain(room) && startedArrival?.train === room ? startedArrival : undefined;
    let arrival = isTrain(room) ? undefined : startedArrival;
    // only when it is ready
    let dish: StoredItem | undefined;
    let cookingCount: Phaser.GameObjects.Text | undefined;
    let toiletOpen: Phaser.GameObjects.Image | undefined;
    // only while the character washes its hands
    let wash: { readonly part: WashPart; readonly ms: number; readonly drawing: Phaser.GameObjects.Graphics } | undefined;
    // only while the pet is stroked
    let strokedMs: number | undefined;
    let hearts: readonly Phaser.GameObjects.Image[] = [];
    let petElapsedMs = 0;
    const petLegs = room === 'hall' ? {
      back: this.add.graphics().setDepth(-0.21).setVisible(false),
      front: this.add.graphics().setDepth(-0.19).setVisible(false),
    } : undefined;
    const initialLift = managed?.owner()?.place.lift;
    let trip = character === undefined ? undefined : initialLift === undefined ? liftTrip(room, from, character.floor)
      : { from: initialLift.fromFloor, to: initialLift.toFloor };
    const lift = trip === undefined ? undefined : this.addLift((width, height) => managed === undefined ? 0
      : shownDoorBox('door', width, height).x - doorBox(width, height).x);
    const meal = { order: startedOrder ?? NO_ORDER };
    const visit = room === 'mcdonalds' && character !== undefined ? startMcDonaldsVisit(this, TEXTS[language].mcdonalds, {
      state: meal,
      accept: (item) => acquire({ item }),
      nearTable: () => !inSettings && !meetingSuspended && rest === undefined && (managed === undefined
        ? isAtHand('table', { width: this.scale.width, height: this.scale.height, heightShare, offset: motion.offset })
        : isHandShown('table')),
      ...(managed === undefined ? {} : {
        managed: {
          open: () => { if (managedReady() && !inSettings) submit({ kind: 'restaurant', action: 'open' }); },
          close: () => { if (managedReady() && !inSettings) submit({ kind: 'restaurant', action: 'close' }); },
          toggle: (dish) => { if (managedReady() && !inSettings) submit({ kind: 'restaurant', action: 'toggle', dish }); },
          order: () => { if (managedReady() && !inSettings) submit({ kind: 'restaurant', action: 'order' }); },
          eatNext: () => { if (managedReady() && !inSettings) submit({ kind: 'restaurant', action: 'eatNext' }); },
          takeaway: () => { if (managedReady() && !inSettings) submit({ kind: 'restaurant', action: 'takeaway' }); },
        },
      }),
    }) : undefined;
    const releaseShopInput = (): void => {
      clearAllMotion();
      motion = { ...motion, direction: 0, walkedMs: 0 };
    };
    const shopCatalogue = room === 'varketiliShop' && character !== undefined ? addShopCatalogue(this, TEXTS[language].shop, () => {
      releaseShopInput();
      layOut(this.scale.width, this.scale.height);
    }, {
      unavailable: shopBlocked(),
      isOwned: (sku) => inventory.slots.some((entry) => entry?.sourceId === shopSourceOf(sku)),
      buy: (sku) => {
        if (managed !== undefined) {
          if (!managedReady() || inSettings) return false;
          return submit({ kind: 'shop-buy', sku }) !== undefined;
        }
        if (shopBlocked()) { showNotice('shopUnavailable'); return false; }
        if (inventory.using !== undefined) { showNotice('inventoryBusy'); return false; }
        if (sku === 'waterBottle') return acquire({ item: 'waterBottle', sourceId: 'varketiliShop.water', remainingSips: WATER_BOTTLE_SIPS });
        return acquire({ item: sku, sourceId: shopSourceOf(sku) });
      },
      returnItem: (sku) => {
        const sourceId = shopSourceOf(sku);
        if (managed !== undefined) {
          if (!managedReady() || inSettings) return false;
          if (sku === 'waterBottle') { showNotice('waterReturnRefused'); return false; }
          return submit({ kind: 'shop-return', sourceId }) !== undefined;
        }
        if (shopBlocked()) { showNotice('shopUnavailable'); return false; }
        if (inventory.using !== undefined) { showNotice('inventoryBusy'); return false; }
        if (sku === 'waterBottle') { showNotice('waterReturnRefused'); return false; }
        const next = returnItem(inventory, sourceId);
        if (next === inventory) return false;
        changeInventory(next);
        return true;
      },
    }) : undefined;
    const shop = room === 'isaniShopping' && character !== undefined ? startShopVisit(this, TEXTS[language].shop, TEXTS[language].inventory, {
      acquire: (entry) => {
        if (managed !== undefined) {
          if (!managedReady() || inSettings) return false;
          if (managedOwner?.inventory.using !== undefined) { showNotice('inventoryBusy'); return false; }
          const targetId = entry.item === 'apple' ? 'shopApple' : entry.item === 'milk' ? 'shopMilk' : undefined;
          if (targetId === undefined) return false;
          const req = submit({ kind: 'use-target', targetId });
          if (req === undefined) return false;
          isaniShopRequest = req;
          return false;
        }
        return acquire(entry);
      },
      onChange: () => layOut(this.scale.width, this.scale.height),
    }) : undefined;
    const bar = character === undefined ? undefined : addInventoryBar(this, TEXTS[language], (slot) => {
      if (combatActive() || combatControls?.opened()) { showNotice('combatBusy'); return false; }
      if (shopCatalogue?.isOpen() || shop?.isOpen()) return false;
      if (managed !== undefined) {
        if (!managedReady() || inSettings) return false;
        if (managedHousehold !== undefined) { showNotice('inventoryBusy'); return false; }
        submit({ kind: 'select-slot', slot });
        return true;
      }
      if (room === 'varketiliShop' && shopBlocked()) return false;
      if (meetingSuspended || opened !== undefined) return false;
      if (phoneMove !== undefined) { showNotice('closePhone'); return false; }
      if (inventory.using !== undefined) { showNotice('inventoryBusy'); return false; }
      if (inventory.selected === slot && inventory.slots[slot] !== undefined) {
        const { selected: _selected, ...retained } = inventory;
        changeInventory(retained);
      } else {
        changeInventory(selectInventorySlot(inventory, slot));
      }
      layOut(this.scale.width, this.scale.height);
      return true;
    });
    const outdoor = room === 'street' && character !== undefined ? {
      item: 'apple' as const,
      image: this.add.image(0, 0, roomKey(STORED.apple.picture)).setDepth(DEPTHS.furniture),
      hand: { part: 'streetApple' as const, ...this.addHandButton('streetApple') },
    } : undefined;
    const tunnel = isTrain(room) ? this.addTunnel() : undefined;
    let sharedTrain = enteredTrain !== undefined && (enteredTrain.rebaseMs ?? 0) === (gameClock()?.rebaseMs() ?? 0) ? enteredTrain : undefined;
    const retainedCarriage = isTrain(room) ? `ride-${Array.from(globalThis.crypto.getRandomValues(new Uint32Array(3)), (value) => value.toString(16).padStart(8, '0')).join('')}` : '';
    const originStop = enteredTrain !== undefined || retainedRide?.originStop === true;
    const boardedAt = retainedRide !== undefined ? retainedRide.boardedAt : enteredTrain !== undefined ? undefined : isTrain(room) ? trainStations(room).find((station) => station === from) : undefined;
    let boardingTrain: SharedTrain | undefined;
    let boardingArrival: RoomData['arrival'];
    let metroMoment: MetroMoment = { rideMs: 0, boardedAt, dayMs: undefined };
    let hasOpenTrain = false;
    let sign: RoomSign | undefined;
    // of real time, in the lift and behind the windows of a train; there faster on a seat
    let rideMs = initialLift === undefined ? 0 : Math.max(0, Math.abs(initialLift.toFloor - initialLift.fromFloor) * 1000 - initialLift.remainingMs);
    // the door after the tap on it, and the time since then
    let opened: { readonly door: RoomDoor; readonly ms: number; readonly late?: boolean } | undefined;
    let isClubOpen = false;
    const speech = room === 'club' && character !== undefined ? addSpeech(this, BUTTON_DEPTH) : undefined;
    let shownFood: Food | undefined;
    let foodButton: (Button & { readonly icon: Phaser.GameObjects.Graphics }) | undefined;
    let pushUpButton = pushUps === undefined || character === undefined ? undefined : this.addPushUpButton();
    const imageOf = (part: PicturePart | HolderPart | DoorPart): Phaser.GameObjects.Image | undefined => pictures.find((picture) => picture.part === part)?.image;
    const clubBox = (part: ClubPart, width: number, height: number): Box => {
      const box = clubLayout(width, height)[part];
      return { ...box, x: part === 'door'
        ? (CLUB_TRAINING_X + DOOR_BOX.x) * roomScale(width, height) - viewOffset
        : CLUB_TRAINING_X * roomScale(width, height) + box.x - roomLeft(width, height) - viewOffset };
    };
    const shownDoorBox = (part: DoorPart, width: number, height: number): Box => {
      if (room === 'club' && part === 'door') return clubBox('door', width, height);
      if (!exterior || part === 'toiletDoor') {
        const box = DOOR_PLACES[part](width, height);
        return managed === undefined && room !== 'school98' ? box
          : { ...box, x: roomLeft(width, height) + DOOR_PLACES[part](ROOM_WIDTH, ROOM_HEIGHT).x * roomScale(width, height) };
      }
      const box = projectStreet(streetBox(room, part), { width, height, offset: viewOffset });
      if (part === 'restaurant') return { x: box.x + box.width * 156 / 400, y: box.y + box.height * 178 / 280, width: box.width * 88 / 400, height: box.height * 102 / 280 };
      if (part === 'school') return { x: box.x + box.width * 158 / 400, y: box.y + box.height * 168 / 280, width: box.width * 84 / 400, height: box.height * 112 / 280 };
      if (part === 'shop') return { x: box.x + box.width * SHOP_APERTURE.x / SHOP_SIZE.width, y: box.y + box.height * SHOP_APERTURE.y / SHOP_SIZE.height,
        width: box.width * SHOP_APERTURE.width / SHOP_SIZE.width, height: box.height * SHOP_APERTURE.height / SHOP_SIZE.height };
      if (part === 'leftDoor' && room !== 'street' && room !== 'clubStreet' && sightStation(room) === undefined || part === 'door' && room === 'street') {
        return { x: box.x + box.width * 225 / 600, y: box.y + box.height * 150 / 330, width: box.width * 150 / 600, height: box.height * 180 / 330 };
      }
      return box;
    };
    const shownPartBox = (part: HandName, width: number, height: number): Box => {
      if (managed !== undefined && exterior && part === 'streetApple') return projectStreet(streetBox(room, part), { width, height, offset: viewOffset });
      const box = handPartBox(part, width, height, room);
      if (managed === undefined || exterior || room === 'club') return box;
      return { ...box, x: roomLeft(width, height) + handPartBox(part, ROOM_WIDTH, ROOM_HEIGHT, room).x * roomScale(width, height) };
    };
    if (exterior) {
      const entry = doors.find(({ part, leadsTo }) => from === undefined ? part === 'leftDoor' : leadsTo === from);
      const part = from === 'varketiliShop' ? 'shop' : entry?.part ?? 'leftDoor';
      const box = shownDoorBox(part, ROOM_WIDTH, ROOM_HEIGHT);
      motion = { ...AT_REST, offset: box.x + viewOffset + box.width / 2 + (part === 'door' || part === 'restaurant' || part === 'shopping' ? -1 : 1) * (box.width / 2 + BESIDE_DOOR_GAP + PERSON_SIZE * heightShare * PERSON_DRAWN_SHARE / 2) };
      viewOffset = motion.offset * roomScale(this.scale.width, this.scale.height) - this.scale.width / 2;
    }
    // a hand that the fixed attack and defense buttons would cover moves to the nearest free place
    const clearOfCombat = (home: ButtonPlace, others: readonly ButtonPlace[], width: number, height: number): ButtonPlace => {
      const pair = combatPlaces(width, height);
      if (pair === undefined) return home;
      const covers = [pair.attack, pair.defense];
      if (!covers.some((cover) => discsOverlap(home, cover, HAND_GAP))) return home;
      const controls = [...BUTTON_NAMES.map((name) => shownButtonPlace(name, width, height)), pushUpButtonPlace(width, height)];
      return freeHandPlace(home, covers, [...controls, ...others], width, height);
    };
    const shownHandPlace = (part: HandName, width: number, height: number): ButtonPlace => clearOfCombat(
      homeHandPlace(part, width, height),
      allHands().filter((hand) => hand.part !== part).map((hand) => homeHandPlace(hand.part, width, height)),
      width, height,
    );
    const homeHandPlace = (part: HandName, width: number, height: number): ButtonPlace => {
      if (part === 'pet' && room === 'hall') {
        const { box, walking, stride } = hallPetPose(width, height, petElapsedMs);
        return { x: box.x + box.width / 2,
          y: box.y + box.height * (walking ? 0.15 : 0.5) - (walking && character?.pet === 'rabbit' ? 12 * roomScale(width, height) * Math.sin(stride / 2) ** 2 : 0),
          radius: handRadius(width, height) };
      }
      const target = managedOwner?.place.targets.find(({ id }) => id === part);
      if (target !== undefined) {
        if (exterior || room === 'club') {
          const scale = roomScale(width, height);
          return { x: target.centerX * scale - viewOffset,
            y: height * FLOOR_BOX.y / ROOM_HEIGHT + (target.centerY - FLOOR_BOX.y) * scale, radius: handRadius(width, height) };
        }
        const box = shownPartBox(part, width, height);
        const reference = handPartBox(part, ROOM_WIDTH, ROOM_HEIGHT, room);
        const scale = roomScale(width, height);
        return { x: box.x + (target.centerX - reference.x) * scale,
          y: part === 'washCabinet' ? box.y + box.height * HAND_SHARES.washCabinet.y
            : box.y + (target.centerY - reference.y) * scale, radius: handRadius(width, height) };
      }
      if (exterior && part === 'streetApple') {
        const box = handPartBox(part, width, height);
        const source = streetBox(room, part);
        return { x: (source.x + source.width / 2) * roomScale(width, height) - viewOffset, y: box.y + box.height / 2, radius: handRadius(width, height) };
      }
      if ((!exterior && room !== 'club') || !doors.some((door) => door.part === part)) return handPlace(part, width, height, room);
      const door = doors.find((door) => door.part === part);
      if (door === undefined) return handPlace(part, width, height, room);
      const box = shownDoorBox(door.part, width, height);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2, radius: handRadius(width, height) };
    };

    // from the first push-up to the end of the last one
    const isInPushUp = (): boolean => pushUps !== undefined && pushUps.done > 0;
    const isBusy = (): boolean => combatActive() || combatControls?.opened() === true || inSettings || meetingSuspended || phoneMove !== undefined || isInPushUp() || isWarmingUp() || lesson?.active === true || (room === 'club' && hydration.phase === 'recovering') || visit?.isMenuOpen() === true || shopCatalogue?.isOpen() === true || (room === 'varketiliShop' && shopBlocked()) || shop?.isOpen() === true || school?.shown === true || school?.seat !== undefined || schoolTransition !== undefined;
    const jump = (): boolean => {
      if (managed !== undefined) { if (managedReady() && !inSettings) submit({ kind: 'jump' }); return false; }
      if (rest !== undefined || isBusy()) return false;
      motion = startJump(motion);
      return true;
    };
    if (character !== undefined) { membership?.setName?.(character.name); membership?.start?.(); }
    const meeting: Meeting | undefined = isMeetingPlace(room, managed !== undefined) ? membership : undefined;
    if (!isMeetingPlace(room, managed !== undefined)) membership?.away();
    const others =
      meeting === undefined
        ? undefined
        : addOthers(meeting, {
            loadPerson: this.otherPersonLoader(),
            addPerson: (look) => this.addPerson(look),
            addHand: () => {
              const hand = this.addHandButton();
              hand.circle.setName('high-five-hand');
              return hand;
            },
            clearHand: (place) => clearOfCombat(place, allHands().filter(({ part }) => isHandShown(part)).map(({ part }) => shownHandPlace(part, this.scale.width, this.scale.height)), this.scale.width, this.scale.height),
            addStar: () => this.add.image(0, 0, STAR.key).setDepth(WASH_DEPTH),
            jump: managed === undefined ? jump : () => true,
            ...(managed === undefined ? {} : { requestFive: (id: number) => managed.giveFive(id) }),
          });
    const isHandShown = (part: HandName): boolean => {
      if (combatActive() || combatControls?.opened()) return false;
      if (shopCatalogue?.isOpen() || shop?.isOpen()) return false;
      if (phoneMove !== undefined) return false;
      if (managed !== undefined) {
        if (!managedReady() || inSettings || managedOwner === undefined) return false;
        const shown = shownHandPlace(part, this.scale.width, this.scale.height);
        if (shown.x < shown.radius || shown.x > this.scale.width - shown.radius || shown.y < shown.radius || shown.y > this.scale.height - shown.radius) return false;
        if (room === 'school98' && (schoolArea !== 'hall' || school?.shown)) return false;
        if (managedOwner.actor.seat !== undefined) return part === managedOwner.actor.seat;
        if (managedOwner.core.rest.kind !== 'none') return part === managedOwner.core.rest.kind;
        if (part === 'pet' && room === 'hall') {
          const scale = roomScale(this.scale.width, this.scale.height);
          return !meetingSuspended && managedOwner.core.transition === undefined && toLocalRoom(managedOwner.place.room)?.room === 'hall' &&
            character?.pet !== undefined && character.pet !== 'none' && scale > 0 &&
            Math.abs(roomLeft(this.scale.width, this.scale.height) + managedOwner.actor.worldX * scale - shownHandPlace(part, this.scale.width, this.scale.height).x) < scale * HAND_REACH
            && Math.abs(personMiddle(personSpot()) - shown.x) < scale * HAND_REACH;
        }
        if (part === 'stove' && managedOwner.core.cooking !== undefined) return false;
        if (room === 'mcdonalds' && (part === 'counter' || part === 'table') && visit?.isHandShown(part) !== true) return false;
        if (isTrainSeat(part)) {
          const seat = managedOwner.place.seats.find((candidate) => candidate.seat === part);
          if (seat === undefined || seat.anchor === undefined) return false;
          if (managedOwner.core.transition !== undefined || managedOwner.inventory.using !== undefined || managedOwner.actor.jumpMs !== 0) return false;
          if (seat.occupant !== 'empty') return false;
          return Math.abs(managedOwner.actor.worldX - seat.anchor.worldX) < HAND_REACH
            && Math.abs((ownerMotion?.motion.offset ?? managedOwner.actor.worldX) - seat.anchor.worldX) < HAND_REACH;
        }
        const target = managedOwner.place.targets.find(({ id }) => id === part);
        if (target === undefined || !target.enabled) return false;
        if (target.reachKind === 'drawnEdge') {
          const half = PERSON_SIZE * heightShare * PERSON_DRAWN_SHARE / 2;
          return [managedOwner.actor.worldX, ownerMotion?.motion.offset ?? managedOwner.actor.worldX].every((x) =>
            Math.max(0, Math.max(target.bounds.x - x, x - target.bounds.x - target.bounds.width) - half) < target.reach);
        }
        return Math.abs(managedOwner.actor.worldX - target.centerX) < target.reach
          && Math.abs((ownerMotion?.motion.offset ?? managedOwner.actor.worldX) - target.centerX) < target.reach;
      }
      if (room === 'varketiliShop' && part === 'shopCounter' && shopBlocked()) return false;
      if (room === 'school98' && (schoolArea !== 'hall' || school?.shown)) return false;
      if (rest !== undefined) {
        return part === rest;
      }
      if (part === 'pet' && room === 'hall') {
        return character?.pet !== undefined && character.pet !== 'none' && this.scale.width > 0 && this.scale.height > 0 &&
          Math.abs(personMiddle(personSpot()) - shownHandPlace(part, this.scale.width, this.scale.height).x) < roomScale(this.scale.width, this.scale.height) * HAND_REACH;
      }
      if (isTrainSeat(part) && passengers?.occupied(part)) {
        return false;
      }
      if (part === 'trainDoor' && !hasOpenTrain) {
        return false;
      }
      if (part === 'stove' && dish !== undefined) {
        return false;
      }
      if ((part === 'counter' || part === 'table') && visit?.isHandShown(part) !== true) {
        return false;
      }
      if (exterior) {
        const { x, radius } = shownHandPlace(part, this.scale.width, this.scale.height);
        return x >= radius && x <= this.scale.width - radius && Math.abs(personMiddle(personSpot()) - x) < HAND_REACH * roomScale(this.scale.width, this.scale.height);
      }
      if (room === 'club' && part === 'door') {
        return Math.abs(motion.offset - CLUB_TRAINING_X - DOOR_BOX.x - DOOR_BOX.width / 2) < HAND_REACH;
      }
      if (isStored(part) || part === 'bedsideCookies') {
        const spot = personSpot();
        const box = handPartBox(part, spot.width, spot.height);
        const scale = roomScale(spot.width, spot.height);
        const drawnHalf = PERSON_SIZE * heightShare * PERSON_DRAWN_SHARE * scale / 2;
        const item = isStored(part) ? part : 'cookies';
        const share = part === 'bedsideCookies' ? HAND_SHARES.bedsideCookies : STORED[item].place;
        return Math.max(0, Math.abs(personMiddle(spot) - (box.x + box.width * share.x)) - drawnHalf - STORED[item].size * scale / 2) < HAND_REACH * scale;
      }
      return isAtHand(part, personSpot(), room);
    };
    const personSpot = (): StandingPerson => ({ width: this.scale.width, height: this.scale.height, heightShare, offset: motion.offset,
      ...(exterior ? { worldView: { width: STREET_WIDTH, offset: viewOffset } } : {}),
      ...(room === 'club' ? { clubView: { viewOffset } } : {}) });
    // the only way through any door
    const openDoor = (door: RoomDoor | undefined): void => {
      if (phoneMove !== undefined) { showNotice('closePhone'); return; }
      if (shopCatalogue?.isOpen()) { showNotice('shopCloseFirst'); return; }
      if (opened !== undefined || schoolTransition !== undefined || door === undefined) {
        return;
      }
      const reason = barredBy(door);
      if (reason !== undefined) {
        showNotice(reason);
        return;
      }
      const mustKnock = door.leadsTo === 'club' && clubDoorState(gameClock()) === 'closed';
      if (door.part === 'trainDoor' && !isTrain(room) && isMetroRoom(room)) {
        const now = clockMs();
        const retained = arrival === undefined ? undefined : { train: arrival.train, boardedAt: arrival.boardedAt,
          rideMs: now - arrival.startedMs, originStop: arrival.originStop, sharedTrain: arrival.sharedTrain };
        const visible = gameClock()?.shared() ? sharedTrainInSight(room, now, retained)
          : trainInSight(room, gameClock()?.dayMs() ?? 0, retained);
        if (gameClock()?.shared() && visible?.state !== 'standing') { showNotice('trainMoving'); return; }
        const train = visible?.sharedTrain;
        boardingTrain = train === undefined ? undefined : { ...train, rebaseMs: gameClock()?.rebaseMs() ?? 0 };
        if (arrival !== undefined && retained?.originStop === true && visible?.train === retained.train && isArrivalOpen(retained) &&
          trainRide(retained.rideMs, retained.train, retained.boardedAt).station === (room === 'stationSquare2' ? 'stationSquare' : room)) {
          boardingArrival = arrival;
        }
      }
      opened = mustKnock ? { door, ms: -KNOCK_MS, late: true } : { door, ms: 0 };
      clearDiscovery();
      if (mustKnock) {
        audio?.playEffect(KNOCK);
      } else {
        showOpenDoor(door);
      }
    };
    // a tap on the picture of a door, from anywhere in the room
    const tapDoor = (door: RoomDoor): void => {
      if (combatActive() || combatControls?.opened()) { showNotice('combatBusy'); return; }
      if (phoneMove !== undefined) { showNotice('closePhone'); return; }
      if (shopCatalogue?.isOpen()) { showNotice('shopCloseFirst'); return; }
      if (opened !== undefined) {
        return;
      }
      if (room === 'school98' && schoolArea !== 'hall' && door.part === 'leftDoor') {
        if (school?.seat !== undefined) showNotice('getUp');
        else if (school?.shown) showNotice('closePractice');
        else {
          const target = school?.targets().find(({ id }) => id === 'hall');
          if (target === undefined) showNotice('comeCloser'); else target.use();
        }
        return;
      }
      if (rest !== undefined) {
        showNotice('getUp');
      } else if (isHandShown(door.part) || barredBy(door) !== undefined) {
        openDoor(door.part === 'trainDoor' ? trainDoor() : door);
      } else {
        showNotice(door.part === 'trainDoor' && !hasOpenTrain ? 'trainMoving' : 'comeCloser');
      }
    };
    // for each button and key that moves the character
    const explainBlockedMove = (): void => {
      if (room === 'varketiliShop' && shopBlocked()) { showNotice('shopUnavailable'); return; }
      if (shopCatalogue?.isOpen()) { showNotice('shopCloseFirst'); return; }
      if (phoneMove !== undefined) {
        showNotice('closePhone');
      } else if (rest !== undefined || school?.seat !== undefined) {
        showNotice('getUp');
      } else if (room === 'club' && hydration.phase === 'recovering') {
        showNotice('dehydrated');
      } else if (isInPushUp()) {
        showNotice('doPushUps');
      } else if (isWarmingUp()) {
        showNotice('finishWarmUp');
      } else if (lesson?.active || school?.shown) {
        showNotice('closePractice');
      }
    };
    const showOpenDoor = (door: RoomDoor): void => {
      const closed = pictures.find(({ part }) => part === door.part);
      const open = closed && OPEN_DOORS.get(closed.asset.key);
      if (open !== undefined) {
        closed?.image.setTexture(open.key);
      }
    };
    const shakeDoor = ({ part }: RoomDoor, ms: number): void => {
      const { width, height } = this.scale;
      const shift = ms < 0 ? roomScale(width, height) * KNOCK_SHAKE * Math.sin((2 * Math.PI * ms) / KNOCK_SHAKE_MS) : 0;
      imageOf(part)?.setX(shownDoorBox(part, width, height).x + shift);
    };
    // the doors that the clock or the push-ups open and close
    const watchDoors = (): void => {
      if (opened !== undefined) {
        return;
      }
      const isOpenNow = room === 'clubStreet' && clubDoorState(gameClock()) === 'open';
      if (isOpenNow !== isClubOpen) {
        isClubOpen = isOpenNow;
        imageOf('leftDoor')?.setTexture((isOpenNow ? CLUB_DOOR_OPEN : CLUB_DOOR).key);
      }
      for (const { part, drawing } of hands) {
        const isCrossedOut = isPartBarred(part);
        if (isCrossedOut !== crossedParts.has(part)) {
          drawing.clear();
          drawHand(drawing, isCrossedOut);
          if (isCrossedOut) {
            crossedParts.add(part);
          } else {
            crossedParts.delete(part);
          }
        }
      }
    };
    const say = (words: string, sound: Sound): void => {
      speech?.say(words);
      speech?.layOut(this.scale.width, this.scale.height);
      const voice = audio?.playSpeech(sound);
      if (voice !== undefined) {
        trainerVoices.push(voice);
      }
      if (sound.key === TRAINER_START[language].key) {
        practiceReady = false;
        greetingMs = 0;
        greetingVoice = voice;
      }
    };
    const greet = (): void => {
      clearPointerMotion();
      say(TEXTS[language].trainerHello, TRAINER_HELLO[language]);
      warmUp = { ms: 0, fromOffset: motion.offset, start: undefined, isOver: false };
      watchDoors();
      placePerson(this.scale.width, this.scale.height);
    };
    const doPushUp = (): void => {
      if (!clothingEligibility(outfit).training) { showNotice('putOnKimono'); return; }
      if (pushUps === undefined || hydration.phase === 'recovering') {
        return;
      }
      clearPointerMotion();
      pushUps = addPushUp(pushUps);
      motion = { ...AT_REST, offset: motion.offset };
      placePushUps(this.scale.width, this.scale.height);
    };
    const doorOf = (part: DoorPart): RoomDoor | undefined => doors.find((door) => door.part === part);
    // the doors of a train lead to the station where it stands, and the doors at a platform into the train that stands there
    const trainDoor = (): RoomDoor | undefined => {
      rebaseProgress();
      if (isTrain(room)) {
        const { station } = trainRide(metroMoment.rideMs, room, boardedAt);
        const isSecondPlatform = station === 'stationSquare' && room === 'secondTrainBack';
        return { part: 'trainDoor', leadsTo: isSecondPlatform ? 'stationSquare2' : station };
      }
      const { dayMs } = metroMoment;
      const train = isMetroRoom(room) && dayMs !== undefined ? (gameClock()?.shared()
        ? sharedTrainInSight(room, clockMs(), metroMoment.arrival) : trainInSight(room, dayMs, metroMoment.arrival))?.train : undefined;
      return train === undefined ? undefined : { part: 'trainDoor', leadsTo: train };
    };
    // the player sees the pet while the person sits beside it or strokes it
    const orderPerson = (): void => {
      const depth = rest === undefined && strokedMs === undefined ? 0 : BEHIND_PET_DEPTH;
      person?.setDepth(depth);
    };
    const clockMs = (): number => gameClock()?.totalMs() ?? 0;
    let cameInMs = retainedRide !== undefined ? retainedRide.startedMs + (gameClock()?.rebaseMs() ?? 0) - (retainedRide.rebaseMs ?? gameClock()?.rebaseMs() ?? 0)
      : enteredTrain === undefined ? (isMetroRoom(room) ? clockMs() : 0)
      : enteredTrain.originMs + (gameClock()?.rebaseMs() ?? 0) - (enteredTrain.rebaseMs ?? 0);
    let lastRebaseMs = gameClock()?.rebaseMs() ?? 0;
    const rebaseProgress = (): void => {
      const correction = gameClock()?.rebaseMs() ?? 0;
      if (correction !== lastRebaseMs || gameClock()?.shared() !== true) sharedTrain = undefined;
      cameInMs += correction - lastRebaseMs;
      if (arrival !== undefined) arrival = { ...arrival,
        ...(correction !== (arrival.rebaseMs ?? lastRebaseMs) || gameClock()?.shared() !== true ? { sharedTrain: undefined } : {}),
        startedMs: arrival.startedMs + correction - (arrival.rebaseMs ?? lastRebaseMs), rebaseMs: correction };
      if (cooking !== undefined) cooking = { ...cooking,
        startedMs: cooking.startedMs + correction - (cooking.rebaseMs ?? lastRebaseMs), rebaseMs: correction };
      lastRebaseMs = correction;
    };
    rebaseProgress();
    // of the clock, and of the lights behind the windows of a train
    const pace = (): number => (isTrainSeat(rest) && !gameClock()?.shared() ? SEATED_PACE : 1);
    const toggleRest = (part: RestPart): void => {
      if (phoneMove !== undefined) { showNotice('closePhone'); return; }
      if (rest === undefined && isTrainSeat(part) && passengers?.occupied(part)) return;
      rest = rest === undefined ? part : undefined;
      if (rest !== undefined) {
        clearPointerMotion();
      }
      if (rest === 'bed' && kimonoOn) {
        gameClock()?.nap();
      } else if (rest === 'bed') {
        gameClock()?.fallAsleep();
      } else if (part === 'bed') {
        gameClock()?.wakeUp();
      }
      gameClock()?.setPace(pace());
      // a jump ends, and the person gets up where it stood
      motion = { ...AT_REST, offset: motion.offset };
      cover?.destroy();
      cover = isCovered(rest)
        ? this.add.image(0, 0, (rest === 'bath' ? BATH_FRONT : bedPictures(character).blanket).key).setOrigin(0).setDepth(BEHIND_PET_DEPTH)
        : undefined;
      orderPerson();
      placePerson(this.scale.width, this.scale.height);
    };
    const removeItem = ({ image, hand }: StoredItem): void => {
      const cue = itemCues.get(hand.part);
      cue?.card.destroy(); cue?.icon.destroy(); cue?.text.destroy(); cue?.link.destroy(); itemCues.delete(hand.part);
      image.destroy();
      hand.circle.destroy();
      hand.drawing.destroy();
    };
    const toggleHolder = (part: HolderPart): void => {
      const openHolder = openHolders.get(part);
      const furniture = OPENING_FURNITURE.get(part);
      if (furniture !== undefined) {
        imageOf(part)?.setTexture((openHolder === undefined ? furniture.open : furniture.closed).key);
      }
      if (openHolder === undefined) {
        const added = this.addOpenHolder(part, character);
        openHolders.set(part, added);
        for (const { hand } of added.items) {
          hand.circle.on('pointerdown', () => activate(hand.part));
        }
      } else {
        openHolders.delete(part);
        openHolder.picture?.destroy();
        openHolder.items.forEach(removeItem);
      }
      layOut(this.scale.width, this.scale.height);
    };
    const toggleItem = (item: ItemPart): void => {
      if (meetingSuspended || opened !== undefined) return;
      if (phoneMove !== undefined) { showNotice('closePhone'); return; }
      if (inventory.using !== undefined) { showNotice('inventoryBusy'); return; }
      const sourceId = sourceOf(item);
      if (inventory.slots.some((entry) => entry?.sourceId === sourceId)) changeInventory(returnItem(inventory, sourceId));
      else acquire(item === 'waterBottle' ? { item, sourceId: 'kitchen.fridge.waterBottle', remainingSips: WATER_BOTTLE_SIPS } : { item, sourceId });
      layOut(this.scale.width, this.scale.height);
    };
    const sourceOf = (item: ItemPart): string => room === 'bedroom' && item === 'cookies' ? 'bedroom.bedsideTable.cookies' : room === 'street' && item === 'apple' ? 'street.apple' : ITEM_SOURCES[item];
    const changeInventory = (next: Inventory, persist = true): void => {
      inventory = next;
      carried = inventory.selected === undefined ? undefined : inventory.slots[inventory.selected]?.item;
      eatenMs = inventory.using?.kind === undefined ? inventory.using?.elapsedMs : undefined;
      if (persist && managed === undefined) saveInventory(inventory);
    };
    const acquire = (entry: InventoryEntry): boolean => {
      const result = takeItem(inventory, entry);
      if (result.outcome === 'full') showNotice('inventoryFull');
      if (result.outcome === 'busy') showNotice('inventoryBusy');
      if (result.outcome !== 'taken') return false;
      changeInventory(result.inventory);
      return true;
    };
    // what a tap on the button would eat
    const foodToEat = (): Food | undefined => {
      if (combatActive() || combatControls?.opened()) return undefined;
      if (!managedReady()) return undefined;
      if (shopCatalogue?.isOpen() || (room === 'varketiliShop' && shopBlocked())) return undefined;
      if (inSettings || meetingSuspended || phoneMove !== undefined) return undefined;
      const isButtonFree = pushUps === undefined && !isWarmingUp() && !lesson?.active && !(room === 'club' && hydration.phase === 'recovering') && !school?.shown && schoolTransition === undefined && shop?.isOpen() !== true && (visit === undefined || visit.isFoodButtonFree());
      return carried !== undefined && isFood(carried) && eatenMs === undefined && isButtonFree && !isCovered(rest) ? carried : undefined;
    };
    const canUsePhone = (): boolean => {
      if (combatActive() || combatControls?.opened()) return false;
      const layout = phoneLayout(this.scale.width, this.scale.height);
      return isTrain(room) && carried === 'phone' && rest === undefined && motion.jumpedMs === undefined
        && !inSettings && !isBusy() && opened === undefined && inventory.using === undefined
        && layout.panel.height >= 200 && layout.next.width >= 44;
    };
    const openPhone = (): void => {
      if (!canUsePhone()) return;
      clearAllMotion();
      motion = { ...AT_REST, offset: motion.offset };
      if (managed !== undefined && lastDirection !== 0) {
        submit({ kind: 'move', direction: 0 }, true);
        lastDirection = 0;
      }
      phoneMove = 'frame';
      phone ??= addPhone(this, TEXTS[language], {
        next: () => {
          if (inSettings || meetingSuspended || phoneMove === undefined) return;
          phoneMove = BJJ_CHOICES[(BJJ_CHOICES.indexOf(phoneMove) + 1) % BJJ_CHOICES.length];
          layOut(this.scale.width, this.scale.height);
        },
        close: () => {
          if (inSettings || meetingSuspended || phoneMove === undefined) return;
          phoneMove = undefined;
          clearAllMotion();
          motion = { ...AT_REST, offset: motion.offset };
          hideNotice();
          layOut(this.scale.width, this.scale.height);
        },
        blocked: () => { if (!inSettings && !meetingSuspended && phoneMove !== undefined) showNotice('closePhone'); },
      });
      layOut(this.scale.width, this.scale.height);
    };
    const canUseHousehold = (): boolean => !combatActive() && !combatControls?.opened() && !inSettings && !meetingSuspended && phoneMove === undefined && rest === undefined && opened === undefined && wash === undefined
      && !shopCatalogue?.isOpen() && !(room === 'varketiliShop' && shopBlocked())
      && pushUps === undefined && !isWarmingUp() && !lesson?.active && !school?.shown && school?.seat === undefined && !school?.washing
      && !(room === 'club' && hydration.phase === 'recovering') && schoolTransition === undefined && shop?.isOpen() !== true && (visit === undefined || visit.isFoodButtonFree());
    const useHousehold = (): void => {
      if (inSettings || meetingSuspended) return;
      if (inventory.using !== undefined || managedHousehold !== undefined) { showNotice('inventoryBusy'); return; }
      if (!canUseHousehold()) {
        showNotice(rest !== undefined || school?.seat !== undefined ? 'getUp' : pushUps !== undefined ? 'doPushUps' : isWarmingUp() ? 'finishWarmUp' : lesson?.active ? 'closePractice' : 'inventoryBusy');
        return;
      }
      if (carried !== 'towel' && carried !== 'toothbrush') return;
      if (managed !== undefined) {
        if (inventory.selected === undefined) return;
        managedHousehold = { slot: inventory.selected, kind: carried === 'towel' ? 'dry' : 'brush', elapsedMs: 0 };
        if (lastDirection !== 0) { submit({ kind: 'move', direction: 0 }, true); lastDirection = 0; }
        layOut(this.scale.width, this.scale.height);
        return;
      }
      changeInventory(startHouseholdUse(inventory, carried === 'towel' ? 'dry' : 'brush'));
      layOut(this.scale.width, this.scale.height);
    };
    const runHouseholdUse = (deltaMs: number): void => {
      if (inventory.using?.kind === undefined || !canUseHousehold()) return;
      changeInventory(advanceItemUse(inventory, deltaMs), false);
      if (inventory.using === undefined) {
        saveInventory(inventory);
        layOut(this.scale.width, this.scale.height);
      }
    };
    const waterSlot = (): InventorySlot | undefined => {
      if (combatActive() || combatControls?.opened()) return undefined;
      if (shopCatalogue?.isOpen() || (room === 'varketiliShop' && shopBlocked())) return undefined;
      if (inSettings || meetingSuspended || phoneMove !== undefined || opened !== undefined || this.scale.width <= 0 || this.scale.height <= 0 || isCovered(rest) || visit?.isMenuOpen() || shop?.isOpen() === true || school?.shown || schoolTransition !== undefined) return undefined;
      if ((pushUps !== undefined || isWarmingUp()) && !(room === 'club' && hydration.phase === 'recovering')) return undefined;
      if (trainingActivity()) return ([0, 1, 2, 3] as const).find((slot) => inventory.slots[slot]?.item === 'waterBottle');
      return inventory.selected !== undefined && inventory.slots[inventory.selected]?.item === 'waterBottle' ? inventory.selected : undefined;
    };
    const drink = (): void => {
      synchronizeHydration();
      const slot = waterSlot();
      if (slot === undefined) return;
      const result = drinkWater(inventory, slot);
      if (result.outcome === 'busy') showNotice('inventoryBusy');
      if (result.outcome === 'empty') showNotice('waterEmpty');
      if (result.outcome === 'drank') {
        changeInventory(result.inventory);
        if (trainingActivity()) hydration = recordTrainingSip(hydration);
      }
      layOut(this.scale.width, this.scale.height);
    };
    const canRefill = (): boolean => {
      const slot = waterSlot();
      const bottle = slot === undefined ? undefined : inventory.slots[slot];
      return room === 'kitchen' && rest === undefined && inventory.using === undefined && bottle?.item === 'waterBottle' && bottle.remainingSips < WATER_BOTTLE_SIPS
        && (managed === undefined ? isAtHand('sink', personSpot()) : isHandShown('sink'));
    };
    const eat = (deltaMs: number): void => {
      if (eatenMs === undefined) {
        return;
      }
      const used = inventory.using === undefined ? undefined : inventory.slots[inventory.using.slot];
      changeInventory(advanceItemUse(inventory, deltaMs), false);
      if (inventory.using !== undefined) return;
      if (used?.sourceId === (cooking === undefined ? undefined : ITEM_SOURCES[cooking.dish]) && cooking !== undefined) {
        cooking = undefined;
        if (dish !== undefined) {
          removeItem(dish);
          dish = undefined;
        }
      }
      saveInventory(inventory);
      layOut(this.scale.width, this.scale.height);
    };
    const cook = (): void => {
      if (inventory.using !== undefined) { showNotice('inventoryBusy'); return; }
      if (cooking !== undefined) {
        return;
      }
      const isPasta = carried === 'pasta';
      cooking = { dish: isPasta ? 'cookedPasta' : 'pie', startedMs: clockMs(), rebaseMs: gameClock()?.rebaseMs() ?? 0 };
      if (isPasta && inventory.selected !== undefined) {
        const slots: [InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined] = [...inventory.slots];
        slots[inventory.selected] = undefined;
        changeInventory({ ...inventory, slots, selected: inventory.selected });
      }
      layOut(this.scale.width, this.scale.height);
    };
    const watchStove = (): void => {
      rebaseProgress();
      if (room !== 'kitchen' || cooking === undefined || dish !== undefined) {
        return;
      }
      const leftMs = cooking.startedMs + COOKING_MS - (managedOwner?.gameTimeMs ?? clockMs());
      if (leftMs > 0) {
        const { width, height } = this.scale;
        const scale = roomScale(width, height);
        const { furniture } = kitchenLayout(width, height);
        cookingCount ??= this.add.text(0, 0, '', { ...COUNTER_STYLE, fontSize: `${RASTER_SCALE * COOKING_FONT_SIZE}px` }).setOrigin(0.5).setDepth(BUTTON_DEPTH);
        cookingCount
          .setText(String(Math.ceil(leftMs / MINUTE_MS)))
          .setPosition(furniture.x + scale * COOKING_COUNT.x, furniture.y + scale * COOKING_COUNT.y)
          .setScale(scale / RASTER_SCALE);
        return;
      }
      cookingCount?.destroy();
      cookingCount = undefined;
      const cooked = cooking.dish;
      dish = this.addStoredItem(cooked, character);
      dish.hand.circle.on('pointerdown', () => activate(cooked));
      layOut(this.scale.width, this.scale.height);
    };
    const useToilet = (): void => {
      if (toiletOpen === undefined) {
        toiletOpen = this.add.image(0, 0, TOILET_OPEN.key).setOrigin(0).setDepth(DEPTHS.furniture);
        layOut(this.scale.width, this.scale.height);
        return;
      }
      if (rest === 'toilet') {
        toiletOpen.destroy();
        toiletOpen = undefined;
      }
      toggleRest('toilet');
    };
    const startWash = (part: WashPart): void => {
      wash ??= { part, ms: 0, drawing: this.add.graphics().setDepth(WASH_DEPTH) };
    };
    const runWash = (deltaMs: number): void => {
      if (wash === undefined) {
        return;
      }
      wash = { ...wash, ms: wash.ms + deltaMs };
      const { part, ms, drawing } = wash;
      if (ms >= WASHING_MS) {
        drawing.destroy();
        wash = undefined;
        return;
      }
      const { width, height } = this.scale;
      const scale = roomScale(width, height);
      const { furniture } = part === 'sink' ? kitchenLayout(width, height) : toiletLayout(width, height);
      drawing.setPosition(furniture.x + scale * TAPS[part].x, furniture.y + scale * TAPS[part].y).setScale(scale);
      drawWash(drawing, ms);
    };
    const toggleKimono = (): void => {
      if (inventory.using !== undefined) { showNotice('inventoryBusy'); return; }
      outfit = outfit === 'kimono' ? 'home' : 'kimono';
      kimonoOn = outfit === 'kimono';
      layOut(this.scale.width, this.scale.height);
    };
    const storedItems = (): readonly StoredItem[] => [...[...openHolders.values()].flatMap(({ items }) => items), ...(dish === undefined ? [] : [dish]), ...(outdoor === undefined ? [] : [outdoor])];
    const allHands = (): readonly Hand[] => [...hands, ...storedItems().map(({ hand }) => hand)];
    const placeItemCues = (width: number, height: number): void => {
      for (const cue of itemCues.values()) { cue.card.setVisible(false).disableInteractive(); cue.icon.setVisible(false); cue.text.setVisible(false); cue.link.setVisible(false); }
      if (width <= 0 || height <= 0 || !managedReady() || inSettings || meetingSuspended) return;
      const scale = roomScale(width, height);
      const radius = handRadius(width, height);
      const shown = storedItems().filter(({ hand }) => isHandShown(hand.part) && (isStored(hand.part) || hand.part === 'bedsideCookies'));
      const inventoryBox = inventoryButtonPlace(width, height) === undefined ? inventoryLayout(width, height)[0] : undefined;
      const topStart = Math.max(clockStripHeight(width, height) + 54, inventoryBox !== undefined && inventoryBox.y < height / 2 ? inventoryBox.y + inventoryBox.height + 24 : 0);
      const rows = Math.max(1, Math.floor((height - 170 - topStart) / 66));
      const columns = Math.max(1, Math.ceil(shown.length / rows));
      const panelWidth = Math.min(168, (width - 16 - (columns - 1) * 8) / columns);
      const bodyLeft = personMiddle(personSpot()) - PERSON_SIZE * heightShare * PERSON_DRAWN_SHARE * scale / 2;
      const bodyRight = personMiddle(personSpot()) + PERSON_SIZE * heightShare * PERSON_DRAWN_SHARE * scale / 2;
      const left = bodyLeft >= panelWidth + 16 ? bodyLeft - panelWidth - 8 : Math.min(width - panelWidth - 8, bodyRight + 8);
      let row = 0;
      for (const { item, hand } of shown) {
        let cue = itemCues.get(hand.part);
        if (cue === undefined) {
          cue = {
            card: this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.92).setStrokeStyle(2, 0x2467a8).setDepth(BUTTON_DEPTH - 0.15).setInteractive().on('pointerdown', () => activate(hand.part)),
            icon: this.add.graphics().setDepth(BUTTON_DEPTH - 0.1),
            text: this.add.text(0, 0, '', { fontFamily: 'sans-serif', fontSize: '13px', color: '#000000', backgroundColor: '#ffffff' }).setOrigin(0.5, 0).setDepth(BUTTON_DEPTH).setInteractive().on('pointerdown', () => activate(hand.part)),
            link: this.add.graphics().setDepth(BUTTON_DEPTH - 0.2),
            place: { x: 0, y: 0, radius },
          };
          itemCues.set(hand.part, cue);
        }
        const y = topStart + (row % rows) * 66;
        const column = Math.floor(row / rows);
        row++;
        const x = (columns === 1 ? Math.max(8, left) : 8 + column * (panelWidth + 8)) + panelWidth / 2;
        const box = shownPartBox(hand.part, width, height);
        const words = ITEM_CUE_TEXTS[language];
        const owned = item === 'kimono' ? kimonoOn : item === 'schoolUniform' ? outfit === 'schoolUniform' : inventory.slots.some((entry) => entry?.sourceId === sourceOf(item));
        const name = item === 'kimono' ? words.kimono : item === 'schoolUniform' ? words.schoolUniform : TEXTS[language].inventory.items[item];
        const action = item === 'kimono' || item === 'schoolUniform' ? owned ? words.remove : words.wear : owned ? words.giveBack : words.take;
        cue.place = { x, y: y + 30, radius };
        cue.card.setVisible(true).setPosition(x, y + 30).setSize(panelWidth, 60).setDisplaySize(panelWidth, 60).setInteractive();
        cue.icon.setVisible(true).clear().setPosition(x, y + 20).setScale(0.5);
        if (item === 'kimono') cue.icon.fillStyle(kimonoHex(character?.kimono ?? 'none')).fillRect(-30, -30, 60, 60).lineStyle(3, BLACK_COLOR).strokeRect(-30, -30, 60, 60).lineBetween(-20, -30, 0, 0).lineBetween(20, -30, 0, 0);
        else if (item === 'schoolUniform') cue.icon.fillStyle(0x243b60).fillRect(-30, -30, 60, 45).fillStyle(WHITE_COLOR).fillTriangle(-12, -30, 12, -30, 0, 0).fillStyle(0x303743).fillRect(-25, 15, 20, 18).fillRect(5, 15, 20, 18);
        else if (isFood(item)) drawFoodIcon(cue.icon, item); else drawObject(cue.icon, item);
        cue.text.setVisible(true).setPosition(x, y + 43).setText(`${action} · ${name}`);
        fitTextWidth(cue.text, 13, panelWidth - 8);
        cue.link.setVisible(true).clear().lineStyle(2, 0x2467a8, 0.7).strokeRect(box.x, box.y, box.width, box.height)
          .lineBetween(cue.place.x, cue.place.y, box.x + box.width / 2, box.y + box.height / 2);
      }
    };
    const strokePet = (): void => {
      if (strokedMs !== undefined || inSettings || meetingSuspended || opened !== undefined || !isHandShown('pet')) {
        return;
      }
      strokedMs = 0;
      orderPerson();
      hearts = HEART_STARTS.map(() => this.add.image(0, 0, HEART.key));
      placePet(this.scale.width, this.scale.height);
    };
    const uses: Readonly<Record<HandName, () => void>> = {
      bedsideCookies: () => toggleItem('cookies'),
      streetApple: () => toggleItem('apple'),
      door: () => openDoor(doorOf('door')),
      leftDoor: () => openDoor(doorOf('leftDoor')),
      toiletDoor: () => openDoor(doorOf('toiletDoor')),
      trainDoor: () => openDoor(trainDoor()),
      restaurant: () => openDoor(doorOf('restaurant')),
      school: () => openDoor(doorOf('school')),
      shop: () => openDoor(doorOf('shop')),
      shopping: () => openDoor(doorOf('shopping')),
      shopCounter: () => {
        if (room === 'isaniShopping') {
          shop?.openCatalogue();
          clearPointerMotion();
          return;
        }
        if (inSettings || meetingSuspended || opened !== undefined || shopCatalogue?.isOpen()) return;
        if (shopBlocked()) { showNotice('shopUnavailable'); return; }
        if (rest !== undefined) { showNotice('getUp'); return; }
        if (!isHandShown('shopCounter')) { showNotice('comeCloser'); return; }
        if (inventory.using !== undefined) { showNotice('inventoryBusy'); return; }
        releaseShopInput();
        shopCatalogue?.open();
        layOut(this.scale.width, this.scale.height);
      },
      counter: () => {
        visit?.openMenu();
        // a finger that lifts over the menu no longer reaches its button
        clearPointerMotion();
      },
      table: () => {
        if (inventory.using !== undefined && inventory.using.kind === undefined) {
          showNotice('inventoryBusy');
          return;
        }
        visit?.eatNext();
      },
      bed: () => toggleRest('bed'),
      sofa: () => toggleRest('sofa'),
      bedsideTable: () => toggleHolder('bedsideTable'),
      wallCabinet: () => toggleHolder('wallCabinet'),
      baseCabinet: () => toggleHolder('baseCabinet'),
      plate: () => toggleItem('plate'),
      mug: () => toggleItem('mug'),
      pasta: () => toggleItem('pasta'),
      apple: () => toggleItem('apple'),
      milk: () => toggleItem('milk'),
      cookies: () => toggleItem('cookies'),
      jam: () => toggleItem('jam'),
      pie: () => toggleItem('pie'),
      cake: () => toggleItem('cake'),
      cookedPasta: () => toggleItem('cookedPasta'),
      soap: () => toggleItem('soap'),
      shampoo: () => toggleItem('shampoo'),
      towel: () => toggleItem('towel'),
      phone: () => toggleItem('phone'),
      toothbrush: () => toggleItem('toothbrush'),
      waterBottle: () => toggleItem('waterBottle'),
      pet: strokePet,
      wardrobe: () => toggleHolder('wardrobe'),
      kimono: toggleKimono,
      schoolUniform: () => {
        if (inventory.using !== undefined) { showNotice('inventoryBusy'); return; }
        outfit = outfit === 'schoolUniform' ? 'home' : 'schoolUniform';
        kimonoOn = false;
        layOut(this.scale.width, this.scale.height);
      },
      fridge: () => toggleHolder('fridge'),
      stove: cook,
      sink: () => startWash('sink'),
      chair1: () => toggleRest('chair1'),
      chair2: () => toggleRest('chair2'),
      chair3: () => toggleRest('chair3'),
      toilet: useToilet,
      washbasin: () => startWash('washbasin'),
      washCabinet: () => toggleHolder('washCabinet'),
      bath: () => toggleRest('bath'),
      seat1: () => toggleRest('seat1'),
      seat2: () => toggleRest('seat2'),
      seat3: () => toggleRest('seat3'),
      seat4: () => toggleRest('seat4'),
    };
    const activate = (part: HandName): void => {
      if (inSettings || meetingSuspended || shopCatalogue?.isOpen() || shop?.isOpen() || this.scale.width <= 0 || this.scale.height <= 0) return;
      if (!isHandShown(part)) { showNotice('comeCloser'); return; }
      if (managed === undefined) { uses[part](); return; }
      if (!managedReady()) return;
      if (part === 'pet') { if (managedOwner?.core.rest.kind === 'none' && managedOwner.core.transition === undefined) strokePet(); return; }
      if (room === 'mcdonalds' && part === 'counter') {
        visit?.openMenu();
        held.left.clear();
        held.right.clear();
        return;
      }
      if (room === 'mcdonalds' && part === 'table') {
        if (managedOwner?.inventory.using !== undefined) { showNotice('inventoryBusy'); return; }
        visit?.eatNext();
        return;
      }
      if (part === 'shopCounter') {
        if (managedOwner?.inventory.using !== undefined) { showNotice('inventoryBusy'); return; }
        releaseShopInput();
        if (room === 'isaniShopping') {
          shop?.openCatalogue();
        } else {
          shopCatalogue?.open();
        }
        layOut(this.scale.width, this.scale.height);
        return;
      }
      if (isTrainSeat(part)) submit(managedOwner?.actor.seat === part ? { kind: 'stand' } : { kind: 'sit', seat: part });
      else submit({ kind: 'use-target', targetId: part });
    };
    for (const { part, circle } of hands) {
      circle.on('pointerdown', () => activate(part));
    }
    outdoor?.hand.circle.on('pointerdown', () => activate('streetApple'));
    const nearestTarget = () => {
      const peer = others?.hand();
      const shown = [
        ...(peer === undefined ? [] : [{ ...peer, part: undefined }]),
        ...(school?.targets() ?? []).map(({ box, use }) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2, radius: Math.max(22, handRadius(this.scale.width, this.scale.height)), part: undefined, use })),
        ...allHands().filter(({ part, circle }) => circle.visible && isHandShown(part)).map(({ part }) => ({
          ...shownHandPlace(part, this.scale.width, this.scale.height), part, use: () => activate(part),
        })),
      ].filter(({ x, y, radius }) => x >= radius && x <= this.scale.width - radius && y >= radius && y <= this.scale.height - radius);
      // at the same place, a thing in open furniture comes after the furniture
      const nearest = shown.reduce<(typeof shown)[number] | undefined>(
        (best, hand) => {
          if (best === undefined) return hand;
          const previous = Math.abs(personMiddle(personSpot()) - best.x);
          const current = Math.abs(personMiddle(personSpot()) - hand.x);
          if (previous !== current) return previous < current ? best : hand;
          if (hand.part === 'pet' || (best.part !== undefined && isStored(best.part) && (hand.part === undefined || !isStored(hand.part)))) return best;
          return hand;
        },
        undefined,
      );
      return nearest;
    };
    let discovery = discoveryAt(room, homeStop, schoolArea);
    const discoveryArt = this.add.graphics().setDepth(-1.9).setVisible(false);
    drawDiscovery(discoveryArt, discovery.motif, discovery.finish);
    const reveal = discovery.reveal;
    const discoveryHand = reveal === undefined || person === undefined ? undefined : this.addHandButton();
    discoveryHand?.circle.setName('discovery-hand').setVisible(false).disableInteractive();
    discoveryHand?.drawing.setVisible(false);
    const discoveryCaption = reveal === undefined || discoveryHand === undefined ? undefined :
      this.add.text(0, 0, CAPTIONS[reveal.caption][language], {
        fontFamily: 'sans-serif', fontSize: '15px', color: '#243c4d', backgroundColor: '#fff5dc',
        align: 'center', padding: { x: 7, y: 4 }, wordWrap: { width: 150 },
      }).setOrigin(0.5, 1).setDepth(BUTTON_DEPTH - 0.1).setVisible(false);
    let discoveryMs = 0;
    let discoveryActive = true;
    const clearDiscovery = (): void => {
      if (discoveryMs > 0) drawDiscovery(discoveryArt, discovery.motif, discovery.finish);
      discoveryMs = 0;
      discoveryCaption?.setVisible(false);
      discoveryHand?.circle.setVisible(false).disableInteractive();
      discoveryHand?.drawing.setVisible(false);
    };
    const discoveryPoint = (width: number, height: number): { readonly x: number; readonly y: number } => {
      if (discovery.surface !== undefined) {
        const image = imageOf(discovery.surface);
        if (image !== undefined) return {
          x: image.x + image.displayWidth * discovery.x, y: image.y + image.displayHeight * discovery.y,
        };
      }
      const { x, y } = projectStreet({ x: discovery.x, y: discovery.y, width: 0, height: 0 }, {
        width, height, offset: exterior || room === 'club' ? viewOffset : -roomLeft(width, height),
      });
      return { x, y };
    };
    const discoveryPlace = (width: number, height: number): ButtonPlace & { readonly captionX: number } => {
      const { x, y } = discoveryPoint(width, height);
      const radius = handRadius(width, height);
      const halfWidth = Math.min(85, width / 2);
      const captionX = Math.max(halfWidth, Math.min(width - halfWidth, x));
      let handY = y - radius - 12 * roomScale(width, height);
      const practice = room === 'club' ? lesson?.practiceBounds : undefined;
      if (practice !== undefined && discoveryCaption !== undefined) {
        const halfCaption = discoveryCaption.displayWidth / 2;
        const top = Math.min(handY - radius, handY + radius - 4 - discoveryCaption.displayHeight);
        const bottom = handY + radius;
        const practiceBottom = practice.y + practice.height;
        if (Math.min(x - radius, captionX - halfCaption) < practice.x + practice.width + HAND_GAP &&
          Math.max(x + radius, captionX + halfCaption) > practice.x - HAND_GAP &&
          top < practiceBottom + HAND_GAP && bottom > practice.y - HAND_GAP) {
          const above = practice.y - HAND_GAP - bottom;
          handY += top + above >= clockStripHeight(width, height) ? above : practiceBottom + HAND_GAP - top;
        }
      }
      return { x, y: handY, radius, captionX };
    };
    const canUseDiscovery = (hand: ButtonPlace, width: number, height: number): boolean => {
      const scale = roomScale(width, height);
      if (scale <= 0 || !discoveryActive || !managedReady() || isBusy() || bar?.cardOpen || rest !== undefined || opened !== undefined ||
        motion.jumpedMs !== undefined || wash !== undefined || inventory.using !== undefined || managedHousehold !== undefined ||
        (room === 'club' && (pushUps !== undefined || greetingMs !== undefined || lesson?.shown))) return false;
      if (hand.x < hand.radius || hand.x > width - hand.radius || hand.y < hand.radius || hand.y > height - hand.radius ||
        Math.abs(personMiddle(personSpot()) - hand.x) >= HAND_REACH * scale) return false;
      if (managed !== undefined) {
        const owner = managed.owner();
        if (owner === undefined || toLocalRoom(owner.place.room)?.room !== room || owner.entry !== managedOwner?.entry ||
          owner.generation !== managedOwner.generation ||
          owner.core.transition !== undefined || owner.core.rest.kind !== 'none' || owner.core.wash !== undefined ||
          owner.actor.seat !== undefined || owner.actor.jumpMs !== 0 || ownerMotion?.motion.jumpedMs !== undefined ||
          owner.inventory.using !== undefined || pendingActions.size > 0 ||
          Math.abs(owner.actor.worldX - discovery.x) >= HAND_REACH) return false;
        if (room === 'club' && owner.core.club.phase !== 'ready') return false;
      }
      return nearestTarget() === undefined
        && !allHands().some(({ part }) => isHandShown(part))
        && !buttons.some(({ name, circle }) => circle.visible && discsOverlap(hand, shownButtonPlace(name, width, height), HAND_GAP))
        && !(combatControls?.targets() ?? []).some((target) => discsOverlap(hand, target, HAND_GAP));
    };
    const showDiscovery = (width: number, height: number, deltaMs = 0): void => {
      if (discoveryHand === undefined || discoveryCaption === undefined) return;
      const hand = discoveryPlace(width, height);
      if (!canUseDiscovery(hand, width, height)) {
        if (discoveryMs > 0 || discoveryHand.circle.visible) clearDiscovery();
        return;
      }
      if (discoveryMs > 0) {
        if (deltaMs >= discoveryMs) clearDiscovery();
        else discoveryMs -= deltaMs;
      }
      if (discoveryMs > 0) {
        discoveryCaption.setPosition(hand.captionX, hand.y + hand.radius - 4).setVisible(true);
      } else {
        if (!discoveryHand.circle.visible) discoveryHand.circle.setVisible(true).setInteractive();
        discoveryHand.circle.setPosition(hand.x, hand.y).setDisplaySize(2 * hand.radius, 2 * hand.radius);
        discoveryHand.drawing.setPosition(hand.x, hand.y).setScale(hand.radius / BUTTON_RADIUS).setVisible(true);
      }
    };
    const useDiscovery = (): void => {
      if (reveal === undefined || discoveryHand === undefined || discoveryMs > 0) return;
      const { width, height } = this.scale;
      if (!canUseDiscovery(discoveryPlace(width, height), width, height)) return;
      discoveryMs = 2_000;
      drawDiscovery(discoveryArt, reveal.motif, 'reveal');
      discoveryHand.circle.setVisible(false).disableInteractive();
      discoveryHand.drawing.setVisible(false);
      showDiscovery(width, height);
    };
    discoveryHand?.circle.on('pointerdown', useDiscovery);
    const useNearest = (): void => {
      const usual = nearestTarget();
      if (usual !== undefined) usual.use();
      else useDiscovery();
    };
    const slotsVisible = (): boolean => !combatActive() && !combatControls?.opened() && managedReady() && !meetingSuspended && !lesson?.active && !school?.shown && !(room === 'club' && hydration.phase === 'recovering') && (meal.order.step !== 'choosing') && !shopCatalogue?.isOpen() && !(room === 'varketiliShop' && shopBlocked()) && shop?.isOpen() !== true;
    // the menu covers the buttons
    const areKeysOff = (): boolean => combatActive() || combatControls?.opened() === true || inSettings || meetingSuspended || visit?.isMenuOpen() === true || shopCatalogue?.isOpen() === true || (room === 'varketiliShop' && shopBlocked()) || shop?.isOpen() === true;
    this.onKeyPress = (key) => {
      if (!managedReady()) return;
      if (areKeysOff()) {
        return;
      }
      if (phoneMove !== undefined) { showNotice('closePhone'); return; }
      if (key === 'up') {
        explainBlockedMove();
        jump();
      } else if (key === 'use') {
        useNearest();
      } else if (key === 'left' || key === 'right') {
        lastTap = undefined;
        explainBlockedMove();
      } else if (key.startsWith('slot')) {
        const slot = ([0, 1, 2, 3] as const)[Number(key.slice(4)) - 1];
        if (slot === undefined || opened !== undefined || !slotsVisible()) return;
        if (managed !== undefined) {
          if (managedHousehold !== undefined) { showNotice('inventoryBusy'); return; }
          submit({ kind: 'select-slot', slot });
          return;
        }
        if (inventory.using !== undefined) { showNotice('inventoryBusy'); return; }
        if (inventory.selected === slot && inventory.slots[slot] !== undefined) {
          const { selected: _selected, ...retained } = inventory;
          changeInventory(retained);
        } else {
          changeInventory(selectInventorySlot(inventory, slot));
        }
        layOut(this.scale.width, this.scale.height);
      }
    };
    for (const { part } of hasHands ? doors : []) {
      if (part === 'shop') continue;
      const image = imageOf(part);
      if (exterior) {
        const facade = streetBox(room, part === 'toiletDoor' ? 'leftDoor' : part);
        const aperture = shownDoorBox(part, 800, 600);
        image?.setInteractive({ x: (aperture.x + viewOffset - facade.x) * RASTER_SCALE, y: (aperture.y - facade.y) * RASTER_SCALE,
          width: aperture.width * RASTER_SCALE, height: aperture.height * RASTER_SCALE },
        (area: Box, x: number, y: number) => x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height);
      } else image?.setInteractive();
      image?.on('pointerdown', () => {
        const door = doorOf(part);
        if (door !== undefined) {
          if (managed === undefined || (room === 'school98' && schoolArea !== 'hall' && part === 'leftDoor')) tapDoor(door);
          else activate(part);
        }
      });
    }
    const shopAperture = hasHands && (room === 'street' || room === 'varketiliStreet')
      ? this.add.rectangle(0, 0, 1, 1, 0xffffff, 0).setDepth(BUTTON_DEPTH).on('pointerdown', () => {
        const door = doorOf('shop');
        if (door !== undefined) { if (managed === undefined) tapDoor(door); else activate('shop'); }
      }) : undefined;
    const shoppingDoorHit =
      room === 'isaniSight' && hasHands
        ? this.add
            .rectangle(0, 0, 1, 1, WHITE_COLOR, 0.001)
            .setOrigin(0)
            .setDepth(DEPTHS.shopping)
            .setInteractive()
            .on('pointerdown', () => {
              const door = doorOf('shopping');
              if (door !== undefined) { if (managed === undefined) tapDoor(door); else activate('shopping'); }
            })
        : undefined;
    pushUpButton?.circle.on('pointerdown', () => { if (managed === undefined) doPushUp(); else if (managedReady()) submit({ kind: 'club', action: 'pushUp' }); });
    for (const { name, circle } of buttons) {
      if (name === 'settings' || name === 'gameSettings') {
        circle.on('pointerdown', () => {
          if (shopCatalogue?.isOpen()) { showNotice('shopCloseFirst'); return; }
          if (shop?.isOpen()) return;
          if (inSettings) {
            return;
          }
          combatControls?.cancel();
          if (managed === undefined && localCombat.active?.phase === 'windup') {
            localCombat = { ...localCombat, active: { ...localCombat.active, phase: 'recovery', elapsedMs: 1350, result: 'cancelled' } };
          }
          if (managed === undefined) { synchronizeHydration(); saveInventory(inventory); }
          else { pendingResume = false; resumeRequest = undefined; pendingProfileEdit = undefined; editProfileRequest = undefined; managed.sendIntent({ kind: 'pause' }); }
          inSettings = true;
          clearDiscovery();
          if (managed === undefined) meetOthers(0);
          meetingSuspended = true;
          ownerMotion = undefined;
          clearAllMotion();
          motion = { ...motion, direction: 0, walkedMs: 0 };
          gameClock()?.setPaused(true);
          lesson?.pause();
          audio?.pauseRoom();
          hideNotice();
          this.scene.sleep();
          this.scene.launch(name === 'settings' ? CHARACTER_SETUP_SCENE_KEY : GAME_SETTINGS_SCENE_KEY, { resumeTraining: true });
        });
        continue;
      }
      if (name === 'up') {
        circle.on('pointerdown', () => {
          if (areKeysOff()) return;
          explainBlockedMove();
          jump();
        });
        continue;
      }
      const fingers = held[name];
      const pointerIdOf = (pointer?: Phaser.Input.Pointer): unknown => pointer?.id ?? pointer ?? 'anonymous';
      const cancelPointer = (pointer?: Phaser.Input.Pointer): void => {
        const id = pointerIdOf(pointer);
        fingers.delete(id);
        const wasActive = activePointers.get(id)?.direction === name;
        if (wasActive) {
          activePointers.delete(id);
        }
        if (wasActive || pointer?.wasCanceled === true) {
          lastTap = undefined;
        }
      };
      const releasePointer = (pointer?: Phaser.Input.Pointer): void => {
        const id = pointerIdOf(pointer);
        fingers.delete(id);
        if (pointer === undefined) {
          lastTap = undefined;
          return;
        }
        if (pointer.wasCanceled) {
          lastTap = undefined;
        }
        const entry = activePointers.get(id);
        if (entry === undefined || entry.direction !== name) {
          return;
        }
        activePointers.delete(id);
        const now = pointerNow(pointer);
        const blocked = rest !== undefined || isBusy() || inSettings || meetingSuspended;
        if (pointer.wasTouch === true && !pointer.wasCanceled && !blocked && !entry.invalidated && !entry.running && now - entry.downAtMs <= TOUCH_TAP_MAX_MS) {
          lastTap = { direction: name, upAtMs: now };
        } else {
          lastTap = undefined;
        }
      };
      circle
        .on('pointerdown', (pointer?: Phaser.Input.Pointer) => {
          if (areKeysOff()) return;
          explainBlockedMove();
          const id = pointerIdOf(pointer);
          if (pointer === undefined) {
            fingers.add(id);
            return;
          }
          if (activePointers.has(id)) {
            return;
          }
          const now = pointerNow(pointer);
          const blocked = rest !== undefined || isBusy() || inSettings || meetingSuspended;
          if (activePointers.size > 0) {
            for (const other of activePointers.values()) {
              other.invalidated = true;
            }
            lastTap = undefined;
            activePointers.set(id, { direction: name, downAtMs: now, running: false, invalidated: true });
            fingers.add(id);
            return;
          }
          const gap = lastTap === undefined ? Infinity : now - lastTap.upAtMs;
          const qualifies = pointer.wasTouch === true && !blocked && lastTap !== undefined && lastTap.direction === name && gap >= 0 && gap <= TOUCH_GAP_MAX_MS;
          lastTap = undefined;
          activePointers.set(id, {
            direction: name,
            downAtMs: now,
            running: qualifies,
            invalidated: qualifies || blocked,
          });
          fingers.add(id);
        })
        .on('pointerup', releasePointer)
        .on('pointerout', cancelPointer);
    }
    const onGlobalPointerUp = (pointer?: Phaser.Input.Pointer): void => {
      if (pointer === undefined) return;
      if (pointer.wasCanceled) {
        lastTap = undefined;
      }
      const id = pointer.id ?? pointer;
      const entry = activePointers.get(id);
      if (entry === undefined) return;
      held[entry.direction].delete(id);
      activePointers.delete(id);
      lastTap = undefined;
    };
    this.input?.on?.('pointerup', onGlobalPointerUp);
    this.input?.on?.('pointerupoutside', onGlobalPointerUp);
    this.input?.on?.('gameout', clearPointerMotion);
    this.game?.events?.on?.('blur', clearAllMotion);

    const warmUpNow = (width: number, height: number): WarmUp | undefined => {
      const scale = roomScale(width, height);
      if (warmUp === undefined || character === undefined || scale === 0) {
        return undefined;
      }
      let start = warmUp.start;
      if (start === undefined) {
        start = {
          player: { gender: character.gender, age: character.age },
          playerX: warmUp.fromOffset - CLUB_TRAINING_X,
          doorX: DOOR_BOX.x + DOOR_BOX.width / 2,
        };
        warmUp = { ...warmUp, start };
      }
      return warmUpAt(warmUp.ms, start);
    };
    const placeWarmUp = (width: number, height: number): void => {
      const now = warmUpNow(width, height);
      if (now === undefined) {
        return;
      }
      now.classmates.forEach((place, index) => {
        const classmate = CLASSMATES[index];
        if (place === undefined || classmate === undefined) {
          return;
        }
        const shown = (classmates[index] ??= this.addPerson(classmate));
        const share = characterLook(classmate.gender, classmate).heightShare;
        if (warmUp?.isOver) {
          const stage = bjjStage(width, height, lesson?.state.phase === 'choosing' || lesson?.state.phase === 'moving');
          const target = stage.spectators[index];
          if (target === undefined) return;
          const scale = roomScale(width, height);
          const fromX = (CLUB_TRAINING_X + place.x) * scale - viewOffset;
          const fromY = height * place.floorLine / ROOM_HEIGHT;
          const fromSize = PERSON_SIZE * share * place.sizeShare * scale;
          const worldX = 520 + (index % 2) * 100;
          const floorLine = index < 2 ? 510 : 565;
          const travelMs = 1_000 * Math.hypot(worldX - place.x, floorLine - place.floorLine) / shown.gait.walkSpeed;
          const progress = Math.min(1, gatheringMs / travelMs);
          const stageShare = lesson?.active ? Math.min(1, lessonPresentationMs / 250) : 0;
          const normalSize = fromSize + (PERSON_SIZE * share * 0.55 * scale - fromSize) * progress;
          const normalX = fromX + ((CLUB_TRAINING_X + worldX) * scale - viewOffset - fromX) * progress;
          const normalY = fromY + (height * floorLine / ROOM_HEIGHT - fromY) * progress;
          const size = normalSize + (stage.size * 0.48 * share - normalSize) * stageShare;
          const middleX = normalX + (target.x - normalX) * stageShare;
          const floorY = normalY + (target.y - normalY) * stageShare;
          shown.setDepth(-0.5);
          shown.show({ x: middleX - size / 2, y: floorY - size, size, angle: 0, rest: undefined, floorPose: undefined, carried: undefined, kimonoOn: true },
            progress < 1 ? { ...AT_REST, walkedMs: gatheringMs, direction: target.x < fromX ? -1 : 1 } : AT_REST, size / PERSON_SIZE);
        } else {
          showWarmUpPerson(shown, place, { width, height, heightShare: share, carried: undefined, kimonoOn: true, viewOffset });
        }
      });
      if (person !== undefined && isWarmingUp() && hydration.phase !== 'recovering') {
        showWarmUpPerson(person, now.player, { width, height, heightShare, carried, kimonoOn, viewOffset });
      }
    };
    const runWarmUp = (deltaMs: number): void => {
      const { width, height } = this.scale;
      if (warmUp === undefined || warmUp.isOver || roomScale(width, height) === 0) {
        return;
      }
      warmUp = { ...warmUp, ms: warmUp.ms + deltaMs };
      const now = warmUpNow(width, height);
      if (now === undefined) {
        return;
      }
      motion = { ...AT_REST, offset: CLUB_TRAINING_X + now.player.x };
      if (now.stage === 'over') {
        warmUp = { ...warmUp, isOver: true };
        orderPerson();
        say(TEXTS[language].trainerStart, TRAINER_START[language]);
      }
    };
    const placePerson = (width: number, height: number): void => {
      if (person === undefined) {
        return;
      }
      const scale = roomScale(width, height);
      if (motion.direction !== 0) {
        facing = motion.direction;
      } else if (managedOwner?.actor.facing !== undefined) {
        facing = managedOwner.actor.facing === 'left' ? -1 : 1;
      }
      // a window with no size has no limits: they would be NaN, and the character would never come back
      if (scale > 0 && managed === undefined) {
        const halfWidth = PERSON_SIZE * heightShare * PERSON_DRAWN_SHARE / 2;
        motion = keepInside(motion, exterior || room === 'club' ? { min: halfWidth, max: (exterior ? STREET_WIDTH : CLUB_WORLD_WIDTH) - halfWidth } : walkLimits(width, height, heightShare));
      }
      const box = personBox(width, height, heightShare);
      const standing = { x: exterior || room === 'club' ? motion.offset * scale - viewOffset - box.width / 2 : box.x + scale * motion.offset, y: box.y, angle: 0 };
      const depth = pushUps !== undefined && isInPushUp() ? pushUpDepth(pushUps) : undefined;
      const button = pushUpButtonPlace(width, height);
      let lying =
        depth === undefined
          ? undefined
          : pushUpPlace({ depth, size: box.width, middleX: room === 'club' ? motion.offset * scale : standing.x + box.width / 2, floorY: box.y + box.height,
            rightEnd: room === 'club' ? CLUB_WORLD_WIDTH * scale : button.x - button.radius });
      if (lying !== undefined && room === 'club') {
        lying = { ...lying, x: lying.x - viewOffset };
      }
      const playerRest = school?.seat === undefined ? rest : 'chair1';
      const restingOn = school?.seat ?? (rest === undefined ? undefined : shownPartBox(rest, width, height));
      const resting = playerRest && restingOn && restPlace(playerRest, restingOn, box.width);
      // a person on a chair at the edge does not leave the window; the seats of a train are far enough from it
      const maxX = isSitting(rest) && !isTrainSeat(rest) ? width - ((1 + PERSON_DRAWN_SHARE) / 2) * box.width : Infinity;
      const place = resting === undefined ? (lying ?? standing) : { ...resting, x: Math.min(resting.x, maxX) };
      const pose = depth === undefined ? undefined : pushUpPose(depth);
      const mouth = {
        x: place.x + box.width * (0.5 + (FACE_SHIFT * (motion.direction !== 0 ? motion.direction : kimonoOn && rest === undefined ? facing : 0)) / PERSON_FRAME),
        y: place.y + box.height * MOUTH_SHARE - scale * heightAboveFloor(motion, person.gait),
      };
      const eating = eatenMs === undefined ? undefined : { leftShare: leftShare(eatenMs), mouth };
      const practicePlace = lesson?.playerPlace();
      const { active, hold } = currentCombat();
      fighter = active === undefined && hold === undefined ? undefined : {
        ...(active === undefined ? {} : { combat: active }), ...(hold === undefined ? {} : { hold: { id: hold.id, position: hold.position, top: hold.top } }),
        middleX: standing.x + box.width / 2, floorY: box.y + box.height, size: box.width, facing };
      if (room === 'club' && hydration.phase === 'recovering') {
        if (lesson?.active) {
          const stage = bjjStage(width, height, lesson.state.phase === 'choosing' || lesson.state.phase === 'moving');
          const size = Math.max(0, Math.min(stage.size, (stage.floorY - stage.top - 144) / 0.9)) * 0.85 * heightShare;
          person.show({ x: width * 0.62 - size / 2, y: stage.floorY - size, size, angle: 0,
            rest: 'chair1', floorPose: undefined, carried: undefined, kimonoOn, outfit }, AT_REST, scale);
        } else {
          person.show({ ...standing, size: box.width, rest: 'chair1', floorPose: undefined, carried: undefined, kimonoOn, outfit }, AT_REST, scale);
        }
      } else if (fighter !== undefined) {
        const [shown] = combatFigures([fighter, ...(others?.fighters() ?? [])]);
        if (shown !== undefined) {
          person.show({ ...shown, rest: undefined, floorPose: shown.pose, carried: undefined, kimonoOn }, AT_REST, scale);
        }
      } else if (!isWarmingUp()) {
        person.show(practicePlace === undefined
          ? { ...place, size: box.width, rest: playerRest, floorPose: pose, carried, eating, kimonoOn, outfit, running: isRunning, facing,
            household: managed !== undefined
              ? (managedHousehold === undefined ? undefined : { kind: managedHousehold.kind, elapsedMs: managedHousehold.elapsedMs })
              : (canUseHousehold() && inventory.using?.kind !== undefined ? { kind: inventory.using.kind, elapsedMs: inventory.using.elapsedMs } : undefined) }
          : { ...practicePlace, rest: undefined, floorPose: practicePlace.pose, carried: undefined, kimonoOn, outfit },
        practicePlace === undefined ? motion : AT_REST, scale);
      }
      placeWarmUp(width, height);
      visit?.placeEaten(mouth);
      if (restingOn !== undefined) {
        cover?.setPosition(restingOn.x, restingOn.y).setDisplaySize(restingOn.width, restingOn.height);
      }
      placeFoodButton(width, height);
      for (const { part, circle, drawing } of allHands()) {
        const isShown = isHandShown(part);
        circle.setVisible(isShown);
        drawing.setVisible(isShown);
      }
      const focused = nearestTarget()?.part;
      for (const [part, cue] of itemCues) { if (cue.text.visible) cue.text.setColor(part === focused ? '#2467a8' : '#000000'); }
    };
    const meetOthers = (deltaMs: number): void => {
      const { width, height } = this.scale;
      if (roomScale(width, height) === 0) return;
      if (meetingSuspended || meeting === undefined || character === undefined || roomScale(width, height) === 0) {
        return;
      }
      const { gender, age, kimono, belt } = character;
      const me = personSpot();
      const pose: MeetingPose = isInPushUp() ? 'pushUp' : motion.jumpedMs === undefined ? 'stand' : 'jump';
      const pushUpMs = pose === 'pushUp' && pushUps !== undefined ? Math.round(pushUps.movedMs % PUSH_UP_MS) : 0;
      const place = room === 'corridor' ? `corridor-${homeStop}-${character.floor}`
        : room === 'ground' || room === 'lift' ? `${room}-${homeStop}`
        : room === 'street' ? (homeStop === 'technicalUniversity' ? 'street-technicalUniversity' : `${homeStop}Street`)
        : isTrain(room) ? (sharedTrain === undefined ? retainedCarriage : `${({ firstTrain: 'ft', firstTrainBack: 'ftb', secondTrain: 'st', secondTrainBack: 'stb' } as const)[room]}-${sharedTrain.originMs}`)
        : room;
      const appearance: SharedAppearance = { x: Number(walkedShare(me).toFixed(3)), pose, gender, age, kimono, belt, ...(pushUpMs === 0 ? {} : { pushUpMs }) };
      meeting.here(place, appearance, rest !== undefined || isBusy());
      others?.move(deltaMs, {
        me,
        nowMs: performance.now(),
        ...(managedOwner === undefined ? {} : { world: managedOwner.place }),
        ...(fighter === undefined ? {} : { fighter }),
        isBusy: rest !== undefined || isBusy(),
        buttons: [
          ...buttons.filter(({ circle }) => circle.visible).map(({ circle }) => ({ x: circle.x, y: circle.y, radius: circle.displayWidth / 2 })),
          pushUpButtonPlace(width, height),
          ...hands.filter(({ part }) => isHandShown(part)).map(({ part }) => shownHandPlace(part, width, height)),
          ...(bar?.targets() ?? []),
          ...(combatControls?.targets() ?? []),
        ],
      });
    };
    const nearestCombatTarget = () => {
      const owner = managed?.owner();
      if (owner === undefined || !managedReady() || combatActive() || !clothingEligibility(outfitOf(owner.actor)).fighting) return undefined;
      const scale = roomScale(this.scale.width, this.scale.height);
      const candidates = (managed?.others() ?? []).map((peer) => ({ peer, x: peer.x * owner.place.width }))
        .filter(({ peer }) => !peer.busy && peer.pose === 'stand' && clothingEligibility(peer.outfit ?? 'kimono').fighting)
        .filter(({ x }) => {
          const projected = exterior || room === 'club' ? x * scale - viewOffset : roomLeft(this.scale.width, this.scale.height) + x * scale;
          return projected >= 22 && projected <= this.scale.width - 22;
        })
        .sort((a, b) => a.peer.id - b.peer.id);
      const id = combatTargetOnSide(owner.actor.worldX, facing, candidates.map(({ peer, x }) => ({ id: peer.id, x })));
      return candidates.find(({ peer }) => peer.id === id);
    };
    const placeFoodButton = (width: number, height: number): void => {
      const food = foodToEat();
      const householdAction: HouseholdActivity | undefined = inventory.using === undefined && canUseHousehold()
        ? carried === 'towel' ? 'dry' : carried === 'toothbrush' ? 'brush' : undefined
        : undefined;
      if (food !== undefined && foodButton === undefined) {
        foodButton = { circle: this.addRoundButton(), icon: this.add.graphics().setDepth(BUTTON_DEPTH) };
        foodButton.circle.on('pointerdown', () => {
          if (foodToEat() !== undefined) { if (managed === undefined) changeInventory(startItemUse(inventory)); else submit({ kind: 'use-selected', action: 'eat' }); }
        });
      }
      const { x, y, radius } = pushUpButtonPlace(width, height);
      foodButton?.circle.setVisible(food !== undefined).setPosition(x, y).setDisplaySize(2 * radius, 2 * radius);
      foodButton?.icon.setVisible(food !== undefined).setPosition(x, y).setScale(radius / BUTTON_RADIUS);
      if (food !== shownFood && food !== undefined && foodButton !== undefined) {
        drawFoodIcon(foodButton.icon, food);
        shownFood = food;
      }
      const inventoryButton = inventoryButtonPlace(width, height);
      let actionWidth: number | undefined = inventoryButton === undefined ? undefined : PHONE_ACTION_WIDTH;
      let actionX = inventoryButton === undefined ? width / 2 : inventoryButton.x + inventoryButton.radius + 8 + PHONE_ACTION_WIDTH / 2;
      let actionY = inventoryButton === undefined ? (inventoryLayout(width, height)[0]?.y ?? height) - 48 : inventoryButton.y;
      if (room === 'club') actionY = Math.min(actionY, bjjStage(width, height).commandY - 44 - 8);
      if (room === 'school98' && lesson?.itemActionPlace !== undefined) {
        actionX = lesson.itemActionPlace.x;
        actionY = lesson.itemActionPlace.y;
      }
      const slot = waterSlot();
      if (room === 'club' && lesson?.active) {
        const stage = bjjStage(width, height);
        const radius = Math.max(22, BUTTON_RADIUS * roomScale(width, height));
        const side = Math.max(BUTTON_INSET * roomScale(width, height), radius + 8) + radius + 8;
        actionX = width / 2;
        actionY = stage.top + 22;
        actionWidth = Math.max(44, (width - 2 * side - 8) / 3 - 8);
      }
      if (waterStatus !== undefined) {
        if (trainingActivity() && width > 0 && height > 0) {
          const bottle = inventory.slots.find((entry) => entry?.item === 'waterBottle');
          const waterTexts = TEXTS[language].hydration;
          const contents = `${TEXTS[language].inventory.remainingSips}: ${bottle?.item === 'waterBottle' ? bottle.remainingSips : 0}`;
          const progress = hydration.phase === 'training'
            ? `${waterTexts.progress} ${hydration.sips} / 3 · ${Math.ceil((HYDRATION_INTERVAL_MS - hydration.elapsedMs) / MINUTE_MS)} ${waterTexts.minutes}`
            : `${waterTexts.recovering} · ${Math.ceil(hydration.remainingMs / MINUTE_MS)} ${waterTexts.minutes}`;
          const words = hydration.phase === 'training' && hydration.elapsedMs >= 10 * MINUTE_MS && hydration.sips < 3
            ? `${waterTexts.reminder}\n${progress} · ${contents}` : `${progress}\n${contents}`;
          const y = lesson?.active ? bjjStage(width, height).top + 90 : actionY - 40;
          const layout = `${width} ${height} ${y} ${words}`;
          if (layout !== waterStatusLayout) {
            waterStatusLayout = layout;
            waterStatus.setText(words).setPosition(width / 2, y).setVisible(true);
            fitTextWidth(waterStatus, 13, Math.max(1, width - 24));
          }
        } else if (waterStatusLayout !== '') {
          waterStatusLayout = '';
          waterStatus.setVisible(false);
        }
      }
      if (outdoor !== undefined && isHandShown(outdoor.hand.part)) {
        const hand = shownHandPlace(outdoor.hand.part, width, height);
        const halfWidth = Math.min(160, width - 16) / 2;
        if (Math.abs(hand.x - actionX) < hand.radius + halfWidth + 8 && Math.abs(hand.y - actionY) < hand.radius + 22 + 8) {
          const right = hand.x + hand.radius + halfWidth + 8;
          const left = hand.x - hand.radius - halfWidth - 8;
          if (right + halfWidth <= width - 8) actionX = right;
          else if (left - halfWidth >= 8) actionX = left;
          else actionY = hand.y - hand.radius - 22 - 8;
        }
      }
      const coreItemAction = (): 'cook' | WashPart | undefined => {
        if (!managedReady()) return undefined;
        if (inSettings || meetingSuspended || opened !== undefined || rest !== undefined || isBusy() ||
          inventory.using !== undefined || motion.jumpedMs !== undefined || visit?.isMenuOpen()) return undefined;
        if (room === 'kitchen' && carried === 'pasta' && cooking === undefined && isHandShown('stove')) return 'cook';
        if (carried === 'soap' && room === 'kitchen' && isHandShown('sink')) return 'sink';
        if (carried === 'soap' && room === 'toilet' && isHandShown('washbasin')) return 'washbasin';
        return undefined;
      };
      if (householdAction !== undefined) {
        for (const hand of allHands().filter(({ part }) => isHandShown(part))
          .map(({ part }) => shownHandPlace(part, width, height)).sort((a, b) => b.y - a.y)) {
          if (Math.abs(hand.x - actionX) < hand.radius + Math.min(160, width - 16) / 2 + 8
            && Math.abs(hand.y - actionY) < hand.radius + 22 + 8) actionY = hand.y - hand.radius - 22 - 8;
        }
      }
      let action: ContextualItemAction | undefined = food === undefined ? undefined : { label: TEXTS[language].inventory.eat, use: () => {
          if (foodToEat() !== undefined) { if (managed === undefined) changeInventory(startItemUse(inventory)); else submit({ kind: 'use-selected', action: 'eat' }); }
      } };
      const coreAction = coreItemAction();
      if (coreAction !== undefined) action = { label: coreAction === 'cook' ? TEXTS[language].inventory.cook : TEXTS[language].inventory.washHands, use: () => {
        if (coreItemAction() !== coreAction) return;
        if (managed !== undefined) submit({ kind: 'use-selected', action: coreAction === 'cook' ? 'cook' : 'washHands' });
        else if (coreAction === 'cook') cook(); else startWash(coreAction);
      } };
      if (householdAction !== undefined && managedHousehold === undefined) action = { label: TEXTS[language].inventory[householdAction], use: useHousehold };
      if (slot !== undefined) action = { label: TEXTS[language].inventory.drink, use: () => {
        if (managed !== undefined) { if (managedReady() && !inSettings) submit({ kind: 'hydration-drink' }); return; }
        drink();
      } };
      if (canRefill()) action = { label: TEXTS[language].inventory.refill, use: () => {
        if (managed !== undefined) { if (managedReady() && !inSettings) submit({ kind: 'hydration-refill' }); return; }
        const selected = inventory.selected;
        if (selected !== undefined && canRefill()) {
          changeInventory(refillWaterBottle(inventory, selected));
          layOut(this.scale.width, this.scale.height);
        }
      } };
      if (canUsePhone()) action = { label: TEXTS[language].phone.use, use: openPhone };
      if (combatActive() || combatControls?.opened()) action = undefined;
      bar?.show(inventory, {
        slotsVisible: slotsVisible(),
        actionX, actionY, actionWidth, action,
        onCardOpen: clearDiscovery,
      });
      phone?.show(inSettings || meetingSuspended ? undefined : phoneMove);
    };
    const placePet = (width: number, height: number): void => {
      if (room !== 'hall') return;
      for (const legs of petLegs === undefined ? [] : Object.values(petLegs)) legs.clear().setVisible(false);
      const petPicture = pictures.find(({ part }) => part === 'pet');
      if (character === undefined || character.pet === 'none' || petPicture === undefined) return;
      const scale = roomScale(width, height);
      const { box, walking, direction, stride } = hallPetPose(width, height, petElapsedMs);
      const { handShift, petHeightShare, heartRise, heartAlpha } = petStroke(strokedMs ?? 0);
      const petHeight = petHeightShare * box.height;
      const hop = walking && character.pet === 'rabbit' ? 12 * scale * Math.sin(stride / 2) ** 2 : 0;
      petPicture.image.setTexture((walking ? HALL_WALKING_PETS[character.pet].picture : petPicture.asset).key)
        .setPosition(box.x, box.y + box.height - petHeight - hop).setDisplaySize(box.width, petHeight)
        .setFlipX(walking && direction < 0).setDepth(walking ? -0.2 : DEPTHS.pet);
      if (walking && petLegs !== undefined) {
        const { coat, outline } = HALL_WALKING_PETS[character.pet];
        for (const [legs, phase] of [[petLegs.back, Math.PI], [petLegs.front, 0]] as const) {
          legs.setVisible(true).setPosition(direction < 0 ? box.x + box.width : box.x, box.y + box.height - petHeight - hop)
            .setScale(direction * box.width / 200, petHeight / 200);
          for (const [hipX, offset] of [[65, 0], [135, Math.PI]] as const) {
            const legPhase = stride + phase + (character.pet === 'rabbit' ? 0 : offset);
            const swing = Math.sin(legPhase);
            const lift = 12 * Math.max(0, Math.cos(legPhase));
            for (const [lineWidth, color] of [[12, outline], [8, coat]] as const) {
              legs.lineStyle(lineWidth, color).beginPath().moveTo(hipX, 137)
                .lineTo(hipX + 12 * swing, 163).lineTo(hipX + 22 * swing, 190 - lift).strokePath();
              legs.fillStyle(color).fillEllipse(hipX + 22 * swing + 3, 190 - lift, 17, 9);
            }
          }
        }
      }
      const { x, y, radius } = shownHandPlace('pet', width, height);
      const hand = hands.find(({ part }) => part === 'pet');
      hand?.circle.setPosition(x, y).setDisplaySize(2 * radius, 2 * radius);
      hand?.drawing.setPosition(x + (radius / BUTTON_RADIUS) * handShift, y).setScale(radius / BUTTON_RADIUS);
      HEART_STARTS.forEach(([right, up], index) => {
        hearts[index]
          ?.setPosition(box.x + box.width / 2 + scale * right, box.y - hop - scale * (up + heartRise))
          .setDisplaySize(scale * HEART_SIZE, scale * HEART_SIZE)
          .setAlpha(heartAlpha);
      });
    };
    const placePushUps = (width: number, height: number): void => {
      if (pushUps === undefined || pushUpButton === undefined) {
        return;
      }
      const { circle, icon, counter } = pushUpButton;
      const { x, y, radius } = pushUpButtonPlace(width, height);
      circle.setPosition(x, y).setDisplaySize(2 * radius, 2 * radius);
      icon.setPosition(x, y).setScale(radius / BUTTON_RADIUS);
      const scale = roomScale(width, height);
      counter.setText(`${pushUps.done} / ${PUSH_UPS}`).setPosition(x, y - radius - scale * COUNTER_GAP);
      fitTextWidth(counter, Math.max(14, scale * COUNTER_FONT_SIZE), Math.max(96, scale * COUNTER_WIDTH));
    };
    const runPushUps = (deltaMs: number): void => {
      if (pushUps === undefined) {
        return;
      }
      pushUps = movePushUps(pushUps, deltaMs);
      if (!arePushUpsOver(pushUps)) {
        return;
      }
      pushUps = undefined;
      pushUpButton?.circle.destroy();
      pushUpButton?.icon.destroy();
      pushUpButton?.counter.destroy();
      greet();
    };
    const placeLift = (width: number, height: number): LiftRide | undefined => {
      const ride = trip && liftRide(rideMs, trip);
      if (ride !== undefined && trip !== undefined) {
        lift?.show({ ...ride, ...trip }, width, height);
      }
      return ride;
    };
    const placeMetro = (width: number, height: number): void => {
      rebaseProgress();
      if (!isMetroRoom(room)) {
        return;
      }
      // a train waits for the character that goes through its doors
      if (opened?.door.part !== 'trainDoor') {
        metroMoment = {
          rideMs: clockMs() - cameInMs, boardedAt, dayMs: gameClock()?.dayMs(),
          ...(gameClock()?.shared() ? { sharedTimeMs: clockMs() } : {}),
          ...(sharedTrain === undefined ? {} : { sharedTrain }),
          ...(originStop ? { originStop: true } : {}),
          arrival: arrival === undefined ? undefined : { train: arrival.train, boardedAt: arrival.boardedAt, rideMs: clockMs() - arrival.startedMs,
            originStop: arrival.originStop,
            ...(arrival.sharedTrain === undefined ? {} : { sharedTrain: arrival.sharedTrain }) },
        };
      }
      const { dayMs } = metroMoment;
      const trainDoors = imageOf('trainDoor');
      const journey = managedOwner?.place.journey;
      if (managed !== undefined && journey !== undefined) {
        hasOpenTrain = journey.doorsOpen;
        if (isTrain(room)) {
          trainDoors?.setTexture((hasOpenTrain ? TRAIN_DOORS_OPEN : TRAIN_DOORS).key);
        } else if (trainDoors !== undefined) {
          trainDoors.setVisible(hasOpenTrain).setTexture((hasOpenTrain ? TRAIN_DOORS_OPEN : TRAIN_DOORS).key);
          const doorBox = metroLayout(width, height).trainDoor;
          trainDoors.setPosition(doorBox.x, doorBox.y);
          const box = metroLayout(width, height).train;
          imageOf('train')?.setVisible(hasOpenTrain).setPosition(box.x, box.y);
        }
        tunnel?.show(isTrain(room) && isTrainBack(room) ? -rideMs : rideMs, width, height);
        const words = TEXTS[language].stations[journey.currentStop];
        if (words !== undefined) {
          sign ??= this.addMetroSign();
          sign.show(words, width, height);
        }
        return;
      }
      if (isTrain(room)) {
        hasOpenTrain = isArrivalOpen({ train: room, rideMs: metroMoment.rideMs, boardedAt, originStop });
        trainDoors?.setTexture((hasOpenTrain ? TRAIN_DOORS_OPEN : TRAIN_DOORS).key);
      } else if (trainDoors !== undefined) {
        const train = dayMs === undefined ? undefined : gameClock()?.shared()
          ? sharedTrainInSight(room, clockMs(), metroMoment.arrival) : trainInSight(room, dayMs, metroMoment.arrival);
        hasOpenTrain = train?.state === 'standing';
        trainDoors.setVisible(gameClock()?.shared() ? train !== undefined : hasOpenTrain)
          .setTexture((hasOpenTrain ? TRAIN_DOORS_OPEN : TRAIN_DOORS).key);
        const doorBox = metroLayout(width, height).trainDoor;
        trainDoors.setPosition(doorBox.x + (gameClock()?.shared() && train !== undefined ? trainShift(train, width, height) : 0), doorBox.y);
        const box = metroLayout(width, height).train;
        imageOf('train')
          ?.setVisible(train !== undefined)
          .setPosition(train === undefined ? box.x : box.x + trainShift(train, width, height), box.y);
      }
      tunnel?.show(isTrain(room) && isTrainBack(room) ? -rideMs : rideMs, width, height);
      const words = metroSign(room, metroMoment, TEXTS[language]);
      if (words !== undefined) {
        sign ??= this.addMetroSign();
        sign.show(words, width, height);
      }
    };
    const combatPlaces = (width: number, height: number): CombatButtonPlaces | undefined =>
      !buttons.some(({ name }) => name === 'up') ? undefined : combatButtonPlaces(width, height, {
        jump: shownButtonPlace('up', width, height),
        action: pushUpButtonPlace(width, height),
        inventory: inventoryLayout(width, height),
      });
    // the club and the school keep the buttons big and inside the window
    const shownButtonPlace = (name: RoomButtonName, width: number, height: number): ButtonPlace => {
      const places = buttonLayout(width, height);
      let { x, y, radius } = places[name];
      if (room === 'club' || room === 'school98') {
        radius = Math.max(22, radius);
        x = name === 'up' || name === 'gameSettings' ? Math.min(x, width - radius - 8) : Math.max(x, radius + 8);
        if (name === 'right') x = Math.max(x, Math.max(22, places.left.radius) * 2 + 38);
        y = name === 'settings' || name === 'gameSettings' ? Math.max(y, radius + 8) : Math.min(y, height - radius - 8);
      }
      return { x, y, radius };
    };
    const placeCombat = (width: number, height: number): void => {
      const combatTarget = nearestCombatTarget();
      combatTargetMark?.clear();
      if (combatTarget !== undefined && !inSettings && !meetingSuspended && !isBusy() && clothingEligibility(outfit).fighting) {
        const scale = roomScale(width, height);
        const x = exterior || room === 'club' ? combatTarget.x * scale - viewOffset : roomLeft(width, height) + combatTarget.x * scale;
        const box = personBox(width, height, heightShare);
        combatTargetMark?.lineStyle(3, 0xd59c22).strokeEllipse(x, box.y + box.height, Math.max(24, box.width * 0.45), 12);
      }
      const combat = currentCombat();
      const places = combatPlaces(width, height);
      const visible = managedReady() && !inSettings && !meetingSuspended && !lesson?.active && !school?.shown &&
        pushUps === undefined && !isWarmingUp() && greetingMs === undefined &&
        phoneMove === undefined && !visit?.isMenuOpen() && !shopCatalogue?.isOpen() && !shop?.isOpen() &&
        !(room === 'club' && hydration.phase === 'recovering');
      combatControls?.show(combat, {
        visible,
        message: combatCaption(combat, COMBAT_TEXTS[language]),
        ...(places === undefined ? {} : { places }),
      });
    };
    const layOut = (width: number, height: number, deltaMs = 0): void => {
      if (authorityNotice !== undefined) { authorityNotice.setPosition(width / 2, clockStripHeight(width, height) + 8); fitTextWidth(authorityNotice, 16, Math.max(1, width - 16)); }
      if (managed !== undefined && managedOwner !== undefined && roomScale(width, height) > 0) {
        const scale = roomScale(width, height);
        const x = ownerMotion?.motion.offset ?? managedOwner.actor.worldX;
        motion = { ...motion, offset: exterior || room === 'club' ? x
          : (roomLeft(width, height) + x * scale - personMiddle({ width, height, heightShare, offset: 0 })) / scale };
      }
      if (exterior && width > 0 && height > 0) {
        const scale = roomScale(width, height);
        const halfWidth = PERSON_SIZE * heightShare * PERSON_DRAWN_SHARE / 2;
        motion = keepInside(motion, { min: halfWidth, max: STREET_WIDTH - halfWidth });
        const center = motion.offset * scale - viewOffset;
        viewOffset += center < width * 0.35 ? center - width * 0.35 : center > width * 0.65 ? center - width * 0.65 : 0;
        viewOffset = STREET_WIDTH * scale <= width ? (STREET_WIDTH * scale - width) / 2 : Math.max(0, Math.min(STREET_WIDTH * scale - width, viewOffset));
      }
      if (room === 'club' && width > 0 && height > 0) {
        const scale = roomScale(width, height);
        const focus = isWarmingUp() || lesson?.active;
        if (focus) {
          viewOffset = CLUB_TRAINING_X * scale - roomLeft(width, height);
        } else if (CLUB_WORLD_WIDTH * scale <= width) {
          viewOffset = (CLUB_WORLD_WIDTH * scale - width) / 2;
        } else {
          const center = motion.offset * scale - viewOffset;
          viewOffset += center < width * 0.35 ? center - width * 0.35 : center > width * 0.65 ? center - width * 0.65 : 0;
          viewOffset = Math.max(0, Math.min(CLUB_WORLD_WIDTH * scale - width, viewOffset));
        }
      }
      for (const { part, asset, image, place, tiles } of pictures) {
        let box = place(width, height);
        if (((managed !== undefined && !exterior && room !== 'club') || room === 'school98') && part !== 'wallpaper' && part !== 'floor' && part !== 'pet' && part !== 'architecture') {
          box = { ...box, x: roomLeft(width, height) + place(ROOM_WIDTH, ROOM_HEIGHT).x * roomScale(width, height) };
        }
        if (part === 'architecture') image.setVisible(box.height > 0);
        if (exterior && isMetroRoom(room)) {
          box = projectStreet(streetBox(room, part as MetroPart), { width, height, offset: viewOffset });
          if (part === 'wallpaper' || part === 'floor') box = { ...wallAndFloorTiles(width, height)[part], x: -viewOffset };
          if (part === 'wallpaper' && sightStation(room) === undefined) box = { x: 0, y: 0, width, height: height * FLOOR_BOX.y / ROOM_HEIGHT };
        }
        if (room === 'club') {
          if (part === 'wallpaper' || part === 'floor') {
            box = { ...box, x: -viewOffset };
          } else if (part === 'trainer' || part === 'emblem' || part === 'door') {
            box = clubBox(part, width, height);
          }
        }
        if (part === 'frontage' && sightStation(room) !== undefined) {
          const setting = streetBox(room, 'sight');
          image.setCrop(0, 0, setting.x, METRO_SIZES.frontage.height);
          const right = tiles[0] ?? this.add.image(0, 0, asset.key).setOrigin(0).setDepth(DEPTHS.frontage);
          tiles[0] = right;
          right.setCrop(setting.x + setting.width, 0, STREET_WIDTH - setting.x - setting.width, METRO_SIZES.frontage.height)
            .setPosition(box.x, box.y).setDisplaySize(box.width, box.height);
        }
        if ((!exterior || part === 'floor' || sightStation(room) !== undefined) && room !== 'bedroom' && room !== 'hall' && room !== 'kitchen' && (part === 'wallpaper' || part === 'floor')) {
          const boxes = sideTiles(box, width);
          image.setVisible(boxes.length > 0).setPosition(box.x, box.y).setDisplaySize(box.width, box.height);
          boxes.slice(1).forEach((tile, index) => {
            const extra = tiles[index] ?? this.add.image(0, 0, asset.key).setOrigin(0).setDepth(DEPTHS[part]);
            tiles[index] = extra;
            extra.setVisible(true).setFlipX(tile.flipX).setPosition(tile.x, tile.y).setDisplaySize(tile.width, tile.height);
          });
          for (const spare of tiles.slice(Math.max(0, boxes.length - 1))) {
            spare.setVisible(false);
          }
        } else {
          image.setPosition(box.x, box.y).setDisplaySize(box.width, box.height);
        }
      }
      if (streetEnds !== undefined) {
        streetEnds.clear().fillStyle(0x89937f);
        for (const x of [0, STREET_WIDTH - 55]) {
          const box = projectStreet({ x, y: 285, width: 55, height: 135 }, { width, height, offset: viewOffset });
          streetEnds.fillRect(box.x, box.y, box.width, box.height);
        }
      }
      passengers?.show(width, height);
      placeMetro(width, height);
      streetDogs.show(streetElapsedMs);
      for (const [part, { picture }] of openHolders) {
        const box = shownPartBox(part, width, height);
        picture?.setPosition(box.x, box.y).setDisplaySize(box.width, box.height);
      }
      const toilet = shownPartBox('toilet', width, height);
      toiletOpen?.setPosition(toilet.x, toilet.y).setDisplaySize(toilet.width, toilet.height);
      for (const { item, image, hand } of storedItems()) {
        const { size } = STORED[item];
        const place = isStored(hand.part) ? STORED[item].place : HAND_SHARES[hand.part];
        const box = shownPartBox(hand.part, width, height);
        const side = roomScale(width, height) * size;
        image
          .setPosition(hand.part === 'streetApple' ? shownHandPlace(hand.part, width, height).x : box.x + place.x * box.width, box.y + place.y * box.height)
          .setDisplaySize(side, side)
          .setVisible(item === 'kimono' ? !kimonoOn : item === 'schoolUniform' ? outfit !== 'schoolUniform' : !inventory.slots.some((entry) => entry?.sourceId === sourceOf(item)));
      }
      visit?.layOut();
      shopCatalogue?.layOut();
      shop?.layOut();
      if (shopAperture !== undefined) {
        const box = shownDoorBox('shop', width, height);
        shopAperture.setPosition(box.x + box.width / 2, box.y + box.height / 2).setSize(box.width, box.height).setDisplaySize(box.width, box.height).setVisible(doors.some(({ part }) => part === 'shop'));
        if (shopAperture.visible && !shopCatalogue?.isOpen()) shopAperture.setInteractive(); else shopAperture.disableInteractive();
      }
      if (shoppingDoorHit !== undefined) {
        const box = shownDoorBox('shopping', width, height);
        shoppingDoorHit.setPosition(box.x, box.y).setDisplaySize(box.width, box.height);
      }
      lesson?.layOut();
      placeItemCues(width, height);
      placePerson(width, height);
      for (const { name, circle, icon } of buttons) {
        const { x, y, radius } = shownButtonPlace(name, width, height);
        circle.setPosition(x, y).setDisplaySize(2 * radius, 2 * radius);
        icon.setPosition(x, y).setScale(radius / BUTTON_RADIUS);
        circle.setVisible(name === 'settings' || name === 'gameSettings' || (!lesson?.active && !school?.shown));
        icon.setVisible(name === 'settings' || name === 'gameSettings' || (!lesson?.active && !school?.shown));
      }
      for (const { part, circle, drawing } of allHands()) {
        const { x, y, radius } = shownHandPlace(part, width, height);
        circle.setPosition(x, y).setDisplaySize(2 * radius, 2 * radius);
        drawing.setPosition(x, y).setScale(radius / BUTTON_RADIUS);
      }
      placePet(width, height);
      placeLift(width, height);
      placePushUps(width, height);
      placeCombat(width, height);
      const trainer = room === 'club' ? clubBox('trainer', width, height) : undefined;
      speech?.layOut(width, height, trainer === undefined ? 0 : trainer.x - clubLayout(width, height).trainer.x);
      speech?.setVisible(!lesson?.shown && trainer !== undefined && trainer.x + trainer.width > 0 && trainer.x < width);
      meetOthers(deltaMs);
      const point = discoveryPoint(width, height);
      const discoveryScale = roomScale(width, height);
      discoveryArt.setPosition(point.x, point.y).setScale(discoveryScale).setVisible(discoveryScale > 0);
      showDiscovery(width, height, deltaMs);
      imageOf('trainer')?.setVisible(!lesson?.active);
    };
    if (room === 'club' && character !== undefined) {
      const player = character;
      lesson = startBjjLesson(this, {
        language,
        itemAction: true,
        canParticipate: () => {
          synchronizeHydration();
          return clothingEligibility(outfit).training && hydration.phase !== 'recovering';
        },
        player: () => character ?? player,
        ready: () => clothingEligibility(outfit).training && !combatActive() && !combatControls?.opened() && practiceReady && warmUp?.isOver === true && pushUps === undefined && opened === undefined,
        onStart: () => {
          synchronizeHydration();
          clearPointerMotion();
          motion = { ...AT_REST, offset: motion.offset };
        },
        ...(managed === undefined ? {} : {
          managed: {
            begin: () => { if (managedReady() && !inSettings) submit({ kind: 'club', action: 'begin' }); },
            replay: () => { if (managedReady() && !inSettings) submit({ kind: 'club', action: 'replay' }); },
            close: () => { if (managedReady() && !inSettings) submit({ kind: 'club', action: 'close' }); },
            choose: (move) => { if (managedReady() && !inSettings) submit({ kind: 'club', action: 'choose', move }); },
          },
        }),
      });
    } else if (room === 'school98' && character !== undefined) {
      const player = character;
      const schoolRevision = (): number => {
        const domain = managedOwner?.domains.find((entry) => entry.domain === 'school');
        return domain?.domain === 'school' ? domain.value.revision : 0;
      };
      lesson = school = startSchoolVisit(this, {
        language,
        player: () => character ?? player,
        area: schoolArea,
        clearHand: (place, others) => clearOfCombat(place, others, this.scale.width, this.scale.height),
        near: (box) => {
          if (combatActive() || combatControls?.opened() || inSettings || meetingSuspended || opened !== undefined || schoolTransition !== undefined) return false;
          const scale = roomScale(this.scale.width, this.scale.height);
          if (scale <= 0) return false;
          if (managed !== undefined) {
            if (!managedReady() || managedOwner === undefined || managedOwner.core.transition !== undefined) return false;
            const center = (box.x + box.width / 2 - roomLeft(this.scale.width, this.scale.height)) / scale;
            const target = managedOwner.place.targets.find((entry) => Math.abs(entry.centerX - center) < 0.001);
            return target !== undefined && target.enabled && Math.abs(managedOwner.actor.worldX - target.centerX) < target.reach
              && Math.abs((ownerMotion?.motion.offset ?? managedOwner.actor.worldX) - target.centerX) < target.reach;
          }
          return Math.abs(personMiddle(personSpot()) - box.x - box.width / 2) < HAND_REACH * scale;
        },
        acquire,
        itemBusy: () => inventory.using !== undefined && inventory.using.kind === undefined,
        onAreaChange: (area) => {
          if (opened !== undefined || schoolTransition !== undefined || inSettings) return;
          clearAllMotion();
          motion = { ...AT_REST, offset: motion.offset };
          schoolTransition = { area, ms: 0 };
        },
        onStart: () => {
          clearAllMotion();
          motion = { ...AT_REST, offset: motion.offset };
        },
        ...(managed === undefined ? {} : {
          managed: {
            useTarget: (targetId) => { if (managedReady() && !inSettings) submit({ kind: 'school-use-target', expectedRevision: schoolRevision(), targetId }); },
            answer: (answerIndex) => { if (managedReady() && !inSettings) submit({ kind: 'school-answer', expectedRevision: schoolRevision(), answerIndex }); },
            cont: () => { if (managedReady() && !inSettings) submit({ kind: 'school-continue', expectedRevision: schoolRevision() }); },
            choose: (move) => { if (managedReady() && !inSettings) submit({ kind: 'school-choose', expectedRevision: schoolRevision(), move }); },
            replay: () => { if (managedReady() && !inSettings) submit({ kind: 'school-replay', expectedRevision: schoolRevision() }); },
            close: () => { if (managedReady() && !inSettings) submit({ kind: 'school-close', expectedRevision: schoolRevision() }); },
            serve: (snack) => { if (managedReady() && !inSettings) submit({ kind: 'school-serve', expectedRevision: schoolRevision(), snack }); },
            review: () => { if (managedReady() && !inSettings) submit({ kind: 'school-review', expectedRevision: schoolRevision() }); },
          },
        }),
      });
    }
    if (character !== undefined) {
      if (!this.scene.get(SCHOOL_GOAL_SCENE_KEY)) this.scene.add(SCHOOL_GOAL_SCENE_KEY, SchoolGoalScene, false);
      this.scene.launch(SCHOOL_GOAL_SCENE_KEY, { language, isOrdinary: () => !lesson?.active && phoneMove === undefined && !meetingSuspended } satisfies SchoolGoalData);
    }
    layOut(this.scale.width, this.scale.height);
    if (room === 'varketiliShop' && shopBlocked()) showNotice('shopUnavailable');
    watchDoors();
    watchStove();
    if (managed === undefined && speech !== undefined && character !== undefined) {
      if (!clothingEligibility(outfit).training) {
        showNotice('putOnKimono');
      } else if (pushUps === undefined) {
        greet();
      } else {
        say(TEXTS[language].trainerLate[character.gender], TRAINER_LATE[language][character.gender]);
      }
    }

    const combatAvailable = (): boolean => {
      if (!managedReady()) { showNotice('combatUnavailable'); return false; }
      if (inSettings || meetingSuspended || rest !== undefined || opened !== undefined || wash !== undefined ||
        phoneMove !== undefined || inventory.using !== undefined || managedHousehold !== undefined || motion.jumpedMs !== undefined ||
        pushUps !== undefined || isWarmingUp() || greetingMs !== undefined || lesson?.active || school?.shown || school?.seat !== undefined ||
        schoolTransition !== undefined || visit?.isMenuOpen() || shopCatalogue?.isOpen() || shop?.isOpen() ||
        (room === 'club' && hydration.phase === 'recovering') || (managedOwner?.core.transition !== undefined)) {
        showNotice('combatBusy'); return false;
      }
      const owner = managed?.owner();
      if (!clothingEligibility(owner === undefined ? outfit : outfitOf(owner.actor)).fighting) { showNotice('combatKimono'); return false; }
      return true;
    };
    const useCombat = (slot: CombatSlot): void => {
      if (!combatAvailable()) return;
      const { active, hold } = currentCombat();
      if (managed === undefined) {
        if (active !== undefined) { showNotice('combatBusy'); return; }
        localCombat = { ...localCombat, active: practiceCombat(localCombat[slot], ++practiceID) };
        return;
      }
      let targetId = active?.opponentId;
      if (active === undefined && hold !== undefined) {
        if (slot === 'defense') { showNotice('combatWaitAttack'); return; }
        if (combatList(hold, 'attack').length === 0) { showNotice('combatNoAttack'); return; }
        targetId = hold.partnerId;
      } else if (active === undefined && slot === 'attack') {
        targetId = heldCombatTarget;
        if (targetId !== undefined && nearestCombatTarget()?.peer.id !== targetId) { showNotice('combatTarget'); return; }
      }
      const request = submit({ kind: 'combat-use', slot, ...(targetId === undefined ? {} : { targetId }) });
      if (request !== undefined) combatRequests.add(request);
    };
    if (character !== undefined) combatControls = addCombatControls(this, language, {
      release: () => {
        heldCombatTarget = nearestCombatTarget()?.peer.id;
        clearAllMotion();
        if (managed !== undefined && (lastDirection !== 0 || lastRunning)) {
          submit({ kind: 'move', direction: 0 }, true);
          lastDirection = 0; lastRunning = false;
        }
      },
      select: (slot, move) => {
        if (currentCombat().active !== undefined) { showNotice('combatBusy'); return; }
        if (managed !== undefined) {
          const request = submit({ kind: 'combat-select', slot, move });
          if (request !== undefined) combatRequests.add(request);
        } else {
          localCombat = { ...localCombat, [slot]: move };
          this.registry.set('combat-loadout', localCombat);
        }
      },
      use: useCombat,
    });
    layOut(this.scale.width, this.scale.height);
    this.onFrame = (deltaMs) => {
      if (managed === undefined && !inSettings && !meetingSuspended && this.scale.width > 0 && this.scale.height > 0 && localCombat.active !== undefined) {
        localCombat = { ...localCombat, active: advancePractice(localCombat.active, deltaMs) };
      }
      if (managed !== undefined) {
        inputMs += deltaMs;
        sceneElapsedMs += deltaMs;
        for (const result of managed.takeResults()) {
          const attempted = pendingIntents.get(result.request);
          pendingIntents.delete(result.request);
          pendingActions.delete(result.request);
          if (result.request === resumeRequest) {
            resumeRequest = undefined;
            if (result.status !== 'resync') { pendingResume = false; inSettings = false; }
          }
          if (result.request === editProfileRequest) {
            editProfileRequest = undefined;
            if (result.status !== 'resync') pendingProfileEdit = undefined;
          }
          if (result.request === hydrationContinueRequest && result.status === 'resync') {
            hydrationContinueRequest = undefined;
          }
          if (result.request === isaniShopRequest) {
            isaniShopRequest = undefined;
            if (result.status === 'applied') shop?.closeCatalogue();
          }
          if (combatRequests.delete(result.request)) {
            if (result.status !== 'applied') showNotice(result.refusal === 'blocked' ? (clothingEligibility(outfit).fighting ? 'combatTarget' : 'combatKimono')
              : result.refusal === 'notReady' ? 'combatUnavailable'
                : result.refusal === 'busy' ? 'combatBusy' : 'combatTarget');
            continue;
          }
          if (result.refusal === 'notReady') showAuthorityUnavailable();
          else if (result.status === 'refused' || result.status === 'unsupported') {
            const door = attempted?.kind === 'use-target' ? doors.find(({ part }) => part === attempted.targetId) : undefined;
            const confirmed = managed.owner();
            const allowed = clothingEligibility(confirmed === undefined ? outfit : outfitOf(confirmed.actor));
            const clothingNotice = result.refusal !== 'blocked' ? undefined
              : (door?.leadsTo === 'school98' && !allowed.school) ? 'schoolUniform'
              : ((door?.leadsTo === 'club' || attempted?.kind === 'club') && !allowed.training) ? 'putOnKimono'
              : door?.needsOutdoor && !allowed.outdoor ? 'outdoorClothes' : undefined;
            showNotice(clothingNotice ?? (result.refusal === 'full' ? 'inventoryFull' : result.refusal === 'outOfReach' ? 'comeCloser' : 'inventoryBusy'));
          }
        }
        const authority = managed.authority();
        const owner = managed.owner();
        const authorityState = authority.kind === 'refused' ? `refused-${authority.status}` : authority.kind;
        if (lastAuthority !== authorityState) {
          if (authorityState === 'refused-full') showNotice('gameFull');
          else if (authority.kind !== 'ready' && lastAuthority !== 'refused-full') showAuthorityUnavailable();
          lastAuthority = authorityState;
        }
        if (owner === undefined || authority.kind !== 'ready' || owner.generation !== authority.generation) { ownerMotion = undefined; layOut(this.scale.width, this.scale.height); return; }
        if (managedOwner?.generation !== owner.generation || managedOwner.entry !== owner.entry) {
          clearDiscovery();
          pendingActions.clear();
          pendingIntents.clear();
          resumeRequest = undefined;
          editProfileRequest = undefined;
          hydrationContinueRequest = undefined;
          isaniShopRequest = undefined;
          lastDirection = 0;
          lastRunning = false;
        }
        managedOwner = owner;
        if (pendingProfileEdit !== undefined && editProfileRequest === undefined) {
          const req = managed.sendIntent({ kind: 'edit-profile', profile: pendingProfileEdit });
          if (req !== undefined) { pendingActions.add(req); editProfileRequest = req; }
        }
        if (pendingResume) {
          if (!owner.paused) {
            pendingResume = false;
            resumeRequest = undefined;
            inSettings = false;
          } else if (resumeRequest === undefined) {
            const req = managed.sendIntent({ kind: 'resume' });
            if (req !== undefined) { pendingActions.add(req); resumeRequest = req; inSettings = false; }
          }
        }
        const nextLocation = toLocalRoom(owner.place.room);
        if (nextLocation === undefined) { clearDiscovery(); showAuthorityUnavailable(); return; }
        if (nextLocation.room !== room || (nextLocation.room === 'school98' && nextLocation.schoolArea !== schoolArea)) {
          this.scene.restart({ room: nextLocation.room, from: room, ...(nextLocation.schoolArea === undefined ? {} : { schoolArea: nextLocation.schoolArea, schoolEntry: schoolArea }) });
          return;
        }
        const confirmed = toInventoryView(owner);
        if (confirmed === undefined) { showAuthorityUnavailable(); return; }
        changeInventory(confirmed, false);
        authorityNoticeMs = Math.max(0, authorityNoticeMs - deltaMs);
        authorityNotice?.setVisible(authorityNoticeMs > 0);
        kimonoOn = owner.actor.kimonoOn;
        outfit = outfitOf(owner.actor);
        if (character !== undefined) {
          const ownerBelt = owner.profile.belt ?? 'none';
          const currentBelt = character.belt ?? 'none';
          if (character.gender !== owner.profile.gender || character.age !== owner.profile.age || character.kimono !== owner.profile.kimono || currentBelt !== ownerBelt || homeStopOf(character) !== owner.profile.homeStop || character.floor !== owner.profile.floor) {
            const updated: Character = { ...character, gender: owner.profile.gender, age: owner.profile.age, kimono: owner.profile.kimono, belt: ownerBelt, homeStop: owner.profile.homeStop, floor: owner.profile.floor };
            if (this.otherPersonLoader()(updated)) syncCharacter(updated, true);
          }
        }
        const hydrationDomain = owner.domains.find((entry) => entry.domain === 'hydration');
        if (hydrationDomain?.domain === 'hydration') {
          const sips = Math.min(3, Math.max(0, hydrationDomain.value.sips)) as 0 | 1 | 2 | 3;
          hydration = hydrationDomain.value.phase === 'recovering'
            ? { phase: 'recovering', remainingMs: hydrationDomain.value.remainingGameMs ?? 0, sips }
            : { phase: 'training', elapsedMs: hydrationDomain.value.elapsedGameMs ?? 0, sips };
          if (hydrationDomain.value.illnessSequence > lastIllnessSequence) {
            if (lastIllnessSequence >= 0) showNotice('dehydrated');
            lastIllnessSequence = hydrationDomain.value.illnessSequence;
          }
        }
        const scale = roomScale(this.scale.width, this.scale.height);
        if (scale <= 0) {
          ownerMotion = undefined;
          clearAllMotion();
          if (lastDirection !== 0 || lastRunning) { submit({ kind: 'move', direction: 0 }, true); lastDirection = 0; lastRunning = false; }
          if (room === 'club' && !managedHydrationSuspended) {
            if (managed.sendIntent({ kind: 'hydration-suspend' }) !== undefined) {
              managedHydrationSuspended = true;
              hydrationContinueRequest = undefined;
            }
          }
          return;
        }
        const viewSuspended = hydrationDomain?.domain === 'hydration' && hydrationDomain.value.viewSuspended;
        if (room === 'club' && (managedHydrationSuspended || viewSuspended)) {
          if (hydrationContinueRequest === undefined) {
            const req = managed.sendIntent({ kind: 'hydration-continue' });
            if (req !== undefined) {
              hydrationContinueRequest = req;
              managedHydrationSuspended = false;
            }
          }
        } else if (!viewSuspended && !managedHydrationSuspended) {
          hydrationContinueRequest = undefined;
        }
        const base = personMiddle({ width: this.scale.width, height: this.scale.height, heightShare, offset: 0 });
        const heldInput = (): Readonly<{ direction: Direction; canRun: boolean; running: boolean }> => {
          const left = phoneMove === undefined && !areKeysOff() && (held.left.size > 0 || this.heldKeys.has('left'));
          const right = phoneMove === undefined && !areKeysOff() && (held.right.size > 0 || this.heldKeys.has('right'));
          const direction = left === right ? 0 : right ? 1 : -1;
          const canRun = rest === undefined && !isBusy() && owner.core.rest.kind === 'none' && owner.actor.seat === undefined && owner.inventory.using === undefined && owner.core.transition === undefined;
          const activeDir: 'left' | 'right' = direction === 1 ? 'right' : 'left';
          const running = canRun && direction !== 0
            && ([...activePointers.values()].some((entry) => entry.direction === activeDir && entry.running) || (this.isCtrlHeld() && !areKeysOff()));
          return { direction, canRun, running };
        };
        const predictedInput = heldInput();
        ownerMotion = advanceOwnerMotion(ownerMotion, { snapshot: owner, deltaMs, enabled: !inSettings && !meetingSuspended,
          input: { direction: predictedInput.direction, running: predictedInput.running }, roundTripMs: managed.roundTripMs?.() });
        motion = { ...ownerMotion.motion, offset: exterior || room === 'club' ? ownerMotion.motion.offset
          : (roomLeft(this.scale.width, this.scale.height) + ownerMotion.motion.offset * scale - base) / scale };
        const nextRest: RestPart | undefined = owner.actor.seat ?? (owner.core.rest.kind === 'none' ? undefined : owner.core.rest.kind);
        if (nextRest !== rest) {
          rest = nextRest;
          cover?.destroy();
          cover = isCovered(rest) && character !== undefined
            ? this.add.image(0, 0, (rest === 'bath' ? BATH_FRONT : bedPictures(character).blanket).key).setOrigin(0).setDepth(BEHIND_PET_DEPTH)
            : undefined;
          orderPerson();
        }
        if (room === 'toilet') {
          if (owner.core.rest.toiletOpen && toiletOpen === undefined) {
            toiletOpen = this.add.image(0, 0, TOILET_OPEN.key).setOrigin(0).setDepth(DEPTHS.furniture);
          } else if (!owner.core.rest.toiletOpen && toiletOpen !== undefined) {
            toiletOpen.destroy();
            toiletOpen = undefined;
          }
        }
        for (const holder of [...openHolders.keys()]) { if (!owner.core.holders.includes(holder)) toggleHolder(holder); }
        for (const holder of owner.core.holders) { if (!openHolders.has(holder)) toggleHolder(holder); }
        if (owner.core.wash === undefined || room === 'school98') { wash?.drawing.destroy(); wash = undefined; }
        else { wash ??= { part: owner.core.wash.part, ms: owner.core.wash.elapsedMs, drawing: this.add.graphics().setDepth(WASH_DEPTH) }; wash = { ...wash, ms: owner.core.wash.elapsedMs }; runWash(0); }
        if (owner.core.cooking === undefined) {
          cooking = undefined;
          cookingCount?.destroy();
          cookingCount = undefined;
          if (dish !== undefined) {
            removeItem(dish);
            dish = undefined;
          }
        } else {
          if (dish !== undefined && dish.item !== owner.core.cooking.dish) {
            removeItem(dish);
            dish = undefined;
          }
          cooking = { dish: owner.core.cooking.dish, startedMs: owner.core.cooking.readyAtGameMs - COOKING_MS, rebaseMs: gameClock()?.rebaseMs() ?? 0 };
          watchStove();
        }
        if (room === 'mcdonalds') {
          visit?.sync?.(toOrder(owner.core.restaurant));
        }
        if (room === 'club') {
          const club = owner.core.club;
          if (club.phase === 'penalty') {
            pushUps = { done: club.pushUps, movedMs: club.repeatMs, endMs: club.repeatMs };
            if (pushUpButton === undefined && character !== undefined) {
              pushUpButton = this.addPushUpButton();
              pushUpButton.circle.on('pointerdown', () => { if (managedReady() && !inSettings) submit({ kind: 'club', action: 'pushUp' }); });
            }
          } else {
            if (pushUpButton !== undefined) {
              pushUpButton.circle.destroy();
              pushUpButton.icon.destroy();
              pushUpButton.counter.destroy();
              pushUpButton = undefined;
            }
            pushUps = undefined;
          }
          if (club.phase !== lastClubPhase && character !== undefined) {
            if (club.phase === 'penalty') say(TEXTS[language].trainerLate[character.gender], TRAINER_LATE[language][character.gender]);
            else if (club.phase === 'greeting') say(TEXTS[language].trainerHello, TRAINER_HELLO[language]);
            else if (club.phase === 'gathering') say(TEXTS[language].trainerStart, TRAINER_START[language]);
            // the server can pass the greeting, or the whole warm-up, in the same step that ends the push-ups
            else if (lastClubPhase === 'penalty' && club.phase === 'warmup') say(TEXTS[language].trainerHello, TRAINER_HELLO[language]);
            else if (lastClubPhase === 'penalty' && (club.phase === 'ready' || club.phase === 'practice')) say(TEXTS[language].trainerStart, TRAINER_START[language]);
            lastClubPhase = club.phase;
          }
          if (club.phase === 'warmup') {
            warmUp = { ms: club.warmUpMs, fromOffset: club.fromX, start: warmUp?.start, isOver: false };
            practiceReady = false;
          } else if (club.phase === 'gathering') {
            warmUp = { ms: club.warmUpMs, fromOffset: club.fromX, start: warmUp?.start, isOver: true };
            gatheringMs = club.gatherMs;
            practiceReady = false;
          } else if (club.phase === 'ready' || club.phase === 'practice') {
            warmUp = { ms: club.warmUpMs, fromOffset: club.fromX, start: warmUp?.start, isOver: true };
            gatheringMs = club.gatherMs;
            practiceReady = true;
            lessonPresentationMs = club.phase === 'practice' ? lessonPresentationMs + deltaMs : 0;
          } else {
            warmUp = undefined;
            practiceReady = false;
          }
          lesson?.sync?.(club.practice);
        }
        if (room === 'school98') {
          const schoolDomain = owner.domains.find((entry) => entry.domain === 'school');
          if (schoolDomain?.domain === 'school') {
            school?.syncSchool?.(schoolDomain.value, { seated: owner.core.rest.kind !== 'none', washMs: owner.core.wash?.elapsedMs, gameTimeMs: owner.gameTimeMs });
          }
        }
        if (isTrain(room)) {
          passengers?.sync(owner.place.npcs);
          if (owner.place.journey !== undefined && !owner.place.journey.doorsOpen) rideMs += deltaMs;
        }
        if (owner.place.lift !== undefined) {
          const liftState = owner.place.lift;
          trip = { from: liftState.fromFloor, to: liftState.toFloor };
          rideMs = Math.max(0, Math.abs(liftState.toFloor - liftState.fromFloor) * 1000 - liftState.remainingMs);
          if (room === 'lift' || room === 'corridor' || room === 'ground') {
            const open = room === 'lift' ? liftState.doorsOpen : owner.core.transition?.kind === 'lift';
            imageOf('door')?.setTexture((open ? LIFT_DOORS_OPEN : LIFT_DOORS).key);
          }
        } else if (owner.core.transition?.kind === 'lift') {
          trip = { from: owner.core.transition.fromFloor, to: owner.core.transition.toFloor };
          rideMs = owner.core.transition.elapsedMs;
        }
        if (managedHousehold !== undefined) {
          if (inventory.selected !== managedHousehold.slot || !canUseHousehold()) {
            managedHousehold = undefined;
          } else {
            const elapsedMs = managedHousehold.elapsedMs + deltaMs;
            managedHousehold = elapsedMs >= 1500 ? undefined : { ...managedHousehold, elapsedMs };
          }
        }
        if (phoneMove !== undefined && (!isTrain(room) || carried !== 'phone' || rest !== undefined)) {
          phoneMove = undefined;
        }
        streetElapsedMs += deltaMs;
        streetDogs.show(streetElapsedMs);
        watchDoors();
        if (inSettings || owner.paused) { isRunning = false; layOut(this.scale.width, this.scale.height, deltaMs); return; }
        if (room === 'hall' && !meetingSuspended && this.scale.width > 0 && this.scale.height > 0 && Number.isFinite(deltaMs) && deltaMs > 0) {
          if (strokedMs === undefined) {
            petElapsedMs += deltaMs;
          } else {
            strokedMs += deltaMs;
            if (strokedMs >= STROKE_MS) {
              strokedMs = undefined;
              orderPerson();
              for (const heart of hearts) heart.destroy();
              hearts = [];
            }
          }
        }
        const { direction, canRun, running: wantRunning } = heldInput();
        if (!canRun) {
          lastTap = undefined;
          for (const entry of activePointers.values()) {
            entry.running = false;
            entry.invalidated = true;
          }
        }
        isRunning = ownerMotion.running;
        if (direction !== lastDirection || wantRunning !== lastRunning || (direction !== 0 && inputMs - lastMoveMs >= 100)) {
          if (submit({ kind: 'move', direction, ...(wantRunning ? { running: true } : {}) }, true) !== undefined) {
            lastDirection = direction;
            lastRunning = wantRunning;
            lastMoveMs = inputMs;
          }
        }
        layOut(this.scale.width, this.scale.height, deltaMs);
        return;
      }
      rebaseProgress();
      const missedTraining = synchronizeHydration();
      if (inSettings || meetingSuspended || ((exterior || room === 'club' || room === 'school98') && (this.scale.width <= 0 || this.scale.height <= 0))) {
        return;
      }
      if (room === 'varketiliShop' && shopBlocked()) {
        releaseShopInput();
        shopCatalogue?.close();
        layOut(this.scale.width, this.scale.height);
        return;
      }
      if (isTrain(room)) gameClock()?.setPace(pace());
      sceneElapsedMs += deltaMs;
      streetElapsedMs += deltaMs;
      streetDogs.show(streetElapsedMs);
      if (person === undefined) {
        return;
      }
      const left = held.left.size > 0 || (this.heldKeys.has('left') && !areKeysOff());
      const right = held.right.size > 0 || (this.heldKeys.has('right') && !areKeysOff());
      const direction = left === right ? 0 : right ? 1 : -1;
      const canPrepare = !(room === 'club' && (hydration.phase === 'recovering' || missedTraining));
      if (canPrepare) runPushUps(deltaMs);
      if (greetingMs !== undefined && canPrepare) {
        greetingMs += deltaMs;
        if (greetingVoice?.isPlaying === false || (typeof greetingVoice?.isPlaying !== 'boolean' && greetingMs >= 1_800)) {
          practiceReady = true;
          greetingMs = undefined;
        }
      }
      if (canPrepare) runWarmUp(deltaMs);
      if (warmUp?.isOver && canPrepare) gatheringMs += deltaMs;
      lessonPresentationMs = lesson?.active ? lessonPresentationMs + (canPrepare ? deltaMs : 0) : 0;
      lesson?.passTime(missedTraining ? 0 : deltaMs);
      watchDoors();
      watchStove();
      eat(deltaMs);
      if (canPrepare) runHouseholdUse(deltaMs);
      runWash(deltaMs);
      if (room === 'hall' && this.scale.width > 0 && this.scale.height > 0 && Number.isFinite(deltaMs) && deltaMs > 0) {
        if (strokedMs === undefined) {
          petElapsedMs += deltaMs;
        } else {
          strokedMs += deltaMs;
          if (strokedMs >= STROKE_MS) {
            strokedMs = undefined;
            orderPerson();
            for (const heart of hearts) heart.destroy();
            hearts = [];
          }
        }
        placePet(this.scale.width, this.scale.height);
      }
      if (rest === undefined && !isBusy()) {
        const activeDir: 'left' | 'right' | undefined = direction === 1 ? 'right' : direction === -1 ? 'left' : undefined;
        const pointerRuns = activeDir !== undefined && [...activePointers.values()].some((entry) => entry.direction === activeDir && entry.running);
        const ctrlRuns = direction !== 0 && this.isCtrlHeld() && !areKeysOff();
        isRunning = pointerRuns || ctrlRuns;
        motion = moveOn(motion, { direction, deltaMs, gait: isRunning ? runningGait(person.gait) : person.gait });
      } else {
        isRunning = false;
        lastTap = undefined;
        for (const entry of activePointers.values()) {
          entry.running = false;
          entry.invalidated = true;
        }
      }
      if (isTrain(room) && !hasOpenTrain) {
        rideMs += pace() * deltaMs;
      }
      if (visit === undefined) meal.order = passOrderTime(meal.order, deltaMs);
      else visit.passTime(deltaMs);
      visit?.layOut();
      placeMetro(this.scale.width, this.scale.height);
      passengers?.move({
        deltaMs,
        stop: isTrain(room) && hasOpenTrain && opened === undefined ? trainRide(metroMoment.rideMs, room, boardedAt).station : undefined,
        playerSeat: isTrainSeat(rest) ? rest : undefined,
      });
      passengers?.show(this.scale.width, this.scale.height);
      if (exterior || room === 'club') {
        layOut(this.scale.width, this.scale.height, deltaMs);
      } else {
        placePerson(this.scale.width, this.scale.height);
        placeCombat(this.scale.width, this.scale.height);
        meetOthers(deltaMs);
        showDiscovery(this.scale.width, this.scale.height, deltaMs);
        if (lesson !== undefined) {
          for (const { name, circle, icon } of buttons) {
            circle.setVisible(name === 'settings' || name === 'gameSettings' || (!lesson.active && !school?.shown));
            icon.setVisible(name === 'settings' || name === 'gameSettings' || (!lesson.active && !school?.shown));
          }
        }
      }
      if (room === 'lift') {
        rideMs += deltaMs;
        if (placeLift(this.scale.width, this.scale.height)?.arrived) {
          combatControls?.cancel();
          if (localCombat.active?.phase === 'windup') {
            localCombat = { ...localCombat, active: { ...localCombat.active, phase: 'recovery', elapsedMs: 1350, result: 'cancelled' } };
          }
          openDoor(DOORS.lift.find(({ leadsTo }) => leadsTo !== (from ?? 'corridor')));
        }
      }
      if (schoolTransition !== undefined) {
        schoolTransition = { ...schoolTransition, ms: schoolTransition.ms + deltaMs };
        if (schoolTransition.ms >= DOOR_OPENS_MS) {
          saveInventory(inventory);
          this.scene.restart({ room: 'school98', from: 'school98', inventory, hydration, carried, kimonoOn, outfit, cooking, order: meal.order,
            schoolFrom, schoolArea: schoolTransition.area, schoolEntry: schoolArea } satisfies RoomData);
        }
        return;
      }
      if (opened === undefined) {
        return;
      }
      const { door, ms, late: isLate } = opened;
      opened = { ...opened, ms: ms + deltaMs };
      if (ms < 0) {
        shakeDoor(door, opened.ms);
        if (opened.ms >= 0) {
          showOpenDoor(door);
        }
      }
      if (ms < DOOR_OPENS_MS && opened.ms >= DOOR_OPENS_MS) {
        saveInventory(inventory);
        this.scene.restart({
          room: door.leadsTo, from: room, inventory, hydration, carried, kimonoOn, outfit, late: isLate, cooking, order: meal.order,
          schoolFrom: door.leadsTo === 'school98' ? (room === 'street' ? 'street' : 'avlabariStreet') : schoolFrom,
          shopFrom: door.leadsTo === 'varketiliShop' ? (room === 'street' ? 'street' : 'varketiliStreet') : shopFrom,
          ...(boardingTrain === undefined ? {} : { sharedTrain: boardingTrain }),
          ...(boardingArrival === undefined ? {} : { arrival: boardingArrival }),
          ...(isTrain(room) ? { arrival: { train: room, boardedAt, startedMs: cameInMs, rebaseMs: lastRebaseMs,
            ...(originStop ? { originStop: true } : {}),
            ...(sharedTrain === undefined ? {} : { sharedTrain }) } } : {}),
        } satisfies RoomData);
      }
    };

    const checkpoint = (): void => { if (managed === undefined) saveInventory(inventory); };
    const retireCheckpoint = (): void => {
      globalThis.removeEventListener?.('pagehide', checkpoint);
      this.events.off('destroy', retireCheckpoint);
    };
    globalThis.addEventListener?.('pagehide', checkpoint);
    this.events.once('destroy', retireCheckpoint);
    const syncCharacter = (updated: Character, keepOffset = false): void => {
      if (character === undefined) return;
      const { width, height } = this.scale;
      const oldBox = personBox(width, height, heightShare);
      const homeChanged = homeStopOf(updated) !== homeStop;
      const changed = updated.gender !== character.gender || updated.age !== character.age || updated.kimono !== character.kimono || (updated.belt ?? 'none') !== (character.belt ?? 'none') || updated.pet !== character.pet || homeChanged;
      if (updated.pet !== character.pet) {
        petElapsedMs = 0;
        strokedMs = undefined;
        for (const heart of hearts) {
          heart.destroy();
        }
        hearts = [];
      }
      character = updated;
      membership?.setName?.(updated.name);
      homeStop = homeStopOf(updated);
      doors = doorsOf(room, homeStop, { schoolFrom, shopFrom });
      if (homeChanged && room === 'street') {
        streetDogs.destroy();
        streetDogs = addStreetDogs(this, homeStop);
        discovery = discoveryAt(room, homeStop, schoolArea);
        drawDiscovery(discoveryArt, discovery.motif, discovery.finish);
      }
      if (room === 'corridor') {
        trip = liftTrip(room, from, updated.floor);
      }
      if (changed) {
        person?.destroy();
        person = this.addPerson(updated);
        heightShare = characterLook(updated.gender, updated).heightShare;
        const newBox = personBox(width, height, heightShare);
        const scale = roomScale(width, height);
        if (!keepOffset && scale > 0 && room !== 'club' && !exterior) {
          motion = { ...motion, offset: motion.offset + (oldBox.x + oldBox.width / 2 - newBox.x - newBox.width / 2) / scale };
        }
        const fresh = roomPictures(room, updated);
        for (let index = pictures.length - 1; index >= 0; index -= 1) {
          const picture = pictures[index];
          if (picture !== undefined && !fresh.some(({ part }) => part === picture.part)) {
            picture.image.destroy();
            for (const tile of picture.tiles) {
              tile.destroy();
            }
            pictures.splice(index, 1);
          }
        }
        for (const { part, asset, place } of fresh) {
          const old = pictures.find((picture) => picture.part === part);
          if (old === undefined) {
            const image = this.add.image(0, 0, asset.key).setOrigin(0).setDepth(DEPTHS[part]);
            if (part !== 'shop' && doors.some((door) => door.part === part)) {
              const door = doors.find((door) => door.part === part);
              if (exterior && door !== undefined) {
                const facade = streetBox(room, door.part === 'toiletDoor' ? 'leftDoor' : door.part);
                const aperture = shownDoorBox(door.part, 800, 600);
                image.setInteractive({ x: (aperture.x + viewOffset - facade.x) * RASTER_SCALE, y: (aperture.y - facade.y) * RASTER_SCALE,
                  width: aperture.width * RASTER_SCALE, height: aperture.height * RASTER_SCALE },
                (area: Box, x: number, y: number) => x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height);
              } else image.setInteractive();
              image.on('pointerdown', () => {
                const door = doors.find((door) => door.part === part);
                if (door !== undefined) tapDoor(door);
              });
            }
            pictures.push({ part, asset, place, image, tiles: [] });
          } else if (old.asset.key !== asset.key) {
            old.asset = asset;
            old.image.setTexture(asset.key);
            old.place = place;
          }
        }
        const wantedHands: readonly HandName[] = hasHands
          ? [
              ...fresh.map(({ part }) => part).filter(isHandPart),
              ...(room === 'isaniSight' ? ['shopping' as const] : []),
              ...(FURNITURE_HANDS[room] ?? []),
              ...(isTrain(room) ? TRAIN_SEATS : []),
            ]
          : [];
        for (const hand of [...hands]) {
          if (!wantedHands.includes(hand.part)) {
            hand.circle.destroy();
            hand.drawing.destroy();
            hands.splice(hands.indexOf(hand), 1);
          }
        }
        for (const part of wantedHands) {
          if (!hands.some((hand) => hand.part === part)) {
            const hand = { part, ...this.addHandButton(part, isPartBarred(part)) };
            hand.circle.on('pointerdown', () => activate(part));
            hands.push(hand);
          }
        }
        for (const { item, image } of storedItems()) {
          image.setTint(itemTint(item, updated.kimono));
        }
        if (rest === 'bed') cover?.setTexture(bedPictures(updated).blanket.key);
        orderPerson();
      }
    };
    const onWake = (): void => {
      ownerMotion = undefined;
      if (managed !== undefined) {
        const updated: Character | undefined = this.registry.get(CHARACTER_REGISTRY_KEY);
        if (updated !== undefined) {
          membership?.setName?.(updated.name);
          if (character !== undefined) {
            const decorative: Character = updated.pet === 'none'
              ? { ...character, name: updated.name, pet: 'none' }
              : { ...character, name: updated.name, pet: updated.pet, petName: updated.petName };
            syncCharacter(decorative, true);
          }
          pendingProfileEdit = { gender: updated.gender, age: updated.age, kimono: updated.kimono, belt: updated.belt, homeStop: homeStopOf(updated), floor: updated.floor };
          const editReq = managed.sendIntent({ kind: 'edit-profile', profile: pendingProfileEdit });
          if (editReq !== undefined) { pendingActions.add(editReq); editProfileRequest = editReq; }
        }
        pendingResume = true;
        resumeRequest = managed.sendIntent({ kind: 'resume' });
        if (resumeRequest !== undefined) {
          pendingActions.add(resumeRequest);
          inSettings = false;
        }
        meetingSuspended = false;
        clearAllMotion();
        gameClock()?.setPaused(false); audio?.resumeRoom(room); lesson?.resume();
        layOut(this.scale.width, this.scale.height);
        watchDoors();
        return;
      }
      rebaseProgress();
      hydrationSample = gameClock()?.worldTime().elapsedMs;
      const updated: Character | undefined = this.registry.get(CHARACTER_REGISTRY_KEY);
      if (updated !== undefined && character !== undefined) {
        syncCharacter(updated);
      }
      inSettings = false;
      clearAllMotion();
      gameClock()?.setPaused(false);
      audio?.resumeRoom(room);
      lesson?.resume();
      meetingSuspended = false;
      layOut(this.scale.width, this.scale.height);
      watchDoors();
    };
    this.events.on('wake', onWake);
    const onResize = (gameSize: Phaser.Structs.Size): void => {
      const visible = gameSize.width > 0 && gameSize.height > 0;
      if (!visible) ownerMotion = undefined;
      if (visible !== hydrationViewVisible) {
        if (managed !== undefined && room === 'club') {
          if (!visible && !managedHydrationSuspended) {
            if (managed.sendIntent({ kind: 'hydration-suspend' }) !== undefined) {
              managedHydrationSuspended = true;
              hydrationContinueRequest = undefined;
            }
          } else if (visible && managedHydrationSuspended && hydrationContinueRequest === undefined) {
            const req = managed.sendIntent({ kind: 'hydration-continue' });
            if (req !== undefined) {
              hydrationContinueRequest = req;
              managedHydrationSuspended = false;
            }
          }
        } else if (hydrationViewVisible) {
          synchronizeHydration();
        }
        hydrationSample = gameClock()?.worldTime().elapsedMs;
      }
      hydrationViewVisible = visible;
      layOut(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => {
      discoveryActive = false;
      retireCheckpoint();
      if (managed === undefined) saveInventory(inventory);
      clearPointerMotion();
      this.input?.off?.('pointerup', onGlobalPointerUp);
      this.input?.off?.('pointerupoutside', onGlobalPointerUp);
      this.input?.off?.('gameout', clearPointerMotion);
      this.game?.events?.off?.('blur', clearAllMotion);
      this.events.off('wake', onWake);
      this.scale.off('resize', onResize);
      audio?.leaveRoom();
      gameClock()?.setPaused(false);
      meeting?.away();
      shop?.destroy();
      lesson?.destroy();
      phone?.destroy();
      shopCatalogue?.destroy();
      this.scene.stop(SCHOOL_GOAL_SCENE_KEY);
      hideNotice();
      if (rest === 'bed') {
        gameClock()?.wakeUp();
      }
      if (isTrain(room)) gameClock()?.setPace(1);
      for (const voice of trainerVoices) {
        voice.destroy();
      }
    });
  }

  override update(_time: number, delta: number): void {
    this.onFrame(delta);
  }

  private addLift(horizontalShift: (width: number, height: number) => number): RoomLift {
    const sign = this.add
      .text(0, 0, '', { fontFamily: 'sans-serif', fontStyle: 'bold', color: SIGN_COLOR })
      .setOrigin(0.5)
      .setDepth(DEPTHS.door);
    const passing = [0, 1].map(() => this.add.image(0, 0, LIFT_LANDING.key).setOrigin(0).setDepth(DEPTHS.door).setVisible(false));

    let fontSize: number | undefined;

    const show = ({ floor, passedShare, arrived, from, to }: LiftRide & LiftTrip, width: number, height: number): void => {
      const shift = horizontalShift(width, height);
      const { x, y } = signPlace(width, height);
      sign.setText(String(floor)).setPosition(x + shift, y);
      // each new size draws the text again, also the same one
      const size = SIGN_FONT_SIZE * roomScale(width, height);
      if (size !== fontSize) {
        fontSize = size;
        sign.setFontSize(`${size}px`);
      }
      landings(width, height, { from, to }, passedShare).forEach(({ box, cropTop, cropHeight }, index) => {
        passing[index]
          ?.setVisible(!arrived && cropHeight > 0)
          .setPosition(box.x + shift, box.y)
          .setDisplaySize(box.width, box.height)
          .setCrop(0, RASTER_SCALE * LANDING_SIZE.height * cropTop, RASTER_SCALE * LANDING_SIZE.width, RASTER_SCALE * LANDING_SIZE.height * cropHeight);
      });
    };
    return { show };
  }

  private addMetroSign(): RoomSign {
    const sign = this.add.text(0, 0, '', METRO_SIGN_STYLE).setOrigin(0.5, 0).setDepth(SIGN_DEPTH);
    let shown = '';

    const show = (words: string, width: number, height: number): void => {
      // each change draws the text again
      const wanted = `${words} ${width}x${height}`;
      if (wanted === shown) {
        return;
      }
      shown = wanted;
      const { x, y, fontSize, maxWidth } = metroSignPlace(width, height);
      sign.setText(words).setPosition(x, y);
      fitTextWidth(sign, fontSize, maxWidth);
    };
    return { show };
  }

  private addTunnel(): RoomTunnel {
    const ceiling = this.add.graphics().setDepth(TUNNEL_DEPTH);
    const dark = this.add.graphics().setDepth(TUNNEL_DEPTH);
    const lights = this.add.graphics().setDepth(TUNNEL_DEPTH);
    let shown = '';

    const show = (rideMs: number, width: number, height: number): void => {
      const { wallpaper } = metroLayout(width, height, true);
      const scale = wallpaper.width / WALLPAPER_BOX.width;
      if (scale === 0) {
        ceiling.clear();
        dark.clear();
        lights.clear();
        shown = '';
        return;
      }
      const pitch = scale * TUNNEL_LIGHT.pitch;
      const size = `${width}x${height}`;
      if (size !== shown) {
        shown = size;
        ceiling.clear().fillStyle(0xefe8d6).fillRect(0, 0, width, wallpaper.y + 1);
        dark.clear().fillStyle(TUNNEL_COLOR).fillRect(0, wallpaper.y, width, wallpaper.height);
        lights.clear().fillStyle(TUNNEL_LIGHT_COLOR);
        // one more than the window needs, for the way to the next one
        for (let x = 0; x < width + pitch; x += pitch) {
          lights.fillRect(x, wallpaper.y + scale * TUNNEL_LIGHT.y, scale * TUNNEL_LIGHT.width, scale * TUNNEL_LIGHT.height);
        }
      }
      // the train goes to the right, and back to the left
      const passed = (rideMs * scale * TUNNEL_LIGHT.speed) % pitch;
      lights.setX(passed < 0 ? -pitch - passed : -passed);
    };
    return { show };
  }

  private loadPersonPicture(picture: Picture): void {
    const side = RASTER_SCALE * PERSON_SIZE;
    this.load.svg(roomKey(picture), picture.url, { width: side, height: side });
  }

  // the pictures of every person at once are too much for the memory of a tablet, so the others' ones come with them
  private otherPersonLoader(): (look: PersonLook) => boolean {
    const asked = new Set<string>();
    return (look) => {
      const missing = personPictures(look).filter((picture) => !this.textures.exists(roomKey(picture)));
      const unasked = missing.filter(({ key }) => !asked.has(key));
      for (const picture of unasked) {
        asked.add(picture.key);
        this.loadPersonPicture(picture);
      }
      if (unasked.length > 0 && !this.load.isLoading()) {
        this.load.start();
      }
      return missing.length === 0;
    };
  }

  private addPerson(character: PersonLook & Partial<Pick<Character, 'belt'>>): RoomPerson {
    const { gender } = character;
    const gait = personGait(gender, character.age);
    const pictures = PERSONS[gender];
    const kimonoColor = kimonoHex(character.kimono);
    const behind = this.add.graphics();
    const body = this.add.image(0, 0, roomKey(pictures.body)).setOrigin(0);
    const layers = personLayers(character).map(({ picture, tint, place }) => {
      const image = this.add.image(0, 0, roomKey(picture)).setOrigin(0);
      return { place, image: tint === undefined ? image : image.setTint(tint) };
    });
    const belt = character.belt === undefined || character.belt === 'none'
      ? undefined
      : this.add.image(0, 0, roomKey(character.belt === 'white' ? WORN_BELT_WHITE : WORN_BELT_GREY_WHITE)).setOrigin(0).setVisible(false);
    const inFront = this.add.graphics();
    let carriedImage: Phaser.GameObjects.Image | undefined;
    let personDepth = 0;

    const show = (personPlace: PersonPlace, motion: PersonMotion, scale: number): void => {
      const { x: frameX, y: floorY, angle, size, rest, floorPose, carried, eating, household, kimonoOn, running, facing: standingSide = 1 } = personPlace;
      const activeGait = running ? runningGait(gait) : gait;
      const frameScale = size / PERSON_FRAME;
      const walkingPose = floorPose ?? personPose(motion, activeGait);
      let pose = kimonoOn && floorPose === undefined && rest === undefined && !walkingPose.moving ? sideStanding(standingSide) : walkingPose;
      let householdPoint: Point | undefined;
      if (household !== undefined && frameScale > 0) {
        const phase = household.elapsedMs * Math.PI / (household.kind === 'dry' ? 350 : 120);
        const facing = pose.turn < 0 ? -1 : 1;
        const brushSide = STORED.toothbrush.size * scale / frameScale;
        householdPoint = household.kind === 'dry'
          ? { x: PERSON_FRAME / 2 + FACE_SHIFT * pose.turn + 14 * Math.sin(phase), y: MOUTH_SHARE * PERSON_FRAME + 25 * (1 - Math.cos(phase)) }
          : { x: PERSON_FRAME / 2 + FACE_SHIFT * pose.turn + facing * (brushSide / 4 + 3 * Math.sin(phase)), y: MOUTH_SHARE * PERSON_FRAME + brushSide / 10 };
        const grip = household.kind === 'dry' ? householdPoint
          : { x: householdPoint.x + facing * brushSide / 3, y: householdPoint.y + brushSide / 12 };
        const dx = (grip.x - (pose.turn === 0 ? PERSON_FRAME / 2 + 46 : PERSON_FRAME / 2)) * facing;
        const dy = grip.y - SHOULDER_Y;
        const reach = Math.max(UPPER_ARM - FOREARM + 0.001, Math.min(UPPER_ARM + FOREARM - 0.001, Math.hypot(dx, dy)));
        const upper = Math.atan2(dx, dy) - Math.acos((UPPER_ARM ** 2 + reach ** 2 - FOREARM ** 2) / (2 * UPPER_ARM * reach));
        pose = { ...pose, moving: true, arms: { ...pose.arms, [pose.turn === 1 ? 'right' : 'left']: {
          upper: upper * 180 / Math.PI,
          lower: Math.atan2(dx - UPPER_ARM * Math.sin(upper), dy - UPPER_ARM * Math.cos(upper)) * 180 / Math.PI,
        } } };
      }
      // a lying figure turned to the left is the mirror picture of the same place turned to the right, around its own middle
      const mirrored = floorPose !== undefined && pose.turn < 0;
      const x = mirrored ? frameX + 2 * frameScale * turnedExtent(pose, -angle).middle - size * Math.cos(radians(angle)) : frameX;
      const y = floorY - scale * heightAboveFloor(motion, activeGait) - (mirrored ? size * Math.sin(radians(angle)) : 0);
      const movingPicture = pose.turn === 0 ? pictures.movingFront : pictures.movingSide;
      body
        .setTexture(roomKey(pose.moving ? movingPicture : isSitting(rest) ? pictures.bodySitting : pictures.body))
        .setFlipX(pose.turn < 0)
        .setPosition(x, y)
        .setAngle(angle)
        .setDisplaySize(size, size);
      cropCovered(body, rest);
      // along the frame, which a push-up turns
      const faceShift = frameScale * FACE_SHIFT * pose.turn;
      const faceX = x + faceShift * Math.cos(radians(angle));
      const faceY = y + faceShift * Math.sin(radians(angle));
      for (const { place, image } of layers) {
        image
          .setVisible(place !== 'clothes' || kimonoOn || personPlace.outfit === 'schoolUniform' || !pose.moving)
          // the ponytail and the knot of the headband are drawn on the right, behind a head that turns left
          .setFlipX(place === 'back-of-head' ? pose.turn > 0 : pose.turn < 0)
          .setPosition(place === 'face' ? faceX : x, place === 'face' ? faceY : y)
          .setAngle(angle)
          .setDisplaySize(size, size);
        if (place === 'clothes') {
          image.setTexture(roomKey(clothesPicture(pictures, pose, personPlace)));
          if (kimonoOn) {
            image.setTint(kimonoColor);
          } else {
            image.clearTint();
          }
          cropCovered(image, rest);
        }
      }
      for (const drawing of [behind, inFront]) {
        drawing.setPosition(x, y).setAngle(angle).setScale(frameScale);
      }
      // a window with no size has no scale
      const frameUnits = frameScale > 0 ? scale / frameScale : 0;
      drawLimbs(
        { behind, inFront },
        {
          gender,
          pose,
          kimonoColor: kimonoOn ? kimonoColor : undefined,
          outfit: personPlace.outfit,
          height: frameUnits * heightAboveFloor(motion, activeGait),
          stepLift: frameUnits * stepLift(motion, activeGait),
          jumpPoseShare: floorPose === undefined ? jumpPoseShare(motion, activeGait) : 1,
          isLying: floorPose !== undefined,
        },
      );
      if (belt !== undefined) {
        belt.setFrame(pose.turn === 0 ? '__BASE' : 'side').setPosition(x, y).setDisplaySize(size, size).setAngle(angle).setFlipX(pose.turn < 0).setVisible(kimonoOn);
        cropCovered(belt, rest);
      }
      if (carried === undefined) {
        carriedImage?.destroy();
        carriedImage = undefined;
        return;
      }
      const inHand = carriedPoint(gender, pose, isSitting(rest));
      const point = householdPoint === undefined
        ? eating?.mouth ?? { x: x + frameScale * inHand.x, y: y + frameScale * inHand.y }
        : { x: x + frameScale * householdPoint.x, y: y + frameScale * householdPoint.y };
      const stored = (carried in STORED) ? STORED[carried as ItemPart] : undefined;
      const picture = stored?.picture ?? DISH_PICTURES[carried as keyof typeof DISH_PICTURES];
      const side = scale * (stored?.size ?? 60) * (eating?.leftShare ?? 1);
      const texture = stored === undefined ? picture.key : roomKey(picture);
      carriedImage ??= this.add.image(0, 0, texture).setDepth(personDepth);
      carriedImage
        .setTexture(texture)
        .setFlipX(carried === 'toothbrush' && pose.turn < 0)
        .setPosition(point.x, point.y)
        .setDisplaySize(side, side)
        .setVisible(!isCovered(rest) && floorPose === undefined);
    };
    const drawn = [behind, body, ...layers.map(({ image }) => image), ...(belt === undefined ? [] : [belt]), inFront];
    const setDepth = (depth: number): void => {
      for (const object of drawn) {
        object.setDepth(depth);
      }
      personDepth = depth;
      carriedImage?.setDepth(depth);
    };
    return {
      gait, show, setDepth,
      destroy: () => {
        for (const object of drawn) object.destroy();
        carriedImage?.destroy();
      },
    };
  }

  private addOpenHolder(part: HolderPart, character: Character | undefined): OpenHolder {
    return {
      picture: isBuiltIn(part) ? this.add.image(0, 0, BUILT_IN[part].openPicture.key).setOrigin(0).setDepth(DEPTHS.furniture) : undefined,
      items: part === 'bedsideTable' ? [this.addStoredItem('cookies', character, 'bedsideCookies'), this.addStoredItem('phone', character)]
        : STORED_PARTS.filter((item) => STORED[item].holder === part).map((item) => this.addStoredItem(item, character)),
    };
  }

  private addStoredItem(item: StoredPart, character: Character | undefined, handPart: HandName = item): StoredItem {
    return {
      item,
      image: this.add.image(0, 0, roomKey(STORED[item].picture)).setDepth(DEPTHS.furniture).setTint(itemTint(item, character?.kimono ?? 'none')),
      hand: { part: handPart, ...this.addHandButton(handPart) },
    };
  }

  private addButton(name: RoomButtonName): Button {
    const circle = this.addRoundButton();
    const icon =
      name === 'settings' || name === 'gameSettings'
        ? this.addSettingsIcon(name === 'settings')
        : this.add
            .triangle(0, 0, 0, ARROW_HEIGHT, ARROW_WIDTH / 2, 0, ARROW_WIDTH, ARROW_HEIGHT, BLACK_COLOR)
            .setAngle(ARROW_ANGLES[name]);
    icon.setDepth(BUTTON_DEPTH);
    return { circle, icon };
  }

  private addSettingsIcon(withPerson: boolean): Phaser.GameObjects.Graphics {
    const icon = this.add.graphics();
    if (withPerson) {
      icon.fillStyle(BLACK_COLOR)
        .fillCircle(ICON_PERSON_X, ICON_HEAD_Y, ICON_HEAD_RADIUS)
        .slice(ICON_PERSON_X, ICON_SHOULDERS_Y, ICON_SHOULDERS_RADIUS, Math.PI, 2 * Math.PI)
        .fillPath().fillStyle(WHITE_COLOR).fillCircle(GEAR_X, GEAR_Y, GEAR_DISC_RADIUS);
    }
    const x = withPerson ? GEAR_X : 0;
    const y = withPerson ? GEAR_Y : 0;
    const size = withPerson ? 1 : 2;
    icon.fillStyle(BLACK_COLOR).beginPath();
    // every tooth has four corners: up, across the tip, down and across the gap to the next tooth
    for (let corner = 0; corner < 4 * GEAR_TEETH; corner += 1) {
      const radius = size * (corner % 4 < 2 ? GEAR_TOOTH_RADIUS : GEAR_RADIUS);
      const angle = (2 * Math.PI * corner) / (4 * GEAR_TEETH);
      icon.lineTo(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
    }
    return icon.closePath().fillPath().fillStyle(WHITE_COLOR).fillCircle(x, y, size * GEAR_HOLE_RADIUS);
  }

  private addPushUpButton(): Button & { readonly icon: Phaser.GameObjects.Graphics; readonly counter: Phaser.GameObjects.Text } {
    const circle = this.addRoundButton();
    // a person on straight arms over the floor
    const icon = this.add
      .graphics()
      .setDepth(BUTTON_DEPTH)
      .fillStyle(BLACK_COLOR)
      .fillCircle(26, -16, 8)
      .lineStyle(10, BLACK_COLOR)
      .lineBetween(16, -8, -28, 12)
      .fillCircle(16, -8, 5)
      .fillCircle(-28, 12, 5)
      .lineStyle(7, BLACK_COLOR)
      .lineBetween(15, -8, 15, 18)
      .lineStyle(4, BLACK_COLOR)
      .lineBetween(-36, 20, 36, 20);
    const counter = this.add.text(0, 0, '', COUNTER_STYLE).setOrigin(0.5, 1).setDepth(BUTTON_DEPTH);
    return { circle, icon, counter };
  }

  private addHandButton(part?: HandName, isCrossedOut = false): HandButton {
    const circle = this.addRoundButton(1).setAlpha(HAND_ALPHA);
    if (part !== undefined) circle.setName(handButtonName(part));
    const drawing = this.add.graphics().setDepth(BUTTON_DEPTH).setAlpha(HAND_ALPHA);
    drawHand(drawing, isCrossedOut);
    return { circle, drawing };
  }

  private addRoundButton(fillAlpha = BUTTON_ALPHA): Phaser.GameObjects.Arc {
    return this.add
      .circle(0, 0, BUTTON_RADIUS, WHITE_COLOR, fillAlpha)
      .setStrokeStyle(BUTTON_BORDER_WIDTH, BLACK_COLOR)
      .setDepth(BUTTON_DEPTH)
      .setInteractive();
  }
}
