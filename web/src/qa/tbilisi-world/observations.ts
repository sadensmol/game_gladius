import { expect, vi } from 'vitest';

import { CLUB_DOOR, CLUB_DOOR_OPEN } from '../../assets';
import type { Station } from '../../metro';
import { isMetroRoom, metroPictures } from '../../scenes/metro-rooms';
import { SCHOOL_GOAL_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout, type RoomName, TrainingScene } from '../../scenes/training';
import { boxOf, type FakeGame, type Shown } from '../club-entrance/fake-game';

type Portal = 'leftDoor' | 'door' | 'school' | 'restaurant';
type Handler = (...args: unknown[]) => void;

export function portal(game: FakeGame, part: Portal, homeStop: Station = 'varketili'): Shown {
  const room = game.room;
  if (room !== undefined && isMetroRoom(room)) {
    const asset = metroPictures(room, homeStop).find((picture) => picture.part === part)?.asset;
    expect(asset, `${room}: ${part} has a scene picture`).toBeDefined();
    if (asset !== undefined) {
      const shown = (asset.key === CLUB_DOOR.key ? [asset, CLUB_DOOR_OPEN] : [asset]).flatMap((picture) => game.pictures(picture));
      if (asset.key === CLUB_DOOR.key) expect(shown, `${room}: ${part} has exactly one drawn club portal in its current state`).toHaveLength(1);
      return shown[0] ?? expect.fail(`${room}: ${part} has no drawn picture`);
    }
  }
  const doors = game.shown().filter(({ kind, interactive }) => kind === 'image' && interactive).sort((a, b) => a.x - b.x);
  return (part === 'leftDoor' ? doors[0] : doors.at(-1)) ?? expect.fail(`${room}: no ${part}`);
}

export function portalHand(game: FakeGame, image: Shown): Shown | undefined {
  const box = boxOf(image);
  const controls = Object.values(buttonLayout(game.window.width, game.window.height));
  return game.shown().find(({ kind, interactive, x, y }) => kind === 'circle' && interactive
    && x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height
    && controls.every((control) => Math.hypot(x - control.x, y - control.y) > 1));
}

export function approach(game: FakeGame, part: Portal, homeStop?: Station): Shown {
  for (let frame = 0; frame < 1_200; frame += 1) {
    const image = portal(game, part, homeStop);
    const hand = portalHand(game, image);
    if (hand !== undefined && hand.x >= 0 && hand.x <= game.window.width) return hand;
    const box = boxOf(image);
    game.holdButton(box.left + box.width / 2 < game.bodyMiddle().x ? 'left' : 'right', 50, 50);
  }
  return expect.fail(`${game.room}: cannot reach ${part} through held movement`);
}

export function travel(game: FakeGame, part: Portal, destination: RoomName, homeStop?: Station): void {
  const hand = approach(game, part, homeStop);
  game.tap(hand);
  game.run(1_000, 50);
  expect(game.room, `${part} destination`).toBe(destination);
}

export function inputsIn(): { readonly key: (code: string, type: 'keydown' | 'keyup', tagName?: string) => void; readonly blur: () => void; readonly starts: string[] } {
  const handlers = new Map<string, Handler[]>();
  const starts: string[] = [];
  const emitter = {
    on: (event: string, handler: Handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); return emitter; },
    off: (event: string, handler: Handler) => { handlers.set(event, (handlers.get(event) ?? []).filter((known) => known !== handler)); return emitter; },
  };
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, data) {
    Object.assign(this.input, { keyboard: emitter });
    Object.assign(this, { game: { events: emitter } });
    const launch = this.scene.launch.bind(this.scene);
    Object.assign(this.scene, {
      start: (key: string) => starts.push(key),
      launch: (key: string, data?: object) => {
        if (key !== SCHOOL_GOAL_SCENE_KEY) starts.push(key);
        return launch(key, data);
      },
    });
    this.init(data);
    create.call(this, data);
  });
  return {
    starts,
    key: (code, type, tagName = 'BODY') => {
      const event = { code, key: code === 'Space' ? ' ' : code, type, repeat: false, target: { tagName }, preventDefault: () => undefined };
      for (const handler of handlers.get(type) ?? []) handler(event);
    },
    blur: () => { for (const handler of handlers.get('blur') ?? []) handler(); },
  };
}
