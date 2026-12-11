export type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

export type Size = Pick<Box, 'width' | 'height'>;

export const ROOM_WIDTH = 800;
export const ROOM_HEIGHT = 600;
// the furniture stands on this line of the room height
export const FURNITURE_FLOOR_LINE = 550;

export const WALLPAPER_BOX: Box = { x: 0, y: 0, width: ROOM_WIDTH, height: 420 };
export const FLOOR_BOX: Box = { x: 0, y: 420, width: ROOM_WIDTH, height: 180 };
export const DOOR_BOX: Box = { x: 640, y: 90, width: 150, height: 330 };
// next to the other door
export const TOILET_DOOR_BOX: Box = { x: 525, y: 120, width: 110, height: 300 };
export const BED_BOX: Box = { x: 195, y: 280, width: 540, height: 270 };

export function roomScale(width: number, height: number): number {
  return Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
}

// where a part of a picture is, when the whole picture is in this box; the part is in units of the 800x600 room
export function partBox(whole: Box, part: Box, scale: number): Box {
  return { x: whole.x + scale * part.x, y: whole.y + scale * part.y, width: scale * part.width, height: scale * part.height };
}

// wallpaper and floor scale evenly to cover their part of the window; what does not fit is cut at the edge or hidden under the floor
export function wallpaperAndFloor(width: number, height: number): { readonly wallpaper: Box; readonly floor: Box } {
  const wallHeight = (height * FLOOR_BOX.y) / ROOM_HEIGHT;
  const cover = (box: Box, top: number, partHeight: number): Box => {
    const scale = Math.max(width / box.width, partHeight / box.height);
    return { x: 0, y: top, width: scale * box.width, height: scale * box.height };
  };
  return { wallpaper: cover(WALLPAPER_BOX, 0, wallHeight), floor: cover(FLOOR_BOX, wallHeight, height - wallHeight) };
}

export function wallAndFloorTiles(width: number, height: number, wallScale = height / ROOM_HEIGHT): { readonly wallpaper: Box; readonly floor: Box } {
  const floorLine = (height * FLOOR_BOX.y) / ROOM_HEIGHT;
  return {
    wallpaper: { x: (width - wallScale * ROOM_WIDTH) / 2, y: floorLine - wallScale * WALLPAPER_BOX.height, width: wallScale * ROOM_WIDTH, height: wallScale * WALLPAPER_BOX.height },
    floor: { x: (width - (height / ROOM_HEIGHT) * ROOM_WIDTH) / 2, y: floorLine - 1, width: (height / ROOM_HEIGHT) * ROOM_WIDTH, height: height - floorLine + 1 },
  };
}

export function sideTiles(box: Box, width: number): readonly (Box & { readonly flipX: boolean })[] {
  if (width <= 0 || box.width <= 0 || box.height <= 0) {
    return [];
  }
  const tiles = [{ ...box, flipX: false }];
  const pitch = box.width - Math.min(1, box.width / 2);
  for (let index = 1; box.x - (index - 1) * pitch > 0.000001 || box.x + box.width + (index - 1) * pitch < width - 0.000001; index += 1) {
    for (const direction of [-1, 1]) {
      tiles.push({ ...box, x: box.x + direction * index * pitch, flipX: index % 2 === 1 });
    }
  }
  return tiles;
}

// as far from the right edge of the window as in the 800x600 room, on the line where the floor starts
function atRightEnd(box: Box, width: number, height: number): Box {
  const scale = roomScale(width, height);
  return {
    x: width - scale * (ROOM_WIDTH - box.x),
    y: (height * FLOOR_BOX.y) / ROOM_HEIGHT - scale * box.height,
    width: scale * box.width,
    height: scale * box.height,
  };
}

export function doorBox(width: number, height: number): Box {
  return atRightEnd(DOOR_BOX, width, height);
}

export function toiletDoorBox(width: number, height: number): Box {
  return atRightEnd(TOILET_DOOR_BOX, width, height);
}

// as far from the left edge of the window as the other door is from the right edge
export function leftDoorBox(width: number, height: number): Box {
  const door = doorBox(width, height);
  return { ...door, x: width - door.x - door.width };
}
