import { create } from '@bufbuild/protobuf';
import * as wire from './gen/gladius/meet/v2/meet_pb';
import * as common from './gen/gladius/meet/v2/common_pb';
import type * as combatWire from './gen/gladius/meet/v2/combat_pb';
import { COMBAT_ATTACKS, COMBAT_DEFENSES, COMBAT_MOVES, combatChoice, combatList } from '../combat';
import type { CombatExchange, CombatHold, CombatMove, CombatPosition, CombatState, PublicCombat, PublicCombatHold } from './gameplay';
import { WholeBottleSchema, KitchenWaterSeedSchema } from './gen/gladius/meet/v2/hydration_pb';
import { BELTS, HOME_STOPS, KIMONO_COLORS } from '../character';
import type { Inventory, InventoryEntry, InventorySlot } from '../inventory';
import { matchesItemSource } from '../item-sources';
import { DISHES } from '../mcdonalds-order';
import { BJJ_CHOICES, type BjjPractice } from '../bjj-training';
import type { Facing, OtherPlayer } from './wire';
import type { ActorState, Anchor, BootstrapSeed, CoreItem, CoreState, DomainState, GameplayIntent, GameplayProfile, HolderID, IntentHeader, IntentResult, OpenResult, OwnerEntry, OwnerInventory, OwnerSnapshot, PlaceState, PublicMotion, PublicSnapshot, RestKind, TrainSeat } from './gameplay';

const SEATS = ['seat1', 'seat2', 'seat3', 'seat4'] as const;
const HOLDERS = ['bedsideTable', 'wardrobe', 'fridge', 'wallCabinet', 'baseCabinet', 'washCabinet'] as const;
const RESTS = ['none', 'bed', 'sofa', 'toilet', 'bath', 'chair1', 'chair2', 'chair3'] as const;
const CORE_ITEMS = ['plate', 'mug', 'pasta', 'apple', 'milk', 'cookies', 'jam', 'pie', 'cake', 'cookedPasta', 'soap', 'shampoo', 'towel', 'phone', 'toothbrush'] as const;

function safe(value: bigint, positive = false): boolean { return value >= (positive ? 1n : 0n) && value <= BigInt(Number.MAX_SAFE_INTEGER); }
function identifier(value: string, limit: number): boolean { return value.length > 0 && value.length <= limit && /^[A-Za-z0-9_.-]+$/.test(value); }
function coreItem(value: string): CoreItem | undefined { return CORE_ITEMS.find((item) => item === value) ?? DISHES.find((item) => item === value); }
function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const member of Object.values(value)) freeze(member);
    Object.freeze(value);
  }
  return value;
}

function toWireProfile(value: GameplayProfile): wire.GameplayProfile | undefined {
  if (value === undefined || value === null || (value.gender !== 'girl' && value.gender !== 'boy') || !Number.isInteger(value.age) || value.age < 3 || value.age > 50 || !Number.isInteger(value.floor) || value.floor < 1 || value.floor > 5 || !HOME_STOPS.includes(value.homeStop) ||
    !(value.kimono === 'none' || KIMONO_COLORS.some(({ key }) => key === value.kimono)) || (value.belt !== undefined && !BELTS.includes(value.belt))) return undefined;
  return create(wire.GameplayProfileSchema, { gender: value.gender === 'girl' ? common.Gender.GIRL : common.Gender.BOY,
    age: value.age, kimono: value.kimono, floor: value.floor, homeStop: value.homeStop,
    ...(value.belt === undefined ? {} : { belt: value.belt === 'none' ? common.Belt.NONE : value.belt === 'white' ? common.Belt.WHITE : common.Belt.GREY_WHITE }) });
}

function toAppProfile(value: wire.GameplayProfile | undefined): GameplayProfile | undefined {
  if (value === undefined || (value.gender !== 1 && value.gender !== 2) || value.age < 3 || value.age > 50 || value.floor < 1 || value.floor > 5) return undefined;
  const homeStop = HOME_STOPS.find((station) => station === value.homeStop);
  const kimono = value.kimono === 'none' ? 'none' : KIMONO_COLORS.find(({ key }) => key === value.kimono)?.key;
  const belt = value.belt === undefined ? undefined : (['none', 'white', 'grey-white'] as const)[value.belt - 1];
  const floor = ([1, 2, 3, 4, 5] as const).find((floor) => floor === value.floor);
  if (homeStop === undefined || kimono === undefined || floor === undefined || (value.belt !== undefined && belt === undefined)) return undefined;
  return { gender: value.gender === 1 ? 'girl' : 'boy', age: value.age, kimono, floor, homeStop, ...(belt === undefined ? {} : { belt }) };
}

export function toWireIntent(intent: GameplayIntent, header: IntentHeader): wire.GameplayIntent | undefined {
  if (![header.generation, header.request, header.entry].every(Number.isSafeInteger) || header.generation < 1 || header.request < 1 || header.entry < 0) return undefined;
  const base = { generation: BigInt(header.generation), request: BigInt(header.request), entry: BigInt(header.entry) };
  switch (intent.kind) {
    case 'combat-select': {
      if ((intent.slot !== 'attack' && intent.slot !== 'defense') || !combatChoice(intent.slot, intent.move)) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'combatSelect', value: {
        slot: intent.slot === 'attack' ? 1 : 2, move: COMBAT_MOVES.indexOf(intent.move) + 1,
      } } });
    }
    case 'combat-use': {
      if ((intent.slot !== 'attack' && intent.slot !== 'defense') ||
        (intent.targetId !== undefined && (!Number.isSafeInteger(intent.targetId) || intent.targetId < 1))) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'combatUse', value: {
        slot: intent.slot === 'attack' ? 1 : 2, ...(intent.targetId === undefined ? {} : { targetId: BigInt(intent.targetId) }),
      } } });
    }
    case 'move': if (intent.direction !== -1 && intent.direction !== 0 && intent.direction !== 1) return undefined;
      if (intent.running && intent.direction === 0) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'move', value: { direction: intent.direction, ...(intent.running ? { running: true } : {}) } } });
    case 'jump': return create(wire.GameplayIntentSchema, { ...base, body: { case: 'jump', value: {} } });
    case 'stand': return create(wire.GameplayIntentSchema, { ...base, body: { case: 'stand', value: {} } });
    case 'pause': return create(wire.GameplayIntentSchema, { ...base, body: { case: 'pause', value: {} } });
    case 'resume': return create(wire.GameplayIntentSchema, { ...base, body: { case: 'resume', value: {} } });
    case 'use-target': if (!identifier(intent.targetId, 24)) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'useTarget', value: { targetId: intent.targetId } } });
    case 'sit': {
      const seat = SEATS.indexOf(intent.seat) + 1;
      if (seat < 1 || seat > 4) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'sit', value: { seat } } });
    }
    case 'select-slot': if (!Number.isInteger(intent.slot) || intent.slot < 0 || intent.slot > 3) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'selectSlot', value: { slot: intent.slot } } });
    case 'use-selected': {
      const action = (['eat', 'cook', 'washHands'] as const).indexOf(intent.action) + 1;
      if (action < 1) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'useSelected', value: { action } } });
    }
    case 'edit-profile': {
      const profile = toWireProfile(intent.profile);
      return profile === undefined ? undefined : create(wire.GameplayIntentSchema, { ...base, body: { case: 'editProfile', value: { profile } } });
    }
    case 'return-source': if (!identifier(intent.sourceId, 40)) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'returnSource', value: { sourceId: intent.sourceId } } });
    case 'five': if (!Number.isSafeInteger(intent.to) || intent.to < 1) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'giveFive', value: { to: BigInt(intent.to) } } });
    case 'shop-buy': {
      const sku = (['waterBottle', 'apple', 'cookies', 'soap'] as const).indexOf(intent.sku) + 1;
      return sku < 1 ? undefined : create(wire.GameplayIntentSchema, { ...base, body: { case: 'shopBuy', value: { sku } } });
    }
    case 'shop-return': if (!['varketiliShop.water', 'varketiliShop.apple', 'varketiliShop.cookies', 'varketiliShop.soap'].includes(intent.sourceId)) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'shopReturn', value: { sourceId: intent.sourceId } } });
    case 'restaurant': {
      const action = ['open', 'close', 'toggle', 'order', 'eatNext', 'takeaway'].indexOf(intent.action) + 1;
      if (action < 1) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'restaurant', value: { action, ...(intent.action === 'toggle' ? { dish: DISHES.indexOf(intent.dish) + 1 } : {}) } } });
    }
    case 'club': {
      const action = ['pushUp', 'begin', 'replay', 'close', 'choose'].indexOf(intent.action) + 1;
      if (action < 1) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'club', value: { action, ...(intent.action === 'choose' ? { move: BJJ_CHOICES.indexOf(intent.move) + 1 } : {}) } } });
    }
    case 'school-use-target':
      if (!Number.isSafeInteger(intent.expectedRevision) || intent.expectedRevision < 0 || !identifier(intent.targetId, 24)) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'schoolUseTarget', value: { expectedRevision: BigInt(intent.expectedRevision), targetId: intent.targetId } } });
    case 'school-answer':
      if (!Number.isSafeInteger(intent.expectedRevision) || intent.expectedRevision < 0 || !Number.isInteger(intent.answerIndex) || intent.answerIndex < 0 || intent.answerIndex > 2) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'schoolAnswer', value: { expectedRevision: BigInt(intent.expectedRevision), answerIndex: intent.answerIndex } } });
    case 'school-continue':
      if (!Number.isSafeInteger(intent.expectedRevision) || intent.expectedRevision < 0) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'schoolContinue', value: { expectedRevision: BigInt(intent.expectedRevision) } } });
    case 'school-choose': {
      const move = BJJ_CHOICES.indexOf(intent.move) + 1;
      if (!Number.isSafeInteger(intent.expectedRevision) || intent.expectedRevision < 0 || move < 1) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'schoolChoose', value: { expectedRevision: BigInt(intent.expectedRevision), move } } });
    }
    case 'school-replay':
      if (!Number.isSafeInteger(intent.expectedRevision) || intent.expectedRevision < 0) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'schoolReplay', value: { expectedRevision: BigInt(intent.expectedRevision) } } });
    case 'school-close':
      if (!Number.isSafeInteger(intent.expectedRevision) || intent.expectedRevision < 0) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'schoolClose', value: { expectedRevision: BigInt(intent.expectedRevision) } } });
    case 'school-serve': {
      const snack = intent.snack === 'apple' ? 1 : intent.snack === 'milk' ? 2 : 0;
      if (!Number.isSafeInteger(intent.expectedRevision) || intent.expectedRevision < 0 || snack < 1) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'schoolServe', value: { expectedRevision: BigInt(intent.expectedRevision), snack } } });
    }
    case 'school-review':
      if (!Number.isSafeInteger(intent.expectedRevision) || intent.expectedRevision < 0) return undefined;
      return create(wire.GameplayIntentSchema, { ...base, body: { case: 'schoolReview', value: { expectedRevision: BigInt(intent.expectedRevision) } } });
    case 'hydration-drink': return create(wire.GameplayIntentSchema, { ...base, body: { case: 'hydrationDrink', value: {} } });
    case 'hydration-refill': return create(wire.GameplayIntentSchema, { ...base, body: { case: 'hydrationRefill', value: {} } });
    case 'hydration-suspend': return create(wire.GameplayIntentSchema, { ...base, body: { case: 'hydrationSuspend', value: {} } });
    case 'hydration-continue': return create(wire.GameplayIntentSchema, { ...base, body: { case: 'hydrationContinue', value: {} } });
  }
}

export function toWireCreate(seed: BootstrapSeed, startNonce: Uint8Array): wire.OpenGame | undefined {
  if (seed === undefined || seed === null || startNonce.length !== 32 || !Number.isFinite(seed.soloTimeMs) || seed.soloTimeMs < 480_000 || seed.soloTimeMs > Number.MAX_SAFE_INTEGER || seed.inventory?.slots.length !== 4) return undefined;
  const profile = toWireProfile(seed.profile);
  if (profile === undefined) return undefined;
  const slots: wire.InventorySlot[] = [];
  const sources = new Set<string>();
  for (const [index, entry] of seed.inventory.slots.entries()) {
    if (entry === undefined) continue;
    if (entry.item === 'waterBottle') {
      if (entry.sourceId === undefined || !identifier(entry.sourceId, 40) || sources.has(entry.sourceId) || !matchesItemSource('waterBottle', entry.sourceId) ||
        !Number.isInteger(entry.remainingSips) || entry.remainingSips < 0 || entry.remainingSips > 12) return undefined;
      sources.add(entry.sourceId);
      slots.push(create(wire.InventorySlotSchema, { index, item: 'waterBottle', sourceId: entry.sourceId,
        details: { case: 'waterBottle', value: create(WholeBottleSchema, { remainingSips: entry.remainingSips }) } }));
      continue;
    }
    const item = coreItem(entry.item);
    if (item === undefined || (entry.sourceId !== undefined && (!identifier(entry.sourceId, 40) || sources.has(entry.sourceId) || !CORE_ITEMS.some((kind) => kind === item && matchesItemSource(kind, entry.sourceId ?? ''))))) return undefined;
    if (entry.sourceId !== undefined) sources.add(entry.sourceId);
    slots.push(create(wire.InventorySlotSchema, { index, item, ...(entry.sourceId === undefined ? {} : { sourceId: entry.sourceId }) }));
  }
  const selected = seed.inventory.selected;
  const using = seed.inventory.using;
  if (selected !== undefined && (!Number.isInteger(selected) || selected < 0 || selected > 3 || seed.inventory.slots[selected] === undefined)) return undefined;
  if (using !== undefined && (using.slot !== selected || !Number.isInteger(using.elapsedMs) || using.elapsedMs < 0 || using.elapsedMs >= 1500)) return undefined;
  const kitchenWater = seed.inventory.storedWaterSips;
  if (kitchenWater !== undefined && (!Number.isInteger(kitchenWater) || kitchenWater < 0 || kitchenWater > 11 || sources.has('kitchen.fridge.waterBottle'))) return undefined;
  return create(wire.OpenGameSchema, { request: { case: 'create', value: { soloTimeMs: seed.soloTimeMs, profile,
    inventory: { slots, ...(selected === undefined ? {} : { selected }), ...(using === undefined ? {} : { using }),
      ...(kitchenWater === undefined ? {} : { kitchenWater: create(KitchenWaterSeedSchema, { remainingSips: kitchenWater }) }) }, startNonce } } });
}

function toAppPlace(value: wire.PlaceState | undefined): PlaceState | undefined {
  if (value === undefined || !identifier(value.room, 32) || !identifier(value.instance, 64) || ![value.width, value.floorY, value.minX, value.maxX].every(Number.isFinite) || value.width < 1 || value.width > 10000 || value.floorY < 0 || value.floorY > 600 || value.minX < 0 || value.maxX > value.width || value.minX >= value.maxX || value.targets.length > 24 || value.seats.length > 4 || value.npcs.length > 5) return undefined;
  const targets: PlaceState['targets'][number][] = [];
  const seen = new Set<string>();
  for (const target of value.targets) {
    if (!identifier(target.id, 24) || seen.has(target.id) || target.bounds === undefined || ![target.bounds.x, target.bounds.y, target.bounds.width, target.bounds.height, target.centerX, target.centerY, target.reach].every(Number.isFinite) || target.bounds.width <= 0 || target.bounds.height <= 0 || target.reach <= 0 || (target.reachKind !== 1 && target.reachKind !== 2)) return undefined;
    seen.add(target.id);
    targets.push({ id: target.id, bounds: { x: target.bounds.x, y: target.bounds.y, width: target.bounds.width, height: target.bounds.height }, centerX: target.centerX, centerY: target.centerY, reach: target.reach, reachKind: target.reachKind === 1 ? 'center' : 'drawnEdge', enabled: target.enabled });
  }
  const seats: PlaceState['seats'][number][] = [];
  for (const state of value.seats) {
    const seat = SEATS[state.seat - 1];
    if (seat === undefined || seats.some((current) => current.seat === seat) || state.occupant < 0 || state.occupant > 2 || (state.publicPlayerId !== undefined && !safe(state.publicPlayerId, true))) return undefined;
    const anchor = state.anchor;
    if (anchor !== undefined && (![anchor.worldX, anchor.floorY].every(Number.isFinite) || anchor.worldX < value.minX || anchor.worldX > value.maxX || anchor.floorY < 0 || anchor.floorY > 600)) return undefined;
    seats.push({ seat, occupant: state.occupant === 0 ? 'empty' : state.occupant === 1 ? 'player' : 'npc', ...(state.publicPlayerId === undefined ? {} : { publicPlayerId: Number(state.publicPlayerId) }), ...(state.npc === undefined ? {} : { npc: state.npc }), ...(anchor === undefined ? {} : { anchor: { worldX: anchor.worldX, floorY: anchor.floorY } }) });
  }
  const npcs: PlaceState['npcs'][number][] = [];
  for (const npc of value.npcs) {
    const seat = npc.seat === undefined ? undefined : SEATS[npc.seat - 1];
    const motion = toAppMotion(npc.motion);
    if (npc.id === 0 || npcs.some((other) => other.id === npc.id) || !identifier(npc.picture, 24) || !Number.isFinite(npc.worldX) || npc.worldX < value.minX || npc.worldX > value.maxX || (npc.seat !== undefined && seat === undefined) || (npc.motion !== undefined && motion === undefined)) return undefined;
    npcs.push({ id: npc.id, picture: npc.picture, worldX: npc.worldX, ...(seat === undefined ? {} : { seat }), ...(motion === undefined ? {} : { motion }) });
  }
  let journey: PlaceState['journey'];
  if (value.journey !== undefined) {
    const stop = HOME_STOPS.find((station) => station === value.journey?.currentStop);
    if (stop === undefined || !identifier(value.journey.train, 15) || !Number.isFinite(value.journey.nextEventGameMs) || value.journey.nextEventGameMs < 0) return undefined;
    journey = { train: value.journey.train, currentStop: stop, doorsOpen: value.journey.doorsOpen, nextEventGameMs: value.journey.nextEventGameMs };
  }
  const lift = value.lift;
  if (lift !== undefined && (!safe(lift.trip) || [lift.fromFloor, lift.toFloor, lift.currentFloor].some((floor) => floor < 0 || floor > 5) || lift.remainingMs > 5500)) return undefined;
  return { room: value.room, instance: value.instance, width: value.width, floorY: value.floorY, minX: value.minX, maxX: value.maxX, targets, seats, npcs, ...(journey === undefined ? {} : { journey }), ...(lift === undefined ? {} : { lift: { trip: Number(lift.trip), fromFloor: lift.fromFloor, toFloor: lift.toFloor, currentFloor: lift.currentFloor, remainingMs: lift.remainingMs, doorsOpen: lift.doorsOpen } }) };
}

function toAppMotion(value: wire.PublicMotion | undefined): PublicMotion | undefined {
  if (value === undefined) return undefined;
  const kind = (['walk', 'run', 'forwardRoll', 'backRoll', 'frame', 'hipEscape', 'technicalStandUp', 'bridge', 'hipSwitch'] as const)[value.kind - 1];
  if (kind === undefined || value.durationMs < 1 || value.durationMs > 604800000 || value.elapsedMs > value.durationMs || !Number.isFinite(value.floorY) || value.floorY < 0 || value.floorY > 600 || !Number.isFinite(value.sizeShare) || value.sizeShare <= 0 || value.sizeShare > 1) return undefined;
  return { kind, elapsedMs: value.elapsedMs, durationMs: value.durationMs, floorY: value.floorY, sizeShare: value.sizeShare };
}

function toAppCombat(value: combatWire.PublicCombat | combatWire.CombatExchange): PublicCombat | undefined {
  const move = value.move === undefined ? undefined : COMBAT_MOVES[value.move - 1];
  const role = (['attacker', 'defender'] as const)[value.role - 1];
  const phase = (['windup', 'action', 'recovery'] as const)[value.phase - 1];
  const result = (['won', 'lost', 'defended', 'escaped', 'draw', 'cancelled', 'practice'] as const)[value.result - 1];
  if (!safe(value.id, true) || role === undefined || phase === undefined || value.durationMs !== 1950 ||
    !Number.isInteger(value.elapsedMs) || value.elapsedMs < 0 || value.elapsedMs >= 1950 ||
    (value.move !== undefined && move === undefined) || (role === 'attacker' && move === undefined) ||
    (value.result !== 0 && result === undefined)) return undefined;
  if ((phase === 'windup' && (value.elapsedMs >= 900 || result !== undefined)) ||
    (phase === 'action' && (value.elapsedMs < 900 || value.elapsedMs >= 1350 || result === undefined)) ||
    (phase === 'recovery' && (value.elapsedMs < 1350 || result === undefined))) return undefined;
  return { id: Number(value.id), role, phase, elapsedMs: value.elapsedMs, durationMs: value.durationMs,
    ...(move === undefined ? {} : { move }), ...(result === undefined ? {} : { result }) };
}

function toAppCombatState(value: combatWire.CombatState): CombatState | undefined {
  const attack = COMBAT_MOVES[value.attack - 1];
  const defense = COMBAT_MOVES[value.defense - 1];
  if (attack === undefined || defense === undefined || !COMBAT_ATTACKS.includes(attack) || !COMBAT_DEFENSES.includes(defense)) return undefined;
  let hold: CombatHold | undefined;
  if (value.hold !== undefined) {
    hold = toAppCombatHold(value.hold);
    if (hold === undefined) return undefined;
  }
  let active: CombatExchange | undefined;
  if (value.active !== undefined) {
    const raw = value.active;
    const publicPart = toAppCombat(raw);
    const incomingMove = raw.incomingMove === undefined ? undefined : COMBAT_MOVES[raw.incomingMove - 1];
    if (publicPart === undefined || (raw.opponentId !== undefined && !safe(raw.opponentId, true)) ||
      (raw.incomingMove !== undefined && incomingMove === undefined)) return undefined;
    active = { ...publicPart, ...(raw.opponentId === undefined ? {} : { opponentId: Number(raw.opponentId) }),
      ...(incomingMove === undefined ? {} : { incomingMove }) };
  }
  return { attack, defense, ...(active === undefined ? {} : { active }), ...(hold === undefined ? {} : { hold }) };
}

const POSITIONS = ['down', 'guard', 'side-control', 'mount'] as const satisfies readonly CombatPosition[];

function toAppPublicHold(value: Pick<combatWire.PublicCombatHold, 'id' | 'position' | 'top'>): PublicCombatHold | undefined {
  const position = POSITIONS[value.position - 1];
  if (!safe(value.id, true) || position === undefined) return undefined;
  return { id: Number(value.id), position, top: value.top };
}

function toAppCombatHold(value: combatWire.CombatHold): CombatHold | undefined {
  const place = toAppPublicHold(value);
  if (place === undefined || !safe(value.partnerId, true) || !Number.isInteger(value.idleMs) || value.idleMs < 0 || value.idleMs >= 5000) return undefined;
  const chosen = (slot: 'attack' | 'defense', raw: number | undefined): CombatMove | undefined | false => {
    if (raw === undefined) return undefined;
    const move = COMBAT_MOVES[raw - 1];
    return move !== undefined && combatList(place, slot).includes(move) ? move : false;
  };
  const attack = chosen('attack', value.attack);
  const defense = chosen('defense', value.defense);
  if (attack === false || defense === false) return undefined;
  return { ...place, partnerId: Number(value.partnerId), idleMs: value.idleMs,
    ...(attack === undefined ? {} : { attack }), ...(defense === undefined ? {} : { defense }) };
}

function toAppCore(value: wire.CoreState | undefined): CoreState | undefined {
  if (value?.rest === undefined || value.restaurant === undefined || value.club?.practice === undefined) return undefined;
  const combat = value.combat === undefined ? undefined : toAppCombatState(value.combat);
  if (value.combat !== undefined && combat === undefined) return undefined;
  const rest = RESTS[value.rest.kind - 1];
  if (rest === undefined || !Number.isFinite(value.rest.preRestX) || value.holders.length > 6) return undefined;
  const holders: HolderID[] = [];
  for (const field of value.holders) { const holder = HOLDERS[field - 1]; if (holder === undefined || holders.includes(holder)) return undefined; holders.push(holder); }
  const practiceValue = value.club.practice;
  let practice: BjjPractice;
  switch (practiceValue.phase) {
    case 1: practice = { phase: 'idle' }; break;
    case 2: if (practiceValue.elapsedMs >= 5400) return undefined; practice = { phase: 'demonstrating', elapsedMs: practiceValue.elapsedMs }; break;
    case 3: if (practiceValue.correctCount > 2 || (practiceValue.feedback !== 1 && practiceValue.feedback !== 2)) return undefined;
      practice = { phase: 'choosing', correctCount: practiceValue.correctCount === 0 ? 0 : practiceValue.correctCount === 1 ? 1 : 2, feedback: practiceValue.feedback === 1 ? 'ready' : 'retry' }; break;
    case 4: {
      const move = practiceValue.move === undefined ? undefined : BJJ_CHOICES[practiceValue.move - 1];
      if (move === undefined || practiceValue.correctCount > 3 || practiceValue.elapsedMs >= 1500) return undefined;
      practice = { phase: 'moving', move, correctCount: practiceValue.correctCount === 0 ? 0 : practiceValue.correctCount === 1 ? 1 : practiceValue.correctCount === 2 ? 2 : 3, elapsedMs: practiceValue.elapsedMs }; break;
    }
    case 5: practice = { phase: 'complete' }; break;
    default: return undefined;
  }
  const phase = (['idle', 'penalty', 'greeting', 'warmup', 'gathering', 'ready', 'practice'] as const)[value.club.phase - 1];
  if (phase === undefined || value.club.pushUps > 100 || value.club.repeatMs > 600 || !Number.isFinite(value.club.fromX)) return undefined;
  let restaurant: CoreState['restaurant'];
  const dishes = value.restaurant.dishes.map((dish) => DISHES[dish - 1]);
  if (dishes.some((dish) => dish === undefined) || dishes.length > 6) return undefined;
  const actualDishes = dishes.filter((dish) => dish !== undefined);
  switch (value.restaurant.step) {
    case 1: if (actualDishes.length !== 0) return undefined; restaurant = { step: 'none' }; break;
    case 2: restaurant = { step: 'choosing', dishes: actualDishes }; break;
    case 3: if (value.restaurant.leftMs > 10000 || actualDishes.length === 0) return undefined; restaurant = { step: 'cooking', dishes: actualDishes, leftMs: value.restaurant.leftMs }; break;
    case 4: {
      const eating = value.restaurant.eating;
      const dish = eating === undefined ? undefined : DISHES[eating.dish - 1];
      if (eating !== undefined && (dish === undefined || dish !== actualDishes[0] || eating.elapsedMs >= 1500)) return undefined;
      restaurant = { step: 'served', tray: actualDishes, ...(eating === undefined || dish === undefined ? {} : { eating: { dish, elapsedMs: eating.elapsedMs } }) }; break;
    }
    default: return undefined;
  }
  const cooking = value.cooking;
  if (cooking !== undefined && ((cooking.dish !== 1 && cooking.dish !== 2) || !Number.isFinite(cooking.readyAtGameMs))) return undefined;
  const wash = value.wash;
  if (wash !== undefined && ((wash.part !== 1 && wash.part !== 2) || wash.elapsedMs >= 2000)) return undefined;
  const transition = value.transition;
  if (transition !== undefined && (transition.arrival === undefined || ![transition.arrival.worldX, transition.arrival.floorY].every(Number.isFinite) || !identifier(transition.target, 24) || !identifier(transition.destination, 64) || transition.kind < 1 || transition.kind > 3)) return undefined;
  const sleep = value.rest.sleep;
  if (sleep !== undefined && (!Number.isFinite(sleep.targetGameMs) || sleep.targetGameMs < 480000 || sleep.durationMs < 1 || sleep.durationMs > 5334 || sleep.elapsedMs > sleep.durationMs)) return undefined;
  let navigation: CoreState['navigation'];
  if (value.navigation !== undefined) {
    const origin = (['none', 'avlabariHomeStreet', 'avlabariVisitorStreet', 'varketiliHomeStreet', 'varketiliVisitorStreet'] as const)[value.navigation.origin];
    if (origin === undefined) return undefined;
    const train = value.navigation.retainedTrain;
    const stop = train === undefined ? undefined : HOME_STOPS.find((station) => station === train.stop);
    if (train !== undefined && (stop === undefined || !identifier(train.train, 15) || !safe(train.originGameMs) || !Number.isFinite(train.remainingOpenGameMs) || train.remainingOpenGameMs < 0 || train.remainingOpenGameMs > 2000)) return undefined;
    navigation = { origin, ...(train === undefined || stop === undefined ? {} : { retainedTrain: { train: train.train, originGameMs: Number(train.originGameMs), stop, remainingOpenGameMs: train.remainingOpenGameMs, publishable: train.publishable } }) };
  }
  return { rest: { kind: rest, preRestX: value.rest.preRestX, toiletOpen: value.rest.toiletOpen, ...(sleep === undefined ? {} : { sleep: { targetGameMs: sleep.targetGameMs, elapsedMs: sleep.elapsedMs, durationMs: sleep.durationMs, nap: sleep.nap } }) }, holders, restaurant,
    club: { phase, pushUps: value.club.pushUps, repeatMs: value.club.repeatMs, warmUpMs: value.club.warmUpMs, fromX: value.club.fromX, gatherMs: value.club.gatherMs, greetingMs: value.club.greetingMs, practice },
    ...(cooking === undefined ? {} : { cooking: { dish: cooking.dish === 1 ? 'pie' : 'cookedPasta', readyAtGameMs: cooking.readyAtGameMs } }),
    ...(wash === undefined ? {} : { wash: { part: wash.part === 1 ? 'sink' : 'washbasin', elapsedMs: wash.elapsedMs } }),
    ...(transition === undefined || transition.arrival === undefined ? {} : { transition: { kind: transition.kind === 1 ? 'door' : transition.kind === 2 ? 'knock' : 'lift', target: transition.target, destination: transition.destination, elapsedMs: transition.elapsedMs, fromFloor: transition.fromFloor, toFloor: transition.toFloor, late: transition.late, arrival: { worldX: transition.arrival.worldX, floorY: transition.arrival.floorY } } }),
    ...(navigation === undefined ? {} : { navigation }),
    ...(combat === undefined ? {} : { combat }),
  };
}

function toAppDomain(entry: wire.DomainState): DomainState | undefined {
  switch (entry.value.case) {
    case 'hydration': {
      const h = entry.value.value;
      const phase = h.phase === 1 ? 'training' : h.phase === 2 ? 'recovering' : undefined;
      if (phase === undefined || h.sips > 3 || !safe(h.illnessSequence)) return undefined;
      if (h.elapsedGameMs !== undefined && (!Number.isFinite(h.elapsedGameMs) || h.elapsedGameMs < 0)) return undefined;
      if (h.remainingGameMs !== undefined && (!Number.isFinite(h.remainingGameMs) || h.remainingGameMs < 0)) return undefined;
      if (h.kitchenReturnedSips !== undefined && h.kitchenReturnedSips > 11) return undefined;
      return {
        domain: 'hydration',
        value: {
          phase,
          ...(h.elapsedGameMs === undefined ? {} : { elapsedGameMs: h.elapsedGameMs }),
          sips: h.sips,
          ...(h.remainingGameMs === undefined ? {} : { remainingGameMs: h.remainingGameMs }),
          ...(h.kitchenReturnedSips === undefined ? {} : { kitchenReturnedSips: h.kitchenReturnedSips }),
          viewSuspended: h.viewSuspended,
          illnessSequence: Number(h.illnessSequence),
        },
      };
    }
    case 'school': {
      const s = entry.value.value;
      const arrival = (['unrecorded', 'onTime', 'late'] as const)[s.arrival - 1];
      const area = (['outside', 'hall', 'classroomA', 'classroomB', 'cafe'] as const)[s.area - 1];
      const returnRoute = (['none', 'homeStreet', 'visitorStreet'] as const)[s.returnRoute - 1];
      const entryArea = (['none', 'hall', 'classroomA', 'classroomB', 'cafe'] as const)[s.entryArea - 1];
      const phase = (['idle', 'question', 'feedback', 'demonstrating', 'choosing', 'moving', 'complete'] as const)[s.phase - 1];
      const move = s.move === undefined ? undefined : BJJ_CHOICES[s.move - 1];
      if (!safe(s.revision, true) || arrival === undefined || area === undefined || returnRoute === undefined || entryArea === undefined || phase === undefined) return undefined;
      if ((s.programmeDay !== undefined && !safe(s.programmeDay)) || (s.completed !== undefined && s.completed > 5) ||
        (s.lessonIndex !== undefined && s.lessonIndex > 4) || (s.answerIndex !== undefined && s.answerIndex > 2) ||
        (s.correctCount !== undefined && s.correctCount > 3) || (s.move !== undefined && move === undefined) ||
        (s.elapsedMs !== undefined && (!Number.isFinite(s.elapsedMs) || s.elapsedMs < 0))) return undefined;
      return {
        domain: 'school',
        value: {
          revision: Number(s.revision),
          ...(s.programmeDay === undefined ? {} : { programmeDay: Number(s.programmeDay) }),
          arrival,
          ...(s.completed === undefined ? {} : { completed: s.completed }),
          area,
          returnRoute,
          entryArea,
          phase,
          ...(s.lessonIndex === undefined ? {} : { lessonIndex: s.lessonIndex }),
          ...(s.answerIndex === undefined ? {} : { answerIndex: s.answerIndex }),
          ...(s.correctCount === undefined ? {} : { correctCount: s.correctCount }),
          ...(move === undefined ? {} : { move }),
          ...(s.elapsedMs === undefined ? {} : { elapsedMs: s.elapsedMs }),
          revisionMode: s.revisionMode,
          serving: s.serving,
        },
      };
    }
    default:
      return undefined;
  }
}

function toAppOutfit(value: wire.Outfit): import('../clothing').Outfit | undefined {
  switch (value) {
    case wire.Outfit.UNSPECIFIED: return undefined;
    case wire.Outfit.HOME: return 'home';
    case wire.Outfit.KIMONO: return 'kimono';
    case wire.Outfit.SCHOOL_UNIFORM: return 'schoolUniform';
  }
}

export function toAppOwner(value: wire.OwnerSnapshot): OwnerSnapshot | undefined {
  if (!safe(value.generation, true) || !safe(value.sequence, true) || !safe(value.appliedRequest) || !safe(value.entry) || !Number.isFinite(value.gameTimeMs) || value.gameTimeMs < 480000 || value.gameTimeMs > Number.MAX_SAFE_INTEGER || value.inventory === undefined || value.domains.length > 3 || value.sources.length > 8 || value.activities.length > 4) return undefined;
  const domains: DomainState[] = [];
  const seenDomains = new Set<string>();
  for (const raw of value.domains) {
    const parsed = toAppDomain(raw);
    if (parsed === undefined || seenDomains.has(parsed.domain)) return undefined;
    seenDomains.add(parsed.domain);
    domains.push(parsed);
  }
  const profile = toAppProfile(value.profile);
  const place = toAppPlace(value.place);
  const core = toAppCore(value.core);
  const actor = value.actor;
  const outfit = actor?.outfit === undefined || actor.outfit === wire.Outfit.UNSPECIFIED ? undefined : toAppOutfit(actor.outfit);
  if (actor?.outfit !== undefined && actor.outfit !== wire.Outfit.UNSPECIFIED &&
    (outfit === undefined || actor.kimonoOn !== (outfit === 'kimono'))) return undefined;
  if (profile === undefined || place === undefined || core === undefined || actor === undefined || ![actor.worldX, actor.floorY].every(Number.isFinite) || actor.worldX < place.minX || actor.worldX > place.maxX || actor.floorY !== place.floorY || actor.pose < 1 || actor.pose > 4 || actor.direction < -1 || actor.direction > 1 || (actor.running && actor.direction === 0) || actor.pushUpMs > 600 || (actor.pose !== 3 && actor.pushUpMs !== 0) || (actor.pose !== 4 && actor.seat !== undefined)) return undefined;
  const seat = actor.seat === undefined ? undefined : SEATS[actor.seat - 1];
  if ((actor.seat !== undefined && seat === undefined) || (actor.pose === 4 && actor.seat === undefined && core.rest.kind === 'none' && place.room !== 'club')) return undefined;
  if (seat !== undefined && !place.seats.some((current) => current.seat === seat && current.occupant === 'player' && current.anchor !== undefined)) return undefined;
  const slots: [OwnerEntry | undefined, OwnerEntry | undefined, OwnerEntry | undefined, OwnerEntry | undefined] = [undefined, undefined, undefined, undefined];
  const sources = new Set<string>();
  for (const slot of value.inventory.slots) {
    if (slot.index > 3 || slots[slot.index] !== undefined) return undefined;
    if (slot.item === 'waterBottle') {
      if (slot.details.case !== 'waterBottle' || slot.sourceId === undefined || !identifier(slot.sourceId, 40) || sources.has(slot.sourceId) || !matchesItemSource('waterBottle', slot.sourceId) || slot.details.value.remainingSips > 12) return undefined;
      sources.add(slot.sourceId);
      slots[slot.index] = { item: 'waterBottle', sourceId: slot.sourceId, details: { remainingSips: slot.details.value.remainingSips } };
      continue;
    }
    const item = coreItem(slot.item);
    if (item === undefined || slot.details.case !== undefined ||
      (slot.sourceId !== undefined && (!identifier(slot.sourceId, 40) || sources.has(slot.sourceId) || !CORE_ITEMS.some((kind) => kind === item && matchesItemSource(kind, slot.sourceId ?? ''))))) return undefined;
    if (slot.sourceId !== undefined) sources.add(slot.sourceId);
    slots[slot.index] = { item, ...(slot.sourceId === undefined ? {} : { sourceId: slot.sourceId }) };
  }
  const selected = ([0, 1, 2, 3] as const).find((slot) => slot === value.inventory?.selected);
  if (value.inventory.selected !== undefined && (selected === undefined || slots[selected] === undefined)) return undefined;
  let using: OwnerInventory['using'];
  if (value.inventory.using !== undefined) {
    const use = value.inventory.using;
    if (selected === undefined || use.slot !== selected || use.elapsedMs >= 1500) return undefined;
    using = { slot: selected, elapsedMs: use.elapsedMs };
  }
  if (value.sources.some((source, index) => !identifier(source.sourceId, 40) || value.sources.findIndex((other) => other.sourceId === source.sourceId) !== index || (source.readyAtGameMs !== undefined && !Number.isFinite(source.readyAtGameMs)))) return undefined;
  if (value.activities.some((activity) => !identifier(activity.id, 16) || activity.elapsedMs > 604800000 || activity.phase > 65535 || activity.progress > 65535)) return undefined;
  return freeze({ generation: Number(value.generation), sequence: Number(value.sequence), appliedRequest: Number(value.appliedRequest), entry: Number(value.entry), gameTimeMs: value.gameTimeMs,
    profile, place, core, paused: value.paused, domains, sources: value.sources.map((source) => ({ sourceId: source.sourceId, owned: source.owned, open: source.open, ...(source.readyAtGameMs === undefined ? {} : { readyAtGameMs: source.readyAtGameMs }) })),
    activities: value.activities.map((activity) => ({ id: activity.id, elapsedMs: activity.elapsedMs, phase: activity.phase, progress: activity.progress })),
    actor: { worldX: actor.worldX, floorY: actor.floorY, pose: actor.pose === 1 ? 'stand' : actor.pose === 2 ? 'jump' : actor.pose === 3 ? 'pushUp' : 'sit', direction: actor.direction === -1 ? -1 : actor.direction === 1 ? 1 : 0, jumpMs: actor.jumpMs, pushUpMs: actor.pushUpMs, kimonoOn: actor.kimonoOn, ...(outfit === undefined ? {} : { outfit }), ...(actor.running ? { running: true } : {}), ...(seat === undefined ? {} : { seat }), ...toAppFacing(actor.facing) },
    inventory: { slots, ...(selected === undefined ? {} : { selected }), ...(using === undefined ? {} : { using }) } });
}

export function toAppResult(value: wire.IntentResult): IntentResult | undefined {
  const status = (['applied', 'refused', 'resync', 'unsupported'] as const)[value.status - 1];
  const refusal = value.refusal === undefined ? undefined : (['notReady', 'wrongPlace', 'outOfReach', 'busy', 'full', 'notOwned', 'occupied', 'blocked', 'expired', 'stale'] as const)[value.refusal - 1];
  if (!safe(value.generation, true) || !safe(value.request, true) || !safe(value.ownerSequence, true) || status === undefined || (value.refusal !== undefined && refusal === undefined) || (status === 'applied' && refusal !== undefined)) return undefined;
  return freeze({ generation: Number(value.generation), request: Number(value.request), ownerSequence: Number(value.ownerSequence), status, ...(refusal === undefined ? {} : { refusal }) });
}
export function toAppOpen(value: wire.OpenResult): OpenResult | undefined {
  const status = (['created', 'resumed', 'expired', 'full', 'invalidSeed', 'notReady'] as const)[value.status - 1];
  if (status === undefined || !safe(value.generation) || !safe(value.ownerSequence) || ((status === 'created' || status === 'resumed') ? value.generation === 0n || value.ownerSequence === 0n : value.generation !== 0n || value.ownerSequence !== 0n)) return undefined;
  return freeze({ status, generation: Number(value.generation), ownerSequence: Number(value.ownerSequence) });
}

// an unspecified side stays absent: absent means right
function toAppFacing(facing: wire.Facing): { facing?: Facing } {
  return facing === wire.Facing.LEFT ? { facing: 'left' } : facing === wire.Facing.RIGHT ? { facing: 'right' } : {};
}

export function toAppPlayers(value: wire.Players): PublicSnapshot | undefined {
  if (!safe(value.generation, true) || !safe(value.sequence, true) || !safe(value.entry) || value.players.length > 7) return undefined;
  const world = value.world === undefined ? undefined : toAppPlace(value.world);
  if (value.world !== undefined && (world === undefined || ['bedroom', 'toilet', 'hall', 'kitchen'].includes(world.room))) return undefined;
  const players: OtherPlayer[] = [];
  for (const peer of value.players) {
    const character = peer.character;
    const outfit = character?.outfit === undefined || character.outfit === wire.Outfit.UNSPECIFIED ? undefined : toAppOutfit(character.outfit);
    if (character?.outfit !== undefined && character.outfit !== wire.Outfit.UNSPECIFIED &&
      (outfit === undefined || (outfit !== 'kimono' && character.belt !== undefined))) return undefined;
    if (!safe(peer.id, true) || players.some((player) => player.id === Number(peer.id)) || character === undefined || character.x === undefined || !Number.isFinite(character.x) || character.x < 0 || character.x > 1 || character.pose < 1 || character.pose > 4 || character.pushUpMs > 600 || (character.pose !== 3 && character.pushUpMs !== 0) || (character.pose !== 4 && character.seat !== undefined)) return undefined;
    const profile = toAppProfile(create(wire.GameplayProfileSchema, { gender: character.gender, age: character.age, kimono: character.kimono, ...(character.belt === undefined || character.belt < 1 || character.belt > 3 ? {} : { belt: character.belt }), homeStop: 'varketili', floor: 1 }));
    const seat = character.seat === undefined ? undefined : SEATS[character.seat - 1];
    const motion = toAppMotion(character.motion);
    const combat = character.combat === undefined ? undefined : toAppCombat(character.combat);
    if (character.combat !== undefined && (combat === undefined || !character.busy)) return undefined;
    const combatHold = character.combatHold === undefined ? undefined : toAppPublicHold(character.combatHold);
    if (character.combatHold !== undefined && (combatHold === undefined || !character.busy)) return undefined;
    if (profile === undefined || (character.pose === 4 && seat === undefined && value.world?.room !== 'club' && value.world?.room !== 'school98Cafe') || (character.seat !== undefined && seat === undefined) || (character.motion !== undefined && motion === undefined)) return undefined;
    if (seat !== undefined && !world?.seats.some((current) => current.seat === seat && current.occupant === 'player' && current.publicPlayerId === Number(peer.id) && current.anchor !== undefined)) return undefined;
    players.push({ id: Number(peer.id), x: character.x, pose: character.pose === 1 ? 'stand' : character.pose === 2 ? 'jump' : character.pose === 3 ? 'pushUp' : 'sit', gender: profile.gender, age: profile.age, kimono: profile.kimono, ...(outfit === undefined ? {} : { outfit }), ...(profile.belt === undefined ? {} : { belt: profile.belt }), ...(character.pushUpMs === 0 ? {} : { pushUpMs: character.pushUpMs }), ...(character.busy ? { busy: true } : {}), ...(seat === undefined ? {} : { seat }), ...(motion === undefined ? {} : { motion }), ...(combat === undefined ? {} : { combat }), ...(combatHold === undefined ? {} : { combatHold }), ...toAppFacing(character.facing) });
  }
  return freeze({ generation: Number(value.generation), sequence: Number(value.sequence), entry: Number(value.entry), players, ...(world === undefined ? {} : { world }) });
}

export function toInventoryView(value: OwnerSnapshot): Inventory | undefined {
  const slots: Inventory['slots'] = [toSavedEntry(value.inventory.slots[0]), toSavedEntry(value.inventory.slots[1]), toSavedEntry(value.inventory.slots[2]), toSavedEntry(value.inventory.slots[3])];
  const hydration = value.domains.find((entry) => entry.domain === 'hydration');
  const storedWaterSips = hydration?.domain === 'hydration' ? hydration.value.kitchenReturnedSips : undefined;
  return {
    slots,
    ...(value.inventory.selected === undefined ? {} : { selected: value.inventory.selected }),
    ...(value.inventory.using === undefined ? {} : { using: { ...value.inventory.using } }),
    ...(storedWaterSips === undefined ? {} : { storedWaterSips }),
  };
}

function toSavedEntry(entry: OwnerEntry | undefined): InventoryEntry | undefined {
  if (entry === undefined) return undefined;
  if (entry.item === 'waterBottle') {
    if (entry.sourceId !== 'kitchen.fridge.waterBottle' && entry.sourceId !== 'varketiliShop.water') return undefined;
    return { item: 'waterBottle', sourceId: entry.sourceId, remainingSips: entry.details.remainingSips };
  }
  return { item: entry.item, ...(entry.sourceId === undefined ? {} : { sourceId: entry.sourceId }) };
}
