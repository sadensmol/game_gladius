import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { addOthers, type OthersStage } from '../../scenes/others';
import type { RoomPerson } from '../../scenes/training';
import { FakeGame } from '../club-entrance/fake-game';
import { BOY_PLAYER, FakeMeeting, meetIn } from '../together/fake-meeting';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
}));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('healthy peer lifecycle', () => {
  it('keeps the drawable actor during a delayed appearance replacement and then removes a real departure', () => {
    const meeting = new FakeMeeting();
    let ready = false;
    const actors: RoomPerson[] = [];
    const circle = {
      x: 0, y: 0, visible: false,
      setVisible: (visible: boolean) => { circle.visible = visible; return circle; },
      setPosition: (x: number, y: number) => { circle.x = x; circle.y = y; return circle; },
      setDisplaySize: () => circle, setScale: () => circle, on: () => circle,
    };
    const stage: OthersStage = {
      loadPerson: (look) => look.kimono !== 'red' || ready,
      addPerson: () => {
        const actor: RoomPerson = { gait: { walkSpeed: 240, jumpHeight: 120, jumpMs: 600, stepMs: 400, stepSwing: 20 },
          show: vi.fn(), setDepth: vi.fn(), destroy: vi.fn() };
        actors.push(actor);
        return actor;
      },
      addHand: () => ({ circle, drawing: circle }) as unknown as ReturnType<OthersStage['addHand']>,
      addStar: vi.fn(), jump: () => false,
    };
    const others = addOthers(meeting, stage);
    const moment = { me: { width: 1180, height: 820, heightShare: 1, offset: 100 }, isBusy: true, buttons: [] };
    meeting.players = [BOY_PLAYER];
    others.move(0, moment);
    const actor = actors[0];
    assert(actor !== undefined);
    meeting.players = [{ ...BOY_PLAYER, x: 0.6, pose: 'jump' }];
    others.move(20, moment);
    expect(actors).toEqual([actor]);
    meeting.players = [{ ...BOY_PLAYER, age: 45, kimono: 'red', x: 0.7 }];
    others.move(20, moment);
    expect(actor.destroy, 'the old appearance must remain drawable until replacement textures finish').not.toHaveBeenCalled();
    expect(actors).toHaveLength(1);
    ready = true;
    others.move(20, moment);
    expect(actors).toHaveLength(2);
    expect(actor.destroy).toHaveBeenCalledOnce();
    meeting.players = [];
    others.move(20, moment);
    expect(actors[1]?.destroy).toHaveBeenCalledOnce();
  });

  it('does not send away or a new entry for a temporary zero-size layout', () => {
    const meeting = new FakeMeeting();
    meetIn(meeting);
    const game = new FakeGame({ room: 'passage', from: 'stationSquare' });
    game.run(20);
    const before = meeting.sent.at(-1);
    assert(before !== undefined);
    const sent = meeting.sent.length;
    game.resize({ width: 0, height: 0 });
    game.run(40);
    expect(meeting.aways, 'hidden geometry is not a departure').toBe(0);
    expect(meeting.sent).toHaveLength(sent);
    game.resize({ width: 1180, height: 820 });
    game.run(20);
    expect(meeting.sent.at(-1)).toEqual(before);
    expect(Number.isFinite(meeting.sent.at(-1)?.character.x)).toBe(true);
  });
});
