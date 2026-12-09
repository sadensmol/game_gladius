import bjjFighterBackArmUpUrl from './assets/images/bjj-fighter-back-arm-up.svg';
import bjjFighterFrontArmUpUrl from './assets/images/bjj-fighter-front-arm-up.svg';
import bjjFighterUrl from './assets/images/bjj-fighter.svg';
import gladiusLogoUrl from './assets/images/gladius-logo.png';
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

export const TRAINER_WELCOME: { readonly key: string; readonly url: string; readonly durationMs: number } = {
  key: 'trainer-welcome',
  url: trainerWelcomeUrl,
  durationMs: 2079,
};
