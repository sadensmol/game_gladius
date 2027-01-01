import type Phaser from 'phaser';
import type { Language } from '../language';
import type { CityStation, Station } from '../metro';
import type { SchoolArea } from '../school-day';
import type { RoomName } from './training';

const INK = 0x364d60;
const CREAM = 0xffeac0;
const OCHRE = 0xa55e35;
const TEAL = 0x387d79;

const MOTIFS = {
  crescent: ['-1,-10 -8,-7 -11,0 -8,7 -1,10 7,8 11,3 3,5 -2,1 -4,-4 -1,-10'],
  drop: ['0,-11 -8,-1 -9,4 -5,9 0,11 5,9 9,4 8,-1 0,-11', '-4,4 -2,6 2,6 4,4', '-4,0 -4,1', '4,0 4,1'],
  paw: ['-8,7 -7,3 0,-1 7,3 8,7 5,9 0,7 -5,9 -8,7', '-9,-3 -10,-6 -8,-8 -6,-5 -9,-3', '-3,-5 -5,-9 -3,-11 -1,-9 -3,-5', '4,-5 2,-9 5,-10 6,-7 4,-5', '9,-2 7,-5 10,-7 11,-4 9,-2'],
  cutlery: ['-9,-8 -11,-4 -9,0 -5,-1 -3,-5 -5,-9 -9,-8', '-7,-1 -1,8 3,7', '5,-10 2,-5 8,-2 11,-7', '8,-9 5,-4 -4,9 -8,8'],
  mouseDoor: ['-8,10 -8,0 -6,-7 0,-10 6,-7 8,0 8,10 -8,10', '3,3 4,3', '0,-5 0,8'],
  boots: ['-9,-8 -3,-8 -4,3 0,5 -1,9 -11,9 -11,5 -9,3 -9,-8', '3,-8 9,-8 8,3 12,5 11,9 2,9 2,4 3,-8'],
  star: ['0,-11 3,-4 11,-3 5,2 7,10 0,5 -7,10 -5,2 -11,-3 -3,-4 0,-11'],
  snail: ['-10,7 8,7 11,4 9,0 7,2 10,6', '-10,7 -9,0 -5,-5 1,-5 5,-1 5,3 1,5 -4,3 -5,0 -1,-2 2,0 0,2', '8,1 7,-3', '10,0 11,-3'],
  arrows: ['-11,-5 7,-5 2,-10', '7,-5 2,0', '11,5 -7,5 -2,0', '-7,5 -2,10'],
  bird: ['-12,1 -4,2 -7,-9 3,0 9,-4 12,-1 7,1 3,7 -4,5 -12,1', '-4,2 3,0 3,7'],
  crane: ['-12,0 -6,4 -2,-7 4,4 8,-4 11,-6 12,-3 9,-3 7,7 0,9 -6,4 -12,0', '-2,-7 0,9'],
  kite: ['0,-11 9,-3 0,4 -9,-3 0,-11', '0,-11 0,4 -4,7 4,8 -1,12', '-9,-3 9,-3'],
  kiteTail: ['-11,-5 10,-5', '-11,5 10,5', '-4,-9 -4,10', '7,-9 7,10', '-9,-10 -3,-6 2,-10 0,-2 -3,-6 -9,-2 -9,-10'],
  boat: ['-12,3 12,3 7,9 -7,9 -12,3', '-7,3 1,-9 8,3', '1,-9 1,3'],
  pinwheel: ['0,0 -10,-2 -6,-9 0,0 2,-10 9,-6 0,0 10,2 6,9 0,0 -2,10 -9,6 0,0'],
  leaf: ['-10,8 -7,-3 2,-9 11,-9 10,0 5,6 -10,8 7,-5', '-4,3 3,3', '1,-1 1,-5'],
  orbit: ['-11,2 -7,-4 2,-8 10,-7 11,-4 7,2 -3,7 -10,7 -11,2', '-3,0 0,-4 4,-2 4,2 1,5 -3,3 -3,0'],
  marbles: ['-12,2 -9,-2 -5,2 -9,6 -12,2', '-4,-2 1,-7 6,-2 1,3 -4,-2', '7,1 10,-2 13,1 10,4 7,1', '-5,0 8,-5'],
  flowerPot: ['-7,2 7,2 5,10 -5,10 -7,2 7,5 -6,7', '0,2 0,-6 -5,-5 -8,-9 -3,-9 0,-6 5,-11 8,-8 6,-5 0,-6'],
  fries: ['-8,0 0,3 7,0 5,10 -5,10 -8,0', '-6,1 -8,-9 -4,-9 -2,2', '0,2 0,-11 4,-10 3,1', '4,-1 12,-6 13,-3 7,1'],
  fish: ['-12,0 -5,-6 0,-7 6,-2 12,-6 11,6 6,2 0,7 -5,6 -12,0', '-7,-1 -6,-1', '-1,-6 2,0 -1,6'],
  sparkle: ['0,-11 3,-3 11,0 3,3 0,11 -3,3 -11,0 -3,-3 0,-11', '8,-9 8,-5', '6,-7 10,-7'],
  peaPod: ['-12,2 -7,-3 6,-5 12,-9 10,0 5,6 -4,8 -10,6 -12,2', '-7,2 -5,1 -3,2 -5,4 -7,2', '-1,1 1,0 3,1 1,3 -1,1', '5,-1 7,0'],
  hare: ['-4,-2 -8,-10 -6,-12 -1,-4 2,-4 5,-12 8,-11 5,-2 8,2 7,7 1,10 -5,8 -8,4 -7,0 -4,-2', '-3,2 -3,3', '4,2 4,3', '-1,6 2,6'],
  sun: ['-5,-4 0,-6 5,-4 6,1 3,5 -3,5 -6,1 -5,-4', '0,-9 0,-12', '0,8 0,11', '-9,0 -12,0', '9,0 12,0', '7,6 9,8', '-7,6 -9,8', '7,-6 9,-8', '-7,-6 -9,-8', '-2,1 0,3 2,1'],
  cup: ['-9,-1 6,-1 5,5 2,8 -5,8 -8,5 -9,-1', '6,0 11,0 10,4 5,5', '-11,10 10,10', '-2,-4 -4,-7 2,-11 2,-7 -2,-4'],
  pennant: ['-10,-10 10,-10', '-8,-10 -8,9 0,6 8,9 8,-10', '-2,-2 0,-5 2,-2 0,2 -2,-2'],
  fox: ['-10,1 -9,-9 -3,-4 3,-4 9,-9 10,1 0,10 -10,1', '-10,1 -4,1 0,6 4,1 10,1', '-5,-1 -4,-1', '5,-1 4,-1', '-1,6 1,6'],
  balconies: ['-11,2 -11,-7 -3,-7 -3,2 -11,2 -11,6 -2,6 -2,2 -11,2', '2,2 2,-7 10,-7 10,2 2,2 2,6 11,6 11,2 2,2', '-6,2 -6,6', '7,2 7,6'],
  basket: ['-11,-2 11,-2 8,8 -8,8 -11,-2', '-6,-2 -4,-8 4,-8 6,-2', '-9,3 9,3', '-4,-2 -3,8', '4,-2 3,8'],
  book: ['0,-6 -5,-9 -11,-8 -11,5 -6,5 0,8 6,5 11,5 11,-8 5,-9 0,-6 0,8'],
  rose: ['0,10 0,0 -7,-3 -8,-8 -3,-6 0,-10 3,-6 8,-8 7,-3 0,0', '-8,3 -4,3 0,7 5,3 8,3'],
  feather: ['-10,10 7,-8 11,-10 8,-1 2,5 -6,6 -7,1 -1,-6 7,-8', '-3,2 1,2', '1,-2 5,-2'],
  spotlight: ['-3,-10 5,-7 1,0 -6,-3 -3,-10', '1,0 12,8 -10,8 -6,-3'],
  suitcase: ['-11,-4 11,-4 11,8 -11,8 -11,-4', '-4,-4 -4,-8 4,-8 4,-4', '-6,-4 -6,8', '6,-4 6,8'],
  wheel: ['0,-10 7,-7 10,0 7,7 0,10 -7,7 -10,0 -7,-7 0,-10 0,10', '-10,0 10,0', '-7,-7 7,7', '-7,7 7,-7'],
  ball: ['-10,0 -7,-7 0,-10 7,-7 10,0 7,7 0,10 -7,7 -10,0', '-7,-7 -2,-3 2,4 7,7', '-8,6 -3,0 3,-2 8,-6'],
  paws: ['-10,4 -6,1 -2,4 -3,7 -9,7 -10,4', '-10,-1 -10,-2', '-6,-3 -6,-4', '-2,-1 -2,-2', '2,-3 6,-6 10,-3 9,0 3,0 2,-3', '2,-8 2,-9', '6,-10 6,-11', '10,-8 10,-9'],
  button: ['-9,-5 -5,-9 5,-9 9,-5 9,5 5,9 -5,9 -9,5 -9,-5', '-3,-3 -2,-3', '3,-3 4,-3', '-3,3 -2,3', '3,3 4,3'],
  scroll: ['-9,6 -6,-7 8,-7 11,-4 8,-1 5,-4 8,-7', '-6,-7 -3,-4 -6,6 -9,8 -12,5 -9,2 -6,4', '-9,8 4,8 7,0'],
  bow: ['0,0 -10,-7 -10,7 0,0 10,-7 10,7 0,0', '-2,-2 2,-2 2,2 -2,2 -2,-2'],
  tag: ['-11,2 -3,-6 6,-6 10,0 6,6 -6,6 -11,2', '5,-1 5,1', '-6,2 0,2'],
  flower: ['0,-2 -5,-9 -9,-5 -3,0 -9,5 -5,9 0,3 5,9 9,5 3,0 9,-5 5,-9 0,-2', '-1,-1 1,-1 1,1 -1,1 -1,-1'],
  ruler: ['-10,-9 -10,9 11,9 -10,-9', '-6,-1 -6,5 1,5 -6,-1', '-6,9 -6,7', '-2,9 -2,7', '2,9 2,7'],
  playhouse: ['-11,-1 0,-10 11,-1', '-8,-3 -8,10 8,10 8,-3', '-4,10 -4,0 4,0 4,10'],
  rockingHorse: ['-11,6 -7,10 6,10 11,6', '-8,7 -6,0 2,0 4,-8 10,-5 8,-1 6,-2 6,7', '-6,0 -10,-3'],
  apples: ['-11,0 -8,-3 -5,-2 -2,-3 0,0 -2,6 -5,7 -9,6 -11,0', '-5,-2 -6,-6 -3,-8', '1,-3 3,-6 6,-5 9,-6 12,-3 11,3 8,5 4,4 1,-3', '6,-5 7,-9 10,-10'],
  pear: ['0,-8 -3,-6 -4,-1 -9,4 -7,8 -2,10 4,10 9,6 8,3 4,-1 3,-6 0,-8 1,-11 5,-12'],
  prism: ['-10,5 -2,-8 5,5 -10,5', '-2,-8 3,-10 11,3 5,5', '5,5 11,3', '-12,-2 -6,-2', '9,-4 13,-4'],
  leaves: ['0,9 0,0 -10,-2 -11,-9 -4,-8 0,0 2,-2 5,-9 11,-10 10,-4 4,0 0,0'],
  leafBird: ['-11,3 -4,2 -3,-5 5,-9 3,-3 8,-4 12,-1 8,0 5,5 -4,7 -11,3', '-4,2 4,-2'],
  pencil: ['-10,10 -9,4 5,-10 10,-5 -4,9 -10,10', '-9,4 -4,9', '2,-7 7,-2'],
  rider: ['-10,7 -8,-1 3,-1 7,-7 12,-4 10,0 7,-1 5,5 3,8 0,8 1,2 -5,2 -7,8', '-2,-2 0,-6 -3,-8 -5,-7 -5,-5 -2,-4 2,-3 6,-4'],
  ticket: ['-11,-6 11,-6 11,-2 8,0 11,2 11,6 -11,6 -11,2 -8,0 -11,-2 -11,-6', '4,-3 4,-1', '4,1 4,3'],
  notes: ['-9,4 -11,4 -12,7 -9,8 -6,6 -6,-7 6,-10 6,3 3,2 1,4 2,6 5,6 6,3', '-6,-3 6,-6'],
  ribbon: ['-10,-2 -8,-7 -3,-6 0,-1 3,-6 8,-7 10,-2 7,1 0,-1 -7,1 -10,-2', '0,-1 -6,8 -1,6 0,9 3,2 7,8'],
  curtain: ['-11,-8 11,-8 11,9 5,9 7,1 2,-8', '-2,-8 -7,1 -5,9 -11,9 -11,-8', '-11,1 -7,1', '7,1 11,1'],
  luggage: ['-11,-3 0,-3 0,8 -11,8 -11,-3', '-8,-3 -8,-7 -3,-7 -3,-3', '2,-1 11,-1 11,7 2,7 2,-1', '4,-1 4,-4 9,-4 9,-1'],
  signal: ['-4,-10 4,-10 4,3 -4,3 -4,-10', '0,-7 0,-6', '0,-2 0,-1', '0,3 0,10', '-6,10 6,10'],
  carriage: ['-12,-6 12,-6 12,4 -12,4 -12,-6', '-8,-3 -5,-3', '-1,-3 2,-3', '6,-3 9,-3', '-7,4 -9,7 -5,7 -7,4', '7,4 5,7 9,7 7,4'],
} satisfies Record<string, readonly string[]>;

type Motif = keyof typeof MOTIFS;
type Caption = keyof typeof CAPTIONS;
type Discovery = {
  readonly motif: Motif;
  readonly x: number;
  readonly y: number;
  readonly surface?: 'architecture' | 'bed' | 'sofa' | 'furniture' | 'door' | 'shelves' | 'wallpaper';
  readonly finish?: 'chalk' | 'clay';
  readonly reveal?: { readonly motif: Motif; readonly caption: Caption };
};

export const CAPTIONS = {
  neighbors: { en: 'Very small neighbors.', ka: 'პაწაწინა მეზობლები.', ru: 'Очень маленькие соседи.', uk: 'Дуже маленькі сусіди.' },
  shortcut: { en: 'A shortcut for birds.', ka: 'მოკლე გზა ჩიტებისთვის.', ru: 'Короткий путь для птиц.', uk: 'Короткий шлях для птахів.' },
  playground: { en: 'A playground for ants.', ka: 'ჭიანჭველების სათამაშო მოედანი.', ru: 'Площадка для муравьёв.', uk: 'Майданчик для мурашок.' },
  window: { en: 'The window has a fish.', ka: 'ფანჯარაში თევზია.', ru: 'В окне рыбка.', uk: 'У вікні рибка.' },
  planets: { en: 'A tiny solar system.', ka: 'პაწაწინა მზის სისტემა.', ru: 'Крошечная Солнечная система.', uk: 'Крихітна Сонячна система.' },
  fans: { en: 'The quiet fan club.', ka: 'ჩუმი გულშემატკივრების კლუბი.', ru: 'Тихий клуб болельщиков.', uk: 'Тихий клуб уболівальників.' },
} satisfies Record<string, Record<Language, string>>;

const ROOMS = {
  bedroom: { motif: 'crescent', surface: 'bed', x: 0.045, y: 0.24 },
  toilet: { motif: 'drop', x: 300, y: 185 },
  hall: { motif: 'paw', surface: 'sofa', x: 0.06, y: 0.43 },
  kitchen: { motif: 'cutlery', surface: 'furniture', x: 0.14, y: -0.07 },
  corridor: { motif: 'mouseDoor', x: 400, y: 376, reveal: { motif: 'boots', caption: 'neighbors' } },
  lift: { motif: 'star', surface: 'door', x: 0.80, y: 0.82 },
  ground: { motif: 'snail', x: 440, y: 445 },
  passage: { motif: 'arrows', x: 400, y: 322, reveal: { motif: 'bird', caption: 'shortcut' } },
  firstTrain: { motif: 'kite', surface: 'wallpaper', x: 0.33, y: 0.25 },
  firstTrainBack: { motif: 'boat', surface: 'wallpaper', x: 0.33, y: 0.25 },
  secondTrain: { motif: 'pinwheel', surface: 'wallpaper', x: 0.33, y: 0.25 },
  secondTrainBack: { motif: 'leaf', surface: 'wallpaper', x: 0.33, y: 0.25 },
  universityStreet: { motif: 'orbit', x: 1850, y: 423, reveal: { motif: 'marbles', caption: 'planets' } },
  clubStreet: { motif: 'flowerPot', x: 1000, y: 419 },
  mcdonalds: { motif: 'fries', x: 256, y: 285 },
  isaniShopping: { motif: 'fish', x: 540, y: 274 },
  varketiliShop: { motif: 'peaPod', surface: 'shelves', x: 0.76, y: 0.13 },
  club: { motif: 'pennant', x: 1000, y: 328, reveal: { motif: 'fox', caption: 'fans' } },
} satisfies Partial<Record<RoomName, Discovery>>;

const SCHOOL = {
  hall: { motif: 'hare', x: 405, y: 176 },
  classroomA: { motif: 'crane', x: 550, y: 278 },
  classroomB: { motif: 'sun', x: 550, y: 278 },
  cafe: { motif: 'cup', x: 493, y: 272 },
} satisfies Record<SchoolArea, Discovery>;

const PLATFORMS = {
  varketili: 'balconies', samgori: 'basket', isani: 'fish', aragveli300: 'leaf', avlabari: 'book', libertySquare: 'rose',
  rustaveli: 'feather', marjanishvili: 'spotlight', stationSquare: 'suitcase', stationSquare2: 'wheel',
  tsereteli: 'pinwheel', technicalUniversity: 'orbit',
} satisfies Record<Station | 'stationSquare2', Motif>;

const HOME = {
  varketili: 'ball', samgori: 'paws', isani: 'button', aragveli300: 'paw', avlabari: 'star', libertySquare: 'paw',
  rustaveli: 'scroll', marjanishvili: 'bow', stationSquare: 'tag', tsereteli: 'flower', technicalUniversity: 'ruler',
} satisfies Record<Station, Motif>;

const VISITOR = {
  varketiliStreet: 'playhouse', samgoriStreet: 'apples', isaniStreet: 'prism', aragveli300Street: 'leaves',
  avlabariStreet: 'pencil', libertySquareStreet: 'rose', rustaveliStreet: 'ticket', marjanishviliStreet: 'ribbon',
  stationSquareStreet: 'luggage', tsereteliStreet: 'flower',
} satisfies Record<`${CityStation}Street`, Motif>;

const LANDMARK = {
  varketiliSight: 'kiteTail', samgoriSight: 'pear', isaniSight: 'sparkle', aragveli300Sight: 'leafBird',
  avlabariSight: 'leaf', libertySquareSight: 'rider', rustaveliSight: 'notes', marjanishviliSight: 'curtain',
  stationSquareSight: 'signal', tsereteliSight: 'carriage',
} satisfies Record<`${CityStation}Sight`, Motif>;

export function discoveryAt(room: RoomName, home: Station, schoolArea: SchoolArea): Discovery {
  switch (room) {
    case 'street': return {
      motif: HOME[home], x: 1800, y: 415,
      ...(home === 'aragveli300' ? { finish: 'chalk' } : home === 'libertySquare' ? { finish: 'clay' } : {}),
    };
    case 'school98': return SCHOOL[schoolArea];
    case 'varketiliStreet': return { motif: VISITOR[room], x: 1800, y: 379, reveal: { motif: 'rockingHorse', caption: 'playground' } };
    case 'isaniSight': return { motif: LANDMARK[room], x: 2010, y: 347, reveal: { motif: 'fish', caption: 'window' } };
    case 'samgoriStreet': case 'isaniStreet': case 'aragveli300Street': case 'avlabariStreet': case 'libertySquareStreet':
    case 'rustaveliStreet': case 'marjanishviliStreet': case 'stationSquareStreet': case 'tsereteliStreet':
      return { motif: VISITOR[room], x: 1800, y: 403 };
    case 'varketiliSight': case 'samgoriSight': case 'aragveli300Sight': case 'avlabariSight': case 'libertySquareSight':
    case 'rustaveliSight': case 'marjanishviliSight': case 'stationSquareSight': case 'tsereteliSight':
      return { motif: LANDMARK[room], x: 2010, y: 403 };
    case 'varketili': case 'samgori': case 'isani': case 'aragveli300': case 'avlabari': case 'libertySquare':
    case 'rustaveli': case 'marjanishvili': case 'stationSquare': case 'stationSquare2': case 'tsereteli': case 'technicalUniversity':
      return { motif: PLATFORMS[room], surface: 'architecture', x: room === 'stationSquare2' ? 0.78 : 0.22, y: 0.12 };
    default:
      return ROOMS[room];
  }
}

export function drawDiscovery(art: Phaser.GameObjects.Graphics, motif: Motif, finish?: Discovery['finish'] | 'reveal'): void {
  art.clear().fillStyle(finish === 'reveal' ? 0xfff5dc : finish === 'chalk' ? INK : CREAM, finish === 'reveal' ? 1 : 0.9)
    .fillRoundedRect(-16, -15, 32, 30, 5);
  art.lineStyle(1.2, finish === 'reveal' ? TEAL : OCHRE, 0.85).strokeRoundedRect(-16, -15, 32, 30, 5);
  art.lineStyle(1.55, finish === 'reveal' ? TEAL : finish === 'chalk' ? 0xffffff : finish === 'clay' ? 0x855330 : INK, 1);
  for (const path of MOTIFS[motif]) {
    art.beginPath();
    path.split(' ').forEach((point, index) => {
      const [x = 0, y = 0] = point.split(',').map(Number);
      if (index === 0) art.moveTo(x, y); else art.lineTo(x, y);
    });
    art.strokePath();
  }
}
