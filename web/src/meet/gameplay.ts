import type { Belt, Floor, Gender, Kimono } from '../character';
import type { Outfit } from '../clothing';
import type { Station } from '../metro';
import type { Inventory, InventorySlot } from '../inventory';
import type { Dish } from '../mcdonalds-order';
import type { BjjMove, BjjPractice } from '../bjj-training';
import type { Facing, MeetingPose, OtherPlayer } from './wire';
import type { GameSession } from './meeting';

export type AuthorityState =
  | { readonly kind: 'standalone' }
  | { readonly kind: 'opening' }
  | { readonly kind: 'ready'; readonly generation: number }
  | { readonly kind: 'recovering' }
  | { readonly kind: 'refused'; readonly status: 'expired' | 'full' | 'invalidSeed' | 'notReady' };
export const SCENE_GAMEPLAY_KEY = 'scene-gameplay';
export type SceneGameplay =
  | { readonly kind: 'standalone' }
  | { readonly kind: 'managed'; readonly session: GameSession };
export type OwnerID = string;
export type RoomID = string;
export type PlaceID = string;
export type SourceID = string;
export type TargetID = string;
export type DomainID = 'core' | 'school' | 'hydration' | 'shop' | 'transport' | 'pet';
export type TrainSeat = 'seat1' | 'seat2' | 'seat3' | 'seat4';
export type Direction = -1 | 0 | 1;
export type GameplayProfile = Readonly<{ gender: Gender; age: number; kimono: Kimono; belt?: Belt; homeStop: Station; floor: Floor }>;
export type BootstrapSeed = Readonly<{ soloTimeMs: number; profile: GameplayProfile; inventory: Inventory }>;
export type IntentHeader = Readonly<{ generation: number; request: number; entry: number }>;
export type Box = Readonly<{ x: number; y: number; width: number; height: number }>;
export type CoreItem = 'plate' | 'mug' | 'pasta' | 'apple' | 'milk' | 'cookies' | 'jam'
  | 'pie' | 'cake' | 'cookedPasta' | 'soap' | 'shampoo' | 'towel' | 'phone' | 'toothbrush' | Dish;
export type WaterBottleDetails = Readonly<{ remainingSips: number }>;
export type HydrationDomainState = Readonly<{
  phase: 'training' | 'recovering';
  elapsedGameMs?: number;
  sips: number;
  remainingGameMs?: number;
  kitchenReturnedSips?: number;
  viewSuspended: boolean;
  illnessSequence: number;
}>;
export type SchoolDomainState = Readonly<{
  revision: number;
  programmeDay?: number;
  arrival: 'unrecorded' | 'onTime' | 'late';
  completed?: number;
  area: 'outside' | 'hall' | 'classroomA' | 'classroomB' | 'cafe';
  returnRoute: 'none' | 'homeStreet' | 'visitorStreet';
  entryArea: 'none' | 'hall' | 'classroomA' | 'classroomB' | 'cafe';
  phase: 'idle' | 'question' | 'feedback' | 'demonstrating' | 'choosing' | 'moving' | 'complete';
  lessonIndex?: number;
  answerIndex?: number;
  correctCount?: number;
  move?: BjjMove;
  elapsedMs?: number;
  revisionMode: boolean;
  serving: boolean;
}>;
export interface EntryPayloads {
  readonly waterBottle: WaterBottleDetails;
}
export interface DomainPayloads {
  readonly hydration: HydrationDomainState;
  readonly school: SchoolDomainState;
}
export interface DomainIntents {}
export type ExtraEntry = { [K in keyof EntryPayloads & string]: Readonly<{ item: K; sourceId: SourceID; details: EntryPayloads[K] }> }[keyof EntryPayloads & string];
export type DomainState = { [K in keyof DomainPayloads & DomainID]: Readonly<{ domain: K; value: DomainPayloads[K] }> }[keyof DomainPayloads & DomainID];
export type RegisteredIntent = DomainIntents[keyof DomainIntents];
export type OwnerEntry = Readonly<{ item: CoreItem; sourceId?: SourceID }> | ExtraEntry;
export type ItemUse = Readonly<{ slot: InventorySlot; elapsedMs: number }>;
export type OwnerInventory = Readonly<{
  slots: readonly [OwnerEntry | undefined, OwnerEntry | undefined, OwnerEntry | undefined, OwnerEntry | undefined];
  selected?: InventorySlot;
  using?: ItemUse;
}>;
export type SelectedAction = 'eat' | 'cook' | 'washHands';
export type ShopSKU = 'waterBottle' | 'apple' | 'cookies' | 'soap';
export type ShopSource = 'varketiliShop.water' | 'varketiliShop.apple' | 'varketiliShop.cookies' | 'varketiliShop.soap';
export type CombatSlot = 'attack' | 'defense';
export type CombatMove = 'double-leg' | 'single-leg' | 'body-lock' | 'sprawl' | 'frame' | 'hip-escape'
  | 'closed-guard' | 'knee-cut' | 'mount' | 'toreando' | 'armbar' | 'triangle' | 'scissor-sweep' | 'americana' | 'kimura'
  | 'collar-choke' | 'technical-stand-up' | 'knee-shield' | 'posture' | 'base' | 'elbow-tuck' | 'bridge';
// standing has no hold
export type CombatPosition = 'down' | 'guard' | 'side-control' | 'mount';
export type CombatRole = 'attacker' | 'defender';
export type CombatPhase = 'windup' | 'action' | 'recovery';
export type CombatResult = 'won' | 'lost' | 'defended' | 'escaped' | 'draw' | 'cancelled' | 'practice';
export type CombatExchange = Readonly<{
  id: number; opponentId?: number; role: CombatRole; move?: CombatMove; phase: CombatPhase;
  elapsedMs: number; durationMs: number; result?: CombatResult; incomingMove?: CombatMove;
}>;
// the position a pair keeps between exchanges; id is the exchange that opened it
export type CombatHold = Readonly<{
  id: number; partnerId: number; position: CombatPosition; top: boolean;
  attack?: CombatMove; defense?: CombatMove; idleMs: number;
}>;
export type PublicCombatHold = Readonly<{ id: number; position: CombatPosition; top: boolean }>;
export type CombatState = Readonly<{ attack: CombatMove; defense: CombatMove; active?: CombatExchange; hold?: CombatHold }>;
export type PublicCombat = Readonly<{
  id: number; move?: CombatMove; phase: CombatPhase; elapsedMs: number; durationMs: number;
  result?: CombatResult; role: CombatRole;
}>;
export type GameplayIntent =
  | Readonly<{ kind: 'move'; direction: Direction; running?: boolean }>
  | Readonly<{ kind: 'jump' | 'stand' | 'pause' | 'resume' }>
  | Readonly<{ kind: 'use-target'; targetId: TargetID }>
  | Readonly<{ kind: 'sit'; seat: TrainSeat }>
  | Readonly<{ kind: 'select-slot'; slot: InventorySlot }>
  | Readonly<{ kind: 'use-selected'; action: SelectedAction }>
  | Readonly<{ kind: 'edit-profile'; profile: GameplayProfile }>
  | Readonly<{ kind: 'return-source'; sourceId: SourceID }>
  | Readonly<{ kind: 'combat-select'; slot: CombatSlot; move: CombatMove }>
  | Readonly<{ kind: 'combat-use'; slot: CombatSlot; targetId?: number }>
  | Readonly<{ kind: 'five'; to: number }> | AdditionalCoreIntent | RegisteredIntent;
export type AdditionalCoreIntent =
  | Readonly<{ kind: 'shop-buy'; sku: ShopSKU }>
  | Readonly<{ kind: 'shop-return'; sourceId: ShopSource }>
  | Readonly<{ kind: 'restaurant'; action: 'open' | 'close' | 'order' | 'eatNext' | 'takeaway' }>
  | Readonly<{ kind: 'restaurant'; action: 'toggle'; dish: Dish }>
  | Readonly<{ kind: 'club'; action: 'pushUp' | 'begin' | 'replay' | 'close' }>
  | Readonly<{ kind: 'club'; action: 'choose'; move: BjjMove }>
  | Readonly<{ kind: 'school-use-target'; expectedRevision: number; targetId: TargetID }>
  | Readonly<{ kind: 'school-answer'; expectedRevision: number; answerIndex: number }>
  | Readonly<{ kind: 'school-continue'; expectedRevision: number }>
  | Readonly<{ kind: 'school-choose'; expectedRevision: number; move: BjjMove }>
  | Readonly<{ kind: 'school-replay'; expectedRevision: number }>
  | Readonly<{ kind: 'school-close'; expectedRevision: number }>
  | Readonly<{ kind: 'school-serve'; expectedRevision: number; snack: 'apple' | 'milk' }>
  | Readonly<{ kind: 'school-review'; expectedRevision: number }>
  | Readonly<{ kind: 'hydration-drink' | 'hydration-refill' | 'hydration-suspend' | 'hydration-continue' }>;
export type Refusal = 'notReady' | 'wrongPlace' | 'outOfReach' | 'busy' | 'full' | 'notOwned' | 'occupied' | 'blocked' | 'expired' | 'stale';
export type IntentStatus = 'applied' | 'refused' | 'resync' | 'unsupported';
export type IntentResult = Readonly<{ generation: number; request: number; status: IntentStatus; refusal?: Refusal; ownerSequence: number }>;
export type OpenResult = Readonly<{ status: 'created' | 'resumed' | 'expired' | 'full' | 'invalidSeed' | 'notReady'; generation: number; ownerSequence: number }>;
export type MotionKind = 'walk' | 'run' | 'forwardRoll' | 'backRoll' | 'frame' | 'hipEscape' | 'technicalStandUp' | 'bridge' | 'hipSwitch';
export type PublicMotion = Readonly<{ kind: MotionKind; elapsedMs: number; durationMs: number; floorY: number; sizeShare: number }>;
export type ActorState = Readonly<{ worldX: number; floorY: number; pose: MeetingPose; seat?: TrainSeat; direction: Direction; jumpMs: number; pushUpMs: number; kimonoOn: boolean; running?: boolean; outfit?: Outfit; facing?: Facing }>;
export type TargetSpec = Readonly<{ id: TargetID; bounds: Box; centerX: number; centerY: number; reach: number; reachKind: 'center' | 'drawnEdge'; enabled: boolean }>;
export type Anchor = Readonly<{ worldX: number; floorY: number }>;
export type SeatState = Readonly<{ seat: TrainSeat; occupant: 'empty' | 'player' | 'npc'; publicPlayerId?: number; npc?: number; anchor?: Anchor }>;
export type NpcState = Readonly<{ id: number; picture: string; worldX: number; seat?: TrainSeat; motion?: PublicMotion }>;
export type JourneyState = Readonly<{ train: string; currentStop: Station; doorsOpen: boolean; nextEventGameMs: number }>;
export type LiftState = Readonly<{ trip: number; fromFloor: number; toFloor: number; currentFloor: number; remainingMs: number; doorsOpen: boolean }>;
export type PlaceState = Readonly<{
  room: RoomID; instance: PlaceID; width: number; floorY: number; minX: number; maxX: number;
  targets: readonly TargetSpec[]; seats: readonly SeatState[]; journey?: JourneyState;
  npcs: readonly NpcState[]; lift?: LiftState;
}>;
export type SourceState = Readonly<{ sourceId: SourceID; owned: boolean; open: boolean; readyAtGameMs?: number }>;
export type ActivityState = Readonly<{ id: string; elapsedMs: number; phase: number; progress: number }>;
export type RestKind = 'none' | 'bed' | 'sofa' | 'toilet' | 'bath' | 'chair1' | 'chair2' | 'chair3';
export type HolderID = 'bedsideTable' | 'wardrobe' | 'fridge' | 'wallCabinet' | 'baseCabinet' | 'washCabinet';
export type SleepState = Readonly<{ targetGameMs: number; elapsedMs: number; durationMs: number; nap: boolean }>;
export type RestState = Readonly<{ kind: RestKind; preRestX: number; toiletOpen: boolean; sleep?: SleepState }>;
export type CookingState = Readonly<{ dish: 'pie' | 'cookedPasta'; readyAtGameMs: number }>;
export type RestaurantState =
  | Readonly<{ step: 'none' }>
  | Readonly<{ step: 'choosing'; dishes: readonly Dish[] }>
  | Readonly<{ step: 'cooking'; dishes: readonly Dish[]; leftMs: number }>
  | Readonly<{ step: 'served'; tray: readonly Dish[]; eating?: Readonly<{ dish: Dish; elapsedMs: number }> }>;
export type WashState = Readonly<{ part: 'sink' | 'washbasin'; elapsedMs: number }>;
export type PortalOrigin = 'none' | 'avlabariHomeStreet' | 'avlabariVisitorStreet' | 'varketiliHomeStreet' | 'varketiliVisitorStreet';
export type NavigationState = Readonly<{ origin: PortalOrigin; retainedTrain?: RetainedTrainArrival }>;
export type RetainedTrainArrival = Readonly<{ train: string; originGameMs: number; stop: Station; remainingOpenGameMs: number; publishable: boolean }>;
export type DoorState = Readonly<{
  kind: 'door' | 'knock' | 'lift'; target: TargetID; destination: PlaceID; elapsedMs: number;
  fromFloor: number; toFloor: number; late: boolean; arrival: Anchor; portalOrigin?: PortalOrigin;
}>;
export type ClubState = Readonly<{
  phase: 'idle' | 'penalty' | 'greeting' | 'warmup' | 'gathering' | 'ready' | 'practice';
  pushUps: number; repeatMs: number; warmUpMs: number; fromX: number;
  gatherMs: number; greetingMs: number; practice: BjjPractice;
}>;
export type CoreState = Readonly<{
  rest: RestState; holders: readonly HolderID[]; cooking?: CookingState;
  restaurant: RestaurantState; club: ClubState; wash?: WashState;
  transition?: DoorState; navigation?: NavigationState;
  combat?: CombatState;
}>;
export type OwnerSnapshot = Readonly<{
  generation: number; sequence: number; appliedRequest: number; entry: number; gameTimeMs: number;
  place: PlaceState; actor: ActorState; inventory: OwnerInventory; sources: readonly SourceState[];
  activities: readonly ActivityState[]; paused: boolean; domains: readonly DomainState[];
  profile: GameplayProfile; core: CoreState;
}>;
export type PublicPlayer = OtherPlayer & Readonly<{ motion?: PublicMotion }>;
export type PublicSnapshot = Readonly<{
  generation: number; sequence: number; entry: number;
  players: readonly PublicPlayer[]; world?: PlaceState;
}>;
