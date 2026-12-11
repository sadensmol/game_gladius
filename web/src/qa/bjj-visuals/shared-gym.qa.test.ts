import type * as Phaser from 'phaser';
import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { CLUB_DOOR } from '../../assets';
import { MEETING_KEY, type Meeting } from '../../meet/meeting';
import type { OtherPlayer, SharedCharacter } from '../../meet/wire';
import { personGait } from '../../person-motion';
import { addOthers, type OthersStage } from '../../scenes/others';
import { walkedShare } from '../../scenes/person-place';
import { type HandButton, type RoomPerson, TrainingScene } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { FakeGame } from '../club-entrance/fake-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const PEER: OtherPlayer = { id: 7, x: 0.5, pose: 'stand', gender: 'boy', age: 30, kimono: 'blue' };

class RecordedMeeting implements Meeting {
  players: readonly OtherPlayer[] = [];
  readonly sent: SharedCharacter[] = [];
  readonly given: number[] = [];
  others = (): readonly OtherPlayer[] => this.players;
  here = (_place: string, character: SharedCharacter): void => { this.sent.push({ ...character }); };
  away = (): void => undefined;
  giveFive = (id: number): void => { this.given.push(id); };
  takeFives = (): readonly number[] => [];
}

class PeerStage implements OthersStage {
  place: Parameters<RoomPerson['show']>[0] | undefined;
  readonly hand = { x: 0, y: 0, visible: false, width: 0 };
  readonly stars: { x: number; y: number }[] = [];
  jumps = 0;
  tap: (() => void) | undefined;
  loadPerson = (): boolean => true;
  addPerson: OthersStage['addPerson'] = (look) => ({
    gait: personGait(look.gender, look.age),
    show: (place) => { this.place = place; },
    setDepth: () => undefined,
    destroy: () => undefined,
  });
  addHand = (): HandButton => {
    const circle = {
      setVisible: (visible: boolean) => { this.hand.visible = visible; return circle; },
      setPosition: (x: number, y: number) => { Object.assign(this.hand, { x, y }); return circle; },
      setDisplaySize: (width: number) => { this.hand.width = width; return circle; },
      on: (event: string, callback: () => void) => { if (event === 'pointerdown') this.tap = callback; return circle; },
    };
    const drawing = {
      setVisible: () => drawing,
      setPosition: () => drawing,
      setScale: () => drawing,
    };
    return { circle, drawing } as unknown as HandButton;
  };
  addStar = (): Phaser.GameObjects.Image => {
    const state = { x: 0, y: 0 };
    this.stars.push(state);
    const image = {
      setPosition: (x: number, y: number) => { Object.assign(state, { x, y }); return image; },
      setDisplaySize: () => image,
      setAlpha: () => image,
      destroy: () => undefined,
    };
    return image as unknown as Phaser.GameObjects.Image;
  };
  jump = (): boolean => { this.jumps += 1; return true; };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('shared gym world coordinates', () => {
  it('publishes canonical positions without changing them when the viewport rotates', () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
    const meeting = new RecordedMeeting();
    const create = TrainingScene.prototype.create;
    vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
      const get = this.registry.get.bind(this.registry);
      this.registry.get = (key: string) => key === MEETING_KEY ? meeting : get(key);
      create.apply(this, args);
    });
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, {
      size: DESKTOP, hasSounds: false, clock: clockAt('tuesday', 9),
    });
    const player = game.body();
    for (let elapsed = 0; elapsed < 120_000 && !game.texts().includes('Practice'); elapsed += 100) game.run(100);
    expect(game.texts()).toContain('Practice');
    game.holdButton('left', 2500);
    game.run(40);
    const door = game.pictures(CLUB_DOOR)[0];
    assert(door !== undefined);
    const worldCenter = 2315 + (player.x + player.displayWidth / 2 - door.x - door.displayWidth / 2) / 1.2;
    const expected = Math.round(worldCenter / 2400 * 1000) / 1000;
    expect(meeting.sent.at(-1)?.x, 'the published center uses the full 2400-unit world').toBeCloseTo(expected, 5);
    for (const size of [PHONE, DESKTOP, PHONE]) {
      game.resize(size);
      game.run(40);
      expect(meeting.sent.at(-1)?.x, 'rotation alone must not publish a different position').toBeCloseTo(expected, 5);
    }
  });

  it('projects peers, reachable hands and celebration stars through each local camera', () => {
    for (const [size, viewOffset, projected] of [[DESKTOP, 900, 540], [PHONE, 450, 135]] as const) {
      const meeting = new RecordedMeeting();
      meeting.players = [PEER];
      const stage = new PeerStage();
      const others = addOthers(meeting, stage);
      const me = { ...size, heightShare: 1, offset: 1200, clubView: { viewOffset } };
      others.move(0, { me, isBusy: false, buttons: [] });
      assert(stage.place !== undefined);
      expect(stage.place.x + stage.place.size / 2, 'world midpoint aligns with the same landmark').toBeCloseTo(projected, 5);
      expect(walkedShare(me)).toBe(0.5);
      expect(stage.hand.visible).toBe(true);
      expect(stage.hand.x, 'the input target follows the peer, not viewport normalization').toBeCloseTo(projected, 5);
      assert(stage.tap !== undefined);
      stage.tap();
      others.move(0, { me, isBusy: false, buttons: [] });
      expect(meeting.given).toEqual([PEER.id]);
      expect(stage.jumps).toBe(1);
      expect(stage.stars).toHaveLength(3);
      expect(stage.stars[1]?.x).toBeCloseTo(projected, 5);
      const panned = { ...me, clubView: { viewOffset: viewOffset + 80 } };
      others.move(0, { me: panned, isBusy: false, buttons: [] });
      expect(stage.place.x + stage.place.size / 2).toBeCloseTo(projected - 80, 5);
      expect(stage.hand.x).toBeCloseTo(projected - 80, 5);
      expect(stage.stars[1]?.x).toBeCloseTo(projected - 80, 5);
      expect(walkedShare(panned), 'a pure pan changes only the view').toBe(0.5);
    }
  });

  it('refuses a far or offscreen peer after preserving age-independent world reach through resize', () => {
    const meeting = new RecordedMeeting();
    meeting.players = [{ ...PEER, x: 1250 / 2400, age: 3 }];
    const stage = new PeerStage();
    const others = addOthers(meeting, stage);
    const desktop = { ...DESKTOP, heightShare: 1, offset: 1200, clubView: { viewOffset: 900 } };
    others.move(0, { me: desktop, isBusy: false, buttons: [] });
    expect(stage.hand.visible, 'a peer 50 world units away is reachable').toBe(true);
    expect(stage.hand.x).toBeCloseTo(600, 5);
    const phone = { ...PHONE, heightShare: 0.6, offset: 1200, clubView: { viewOffset: 450 } };
    others.move(0, { me: phone, isBusy: false, buttons: [] });
    expect(stage.hand.visible).toBe(true);
    expect(stage.hand.x).toBeCloseTo(159.375, 5);
    meeting.players = [{ ...PEER, x: 1280 / 2400, age: 3 }];
    others.move(0, { me: phone, isBusy: false, buttons: [] });
    expect(stage.hand.visible, '80 world units exceeds the 75-unit reach').toBe(false);
    meeting.players = [{ ...PEER, x: 1250 / 2400, age: 3 }];
    others.move(0, { me: { ...phone, clubView: { viewOffset: 800 } }, isBusy: false, buttons: [] });
    expect(stage.hand.visible, 'an offscreen world-near peer must not offer a target').toBe(false);
    stage.tap?.();
    expect(meeting.given).toEqual([]);
  });
});
