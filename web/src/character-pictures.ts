import {
  AGE_CHEEKS,
  AGE_HEADBAND,
  AGE_LAUGH_LINES,
  AGE_TOOTH_GAP,
  BOY_BEARD,
  BOY_STUBBLE,
  GIRL_BRAIDS,
  GIRL_BUN,
  GIRL_PONYTAIL,
} from './assets';
import type { Gender } from './character';
import type { AgeDetail } from './character-look';

export type DetailPicture = {
  readonly detail: AgeDetail;
  readonly asset: { readonly key: string; readonly url: string };
  readonly tint?: 'hairColor' | 'beardColor';
};

const FACE_PICTURES: readonly DetailPicture[] = [
  { detail: 'cheeks', asset: AGE_CHEEKS },
  { detail: 'tooth-gap', asset: AGE_TOOTH_GAP },
  { detail: 'headband', asset: AGE_HEADBAND },
  { detail: 'laugh-lines', asset: AGE_LAUGH_LINES },
];

// back to front, all over the hair
export const DETAIL_PICTURES: Readonly<Record<Gender, readonly DetailPicture[]>> = {
  girl: [
    ...FACE_PICTURES,
    { detail: 'braids', asset: GIRL_BRAIDS },
    { detail: 'ponytail', asset: GIRL_PONYTAIL, tint: 'hairColor' },
    { detail: 'bun', asset: GIRL_BUN, tint: 'hairColor' },
  ],
  boy: [
    ...FACE_PICTURES,
    { detail: 'stubble', asset: BOY_STUBBLE, tint: 'beardColor' },
    { detail: 'beard', asset: BOY_BEARD, tint: 'beardColor' },
  ],
};
