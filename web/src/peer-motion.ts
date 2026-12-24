import type { WalkDirection } from './person-motion';

export const PEER_DELAY_MS = 150;
export const PEER_EXTRAPOLATION_MS = 100;
export const PEER_SAMPLE_MS = 100;

export type PeerClock = Readonly<{ atMs: number; receivedMs: number }>;
// x is the wire share 0–1 of the place; atMs is on the local performance.now() clock
export type PeerSample = Readonly<{ x: number; atMs: number }>;
export type PeerTrack = Readonly<{ samples: readonly PeerSample[] }>;
export type PeerPlace = Readonly<{ x: number; direction: WalkDirection }>;

export function peerSampleTime(_clock: PeerClock | undefined, _receivedMs: number): Readonly<{ clock: PeerClock; atMs: number }> {
  return { clock: { atMs: 0, receivedMs: 0 }, atMs: 0 };
}

export function addPeerSample(_track: PeerTrack | undefined, _sample: PeerSample): PeerTrack {
  return { samples: [] };
}

export function peerPlace(_track: PeerTrack, _nowMs: number): PeerPlace {
  return { x: 0, direction: 0 };
}
