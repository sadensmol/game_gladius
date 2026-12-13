import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { BOY, BOY_GI, COOKED_PASTA, FRIDGE_OPEN, GIRL_GI, METRO_STAIRS, MUG, PASSENGERS, PASSENGER_WALKS, SCHOOL_BUILDING, STAR, TRAIN_DOORS_OPEN, WORN_BELT_GREY_WHITE, WORN_BELT_WHITE } from '../../assets';
import { type Character, CHARACTER_REGISTRY_KEY } from '../../character';
import { BACKGROUND_MUSIC } from '../../game-audio';
import { BJJ_SPEECH } from '../../assets';
import type { Meeting } from '../../meet/meeting';
import { CHARACTER_SETUP_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout, handPlace, TrainingScene } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { clockAt } from '../club-entrance/clock-at';
import { boxOf, FakeGame, type Shown } from '../club-entrance/fake-game';
import { comeInWithSettings } from '../club-warm-up/warm-up-game';
import { BOY_PLAYER, FakeMeeting, meetIn, otherHands } from '../together/fake-meeting';

const runtime = vi.hoisted(() => ({ scene: undefined as unknown, resume: undefined as (() => void) | undefined }));

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {
    constructor() {
      runtime.scene = this;
      let events: object;
      Object.defineProperty(this, 'events', {
        get: () => events,
        set: (value: { on: (event: string, listener: () => void) => unknown }) => {
          const on = value.on;
          value.on = (event, listener) => {
             if (event === 'wake') runtime.resume = listener;
            return on(event, listener);
          };
          events = value;
        },
      });
    }
  },
}));

function control(game: Pick<FakeGame, 'shown'>, words: string): Shown | undefined {
  const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === words);
  if (label === undefined) return undefined;
  const box = boxOf(label);
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  return game.shown().filter((shown) => {
    if (!shown.interactive || !shown.listeners.some(({ event }) => event === 'pointerdown')) return false;
    const target = boxOf(shown);
    return x >= target.left && x <= target.left + target.width && y >= target.top && y <= target.top + target.height;
  }).at(-1);
}

function tap(game: Pick<FakeGame, 'shown' | 'tap'>, words: string): void {
  const hit = control(game, words);
  assert(hit !== undefined, `the ${words} command must accept input`);
  game.tap({ x: hit.x, y: hit.y });
}

function until(game: Pick<FakeGame, 'run'>, reached: () => boolean): void {
  for (let ms = 0; ms < 120_000 && !reached(); ms += 100) game.run(100);
  expect(reached(), 'the complete requested state must be reached').toBe(true);
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('existing character-settings return', () => {
  it('announces multiplayer departure on lesson pause and shares only the changed appearance on resume (TECH-129 merge privacy)', () => {
    const meeting = new FakeMeeting();
    const transport: Meeting = meeting;
    const publish = vi.spyOn(transport, 'here');
    meetIn(transport);
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { clock: clockAt('tuesday', 9), hasSounds: false, player: { age: 30 } });
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const launch = vi.fn();
    scene.scene.launch = launch;
    scene.scene.sleep = vi.fn();
    until(game, () => control(game, 'Practice') !== undefined);
    const presence = meeting.sent.at(-1);
    assert(presence !== undefined);
    meeting.players = [{ ...BOY_PLAYER, x: presence.character.x }];
    game.run(100);
    tap(game, 'Practice');
    game.run(1_800);
    expect(game.pictures(WORN_BELT_WHITE), 'the initial practice belt').toHaveLength(1);
    expect(meeting.sent.at(-1)).toEqual({
      place: 'club',
      character: { x: expect.any(Number), pose: 'stand', gender: 'girl', age: 30, kimono: 'white', belt: 'white' },
    });

    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    expect(launch).toHaveBeenLastCalledWith(CHARACTER_SETUP_SCENE_KEY, { resumeTraining: true });
    expect(meeting.aways, 'pause must announce departure without relying on scene shutdown').toBe(1);
    const published = publish.mock.calls.length;
    const lessonBeforePause = game.texts().filter((words) => words.includes('0 / 3') || words.startsWith('2.'));
    expect(lessonBeforePause.length).toBeGreaterThan(0);
    for (const size of [{ width: 820, height: 1180 }, { width: 800, height: 900 }, { width: 1280, height: 720 }]) {
      meeting.comingFives = [BOY_PLAYER.id];
      game.resize(size);
      expect(publish.mock.calls, 'positive-size resize must not re-enter while settings remain open').toHaveLength(published);
      game.run(1_000);
      expect(publish.mock.calls, 'paused frame must not publish presence').toHaveLength(published);
      expect(otherHands(game), 'paused scene must not offer a public action').toEqual([]);
      expect(meeting.given).toEqual([]);
      expect(game.pictures(STAR)).toEqual([]);
      expect(game.texts().filter((words) => words.includes('0 / 3') || words.startsWith('2.'))).toEqual(lessonBeforePause);
      expect(control(game, 'Frame')).toBeUndefined();
    }

    const changed: Character = {
      gender: 'boy', name: 'Private Player', petName: 'Private Pet', age: 50, belt: 'grey-white', floor: 4,
      kimono: 'black', pet: 'cat', homeStop: 'isani',
    };
    const get = scene.registry.get.bind(scene.registry);
    vi.spyOn(scene.registry, 'get').mockImplementation((key) => key === CHARACTER_REGISTRY_KEY ? changed : get(key));
    assert(runtime.resume !== undefined);
    runtime.resume();
    expect(publish.mock.calls.length, 'only explicit resume republishes').toBeGreaterThan(published);
    expect(publish.mock.calls.at(-1)?.[2], 'resumed active practice stays unavailable').toBe(true);
    expect(meeting.sent.at(-1), 'resume must publish only rendering fields, including the selected belt, without names, home, pet or floor').toEqual({
      place: 'club',
      character: { x: expect.any(Number), pose: 'stand', gender: 'boy', age: 50, kimono: 'black', belt: 'grey-white' },
    });
    expect(meeting.aways).toBe(1);
    expect(meeting.given).toEqual([]);
    expect(game.pictures(STAR)).toEqual([]);
    game.run(3_500);
    expect(control(game, 'Frame'), 'settings resizes must not consume demonstration time').toBeUndefined();
    game.run(100);
    expect(control(game, 'Frame')).toBeDefined();
    expect(game.pictures(WORN_BELT_GREY_WHITE), 'the refreshed practice belt').toHaveLength(1);
    expect(game.pictures(WORN_BELT_WHITE), 'the old actor belt must be destroyed').toEqual([]);
    tap(game, 'Close');
    game.run(20);
    expect(game.room, 'closing practice stays in the club').toBe('club');
    expect(game.pictures(BOY_GI).length, 'the changed character still wears the kimono').toBeGreaterThan(0);
    expect(game.pictures(WORN_BELT_GREY_WHITE), 'the refreshed belt stays on after practice closes').toHaveLength(1);
    expect(game.pictures(WORN_BELT_WHITE)).toEqual([]);
  });

  it('preserves demonstration time and answers when the club resumes with a changed character', () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { clock: clockAt('tuesday', 9), hasSounds: false, player: { age: 30 } });
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const launch = vi.fn();
    const pause = vi.fn();
    const replace = vi.fn();
    scene.scene.launch = launch;
    scene.scene.sleep = pause;
    scene.scene.start = replace;
    until(game, () => control(game, 'Practice') !== undefined);
    tap(game, 'Practice');
    game.run(1_800);

    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    expect(launch).toHaveBeenLastCalledWith(CHARACTER_SETUP_SCENE_KEY, { resumeTraining: true });
    expect(pause).toHaveBeenCalledTimes(1);
    game.run(10_000);
    expect(control(game, 'Frame')).toBeUndefined();
    assert(runtime.resume !== undefined);
    runtime.resume();
    game.run(3_500);
    expect(control(game, 'Frame')).toBeUndefined();
    game.run(100);
    expect(control(game, 'Frame')).toBeDefined();

    tap(game, 'Frame');
    until(game, () => game.texts().some((words) => words.includes('1 / 3')) && control(game, 'Hip escape') !== undefined);
    const changed: Character = { gender: 'boy', name: 'Gio', age: 50, belt: 'grey-white', floor: 3, kimono: 'black', pet: 'none' };
    const get = scene.registry.get.bind(scene.registry);
    vi.spyOn(scene.registry, 'get').mockImplementation((key) => key === CHARACTER_REGISTRY_KEY ? changed : get(key));
    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    game.run(10_000);
    tap(game, 'Hip escape');
    expect(game.texts().some((words) => words.includes('1 / 3'))).toBe(true);
    runtime.resume();
    expect(game.texts().some((words) => words.includes('1 / 3'))).toBe(true);
    expect(launch).toHaveBeenCalledTimes(2);
    expect(pause).toHaveBeenCalledTimes(2);
    expect(replace).not.toHaveBeenCalled();

    tap(game, 'Hip escape');
    until(game, () => game.texts().some((words) => words.includes('2 / 3')) && control(game, 'Technical stand-up') !== undefined);
    tap(game, 'Technical stand-up');
    until(game, () => game.texts().some((words) => words.includes('Well done! All three moves are correct!')) && control(game, 'Practice') !== undefined);
    expect(game.texts().some((words) => words.includes('3 / 3'))).toBe(true);
    expect(game.room).toBe('club');
    expect(game.pictures(BOY_GI).length, 'success preserves the changed kimono').toBeGreaterThan(0);
    expect(game.pictures(WORN_BELT_GREY_WHITE), 'success must not hide the selected belt').toHaveLength(1);
    expect(game.pictures(WORN_BELT_WHITE), 'success must not revive a stale belt').toEqual([]);

    tap(game, 'Practice');
    vi.spyOn(scene.registry, 'get').mockImplementation((key) => key === CHARACTER_REGISTRY_KEY ? { ...changed, belt: 'none' } : get(key));
    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    game.run(10_000);
    runtime.resume();
    expect(game.pictures(WORN_BELT_GREY_WHITE), 'explicit no-belt removes the previous actor belt').toEqual([]);
    expect(game.pictures(WORN_BELT_WHITE)).toEqual([]);
    tap(game, 'Close');
    game.run(20);
    expect(game.pictures(BOY_GI).length, 'no-belt still wears the kimono after Close').toBeGreaterThan(0);
    expect(game.pictures(WORN_BELT_GREY_WHITE)).toEqual([]);
    expect(game.pictures(WORN_BELT_WHITE)).toEqual([]);
    expect(replace).not.toHaveBeenCalled();
  });

  it.each(['settings', 'gameSettings'] as const)('keeps real demonstration answers movement and owned speech through %s', (entry) => {
    const reference = comeInWithSettings('en');
    const game = comeInWithSettings('en');
    type Club = typeof game;
    const count = (club: Club, value: number) => club.texts().some((words) => words.includes(`${value} / 3`));
    const togetherUntil = (reached: (club: Club) => boolean) => {
      for (let ms = 0; ms < 120_000 && !reached(game); ms += 40) {
        game.run(40); reference.run(40);
        expect(reached(game), 'same active completion frame as uninterrupted control').toBe(reached(reference));
      }
      expect(reached(game)).toBe(true);
      expect(reached(reference)).toBe(true);
    };
    togetherUntil((club) => control(club, 'Practice') !== undefined);
    tap(game, 'Practice'); tap(reference, 'Practice');
    game.run(200); reference.run(200);
    const music = game.voices.find((voice) => voice.key === BACKGROUND_MUSIC.key && voice.isPlaying) ?? expect.fail('missing gameplay music');
    const speech = game.voices.find((voice) => voice.key === BJJ_SPEECH.en.watch.key && voice.isPlaying) ?? expect.fail('missing owned demonstration speech');
    const before = { time: game.clock.totalMs(), remaining: speech.remainingMs };
    game.button(entry);
    expect(speech.isPaused).toBe(true);
    expect(speech.isPlaying).toBe(false);
    game.run(9_000);
    expect(game.clock.totalMs()).toBe(before.time);
    expect(speech.remainingMs).toBe(before.remaining);
    expect(music.isPlaying).toBe(true);
    if (entry === 'settings') game.field(0, 'Lesson Nika');
    game.words(entry === 'settings' ? 'Done' : 'Back');
    expect(game.current()).toBe('training');
    expect(speech.isPlaying).toBe(true);
    expect(speech.resumes).toBe(1);
    expect(speech.plays).toBe(1);
    expect(control(game, 'Frame')).toBeUndefined();
    togetherUntil((club) => count(club, 0) && control(club, 'Frame') !== undefined);
    tap(game, 'Frame'); tap(reference, 'Frame');
    togetherUntil((club) => count(club, 1) && control(club, 'Hip escape') !== undefined);
    game.button(entry);
    game.run(7_000);
    game.words(entry === 'settings' ? 'Done' : 'Back');
    expect(count(game, 1), game.texts().join(' | ')).toBe(true);
    expect(control(game, 'Hip escape')).toBeDefined();
    tap(game, 'Hip escape'); tap(reference, 'Hip escape');
    game.run(200); reference.run(200);
    expect(control(game, 'Technical stand-up')).toBeUndefined();
    expect(count(game, 2), 'the second answer is accepted while its motion remains unfinished').toBe(true);
    const pose = game.bodies().map(({ x, y, displayWidth, displayHeight, angle }) => ({ x, y, displayWidth, displayHeight, angle }));
    const movingTime = game.clock.totalMs();
    game.button(entry);
    game.run(6_000);
    expect(game.clock.totalMs()).toBe(movingTime);
    expect(game.bodies().map(({ x, y, displayWidth, displayHeight, angle }) => ({ x, y, displayWidth, displayHeight, angle }))).toEqual(pose);
    game.words(entry === 'settings' ? 'Done' : 'Back');
    expect(count(game, 2), game.texts().join(' | ')).toBe(true);
    expect(control(game, 'Technical stand-up')).toBeUndefined();
    togetherUntil((club) => count(club, 2) && control(club, 'Technical stand-up') !== undefined);
    tap(game, 'Technical stand-up'); tap(reference, 'Technical stand-up');
    togetherUntil((club) => count(club, 3) && control(club, 'Practice') !== undefined);
    expect(game.texts().some((words) => words.includes('Well done! All three moves are correct!'))).toBe(true);
    expect(game.effects.filter((key) => key === BJJ_SPEECH.en.watch.key)).toHaveLength(1);
    expect(game.effects.filter((key) => key === BJJ_SPEECH.en.success.key)).toHaveLength(1);
    expect(music.plays).toBe(1);
    expect(game.transitions.filter((value) => value === 'sleep:training')).toHaveLength(3);
    expect(game.transitions.filter((value) => value === 'wake:training')).toHaveLength(3);
  });

  it('refreshes live home-stop exit hands and routes without moving the player or keeping a removed exit', () => {
    const game = comeInWithSettings('en', {
      roomData: { room: 'technicalUniversity', from: 'secondTrain' }, player: { homeStop: 'varketili' }, allowTravel: true,
    });
    game.holdButton('left', 3_000);
    const left = handPlace('leftDoor', game.window.width, game.window.height);
    const hasExitHand = () => game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - left.x, node.y - left.y) < 0.5);
    const center = () => { const body = game.bodies()[0] ?? expect.fail('missing player'); return body.x + body.displayWidth / 2; };
    const stairs = game.pictures(METRO_STAIRS).length;
    const position = center();
    const time = game.clock.totalMs();
    expect(hasExitHand()).toBe(false);
    const changeHome = (before: 'varketili' | 'technicalUniversity' | 'isani', after: 'technicalUniversity' | 'isani') => {
      game.button('settings');
      game.words(TEXTS.en.stations[before], 'pointerup');
      game.words(TEXTS.en.stations[after], 'pointerup');
      game.words(TEXTS.en.ready);
      expect(game.room()).toBe('technicalUniversity');
      expect(center()).toBeCloseTo(position, 6);
      expect(game.clock.totalMs()).toBe(time);
      expect(game.character()).toMatchObject({ homeStop: after });
    };
    changeHome('varketili', 'technicalUniversity');
    expect(hasExitHand()).toBe(true);
    expect(game.pictures(METRO_STAIRS)).toHaveLength(stairs + 1);
    changeHome('technicalUniversity', 'isani');
    expect(hasExitHand()).toBe(false);
    expect(game.pictures(METRO_STAIRS)).toHaveLength(stairs);
    changeHome('isani', 'technicalUniversity');
    expect(hasExitHand()).toBe(true);
    expect(game.transitions.filter((event) => event.startsWith('restart:'))).toEqual([]);
    game.tap(left);
    game.run(1_000);
    expect(game.room(), 'the refreshed exit callback leads to the home street').toBe('street');
    const streetCenter = center();
    const streetTime = game.clock.totalMs();
    for (const [before, after, dogs, school] of [
      ['technicalUniversity', 'samgori', ['bukhanka', 'chernops'], false],
      ['samgori', 'avlabari', [], true],
      ['avlabari', 'libertySquare', ['tatushka'], false],
    ] as const) {
      game.button('settings');
      game.words(TEXTS.en.stations[before], 'pointerup');
      game.words(TEXTS.en.stations[after], 'pointerup');
      game.run(3_000);
      game.words('Done');
      expect(game.room()).toBe('street');
      expect(center()).toBeCloseTo(streetCenter, 6);
      expect(game.clock.totalMs()).toBe(streetTime);
      const population = game.shown().filter((node) => node.kind === 'image' && node.key.includes('street-dog'));
      expect(population).toHaveLength(dogs.length);
      for (const name of dogs) expect(population.filter((node) => node.key.includes(name))).toHaveLength(1);
      expect(game.pictures(SCHOOL_BUILDING)).toHaveLength(school ? 1 : 0);
      const pose = population.map(({ key, x, y }) => ({ key, x, y }));
      game.button('gameSettings');
      game.run(3_000);
      game.words('Back');
      expect(game.shown().filter((node) => node.kind === 'image' && node.key.includes('street-dog')).map(({ key, x, y }) => ({ key, x, y }))).toEqual(pose);
    }
  });

  it('keeps real public presence absent through both settings and publishes only validated appearance on return', () => {
    const meeting = new FakeMeeting();
    const transport: Meeting = meeting;
    const publish = vi.spyOn(transport, 'here');
    meetIn(transport);
    const game = comeInWithSettings('en', { roomData: { room: 'varketiliStreet', from: 'varketili' } });
    game.run(200);
    const initial = meeting.sent.at(-1) ?? expect.fail('missing public presence');
    meeting.players = [{ ...BOY_PLAYER, x: initial.character.x }];
    game.run(200);
    for (const entry of ['gameSettings', 'settings'] as const) {
      const active = game.character();
      const beforeAway = meeting.aways;
      game.button(entry);
      expect(meeting.aways).toBeGreaterThan(beforeAway);
      const published = publish.mock.calls.length;
      for (const size of [{ width: 820, height: 1180 }, { width: 0, height: 0 }, { width: 1280, height: 720 }]) {
        game.resize(size);
        game.run(1_000);
        expect(publish.mock.calls, 'hidden resize and elapsed time cannot publish').toHaveLength(published);
        expect(meeting.given).toEqual([]);
        expect(game.pictures(STAR)).toEqual([]);
      }
      if (entry === 'settings') {
        game.field(0, '   ');
        game.words('Done');
        game.run(1_000);
        expect(game.current()).toBe('character-setup');
        expect(game.character()).toBe(active);
        expect(publish.mock.calls).toHaveLength(published);
        game.field(0, 'Private changed name');
        game.picture(BOY.key);
      }
      game.words(entry === 'settings' ? 'Done' : 'Back');
      expect(game.current()).toBe('training');
      expect(publish.mock.calls.length).toBeGreaterThan(published);
      expect(publish.mock.calls.at(-1)?.[2]).toBe(false);
      expect(meeting.sent.at(-1)).toEqual({
        place: 'varketiliStreet',
        character: { x: expect.any(Number), pose: 'stand', gender: entry === 'settings' ? 'boy' : 'girl', age: 30, kimono: 'white', belt: 'white' },
      });
    }
  });

  it('retains actual stove progress open furniture and worn clothes through both real settings screens', () => {
    const reference = comeInWithSettings('en', { roomData: { room: 'kitchen', from: 'hall' } });
    const game = comeInWithSettings('en', { roomData: { room: 'kitchen', from: 'hall' } });
    for (const part of ['fridge', 'pasta', 'stove'] as const) { game.useHand(part); reference.useHand(part); }
    game.run(1_000); reference.run(1_000);
    expect(game.pictures(FRIDGE_OPEN)).toHaveLength(1);
    expect(game.pictures(GIRL_GI)).toHaveLength(1);
    expect(game.pictures(COOKED_PASTA)).toHaveLength(0);
    for (const entry of ['gameSettings', 'settings'] as const) {
      const time = game.clock.totalMs();
      const countdown = [...game.texts()];
      game.button(entry);
      game.run(12_000);
      expect(game.clock.totalMs()).toBe(time);
      expect(game.texts()).toEqual(countdown);
      expect(game.pictures(COOKED_PASTA)).toHaveLength(0);
      game.words(entry === 'settings' ? 'Done' : 'Back');
      expect(game.room()).toBe('kitchen');
      expect(game.pictures(FRIDGE_OPEN)).toHaveLength(1);
      expect(game.pictures(GIRL_GI)).toHaveLength(1);
      game.run(200); reference.run(200);
      expect(game.texts()).toEqual(reference.texts());
    }
    for (let ms = 0; ms < 30_000 && game.pictures(COOKED_PASTA).length === 0; ms += 40) {
      game.run(40); reference.run(40);
      expect(game.pictures(COOKED_PASTA).length, 'same remaining cooking time').toBe(reference.pictures(COOKED_PASTA).length);
    }
    expect(game.pictures(COOKED_PASTA)).toHaveLength(1);
    expect(game.transitions.filter((event) => event.startsWith('restart:'))).toEqual([]);
  });

  it('retains a return-train ride passengers and carried item through both real settings screens', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const data = { room: 'firstTrainBack', from: 'stationSquare', carried: 'mug' } as const;
    const reference = comeInWithSettings('en', { roomData: data });
    const game = comeInWithSettings('en', { roomData: data });
    for (let ms = 0; ms < 20_000 && game.pictures(TRAIN_DOORS_OPEN).length > 0; ms += 40) { game.run(40); reference.run(40); }
    game.run(1_000); reference.run(1_000);
    expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(0);
    const passengers = PASSENGERS.flatMap((picture) => game.pictures(picture));
    expect(passengers.length).toBeGreaterThanOrEqual(2);
    expect(passengers.length).toBeLessThanOrEqual(3);
    expect(game.pictures(MUG)).toHaveLength(1);
    const walking = () => Object.values(PASSENGER_WALKS).flatMap((picture) => game.pictures(picture));
    const referenceWalking = () => Object.values(PASSENGER_WALKS).flatMap((picture) => reference.pictures(picture));
    for (const entry of ['settings', 'gameSettings'] as const) {
      const time = game.clock.totalMs();
      const sign = [...game.texts()];
      const entrant = walking().map(({ key, x, y }) => ({ key, x, y }));
      game.button(entry);
      game.run(12_000);
      expect(game.clock.totalMs()).toBe(time);
      expect(game.texts()).toEqual(sign);
      expect(walking().map(({ key, x, y }) => ({ key, x, y }))).toEqual(entrant);
      game.words(entry === 'settings' ? 'Done' : 'Back');
      const current = PASSENGERS.flatMap((picture) => game.pictures(picture));
      expect(current).toHaveLength(passengers.length);
      for (const person of passengers) expect(current.includes(person)).toBe(true);
      expect(game.pictures(MUG)).toHaveLength(1);
      expect(game.room()).toBe('firstTrainBack');
      game.run(200); reference.run(200);
      expect(game.texts()).toEqual(reference.texts());
      expect(walking().map(({ key, x, y }) => ({ key, x, y }))).toEqual(referenceWalking().map(({ key, x, y }) => ({ key, x, y })));
    }
    for (let ms = 0; ms < 60_000 && game.pictures(TRAIN_DOORS_OPEN).length === 0; ms += 40) {
      game.run(40); reference.run(40);
      expect(game.pictures(TRAIN_DOORS_OPEN).length, 'same remaining leg time').toBe(reference.pictures(TRAIN_DOORS_OPEN).length);
    }
    expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
    for (let ms = 0; ms < 200 && walking().length === 0; ms += 40) { game.run(40); reference.run(40); }
    expect(walking(), 'a dynamic newcomer enters at the observed stop').toHaveLength(1);
    for (const entry of ['settings', 'gameSettings'] as const) {
      const entrant = walking().map(({ key, x, y }) => ({ key, x, y }));
      const time = game.clock.totalMs();
      game.button(entry);
      game.run(12_000);
      expect(game.clock.totalMs()).toBe(time);
      expect(walking().map(({ key, x, y }) => ({ key, x, y }))).toEqual(entrant);
      game.words(entry === 'settings' ? 'Done' : 'Back');
      game.run(200); reference.run(200);
      expect(walking().map(({ key, x, y }) => ({ key, x, y }))).toEqual(referenceWalking().map(({ key, x, y }) => ({ key, x, y })));
    }
    for (let ms = 0; ms < 15_000 && walking().length > 0; ms += 40) {
      game.run(40); reference.run(40);
      expect(walking().length, 'the same remaining boarding time as uninterrupted play').toBe(referenceWalking().length);
    }
    expect(walking()).toHaveLength(0);
    expect(PASSENGERS.flatMap((picture) => game.pictures(picture))).toHaveLength(4);
    expect(game.transitions.filter((event) => event.startsWith('restart:'))).toEqual([]);
  });
});
