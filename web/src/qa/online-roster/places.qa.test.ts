import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { TRAIN_DOORS_OPEN } from '../../assets';
import type { Meeting } from '../../meet/meeting';
import { buttonLayout, type RoomName } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { boxOf, FakeGame } from '../club-entrance/fake-game';
import { goThroughTrainDoors, use } from '../metro-stops/moves';
import { englishDevice, SchoolGame } from '../school98/runtime';
import { EPOCH } from '../shared-time/codec';
import { BOY_PLAYER, FakeMeeting, live, meetIn, otherBodies, otherHands } from '../together/fake-meeting';

vi.mock('phaser', () => ({
  Loader: { Events: { COMPLETE: 'complete', FILE_COMPLETE: 'filecomplete' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

let meeting: FakeMeeting;
beforeEach(() => { vi.useFakeTimers(); meeting = new FakeMeeting(); meetIn(meeting); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('public scene publication', () => {
  it('qualifies landings by home station and floor and preserves remote movement', () => {
    for (const [homeStop, floor, expected] of [
      ['samgori', 3, 'corridor-samgori-3'], ['samgori', 4, 'corridor-samgori-4'], ['isani', 3, 'corridor-isani-3'],
    ] as const) {
      const game = new FakeGame({ room: 'corridor', from: 'kitchen', kimonoOn: true }, { player: { homeStop, floor } });
      meeting.players = [{ ...BOY_PLAYER, x: 0.3 }];
      live(game, 500);
      expect(meeting.sent.at(-1)?.place).toBe(expected);
      expect(otherBodies(game)).toHaveLength(1);
      const before = otherBodies(game)[0]?.x ?? 0;
      meeting.players = [{ ...BOY_PLAYER, x: 0.7 }];
      live(game, 500);
      expect(otherBodies(game)[0]?.x).toBeGreaterThan(before);
    }
  });

  it('qualifies the common ground floor and cabin by station without an apartment floor', () => {
    for (const room of ['ground', 'lift'] as const) {
      for (const homeStop of ['samgori', 'technicalUniversity'] as const) {
        const game = new FakeGame({ room, from: 'corridor', kimonoOn: true }, { player: { homeStop, floor: 5 } });
        meeting.players = [BOY_PLAYER];
        live(game, 100);
        expect(meeting.sent.at(-1)?.place).toBe(`${room}-${homeStop}`);
        expect(otherBodies(game)).toHaveLength(1);
      }
    }
  });

  it('uses the same street for a resident and visitor and publishes the added public interiors', () => {
    for (const [room, from, expected] of [
      ['street', 'ground', 'samgoriStreet'], ['samgoriStreet', 'samgori', 'samgoriStreet'],
      ['mcdonalds', 'clubStreet', 'mcdonalds'], ['school98', 'avlabariStreet', 'school98'],
    ] satisfies readonly (readonly [RoomName, RoomName, string])[]) {
      const game = new FakeGame({ room, from, kimonoOn: true }, { player: { homeStop: 'samgori' } });
      meeting.players = [BOY_PLAYER];
      live(game, 500);
      expect(meeting.sent.at(-1)?.place).toBe(expected);
      expect(otherBodies(game)).toHaveLength(1);
      meeting.players = [];
      live(game, 100);
      expect(otherBodies(game)).toEqual([]);
    }
  });

  it('offers an eligible high five in the restaurant without replacing ordinary movement', () => {
    const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true });
    game.holdButton('right', 600);
    live(game, 100);
    const furnitureHands = new Set(otherHands(game));
    meeting.players = [{ ...BOY_PLAYER, x: meeting.sent.at(-1)?.character.x ?? 0 }];
    live(game, 500);
    expect(otherBodies(game)).toHaveLength(1);
    const actor = otherBodies(game)[0];
    if (!actor) return;
    const body = boxOf(actor);
    const peerHands = otherHands(game).filter((hand) => !furnitureHands.has(hand));
    expect(peerHands).toHaveLength(1);
    const hand = peerHands.find(({ x, y }) => x >= body.left && x <= body.left + body.width && y >= body.top && y <= body.top + body.height);
    expect(hand).toBeDefined();
    if (hand) game.tap(hand);
    live(game, 50);
    expect(meeting.given).toEqual([BOY_PLAYER.id]);
  });

  it('marks an open restaurant menu busy and refuses peer actions until it closes', () => {
    const publish = vi.fn<Meeting['here']>(meeting.here);
    Object.assign(meeting, { here: publish });
    const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true });
    use(game, 'counter');
    live(game, 100);
    expect(publish.mock.calls.at(-1)?.[2]).toBe(true);
    meeting.players = [{ ...BOY_PLAYER, x: meeting.sent.at(-1)?.character.x ?? 0 }];
    live(game, 500);
    expect(otherHands(game)).toEqual([]);
    expect(meeting.given).toEqual([]);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const train = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true });
    use(train, 'seat3');
    live(train, 100);
    expect(publish.mock.calls.at(-1)?.[2], 'a seated rider stays busy').toBe(true);
    vi.restoreAllMocks();
    englishDevice();
    const school = new SchoolGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true }, undefined, {}, meeting);
    expect(TEXTS.en.school, 'the school exposes its actual question flow').toHaveProperty('activities');
    const question = TEXTS.en.school.activities[0].question;
    for (let frame = 0; frame < 400 && !school.texts().includes(question); frame += 1) {
      const teacher = school.shown().find(({ kind, text }) => kind === 'text' && text === TEXTS.en.school.teacher)
        ?? expect.fail('the classroom offers its real teacher interaction');
      const target = boxOf(teacher);
      school.tapPoint({ x: target.left + target.width / 2, y: target.top + target.height / 2 });
      if (school.texts().includes(question)) break;
      const body = school.shown().find(({ kind, key }) => kind === 'image' && /^room-(girl|boy)(-moving-(front|side))?$/.test(key))
        ?? expect.fail('the classroom draws the player who approaches the teacher');
      const bounds = boxOf(body);
      const point = buttonLayout(school.scale.width, school.scale.height)[teacher.x < bounds.left + bounds.width / 2 ? 'left' : 'right'];
      const button = school.shown().find(({ kind, interactive, x, y }) => kind === 'circle' && interactive && x === point.x && y === point.y)
        ?? expect.fail('the classroom supplies its ordinary movement control');
      for (const event of ['pointerdown', 'pointerup'] as const) {
        for (const listener of button.listeners.filter((listener) => listener.event === event)) {
          listener.handler.call(listener.context, { id: 1, pointerId: 11 });
        }
        if (event === 'pointerdown') school.run(40);
      }
    }
    expect(school.texts(), 'the real teacher opens the required BJJ question').toContain(question);
    school.run(100);
    expect(publish.mock.calls.at(-1)?.[0]).toBe('school98');
    expect(publish.mock.calls.at(-1)?.[2], 'an active school question stays busy').toBe(true);
    school.tap(/^Frame$/i);
    school.tap(new RegExp(`^${TEXTS.en.school.continue}$`));
    school.run(100);
    expect(publish.mock.calls.at(-1)?.[0]).toBe('school98');
    expect(publish.mock.calls.at(-1)?.[2], 'an active lesson stays busy').toBe(true);
  });

  it('captures the shared train at boarding and keeps its run across downstream boarding', () => {
    englishDevice();
    const keys: (string | undefined)[] = [];
    for (const [station, totalMs] of [['varketili', 480_000], ['samgori', 483_000], ['varketili', 480_750]] as const) {
      const clock = new GameClock();
      clock.applySession({ epoch: EPOCH, sequence: 1, mode: 'shared', gameTimeMs: totalMs });
      const game = new FakeGame({ room: station, from: station === 'varketili' ? 'street' : 'samgoriStreet', kimonoOn: true }, { clock });
      goThroughTrainDoors(game, 'firstTrain');
      live(game, 100);
      keys.push(meeting.sent.at(-1)?.place);
      expect(meeting.sent.at(-1)?.place).toBe('ft-480000');
      let sequence = 1;
      const at = (gameTimeMs: number): void => {
        clock.applySession({ epoch: EPOCH, sequence: ++sequence, mode: 'shared', gameTimeMs });
        game.run(20);
      };
      at(486_500);
      expect(game.texts()).toContain(TEXTS.en.stations.isani);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      goThroughTrainDoors(game, 'isani');
      at(486_750);
      goThroughTrainDoors(game, 'firstTrain');
      expect(meeting.sent.at(-1)?.place).toBe('ft-480000');
      expect(game.texts()).toContain(TEXTS.en.stations.isani);
      at(487_999);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      at(488_000);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(0);
      expect(game.texts()).toContain(TEXTS.en.stations.aragveli300);
      at(489_000);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      goThroughTrainDoors(game, 'aragveli300');
      at(489_500);
      goThroughTrainDoors(game, 'firstTrain');
      expect(meeting.sent.at(-1)?.place).toBe('ft-480000');
      at(504_000);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      expect(game.texts()).toContain(TEXTS.en.stations.stationSquare);
      goThroughTrainDoors(game, 'stationSquare');
    }
    expect(keys).toEqual(['ft-480000', 'ft-480000', 'ft-480000']);
  });

  it('isolates retained solo carriages rather than publishing a bare scheduled train', () => {
    const keys: (string | undefined)[] = [];
    for (let index = 0; index < 2; index += 1) {
      const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true });
      live(game, 100);
      keys.push(meeting.sent.at(-1)?.place);
    }
    expect(keys[0]).toBeTypeOf('string');
    expect(keys[0]).not.toBe('firstTrain');
    expect(keys[0]).not.toMatch(/^ft-\d+$/);
    expect(keys[1]).not.toBe(keys[0]);
  });
});
