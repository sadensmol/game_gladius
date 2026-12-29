export type Orientation = 'portrait' | 'landscape';

export function windowOrientation(_width: number, _height: number): Orientation {
  return 'portrait';
}
