import beltGreyWhiteUrl from './assets/images/belt-grey-white.svg';
import beltWhiteUrl from './assets/images/belt-white.svg';
import bjjFighterBackArmUpUrl from './assets/images/bjj-fighter-back-arm-up.svg';
import bjjFighterFrontArmUpUrl from './assets/images/bjj-fighter-front-arm-up.svg';
import bjjFighterUrl from './assets/images/bjj-fighter.svg';
import boyUrl from './assets/images/boy.svg';
import girlUrl from './assets/images/girl.svg';
import gladiusLogoUrl from './assets/images/gladius-logo.png';
import kimonoUrl from './assets/images/kimono.svg';
import petCatUrl from './assets/images/pet-cat.svg';
import petDogUrl from './assets/images/pet-dog.svg';
import petRabbitUrl from './assets/images/pet-rabbit.svg';
import trainerWelcomeUrl from './assets/sounds/trainer-welcome.wav';

export const LOGO: { readonly key: string; readonly url: string } = { key: 'gladius-logo', url: gladiusLogoUrl };

export const FIGHTER: { readonly key: string; readonly url: string } = { key: 'bjj-fighter', url: bjjFighterUrl };

export const FIGHTER_FRONT_ARM_UP: { readonly key: string; readonly url: string } = {
  key: 'bjj-fighter-front-arm-up',
  url: bjjFighterFrontArmUpUrl,
};

export const FIGHTER_BACK_ARM_UP: { readonly key: string; readonly url: string } = {
  key: 'bjj-fighter-back-arm-up',
  url: bjjFighterBackArmUpUrl,
};

export const GIRL: { readonly key: string; readonly url: string } = { key: 'girl', url: girlUrl };

export const BOY: { readonly key: string; readonly url: string } = { key: 'boy', url: boyUrl };

export const PET_CAT: { readonly key: string; readonly url: string } = { key: 'pet-cat', url: petCatUrl };

export const PET_DOG: { readonly key: string; readonly url: string } = { key: 'pet-dog', url: petDogUrl };

export const PET_RABBIT: { readonly key: string; readonly url: string } = { key: 'pet-rabbit', url: petRabbitUrl };

export const BELT_WHITE: { readonly key: string; readonly url: string } = { key: 'belt-white', url: beltWhiteUrl };

export const BELT_GREY_WHITE: { readonly key: string; readonly url: string } = { key: 'belt-grey-white', url: beltGreyWhiteUrl };

export const KIMONO: { readonly key: string; readonly url: string } = { key: 'kimono', url: kimonoUrl };

export const TRAINER_WELCOME: { readonly key: string; readonly url: string; readonly durationMs: number } = {
  key: 'trainer-welcome',
  url: trainerWelcomeUrl,
  durationMs: 3518,
};
