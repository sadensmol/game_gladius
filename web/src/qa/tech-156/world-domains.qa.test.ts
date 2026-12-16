import { randomBytes } from 'node:crypto';
import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PROFILE } from './authority-codec';
import { intent } from './authority-peer';
import { PublicFixture } from './public-fixture';
import { approach, board, commonArea, onlyPeer, platform, publicOpen, reciprocal, sit, snapshot, state, through, tick, useTarget, walk } from './public-route';
import { domainFrames, domainIntent, domainOpen, domainOwner, hasRawText, hydrationOf, schoolOf, sendDomain } from './world-domains-codec';

const production = new PublicFixture();
beforeAll(async () => { await production.start(); }, 120_000);
beforeEach(async () => { await production.reset(); });
afterEach(async () => { await production.clear(); });
afterAll(async () => { await production.stop(); });

const SCHOOL_OPEN_TIME_MS = 860_000;
const KITCHEN_APPLE = { index: 1, item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const FULL_SEED_SLOTS = [
  { index: 0, item: 'apple', sourceId: 'kitchen.fridge.apple' },
  { index: 1, item: 'plate', sourceId: 'kitchen.wallCabinet.plate' },
  { index: 2, item: 'mug', sourceId: 'kitchen.baseCabinet.mug' },
  { index: 3, item: 'soap', sourceId: 'toilet.washCabinet.soap' },
] as const;

describe('shared world and domain server authority', () => {
  it('awards a contested train seat to the first claimant and projects consistent occupancy before and after release', async () => {
    const first = await publicOpen(production);
    const second = await publicOpen(production);
    await platform(production, first, 'varketili');
    await platform(production, second, 'varketili');
    await board(production, [first, second], 'firstTrain');
    await reciprocal(first, second);

    const seat = state(first).place.seats?.find((entry) => entry.seat === 1);
    assert(seat?.anchor !== undefined, 'seat1 must expose its canonical anchor in the shared train instance');
    await walk(production, second, { x: seat.anchor.worldX, reach: 75 });
    await sit(production, first, 1);

    await expect.poll(() => onlyPeer(second).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 4, seat: 1 });
    await expect.poll(() => snapshot(second)?.world?.seats?.find((entry) => entry.seat === 1), { timeout: 2_000, interval: 1 })
      .toMatchObject({ seat: 1, occupant: 1, publicPlayerId: onlyPeer(second).id });
    expect(state(first).place.seats?.find((entry) => entry.seat === 1)).toMatchObject({ seat: 1, occupant: 1 });

    expect(await intent(first, { stand: {} }, 1)).toMatchObject({ status: 1 });
    await expect.poll(() => onlyPeer(second).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 1 });
    expect(onlyPeer(second).character).not.toHaveProperty('seat');

    expect(await intent(second, { sit: { seat: 1 } }, 1)).toMatchObject({ status: 1 });
    expect(state(second).actor).toMatchObject({ pose: 4, seat: 1 });
    await expect.poll(() => onlyPeer(first).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 4, seat: 1 });
    await expect.poll(() => snapshot(first)?.world?.seats?.find((entry) => entry.seat === 1), { timeout: 2_000, interval: 1 })
      .toMatchObject({ seat: 1, occupant: 1, publicPlayerId: onlyPeer(first).id });
  });

  it('refuses a competing claim on an occupied train seat without displacing its owner or diverging projections', async () => {
    const first = await publicOpen(production);
    const second = await publicOpen(production);
    await platform(production, first, 'varketili');
    await platform(production, second, 'varketili');
    await board(production, [first, second], 'firstTrain');
    await reciprocal(first, second);

    const seat = state(first).place.seats?.find((entry) => entry.seat === 1);
    assert(seat?.anchor !== undefined, 'seat1 must expose its canonical anchor in the shared train instance');
    await walk(production, second, { x: seat.anchor.worldX, reach: 75 });
    await sit(production, first, 1);
    await expect.poll(() => onlyPeer(second).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 4, seat: 1 });

    const secondBefore = state(second).actor;
    expect(await intent(second, { sit: { seat: 1 } }, 1)).toMatchObject({ status: 2, refusal: 7 });
    expect(state(second).actor).toMatchObject({ pose: 1, worldX: secondBefore.worldX });
    expect(state(second).actor).not.toHaveProperty('seat');
    expect(state(first).actor).toMatchObject({ pose: 4, seat: 1 });
    expect(onlyPeer(second).character).toMatchObject({ pose: 4, seat: 1 });
    expect(onlyPeer(first).character).toMatchObject({ pose: 1 });
    expect(onlyPeer(first).character).not.toHaveProperty('seat');
    expect(snapshot(second)?.world?.seats?.find((entry) => entry.seat === 1)).toMatchObject({ seat: 1, occupant: 1, publicPlayerId: onlyPeer(second).id });
  });

  it('updates owner-private water bottle sips and kitchen refill on the server while isolating other players', async () => {
    const first = await domainOpen(production);
    const second = await domainOpen(production);
    await through(production, first, 'door', 'hall');
    await through(production, first, 'door', 'kitchen');
    await useTarget(production, first, 'fridge');
    await useTarget(production, first, 'waterBottle');

    expect(domainOwner(first)?.inventory).toMatchObject({
      slots: [{ index: 0, item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', waterBottle: { remainingSips: 12 } }],
      selected: 0,
    });
    expect(hydrationOf(first)).toMatchObject({ phase: 1 });

    expect(await domainIntent(first, { hydrationDrink: {} })).toMatchObject({ status: 1 });
    expect(domainOwner(first)?.inventory).toMatchObject({
      slots: [{ index: 0, item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', waterBottle: { remainingSips: 11 } }],
      selected: 0,
    });

    await approach(production, first, 'sink');
    expect(await domainIntent(first, { hydrationRefill: {} })).toMatchObject({ status: 1 });
    expect(domainOwner(first)?.inventory).toMatchObject({
      slots: [{ index: 0, item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', waterBottle: { remainingSips: 12 } }],
      selected: 0,
    });

    expect(domainOwner(second)?.inventory.slots ?? []).toEqual([]);
    expect(domainFrames(second).flatMap((frame) => frame.players?.players ?? [])).toEqual([]);
    expect(hasRawText(second, 'kitchen.fridge.waterBottle')).toBe(false);
  });

  it('refuses empty sips wrong-room refills and over-capacity water seeds without mutating inventory', async () => {
    const emptySeed = {
      slots: [{ index: 0, item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', waterBottle: { remainingSips: 0 } }],
      selected: 0,
    };
    const peer = await domainOpen(production, { inventory: emptySeed });
    const before = domainOwner(peer)?.inventory;

    const drinkRefusal = await domainIntent(peer, { hydrationDrink: {} });
    expect(drinkRefusal.status).toBe(2);
    expect(drinkRefusal.refusal).toBeGreaterThan(0);
    expect(domainOwner(peer)?.inventory).toEqual(before);

    const refillRefusal = await domainIntent(peer, { hydrationRefill: {} });
    expect(refillRefusal.status).toBe(2);
    expect([2, 3, 8]).toContain(refillRefusal.refusal);
    expect(domainOwner(peer)?.inventory).toEqual(before);

    const invalid = await production.connect();
    sendDomain(invalid, {
      openGame: {
        create: {
          soloTimeMs: 480_000,
          profile: { ...PROFILE, age: 8 },
          inventory: {
            slots: [{ index: 0, item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', waterBottle: { remainingSips: 13 } }],
            selected: 0,
          },
          startNonce: randomBytes(32),
        },
      },
    });
    await expect.poll(() => invalid.closeCode !== undefined || domainFrames(invalid).some((frame) => frame.openResult !== undefined), { timeout: 2_000, interval: 10 }).toBe(true);
    expect(domainFrames(invalid).find((frame) => frame.openResult !== undefined)?.openResult).toMatchObject({ status: 5 });
    expect(domainOwner(invalid)).toBeUndefined();
  });

  it('advances authoritative school arrival and lesson state on the shared clock without altering peer time', async () => {
    const student = await domainOpen(production, { profile: { homeStop: 'avlabari' }, soloTimeMs: SCHOOL_OPEN_TIME_MS });
    const observer = await domainOpen(production, { profile: { homeStop: 'varketili' } });

    await commonArea(production, student);
    await through(production, student, 'leftDoor', 'street');
    await through(production, student, 'school', 'school98');

    expect(domainOwner(student)?.place).toMatchObject({ room: 'school98', instance: 'avlabari.school98.hall' });
    const hallSchool = schoolOf(student);
    assert(hallSchool !== undefined, 'school domain state must be present after entering School No. 98');
    expect(hallSchool.area).toBe(2);
    expect([2, 3]).toContain(hallSchool.arrival);
    expect(hallSchool.returnRoute).toBe(2);
    expect(hallSchool.revision).toBeGreaterThan(0);

    await approach(production, student, 'classroomA');
    expect(await domainIntent(student, { schoolUseTarget: { expectedRevision: hallSchool.revision, targetId: 'classroomA' } })).toMatchObject({ status: 1 });
    await tick(production, [student, observer], 500);
    await expect.poll(() => domainOwner(student)?.place, { timeout: 2_000, interval: 1 })
      .toMatchObject({ room: 'school98A', instance: 'avlabari.school98.classroomA' });

    const classSchool = schoolOf(student);
    assert(classSchool !== undefined);
    expect(classSchool.area).toBe(3);

    await approach(production, student, 'teacher');
    expect(await domainIntent(student, { schoolUseTarget: { expectedRevision: classSchool.revision, targetId: 'teacher' } })).toMatchObject({ status: 1 });
    const questionSchool = schoolOf(student);
    assert(questionSchool !== undefined);
    expect(questionSchool.phase).toBe(2);
    expect(questionSchool.revision).toBeGreaterThan(classSchool.revision);

    const observerTimeBefore = state(observer).gameTimeMs;
    expect(await domainIntent(student, { schoolAnswer: { expectedRevision: questionSchool.revision, answerIndex: 0 } })).toMatchObject({ status: 1 });
    const feedbackSchool = schoolOf(student);
    assert(feedbackSchool !== undefined);
    expect(feedbackSchool.phase).toBe(3);
    expect(feedbackSchool.revision).toBeGreaterThan(questionSchool.revision);

    expect(state(observer).gameTimeMs).toBe(observerTimeBefore);
    await tick(production, [student, observer], 3_000);
    expect(state(observer).gameTimeMs).toBeCloseTo(observerTimeBefore + 1_000, 1);
    expect(hasRawText(observer, 'avlabari.school98.classroomA')).toBe(false);

    expect(await domainIntent(student, { schoolClose: { expectedRevision: feedbackSchool.revision } })).toMatchObject({ status: 1 });
    expect(schoolOf(student)?.phase).toBe(1);
  });

  it('refuses out-of-place school intents generic interior bypasses and stale revisions without mutating state', async () => {
    const student = await domainOpen(production, { profile: { homeStop: 'avlabari' }, soloTimeMs: SCHOOL_OPEN_TIME_MS });
    const initialSchool = schoolOf(student);
    assert(initialSchool !== undefined, 'school domain state initializes on open');
    const outOfPlace = await domainIntent(student, { schoolUseTarget: { expectedRevision: initialSchool.revision, targetId: 'teacher' } });
    expect(outOfPlace.status).toBe(2);
    expect([2, 8]).toContain(outOfPlace.refusal);
    expect(domainOwner(student)?.place.room).toBe('bedroom');
    expect(schoolOf(student)?.phase).toBe(1);

    await commonArea(production, student);
    await through(production, student, 'leftDoor', 'street');
    await through(production, student, 'school', 'school98');

    const hallSchool = schoolOf(student);
    assert(hallSchool !== undefined);
    await approach(production, student, 'classroomA');
    expect(await intent(student, { useTarget: { targetId: 'classroomA' } }, 1)).toMatchObject({ status: 2, refusal: 8 });
    expect(domainOwner(student)?.place.room).toBe('school98');

    expect(await domainIntent(student, { schoolUseTarget: { expectedRevision: hallSchool.revision, targetId: 'classroomA' } })).toMatchObject({ status: 1 });
    await tick(production, [student], 500);
    await expect.poll(() => domainOwner(student)?.place.room, { timeout: 2_000, interval: 1 }).toBe('school98A');

    const classSchool = schoolOf(student);
    assert(classSchool !== undefined);
    expect(classSchool.revision).toBeGreaterThan(hallSchool.revision);
    await approach(production, student, 'teacher');
    expect(await domainIntent(student, { schoolUseTarget: { expectedRevision: hallSchool.revision, targetId: 'teacher' } })).toMatchObject({ status: 2, refusal: 10 });
    expect(schoolOf(student)).toMatchObject({ phase: 1, revision: classSchool.revision });
  });

  it('commits Varketili shop purchases and ordinary returns atomically while preserving neighbor slots and privacy', async () => {
    const shopper = await domainOpen(production, { inventory: { slots: [KITCHEN_APPLE], selected: 1 } });
    const bystander = await domainOpen(production);

    await commonArea(production, shopper);
    await through(production, shopper, 'leftDoor', 'street');
    await through(production, shopper, 'shop', 'varketiliShop');
    expect(domainOwner(shopper)?.place).toMatchObject({ room: 'varketiliShop', instance: 'varketiliShop' });

    await commonArea(production, bystander);
    await through(production, bystander, 'leftDoor', 'street');
    await through(production, bystander, 'shop', 'varketiliShop');
    await reciprocal(shopper, bystander);

    await approach(production, shopper, 'shopCounter');
    expect(await domainIntent(shopper, { shopBuy: { sku: 1 } })).toMatchObject({ status: 1 });
    expect(domainOwner(shopper)?.inventory).toMatchObject({
      slots: [
        { index: 0, item: 'waterBottle', sourceId: 'varketiliShop.water', waterBottle: { remainingSips: 12 } },
        KITCHEN_APPLE,
      ],
      selected: 0,
    });

    expect(await domainIntent(shopper, { shopBuy: { sku: 4 } })).toMatchObject({ status: 1 });
    expect(domainOwner(shopper)?.inventory).toMatchObject({
      slots: [
        { index: 0, item: 'waterBottle', sourceId: 'varketiliShop.water', waterBottle: { remainingSips: 12 } },
        KITCHEN_APPLE,
        { index: 2, item: 'soap', sourceId: 'varketiliShop.soap' },
      ],
      selected: 2,
    });

    expect(await domainIntent(shopper, { shopReturn: { sourceId: 'varketiliShop.soap' } })).toMatchObject({ status: 1 });
    expect(domainOwner(shopper)?.inventory.slots).toEqual([
      { index: 0, item: 'waterBottle', sourceId: 'varketiliShop.water', waterBottle: { remainingSips: 12 } },
      KITCHEN_APPLE,
    ]);

    expect(domainOwner(bystander)?.inventory.slots ?? []).toEqual([]);
    expect(hasRawText(bystander, 'varketiliShop.water')).toBe(false);
    expect(hasRawText(bystander, 'varketiliShop.soap')).toBe(false);
  });

  it('refuses wrong-room buys shop-water returns and full-bag purchases without mutating inventory', async () => {
    const shopper = await domainOpen(production);
    expect(await domainIntent(shopper, { shopBuy: { sku: 4 } })).toMatchObject({ status: 2, refusal: 2 });
    expect(domainOwner(shopper)?.inventory.slots ?? []).toEqual([]);

    await commonArea(production, shopper);
    await through(production, shopper, 'leftDoor', 'street');
    await through(production, shopper, 'shop', 'varketiliShop');
    await approach(production, shopper, 'shopCounter');
    expect(await domainIntent(shopper, { shopBuy: { sku: 1 } })).toMatchObject({ status: 1 });
    const withWater = domainOwner(shopper)?.inventory;

    expect(await domainIntent(shopper, { shopReturn: { sourceId: 'varketiliShop.water' } })).toMatchObject({ status: 2, refusal: 8 });
    expect(domainOwner(shopper)?.inventory).toEqual(withWater);
    expect(await intent(shopper, { returnSource: { sourceId: 'varketiliShop.water' } }, 1)).toMatchObject({ status: 2, refusal: 8 });
    expect(domainOwner(shopper)?.inventory).toEqual(withWater);

    const fullBuyer = await domainOpen(production, { inventory: { slots: [...FULL_SEED_SLOTS], selected: 2 } });
    const fullBefore = domainOwner(fullBuyer)?.inventory;
    await commonArea(production, fullBuyer);
    await through(production, fullBuyer, 'leftDoor', 'street');
    await through(production, fullBuyer, 'shop', 'varketiliShop');
    await approach(production, fullBuyer, 'shopCounter');
    expect(await domainIntent(fullBuyer, { shopBuy: { sku: 3 } })).toMatchObject({ status: 2, refusal: 5 });
    expect(domainOwner(fullBuyer)?.inventory).toEqual(fullBefore);
  });
});
