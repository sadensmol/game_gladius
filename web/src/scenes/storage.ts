import type { Box } from './room-geometry';

export type CabinetPart = 'wallCabinet' | 'baseCabinet';

export type ItemPart = 'gi' | 'plate' | 'mug';

export function cabinetBox(_part: CabinetPart, _width: number, _height: number): Box {
  return { x: 0, y: 0, width: 0, height: 0 };
}
