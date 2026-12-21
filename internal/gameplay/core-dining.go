package gameplay

import (
	"fmt"
	"slices"
)

func dishItem(dish Dish) ItemKind {
	items := []ItemKind{"", ItemKindBurger, ItemKindFries, ItemKindNuggets, ItemKindCola, ItemKindIceCream, ItemKindApplePie}
	if int(dish) >= len(items) { return "" }
	return items[dish]
}

func RestaurantSources() []SourceRegistration {
	result := []SourceRegistration{}
	for dish := DishBurger; dish <= DishApplePie; dish++ {
		item := dishItem(dish)
		result = append(result, SourceRegistration{ID: SourceID(fmt.Sprintf("mcdonalds.takeaway.%s", item)), Item: item, Domain: DomainIDCore, Policy: SourcePolicyPortion,
			Create: func(owner OwnerView) (InventoryEntry, error) { return InventoryEntry{Item: item}, nil },
			Validate: func(entry InventoryEntry) error { if entry.Item != item || entry.SourceID != nil || entry.Details != nil { return ErrInvalidSeed }; return nil }})
	}
	return result
}

func (t *Transaction) restaurant(intent RestaurantIntent) Decision {
	if t.state.Place.Room != "mcdonalds" { return Decision{Refusal: RefusalWrongPlace} }
	if t.state.Paused || t.state.Inventory.Using != nil || t.state.Core.Rest.Kind != RestKindNone || t.state.Core.Transition != nil { return Decision{Refusal: RefusalBusy} }
	order := &t.state.Core.Restaurant
	switch intent.Action {
	case RestaurantActionOpen:
		if !t.reaches("counter") { return Decision{Refusal: RefusalOutOfReach} }
		if order.Step != RestaurantStepNone && order.Step != RestaurantStepChoosing { return Decision{Refusal: RefusalBusy} }
		order.Step = RestaurantStepChoosing
		t.state.Actor.Direction = DirectionStill
	case RestaurantActionClose:
		if order.Step == RestaurantStepChoosing { *order = RestaurantState{Step: RestaurantStepNone} }
	case RestaurantActionToggle:
		if order.Step != RestaurantStepChoosing || intent.Dish == nil { return Decision{Refusal: RefusalBusy} }
		if slices.Contains(order.Dishes, *intent.Dish) { order.Dishes = slices.DeleteFunc(order.Dishes, func(dish Dish) bool { return dish == *intent.Dish }) } else { order.Dishes = append(order.Dishes, *intent.Dish) }
	case RestaurantActionOrder:
		if order.Step != RestaurantStepChoosing || len(order.Dishes) == 0 { return Decision{Refusal: RefusalBlocked} }
		order.Step, order.LeftMS = RestaurantStepCooking, 10000
	case RestaurantActionEatNext:
		if order.Step != RestaurantStepServed || len(order.Dishes) == 0 || order.Eating != nil { return Decision{Refusal: RefusalBusy} }
		if !t.reaches("table") { return Decision{Refusal: RefusalOutOfReach} }
		order.Eating = &TableUse{Dish: order.Dishes[0]}
	case RestaurantActionTakeaway:
		if order.Step != RestaurantStepServed || len(order.Dishes) == 0 || order.Eating != nil { return Decision{Refusal: RefusalBusy} }
		if !t.reaches("table") { return Decision{Refusal: RefusalOutOfReach} }
		decision := t.Take(SourceID(fmt.Sprintf("mcdonalds.takeaway.%s", dishItem(order.Dishes[0]))))
		if !decision.Applied { return decision }
		order.Dishes = order.Dishes[1:]
	}
	if order.Step == RestaurantStepServed && len(order.Dishes) == 0 { *order = RestaurantState{Step: RestaurantStepNone} }
	return Decision{Applied: true}
}

func (t *Transaction) club(intent ClubIntent) Decision {
	if t.state.Place.Room != "club" { return Decision{Refusal: RefusalWrongPlace} }
	if intent.Action != ClubActionClose && !t.state.Actor.EffectiveOutfit().CanTrain() { return Decision{Refusal: RefusalBlocked} }
	if t.state.Paused || t.state.Inventory.Using != nil || t.state.Core.Rest.Kind != RestKindNone || t.state.Core.Transition != nil { return Decision{Refusal: RefusalBusy} }
	if policy := t.runtime.clubPolicy; policy != nil {
		decision := policy.Allow(t.Owner(), intent.Action)
		if !decision.Applied { return decision }
	}
	club := &t.state.Core.Club
	switch intent.Action {
	case ClubActionPushUp:
		if club.Phase != ClubPhasePenalty { return Decision{Refusal: RefusalBusy} }
		if club.PushUps < 100 { club.PushUps++ }
		club.RepeatMS = 600
		t.state.Actor.Pose = PosePushUp
	case ClubActionBegin, ClubActionReplay:
		if club.Phase != ClubPhaseReady && club.Phase != ClubPhasePractice { return Decision{Refusal: RefusalBusy} }
		club.Phase = ClubPhasePractice
		club.Practice = PracticeState{Phase: PracticePhaseDemonstrating}
		t.state.Actor.Direction = DirectionStill
	case ClubActionClose:
		if club.Phase == ClubPhasePractice { club.Phase = ClubPhaseReady; club.Practice = PracticeState{Phase: PracticePhaseIdle} }
	case ClubActionChoose:
		if club.Phase != ClubPhasePractice || club.Practice.Phase != PracticePhaseChoosing || intent.Move == nil { return Decision{Refusal: RefusalBusy} }
		sequence := []BjjMove{BjjMoveFrame, BjjMoveHipEscape, BjjMoveTechnicalStandUp}
		if club.Practice.CorrectCount >= 3 || *intent.Move != sequence[club.Practice.CorrectCount] { club.Practice.Feedback = PracticeFeedbackRetry; return Decision{Applied: true} }
		club.Practice.Phase = PracticePhaseMoving
		club.Practice.Move = copyValue(intent.Move)
		club.Practice.CorrectCount++
		club.Practice.ElapsedMS = 0
	}
	return Decision{Applied: true}
}
