import type * as meetv2 from './gen/gladius/meet/v2/meet_pb';
import type { Inventory } from '../inventory';
import type { BootstrapSeed, GameplayIntent, IntentHeader, IntentResult, OpenResult, OwnerSnapshot, PublicSnapshot } from './gameplay';

export function toWireIntent(_intent: GameplayIntent, _header: IntentHeader): meetv2.GameplayIntent | undefined { return undefined; }
export function toWireCreate(_seed: BootstrapSeed, _startNonce: Uint8Array): meetv2.OpenGame | undefined { return undefined; }
export function toAppOwner(_value: meetv2.OwnerSnapshot): OwnerSnapshot | undefined { return undefined; }
export function toAppResult(_value: meetv2.IntentResult): IntentResult | undefined { return undefined; }
export function toAppOpen(_value: meetv2.OpenResult): OpenResult | undefined { return undefined; }
export function toAppPlayers(_value: meetv2.Players): PublicSnapshot | undefined { return undefined; }
export function toInventoryView(_value: OwnerSnapshot): Inventory | undefined { return undefined; }
