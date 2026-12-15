package gameplay

import "time"

type Transaction struct{}

func (t *Transaction) Owner() OwnerView { return OwnerView{} }
func (t *Transaction) World() WorldView { return WorldView{} }
func (t *Transaction) Take(source SourceID) Decision { return Decision{} }
func (t *Transaction) Return(source SourceID) Decision { return Decision{} }
func (t *Transaction) SetDomain(state DomainState) Decision { return Decision{} }
func (t *Transaction) UpdateEntry(slot uint8, update func(InventoryEntry) (InventoryEntry, error)) Decision { return Decision{} }
func (t *Transaction) ActiveTime() ActiveTime { return ActiveTime{} }
func (t *Transaction) RestrictClub(activeReal time.Duration) Decision { return Decision{} }
func (t *Transaction) StopMotion() Decision { return Decision{} }
func (t *Transaction) Transition(target TargetID) Decision { return Decision{} }
func (t *Transaction) ToggleRest(target TargetID, kind RestKind) Decision { return Decision{} }
func (t *Transaction) WashAt(target TargetID, part WashPart) Decision { return Decision{} }
