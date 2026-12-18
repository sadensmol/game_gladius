import { CITY_STATIONS, type Station } from '../metro';
import type { MetroPart } from './metro-rooms';
import { type Box, FLOOR_BOX, ROOM_HEIGHT, roomScale } from './room-geometry';
import { SHOP_STREET_BOX } from './shop';

export const STREET_WIDTH = 3200;

export type WorldView = { readonly width: number; readonly offset: number };

export function streetContext(room: string, homeStop: Station): Station | undefined {
  if (room === 'street') return homeStop;
  if (room === 'universityStreet' || room === 'clubStreet') return 'technicalUniversity';
  return CITY_STATIONS.find((station) => room === `${station}Street` || room === `${station}Sight`);
}

export function streetBox(room: string, part: MetroPart | 'streetApple'): Box {
  switch (part) {
    case 'wallpaper': return { x: 0, y: 0, width: STREET_WIDTH, height: 420 };
    case 'frontage': return { x: 0, y: 90, width: STREET_WIDTH, height: 330 };
    case 'architecture': return { x: 0, y: 0, width: 800, height: 420 };
    case 'floor': return { x: 0, y: 420, width: STREET_WIDTH, height: 180 };
    case 'streetApple': return { x: 770, y: 490, width: 60, height: 60 };
    case 'shop': return SHOP_STREET_BOX;
    case 'leftDoor': return room === 'street' || room === 'clubStreet' || room.endsWith('Sight')
      ? { x: 325, y: 90, width: 150, height: 330 }
      : { x: 900, y: 90, width: 600, height: 330 };
    case 'door': return room === 'street'
      ? { x: 900, y: 90, width: 600, height: 330 }
      : { x: 2725, y: 90, width: 150, height: 330 };
    case 'school': return { x: 2000, y: 140, width: 400, height: 280 };
    case 'restaurant': return { x: 1400, y: 140, width: 400, height: 280 };
    case 'shopping': return { x: 1668, y: 312, width: 104, height: 66 };
    case 'sight': return { x: 1300, y: 0, width: 800, height: 420 };
    case 'emblem': return { x: 355, y: 120, width: 90, height: 90 };
    case 'train': return { x: 0, y: 110, width: 800, height: 310 };
    case 'trainDoor': return { x: 315, y: 140, width: 170, height: 280 };
    case 'benches': return { x: 60, y: 270, width: 680, height: 250 };
  }
}

export function projectStreet(box: Box, view: { readonly width: number; readonly height: number; readonly offset: number }): Box {
  const scale = roomScale(view.width, view.height);
  return {
    x: box.x * scale - view.offset,
    y: view.height * FLOOR_BOX.y / ROOM_HEIGHT + (box.y - FLOOR_BOX.y) * scale,
    width: box.width * scale,
    height: box.height * scale,
  };
}
