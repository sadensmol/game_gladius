import { PUSH_UPS } from './club';

export type PushUps = {
  readonly done: number;
  // of the movement, and when it ends: with the push-up after the one in which the player tapped last
  readonly movedMs: number;
  readonly endMs: number;
};

export const NO_PUSH_UPS: PushUps = { done: 0, movedMs: 0, endMs: 0 };

// down and up again
export const PUSH_UP_MS = 600;

export function addPushUp(pushUps: PushUps): PushUps {
  const { done, movedMs } = pushUps;
  if (done >= PUSH_UPS) {
    return pushUps;
  }
  return { done: done + 1, movedMs, endMs: (Math.ceil(movedMs / PUSH_UP_MS) + 1) * PUSH_UP_MS };
}

export function movePushUps(pushUps: PushUps, deltaMs: number): PushUps {
  return { ...pushUps, movedMs: Math.min(pushUps.movedMs + deltaMs, pushUps.endMs) };
}

export function arePushUpsOver({ done, movedMs, endMs }: PushUps): boolean {
  return done >= PUSH_UPS && movedMs >= endMs;
}

// 0 on straight arms, 1 down at the floor
export function pushUpDepth({ movedMs }: Pick<PushUps, 'movedMs'>): number {
  return (1 - Math.cos((2 * Math.PI * movedMs) / PUSH_UP_MS)) / 2;
}
