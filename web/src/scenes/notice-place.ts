// the top middle of the plate, in window pixels
export type NoticePlace = { readonly x: number; readonly y: number; readonly fontSize: number; readonly maxWidth: number };

export function noticePlace(_width: number, _height: number): NoticePlace {
  return { x: 0, y: 0, fontSize: 0, maxWidth: 0 };
}
