import { describe, expect, it, vi } from 'vitest';

import { BED_BLANKET, GIRL_GI, GIRL_SITTING, KIMONO, KITCHEN_BASE_CABINET_OPEN, KITCHEN_WALL_CABINET_OPEN, WARDROBE_OPEN } from '../../assets';
import { pushUpButtonPlace } from '../../scenes/club';
import { menuLayout } from '../../scenes/mcdonalds-menu';
import type { RoomName } from '../../scenes/training';
import { FakeKeyboardGame, FRAME_MS, type KeyCode, type KeyOptions } from './fake-keyboard-game';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const WINDOW = { width: 1180, height: 820 };
const SHORT_MS = 300;
// longer than a jump
const JUMP_MS = 1_000;
// longer than from the use of a door to the next room
const DOOR_MS = 1_000;
// through a whole room, and a key held for a long time
const LONG_MS = 5_000;
// a walk of SHORT_MS is far longer, in window pixels
const WALKED = 20;
const WARM_UP_LIMIT_MS = 120_000;
const TRAINER_START = 'ვიწყებთ ვარჯიშს!';

const EVERY_ROOM: readonly RoomName[] = [
  'bedroom',
  'hall',
  'kitchen',
  'toilet',
  'mcdonalds',
  'corridor',
  'lift',
  'ground',
  'street',
  'varketili',
  'firstTrain',
  'stationSquare',
  'passage',
  'stationSquare2',
  'secondTrain',
  'technicalUniversity',
  'universityStreet',
  'clubStreet',
  'club',
];
const KEYS: readonly KeyCode[] = ['ArrowLeft', 'ArrowUp', 'Space'];
const PUSH_UP_BUTTON = pushUpButtonPlace(WINDOW.width, WINDOW.height);
const FIELDS: readonly KeyOptions[] = [{ tagName: 'INPUT' }, { tagName: 'TEXTAREA' }];
const SHORTCUTS: readonly KeyOptions[] = [{ ctrlKey: true }, { altKey: true }, { metaKey: true }];

// beside its left door, with no hand
function inHall(): FakeKeyboardGame {
  return new FakeKeyboardGame({ room: 'hall', from: 'bedroom' });
}

function inKitchen(kimonoOn = false): FakeKeyboardGame {
  return new FakeKeyboardGame({ room: 'kitchen', from: 'hall', kimonoOn });
}

function expectStands(game: FakeKeyboardGame, label: string): void {
  const before = game.place().x;
  game.run(SHORT_MS);
  expect(game.place().x, label).toBe(before);
}

function expectWalksRight(game: FakeKeyboardGame, label: string): void {
  const before = game.place().x;
  game.run(SHORT_MS);
  expect(game.place().x - before, label).toBeGreaterThan(WALKED);
}

// at a door, so each key has something to do
function expectOnlyPlainKeysWork(ignored: readonly KeyOptions[]): void {
  const game = inHall();
  game.walkTo('door');
  const before = game.place();
  for (const options of ignored) {
    const label = JSON.stringify(options);
    game.holdKey('ArrowLeft', SHORT_MS, options);
    expect(game.place(), `left, ${label}`).toEqual(before);
    game.tapKey('ArrowUp', options);
    expect(game.jumpsIn(JUMP_MS), `up, ${label}`).toBe(0);
    game.tapKey('Space', options);
    game.run(DOOR_MS);
    expect(game.opened, `space, ${label}`).toEqual([]);
  }
  expect(game.prevented, 'keys kept from the browser').toEqual([]);

  game.tapKey('ArrowUp');
  expect(game.jumpsIn(JUMP_MS), 'the plain up key').toBe(1);
  game.tapKey('Space');
  game.run(DOOR_MS);
  expect(game.opened, 'the plain space key').toEqual(['kitchen']);
}

describe('the arrow keys', () => {
  it('walk while held and stop on release (TECH-133 AC1)', () => {
    const game = inHall();
    const start = game.place().x;

    game.holdKey('ArrowRight', JUMP_MS);
    const right = game.place().x;
    expect(right - start, 'to the right').toBeGreaterThan(WALKED);
    expectStands(game, 'after the release of the right arrow');

    game.holdKey('ArrowLeft', SHORT_MS);
    expect(right - game.place().x, 'to the left').toBeGreaterThan(WALKED);
    expectStands(game, 'after the release of the left arrow');
  });

  it('stand with both held, and walk on with the one that stays down (TECH-133 AC1)', () => {
    const game = inHall();

    game.keyDown('ArrowRight');
    expectWalksRight(game, 'one key');
    game.keyDown('ArrowLeft');
    expectStands(game, 'both keys');
    game.keyUp('ArrowLeft');
    expectWalksRight(game, 'the key that stays down');
  });

  it('walk on in the next room when held through a door (TECH-133 AC1)', () => {
    const game = inHall();

    game.keyDown('ArrowRight');
    game.run(LONG_MS);
    game.tapKey('Space');
    game.run(DOOR_MS);
    expect(game.room).toBe('kitchen');
    expectWalksRight(game, 'in the next room, with no new key event');
    game.keyUp('ArrowRight');
    expectStands(game, 'after the release');
  });

  it('let go in the setup screen do not walk on after it (TECH-133 AC1)', () => {
    const game = inHall();
    game.walkTo('door');

    game.keyDown('ArrowLeft');
    const before = game.place().x;
    game.run(SHORT_MS);
    expect(before - game.place().x, 'the walk before').toBeGreaterThan(WALKED);
    game.visitSetup(() => game.keyUp('ArrowLeft'));
    expect(game.room, 'settings retain the hall rather than reconstructing the bedroom').toBe('hall');
    expectStands(game, 'after the setup screen');

    const start = game.place().x;
    game.holdKey('ArrowLeft', SHORT_MS);
    expect(start - game.place().x, 'a new press').toBeGreaterThan(WALKED);
  });

  it('jump once with each press of the up arrow (TECH-133 AC2)', () => {
    const game = inHall();

    game.tapKey('ArrowUp');
    expect(game.jumpsIn(2 * JUMP_MS), 'the first press').toBe(1);
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(2 * JUMP_MS), 'the second press').toBe(1);
  });

  it('jump once in a walk, however long the up arrow is down (TECH-133 AC2)', () => {
    const game = inHall();
    const start = game.place();

    game.keyDown('ArrowRight');
    game.keyDown('ArrowUp');
    let jumps = game.jumpsIn(JUMP_MS, start.y);
    for (let repeats = 0; repeats < 10; repeats += 1) {
      game.repeatKey('ArrowUp');
      jumps += game.jumpsIn(SHORT_MS, start.y);
    }

    expect(jumps, 'jumps').toBe(1);
    expect(game.place().x - start.x, 'the walk').toBeGreaterThan(WALKED);
  });

  it('let go when the window loses the focus (TECH-133 AC8)', () => {
    const game = inHall();

    game.keyDown('ArrowRight');
    expectWalksRight(game, 'before');
    game.loseFocus();
    expectStands(game, 'after the focus is lost');
    game.keyDown('ArrowRight');
    expectWalksRight(game, 'a new press');
  });
});

describe('the space key', () => {
  it('opens the door with the hand (TECH-133 AC3)', () => {
    const game = inHall();
    game.walkTo('door');

    game.tapKey('Space');
    game.run(DOOR_MS);

    expect(game.opened).toEqual(['kitchen']);
  });

  it('uses a thing once, however long it is down (TECH-133 AC3)', () => {
    const game = new FakeKeyboardGame({ room: 'bedroom' });
    game.walkTo('bed');

    game.keyDown('Space');
    expect(game.isPictureShown(BED_BLANKET), 'in the bed').toBe(true);
    game.repeatKey('Space');
    expect(game.isPictureShown(BED_BLANKET), 'in the bed with the key still down').toBe(true);
  });

  it('opens no door from far away (TECH-133 AC3)', () => {
    const game = new FakeKeyboardGame({ room: 'corridor', from: 'kitchen' });

    game.tapKey('Space');
    game.run(DOOR_MS);
    expect(game.opened, 'between the two doors').toEqual([]);
    game.walkTo('door');
    game.tapKey('Space');
    game.run(DOOR_MS);
    expect(game.opened, 'at the door').toEqual(['lift']);
  });

  it('opens no door with a crossed-out hand (TECH-133 AC3)', () => {
    const openedAtDoor = (kimonoOn: boolean): readonly (RoomName | undefined)[] => {
      const game = new FakeKeyboardGame({ room: 'kitchen', from: 'hall', kimonoOn }, 3);
      game.walkTo('door');
      game.tapKey('Space');
      game.run(DOOR_MS);
      return game.opened;
    };

    expect(openedAtDoor(false), 'without the kimono the hand is crossed out').toEqual([]);
    expect(openedAtDoor(true), 'in the kimono').toEqual(['corridor']);
  });

  it('uses the nearest of two hands (TECH-133 AC4)', () => {
    const base = inKitchen();
    const wall = inKitchen();
    const { x: baseX } = base.hand('baseCabinet');
    const { x: wallX } = base.hand('wallCabinet');
    expect(baseX, 'the base cabinet is left of the wall cabinet').toBeLessThan(wallX);

    base.walkToX(baseX - 30);
    wall.walkToX(wallX);
    for (const game of [base, wall]) {
      expect([game.isHandShown('baseCabinet'), game.isHandShown('wallCabinet')], 'both hands').toEqual([true, true]);
      game.tapKey('Space');
      game.run(SHORT_MS);
    }

    const openCabinets = (game: FakeKeyboardGame): readonly boolean[] => [
      game.isPictureShown(KITCHEN_BASE_CABINET_OPEN),
      game.isPictureShown(KITCHEN_WALL_CABINET_OPEN),
    ];
    expect(openCabinets(base), 'nearer to the base cabinet').toEqual([true, false]);
    expect(openCabinets(wall), 'nearer to the wall cabinet').toEqual([false, true]);
  });

  it('puts the kimono in the open wardrobe on and off (TECH-133 AC4)', () => {
    const game = new FakeKeyboardGame({ room: 'toilet', from: 'bedroom' }, 3);
    const state = (): readonly boolean[] => {
      game.tapKey('Space');
      game.run(SHORT_MS);
      return [game.isPictureShown(WARDROBE_OPEN), game.isPictureShown(KIMONO), game.isPictureShown(GIRL_GI)];
    };
    game.walkTo('wardrobe');

    expect(state(), 'opens the wardrobe: open, the kimono in it, not worn').toEqual([true, true, false]);
    expect(game.hand('kimono').x, 'the kimono hand ties with the wardrobe hand').toBe(game.hand('wardrobe').x);
    expect(game.isHandShown('kimono'), 'the tied stored-item hand is available').toBe(true);
    expect(state(), 'puts the kimono on').toEqual([true, false, true]);
    expect(state(), 'puts the kimono back').toEqual([true, true, false]);
  });
});

describe('the keys in the rooms', () => {
  it('walk and jump in every room (TECH-133 AC5)', () => {
    for (const room of EVERY_ROOM) {
      const game = new FakeKeyboardGame({ room });
      if (room === 'club') {
        for (let passed = 0; passed < WARM_UP_LIMIT_MS && !game.isTextShown(TRAINER_START); passed += FRAME_MS) {
          game.run(FRAME_MS);
        }
        expect(game.isTextShown(TRAINER_START), 'ordinary club controls after warm-up').toBe(true);
      }
      const start = game.place();
      game.holdKey('ArrowRight', SHORT_MS);
      const right = game.place().x;
      game.holdKey('ArrowLeft', SHORT_MS);
      // the character may stand at an end of the room
      expect(right - start.x + (right - game.place().x), `${room}: the walk`).toBeGreaterThan(WALKED);
      game.tapKey('ArrowUp');
      expect(game.jumpsIn(JUMP_MS, start.y), `${room}: the jump`).toBe(1);
    }
  });

  it('go on after the character goes through the doors (TECH-133 AC5)', () => {
    const game = new FakeKeyboardGame({ room: 'bedroom' });

    for (const next of ['hall', 'kitchen']) {
      game.holdKey('ArrowRight', LONG_MS);
      game.tapKey('Space');
      game.run(DOOR_MS);
      expect(game.room).toBe(next);
    }
    const start = game.place();
    game.holdKey('ArrowRight', SHORT_MS);
    expect(game.place().x - start.x, 'the walk in the kitchen').toBeGreaterThan(WALKED);
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(JUMP_MS), 'the jump in the kitchen').toBe(1);
  });

  it('get the character only up from the bed and the sofa (TECH-133 AC7)', () => {
    for (const { room, part, picture } of [
      { room: 'bedroom', part: 'bed', picture: BED_BLANKET },
      { room: 'hall', part: 'sofa', picture: GIRL_SITTING },
    ] as const) {
      const game = new FakeKeyboardGame({ room });
      game.walkTo(part);
      const standing = game.place();

      game.tapKey('Space');
      game.run(SHORT_MS);
      expect(game.isPictureShown(picture), `on the ${part}`).toBe(true);
      const resting = game.place();
      game.holdKey('ArrowLeft', SHORT_MS);
      game.tapKey('ArrowUp');
      game.run(SHORT_MS);
      expect(game.place(), `on the ${part} after the arrows`).toEqual(resting);

      game.tapKey('Space');
      game.run(SHORT_MS);
      expect(game.isPictureShown(picture), `up from the ${part}`).toBe(false);
      expect(game.place(), `beside the ${part}`).toEqual(standing);
    }
  });

  it('do nothing during the push-ups (TECH-133 AC7)', () => {
    const inFirstPushUp = (): { readonly game: FakeKeyboardGame; readonly floorY: number } => {
      const game = new FakeKeyboardGame({ room: 'club', from: 'clubStreet', kimonoOn: true, late: true });
      const start = game.place();
      game.holdKey('ArrowLeft', SHORT_MS);
      expect(start.x - game.place().x, 'a walk before the first push-up').toBeGreaterThan(WALKED);
      game.tap(PUSH_UP_BUTTON);
      return { game, floorY: start.y };
    };
    const { game: untouched } = inFirstPushUp();
    const { game, floorY } = inFirstPushUp();

    for (const key of KEYS) {
      game.keyDown(key);
    }
    game.run(SHORT_MS);
    untouched.run(SHORT_MS);
    expect(game.place(), 'the place in a push-up').toEqual(untouched.place());
    expect(game.isTextShown('1 / 100'), 'one push-up counted').toBe(true);

    for (const key of KEYS) {
      game.keyUp(key);
    }
    for (let done = 1; done < 100; done += 1) {
      game.tap(PUSH_UP_BUTTON);
    }
    game.tapKey('ArrowUp');
    for (let passed = 0; passed < LONG_MS && game.isTextShown('100 / 100'); passed += FRAME_MS) {
      game.run(FRAME_MS);
    }
    expect(game.isTextShown('100 / 100'), 'the counter after the last push-up').toBe(false);
    expect(game.jumpsIn(JUMP_MS, floorY), 'the up arrow pressed in a push-up').toBe(0);
    for (let passed = 0; passed < WARM_UP_LIMIT_MS && !game.isTextShown(TRAINER_START); passed += FRAME_MS) {
      game.run(FRAME_MS);
    }
    expect(game.isTextShown(TRAINER_START), 'ordinary club controls after warm-up').toBe(true);
    const standingY = game.place().y;
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(JUMP_MS, standingY), 'the up arrow after push-ups and warm-up').toBe(1);
  });

  it("do nothing behind the open menu of the McDonald's (TECH-133 AC7)", () => {
    const game = new FakeKeyboardGame({ room: 'mcdonalds', from: 'clubStreet' });
    const isMenuOpen = (): boolean => game.isTextShown('×');
    game.walkTo('counter');
    game.keyDown('ArrowRight');
    const start = game.place().x;
    game.run(100);
    expect(game.place().x, 'a walk before the menu').toBeGreaterThan(start);

    game.tap(game.hand('counter'));
    expect(isMenuOpen(), 'the menu after a tap on the hand').toBe(true);
    game.run(SHORT_MS);
    const { y } = game.place();
    expectStands(game, 'the key held since before the menu');
    game.keyDown('ArrowLeft');
    expectStands(game, 'a new key');
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(JUMP_MS, y), 'the up arrow').toBe(0);
    game.tapKey('Space');
    expect(isMenuOpen(), 'the menu after the space').toBe(true);
    game.keyUp('ArrowLeft');
    game.keyUp('ArrowRight');

    const { close } = menuLayout(WINDOW.width, WINDOW.height);
    game.tap({ x: close.x + close.width / 2, y: close.y + close.height / 2 });
    expect(isMenuOpen(), 'the menu after a tap on its cross').toBe(false);
    expectStands(game, 'with the keys released behind the menu');
    game.keyDown('ArrowRight');
    expectWalksRight(game, 'after the menu');
  });
});

describe('the keys outside the game', () => {
  it('move nothing in a text field (TECH-133 AC6)', () => {
    expectOnlyPlainKeysWork(FIELDS);
  });

  it('move nothing with Ctrl, Alt or Cmd (TECH-133 AC6)', () => {
    expectOnlyPlainKeysWork([{ altKey: true }, { metaKey: true }]);
    // TECH-161 AC1 enables Ctrl+direction running; Ctrl+Up and Ctrl+Space stay inert
    const game = inHall();
    game.walkTo('door');
    game.tapKey('ArrowUp', { ctrlKey: true });
    expect(game.jumpsIn(JUMP_MS), 'up, {"ctrlKey":true}').toBe(0);
    game.tapKey('Space', { ctrlKey: true });
    game.run(DOOR_MS);
    expect(game.opened, 'space, {"ctrlKey":true}').toEqual([]);
    expect(game.prevented, 'keys kept from the browser').toEqual([]);
  });

  it('end a walk when released in a text field or with Ctrl, Alt or Cmd (TECH-133 AC6)', () => {
    for (const options of [...FIELDS, ...SHORTCUTS]) {
      const game = inHall();
      game.keyDown('ArrowRight');
      expectWalksRight(game, 'the walk');
      game.keyUp('ArrowRight', options);
      expectStands(game, JSON.stringify(options));
    }
  });
});
