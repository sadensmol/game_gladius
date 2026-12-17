package school

import (
	"fmt"
	"math"
	"time"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
)

const (
	RoomHall       gameplay.RoomID = "school98"
	RoomClassroomA gameplay.RoomID = "school98A"
	RoomClassroomB gameplay.RoomID = "school98B"
	RoomCafe       gameplay.RoomID = "school98Cafe"

	PlaceHall       gameplay.PlaceID = "avlabari.school98.hall"
	PlaceClassroomA gameplay.PlaceID = "avlabari.school98.classroomA"
	PlaceClassroomB gameplay.PlaceID = "avlabari.school98.classroomB"
	PlaceCafe       gameplay.PlaceID = "avlabari.school98.cafe"

	DayMS         = 1_440_000.0
	SchoolOpenMS  = 860_000.0
	SlotPeriodMS  = 50_000.0
	LessonCount   = 5
	DemonstrateMS = 5400.0
	MoveMS        = 1500.0

	SourceSnackApple gameplay.SourceID = "school.cafe.apple"
	SourceSnackMilk  gameplay.SourceID = "school.cafe.milk"
)

type lessonDef struct {
	classroom     gameplay.RoomID
	sequence      [3]gameplay.BjjMove
	correctAnswer uint32
}

var lessons = [LessonCount]lessonDef{
	{classroom: RoomClassroomA, sequence: [3]gameplay.BjjMove{gameplay.BjjMoveFrame, gameplay.BjjMoveHipEscape, gameplay.BjjMoveTechnicalStandUp}, correctAnswer: 0},
	{classroom: RoomClassroomB, sequence: [3]gameplay.BjjMove{gameplay.BjjMoveBridge, gameplay.BjjMoveHipEscape, gameplay.BjjMoveTechnicalStandUp}, correctAnswer: 1},
	{classroom: RoomClassroomA, sequence: [3]gameplay.BjjMove{gameplay.BjjMoveFrame, gameplay.BjjMoveBridge, gameplay.BjjMoveHipSwitch}, correctAnswer: 0},
	{classroom: RoomClassroomB, sequence: [3]gameplay.BjjMove{gameplay.BjjMoveHipSwitch, gameplay.BjjMoveFrame, gameplay.BjjMoveHipEscape}, correctAnswer: 2},
	{classroom: RoomClassroomA, sequence: [3]gameplay.BjjMove{gameplay.BjjMoveBridge, gameplay.BjjMoveHipSwitch, gameplay.BjjMoveTechnicalStandUp}, correctAnswer: 1},
}

type State struct {
	Revision     uint64
	ProgrammeDay *uint64
	Arrival      uint32
	Completed    *uint32
	Area         uint32
	ReturnRoute  uint32
	EntryArea    uint32
	Phase        uint32
	LessonIndex  *uint32
	AnswerIndex  *uint32
	CorrectCount *uint32
	Move         *gameplay.BjjMove
	ElapsedMS    *float64
	RevisionMode bool
	Serving      bool
}

func (s State) Domain() gameplay.DomainID { return gameplay.DomainIDSchool }
func (s State) Clone() gameplay.DomainState {
	copy := s
	copy.ProgrammeDay = clonePtr(s.ProgrammeDay)
	copy.Completed = clonePtr(s.Completed)
	copy.LessonIndex = clonePtr(s.LessonIndex)
	copy.AnswerIndex = clonePtr(s.AnswerIndex)
	copy.CorrectCount = clonePtr(s.CorrectCount)
	copy.Move = clonePtr(s.Move)
	copy.ElapsedMS = clonePtr(s.ElapsedMS)
	return copy
}

func clonePtr[T any](v *T) *T {
	if v == nil {
		return nil
	}
	c := *v
	return &c
}

type UseTargetIntent struct {
	ExpectedRevision uint64
	TargetID         gameplay.TargetID
}
type AnswerIntent struct {
	ExpectedRevision uint64
	AnswerIndex      uint32
}
type ContinueIntent struct{ ExpectedRevision uint64 }
type ChooseIntent struct {
	ExpectedRevision uint64
	Move             gameplay.BjjMove
}
type ReplayIntent struct{ ExpectedRevision uint64 }
type CloseIntent struct{ ExpectedRevision uint64 }
type ServeIntent struct {
	ExpectedRevision uint64
	Snack            uint32
}
type ReviewIntent struct{ ExpectedRevision uint64 }

func (UseTargetIntent) Kind() gameplay.IntentKind { return gameplay.IntentKindSchoolUseTarget }
func (AnswerIntent) Kind() gameplay.IntentKind    { return gameplay.IntentKindSchoolAnswer }
func (ContinueIntent) Kind() gameplay.IntentKind  { return gameplay.IntentKindSchoolContinue }
func (ChooseIntent) Kind() gameplay.IntentKind    { return gameplay.IntentKindSchoolChoose }
func (ReplayIntent) Kind() gameplay.IntentKind    { return gameplay.IntentKindSchoolReplay }
func (CloseIntent) Kind() gameplay.IntentKind     { return gameplay.IntentKindSchoolClose }
func (ServeIntent) Kind() gameplay.IntentKind     { return gameplay.IntentKindSchoolServe }
func (ReviewIntent) Kind() gameplay.IntentKind    { return gameplay.IntentKindSchoolReview }

func isSchoolRoom(room gameplay.RoomID) bool {
	return room == RoomHall || room == RoomClassroomA || room == RoomClassroomB || room == RoomCafe
}

func areaForRoom(room gameplay.RoomID) uint32 {
	switch room {
	case RoomHall:
		return uint32(meetv2.SchoolArea_SCHOOL_AREA_HALL)
	case RoomClassroomA:
		return uint32(meetv2.SchoolArea_SCHOOL_AREA_CLASSROOM_A)
	case RoomClassroomB:
		return uint32(meetv2.SchoolArea_SCHOOL_AREA_CLASSROOM_B)
	case RoomCafe:
		return uint32(meetv2.SchoolArea_SCHOOL_AREA_CAFE)
	default:
		return uint32(meetv2.SchoolArea_SCHOOL_AREA_OUTSIDE)
	}
}

func isInteriorTarget(id gameplay.TargetID) bool {
	switch id {
	case "classroomA", "classroomB", "cafe", "hall", "teacher", "counter", "seat", "sink":
		return true
	}
	return false
}

func stateOf(owner gameplay.OwnerView) State {
	for _, domain := range owner.Domains {
		if value, ok := domain.(State); ok {
			return value.Clone().(State)
		}
	}
	return initialState()
}

func initialState() State {
	return State{
		Revision:    1,
		Arrival:     uint32(meetv2.SchoolArrival_SCHOOL_ARRIVAL_UNRECORDED),
		Area:        uint32(meetv2.SchoolArea_SCHOOL_AREA_OUTSIDE),
		ReturnRoute: uint32(meetv2.SchoolReturnRoute_SCHOOL_RETURN_ROUTE_NONE),
		EntryArea:   uint32(meetv2.SchoolEntryArea_SCHOOL_ENTRY_AREA_NONE),
		Phase:       uint32(meetv2.SchoolPhase_SCHOOL_PHASE_IDLE),
	}
}

func Register(runtime *gameplay.Runtime) error {
	if runtime == nil {
		return gameplay.ErrPolicy
	}
	for _, snack := range []struct {
		id   gameplay.SourceID
		item gameplay.ItemKind
	}{
		{id: SourceSnackApple, item: gameplay.ItemKindApple},
		{id: SourceSnackMilk, item: gameplay.ItemKindMilk},
	} {
		item := snack.item
		if err := runtime.RegisterSource(gameplay.SourceRegistration{
			ID:     snack.id,
			Item:   item,
			Domain: gameplay.DomainIDSchool,
			Policy: gameplay.SourcePolicyPortion,
			Create: func(_ gameplay.OwnerView) (gameplay.InventoryEntry, error) {
				return gameplay.InventoryEntry{Item: item}, nil
			},
			Validate: func(entry gameplay.InventoryEntry) error {
				if entry.Item != item || entry.SourceID != nil || entry.Details != nil {
					return gameplay.ErrInvalidSeed
				}
				return nil
			},
		}); err != nil {
			return fmt.Errorf("cannot register school snack source %s: %w", snack.id, err)
		}
	}
	if err := runtime.RegisterDomain(gameplay.DomainRegistration{
		ID:       gameplay.DomainIDSchool,
		Validate: validateState,
		Initialize: func(_ gameplay.OwnerView) (gameplay.DomainState, error) {
			return initialState(), nil
		},
		Advance:   advanceSchool,
		Gate:      gateSchool,
		Lifecycle: lifecycleSchool,
	}); err != nil {
		return fmt.Errorf("cannot register school domain: %w", err)
	}
	regs := []gameplay.Registration{
		{Domain: gameplay.DomainIDSchool, Kind: gameplay.IntentKindSchoolUseTarget, Decode: decodeUseTarget, Apply: applyIntent},
		{Domain: gameplay.DomainIDSchool, Kind: gameplay.IntentKindSchoolAnswer, Decode: decodeAnswer, Apply: applyIntent},
		{Domain: gameplay.DomainIDSchool, Kind: gameplay.IntentKindSchoolContinue, Decode: decodeContinue, Apply: applyIntent},
		{Domain: gameplay.DomainIDSchool, Kind: gameplay.IntentKindSchoolChoose, Decode: decodeChoose, Apply: applyIntent},
		{Domain: gameplay.DomainIDSchool, Kind: gameplay.IntentKindSchoolReplay, Decode: decodeReplay, Apply: applyIntent},
		{Domain: gameplay.DomainIDSchool, Kind: gameplay.IntentKindSchoolClose, Decode: decodeClose, Apply: applyIntent},
		{Domain: gameplay.DomainIDSchool, Kind: gameplay.IntentKindSchoolServe, Decode: decodeServe, Apply: applyIntent},
		{Domain: gameplay.DomainIDSchool, Kind: gameplay.IntentKindSchoolReview, Decode: decodeReview, Apply: applyIntent},
	}
	for _, reg := range regs {
		if err := runtime.Register(reg); err != nil {
			return fmt.Errorf("cannot register school intent %d: %w", reg.Kind, err)
		}
	}
	return nil
}

func gateSchool(owner gameplay.OwnerView, _ gameplay.WorldView, intent gameplay.Intent) gameplay.Refusal {
	if use, ok := intent.(gameplay.UseTargetIntent); ok && isSchoolRoom(owner.Place.Room) && isInteriorTarget(use.TargetID) {
		return gameplay.RefusalBlocked
	}
	if _, ok := intent.(gameplay.GiveFiveIntent); ok && isSchoolRoom(owner.Place.Room) {
		current := stateOf(owner)
		if current.Phase != uint32(meetv2.SchoolPhase_SCHOOL_PHASE_IDLE) || current.Serving {
			return gameplay.RefusalBusy
		}
	}
	return gameplay.RefusalNone
}

func lifecycleSchool(tx *gameplay.Transaction, event gameplay.DomainLifecycle) gameplay.Decision {
	owner := tx.Owner()
	world := tx.World()
	current := stateOf(owner)
	switch event.Kind {
	case gameplay.LifecycleKindNaturalMidnight:
		day := uint64(math.Floor(world.Calendar.GameTimeMS / DayMS))
		zero := uint32(0)
		current.ProgrammeDay = &day
		current.Arrival = uint32(meetv2.SchoolArrival_SCHOOL_ARRIVAL_UNRECORDED)
		current.Completed = &zero
		clearActivity(&current)
		current.Revision++
		return tx.SetDomain(current)
	case gameplay.LifecycleKindPlaceCommitted:
		nextArea := areaForRoom(owner.Place.Room)
		prevArea := current.Area
		if prevArea == nextArea {
			return gameplay.Decision{Applied: true}
		}
		clearActivity(&current)
		if nextArea == uint32(meetv2.SchoolArea_SCHOOL_AREA_OUTSIDE) {
			current.Area = nextArea
			current.EntryArea = uint32(meetv2.SchoolEntryArea_SCHOOL_ENTRY_AREA_NONE)
			current.ReturnRoute = uint32(meetv2.SchoolReturnRoute_SCHOOL_RETURN_ROUTE_NONE)
			current.Revision++
			return tx.SetDomain(current)
		}
		if prevArea == uint32(meetv2.SchoolArea_SCHOOL_AREA_OUTSIDE) {
			if owner.Core.Navigation != nil && owner.Core.Navigation.Origin == gameplay.PortalOriginAvlabariVisitorStreet {
				current.ReturnRoute = uint32(meetv2.SchoolReturnRoute_SCHOOL_RETURN_ROUTE_VISITOR_STREET)
			} else {
				current.ReturnRoute = uint32(meetv2.SchoolReturnRoute_SCHOOL_RETURN_ROUTE_HOME_STREET)
			}
			current.EntryArea = nextArea
			day := uint64(math.Floor(world.Calendar.GameTimeMS / DayMS))
			if current.ProgrammeDay == nil || *current.ProgrammeDay != day || current.Arrival == uint32(meetv2.SchoolArrival_SCHOOL_ARRIVAL_UNRECORDED) {
				current.ProgrammeDay = &day
				zero := uint32(0)
				current.Completed = &zero
				dayMS := math.Mod(world.Calendar.GameTimeMS, DayMS)
				if dayMS <= SchoolOpenMS {
					current.Arrival = uint32(meetv2.SchoolArrival_SCHOOL_ARRIVAL_ON_TIME)
				} else {
					current.Arrival = uint32(meetv2.SchoolArrival_SCHOOL_ARRIVAL_LATE)
				}
			}
		} else {
			current.EntryArea = prevArea
		}
		current.Area = nextArea
		current.Revision++
		return tx.SetDomain(current)
	}
	return gameplay.Decision{Applied: true}
}

func clearActivity(state *State) {
	state.Phase = uint32(meetv2.SchoolPhase_SCHOOL_PHASE_IDLE)
	state.LessonIndex = nil
	state.AnswerIndex = nil
	state.CorrectCount = nil
	state.Move = nil
	state.ElapsedMS = nil
	state.RevisionMode = false
	state.Serving = false
}

func advanceSchool(tx *gameplay.Transaction, delta time.Duration) gameplay.Decision {
	owner := tx.Owner()
	if !isSchoolRoom(owner.Place.Room) {
		return gameplay.Decision{Applied: true}
	}
	current := stateOf(owner)
	if current.Phase != uint32(meetv2.SchoolPhase_SCHOOL_PHASE_DEMONSTRATING) &&
		current.Phase != uint32(meetv2.SchoolPhase_SCHOOL_PHASE_MOVING) {
		return gameplay.Decision{Applied: true}
	}
	stepMS := float64(delta.Milliseconds())
	if stepMS <= 0 {
		return gameplay.Decision{Applied: true}
	}
	elapsed := 0.0
	if current.ElapsedMS != nil {
		elapsed = *current.ElapsedMS
	}
	if current.Phase == uint32(meetv2.SchoolPhase_SCHOOL_PHASE_DEMONSTRATING) {
		elapsed = math.Min(DemonstrateMS, elapsed+stepMS)
		if elapsed >= DemonstrateMS {
			current.Phase = uint32(meetv2.SchoolPhase_SCHOOL_PHASE_CHOOSING)
			current.ElapsedMS = nil
			zero := uint32(0)
			current.CorrectCount = &zero
			current.Revision++
		} else {
			current.ElapsedMS = &elapsed
		}
		return tx.SetDomain(current)
	}
	elapsed = math.Min(MoveMS, elapsed+stepMS)
	if elapsed >= MoveMS {
		count := uint32(0)
		if current.CorrectCount != nil {
			count = *current.CorrectCount
		}
		if count >= 3 {
			current.Phase = uint32(meetv2.SchoolPhase_SCHOOL_PHASE_COMPLETE)
			current.ElapsedMS = nil
			current.Move = nil
			if !current.RevisionMode && current.LessonIndex != nil {
				completed := uint32(0)
				if current.Completed != nil {
					completed = *current.Completed
				}
				if *current.LessonIndex == completed && completed < LessonCount {
					next := completed + 1
					current.Completed = &next
				}
			}
		} else {
			current.Phase = uint32(meetv2.SchoolPhase_SCHOOL_PHASE_CHOOSING)
			current.ElapsedMS = nil
			current.Move = nil
		}
		current.Revision++
	} else {
		current.ElapsedMS = &elapsed
	}
	return tx.SetDomain(current)
}

func applyIntent(tx *gameplay.Transaction, intent gameplay.Intent) gameplay.Decision {
	if tx == nil {
		return gameplay.Decision{Refusal: gameplay.RefusalNotReady}
	}
	owner := tx.Owner()
	world := tx.World()
	if !isSchoolRoom(owner.Place.Room) {
		return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
	}
	if owner.Paused || owner.Core.Transition != nil || owner.Inventory.Using != nil {
		return gameplay.Decision{Refusal: gameplay.RefusalBusy}
	}
	current := stateOf(owner)
	switch value := intent.(type) {
	case UseTargetIntent:
		if value.ExpectedRevision != current.Revision {
			return gameplay.Decision{Refusal: gameplay.RefusalStale}
		}
		return applyUseTarget(tx, owner, world, current, value.TargetID)
	case AnswerIntent:
		if value.ExpectedRevision != current.Revision {
			return gameplay.Decision{Refusal: gameplay.RefusalStale}
		}
		if owner.Place.Room != RoomClassroomA && owner.Place.Room != RoomClassroomB {
			return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
		}
		if current.Phase != uint32(meetv2.SchoolPhase_SCHOOL_PHASE_QUESTION) || current.LessonIndex == nil || value.AnswerIndex > 2 {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		idx := value.AnswerIndex
		current.Phase = uint32(meetv2.SchoolPhase_SCHOOL_PHASE_FEEDBACK)
		current.AnswerIndex = &idx
		current.Revision++
		return tx.SetDomain(current)
	case ContinueIntent:
		if value.ExpectedRevision != current.Revision {
			return gameplay.Decision{Refusal: gameplay.RefusalStale}
		}
		if current.Phase != uint32(meetv2.SchoolPhase_SCHOOL_PHASE_FEEDBACK) || current.LessonIndex == nil || current.AnswerIndex == nil {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		def := lessons[*current.LessonIndex]
		if *current.AnswerIndex == def.correctAnswer {
			zero := 0.0
			current.Phase = uint32(meetv2.SchoolPhase_SCHOOL_PHASE_DEMONSTRATING)
			current.ElapsedMS = &zero
			current.AnswerIndex = nil
		} else {
			current.Phase = uint32(meetv2.SchoolPhase_SCHOOL_PHASE_QUESTION)
			current.AnswerIndex = nil
		}
		current.Revision++
		return tx.SetDomain(current)
	case ChooseIntent:
		if value.ExpectedRevision != current.Revision {
			return gameplay.Decision{Refusal: gameplay.RefusalStale}
		}
		if current.Phase != uint32(meetv2.SchoolPhase_SCHOOL_PHASE_CHOOSING) || current.LessonIndex == nil {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		count := uint32(0)
		if current.CorrectCount != nil {
			count = *current.CorrectCount
		}
		if count >= 3 {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		def := lessons[*current.LessonIndex]
		if value.Move != def.sequence[count] {
			zero := uint32(0)
			current.CorrectCount = &zero
			current.Revision++
			return tx.SetDomain(current)
		}
		next := count + 1
		zero := 0.0
		move := value.Move
		current.Phase = uint32(meetv2.SchoolPhase_SCHOOL_PHASE_MOVING)
		current.CorrectCount = &next
		current.Move = &move
		current.ElapsedMS = &zero
		current.Revision++
		return tx.SetDomain(current)
	case ReplayIntent:
		if value.ExpectedRevision != current.Revision {
			return gameplay.Decision{Refusal: gameplay.RefusalStale}
		}
		if current.LessonIndex == nil || (current.Phase != uint32(meetv2.SchoolPhase_SCHOOL_PHASE_CHOOSING) && current.Phase != uint32(meetv2.SchoolPhase_SCHOOL_PHASE_DEMONSTRATING)) {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		zero := 0.0
		current.Phase = uint32(meetv2.SchoolPhase_SCHOOL_PHASE_DEMONSTRATING)
		current.ElapsedMS = &zero
		current.CorrectCount = nil
		current.Move = nil
		current.Revision++
		return tx.SetDomain(current)
	case CloseIntent:
		if value.ExpectedRevision != current.Revision {
			return gameplay.Decision{Refusal: gameplay.RefusalStale}
		}
		if current.Phase == uint32(meetv2.SchoolPhase_SCHOOL_PHASE_IDLE) && !current.Serving {
			return gameplay.Decision{Applied: true}
		}
		clearActivity(&current)
		current.Revision++
		return tx.SetDomain(current)
	case ServeIntent:
		if value.ExpectedRevision != current.Revision {
			return gameplay.Decision{Refusal: gameplay.RefusalStale}
		}
		if owner.Place.Room != RoomCafe {
			return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
		}
		if !current.Serving {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		source := SourceSnackApple
		if value.Snack == uint32(meetv2.SchoolSnack_SCHOOL_SNACK_MILK) {
			source = SourceSnackMilk
		}
		decision := tx.Take(source)
		if !decision.Applied {
			return decision
		}
		current.Serving = false
		current.Revision++
		return tx.SetDomain(current)
	case ReviewIntent:
		if value.ExpectedRevision != current.Revision {
			return gameplay.Decision{Refusal: gameplay.RefusalStale}
		}
		if owner.Place.Room != RoomClassroomA && owner.Place.Room != RoomClassroomB {
			return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
		}
		if current.Phase != uint32(meetv2.SchoolPhase_SCHOOL_PHASE_IDLE) || owner.Core.Rest.Kind != gameplay.RestKindNone {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		if !reachesTarget(owner, "teacher") {
			return gameplay.Decision{Refusal: gameplay.RefusalOutOfReach}
		}
		completed := uint32(0)
		if current.Completed != nil {
			completed = *current.Completed
		}
		found := -1
		for idx := int(completed) - 1; idx >= 0; idx-- {
			if idx < LessonCount && lessons[idx].classroom == owner.Place.Room {
				found = idx
				break
			}
		}
		if found < 0 {
			return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
		}
		if decision := tx.StopMotion(); !decision.Applied {
			return decision
		}
		lessonIdx := uint32(found)
		current.Phase = uint32(meetv2.SchoolPhase_SCHOOL_PHASE_QUESTION)
		current.LessonIndex = &lessonIdx
		current.AnswerIndex = nil
		current.RevisionMode = true
		current.Serving = false
		current.Revision++
		return tx.SetDomain(current)
	}
	return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
}

func applyUseTarget(tx *gameplay.Transaction, owner gameplay.OwnerView, world gameplay.WorldView, current State, targetID gameplay.TargetID) gameplay.Decision {
	if !hasTarget(owner, targetID) {
		return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
	}
	if !reachesTarget(owner, targetID) {
		return gameplay.Decision{Refusal: gameplay.RefusalOutOfReach}
	}
	if current.Phase != uint32(meetv2.SchoolPhase_SCHOOL_PHASE_IDLE) {
		return gameplay.Decision{Refusal: gameplay.RefusalBusy}
	}
	switch targetID {
	case "classroomA", "classroomB", "cafe", "hall":
		if owner.Core.Rest.Kind != gameplay.RestKindNone {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		return tx.Transition(targetID)
	case "teacher":
		if owner.Place.Room != RoomClassroomA && owner.Place.Room != RoomClassroomB {
			return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
		}
		if owner.Core.Rest.Kind != gameplay.RestKindNone {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		dayMS := math.Mod(world.Calendar.GameTimeMS, DayMS)
		if dayMS < SchoolOpenMS {
			return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
		}
		completed := uint32(0)
		if current.Completed != nil {
			completed = *current.Completed
		}
		if completed >= LessonCount {
			return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
		}
		if lessons[completed].classroom != owner.Place.Room {
			return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
		}
		dayStart := math.Floor(world.Calendar.GameTimeMS/DayMS) * DayMS
		slotStart := dayStart + SchoolOpenMS + float64(completed)*SlotPeriodMS
		if world.Calendar.GameTimeMS < slotStart {
			return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
		}
		if decision := tx.StopMotion(); !decision.Applied {
			return decision
		}
		idx := completed
		current.Phase = uint32(meetv2.SchoolPhase_SCHOOL_PHASE_QUESTION)
		current.LessonIndex = &idx
		current.AnswerIndex = nil
		current.CorrectCount = nil
		current.Move = nil
		current.ElapsedMS = nil
		current.RevisionMode = false
		current.Serving = false
		current.Revision++
		return tx.SetDomain(current)
	case "counter":
		if owner.Place.Room != RoomCafe {
			return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
		}
		if owner.Core.Rest.Kind != gameplay.RestKindNone {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		current.Serving = true
		current.Revision++
		return tx.SetDomain(current)
	case "seat":
		if owner.Place.Room != RoomCafe {
			return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
		}
		decision := tx.ToggleRest("seat", gameplay.RestKindChair1)
		if !decision.Applied {
			return decision
		}
		current.Serving = false
		current.Revision++
		return tx.SetDomain(current)
	case "sink":
		if owner.Place.Room != RoomCafe {
			return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
		}
		decision := tx.WashAt("sink", gameplay.WashPartSink)
		if !decision.Applied {
			return decision
		}
		current.Revision++
		return tx.SetDomain(current)
	}
	return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
}

func hasTarget(owner gameplay.OwnerView, id gameplay.TargetID) bool {
	for _, target := range owner.Place.Targets {
		if target.ID == id && target.Enabled {
			return true
		}
	}
	return false
}

func reachesTarget(owner gameplay.OwnerView, id gameplay.TargetID) bool {
	for _, target := range owner.Place.Targets {
		if target.ID == id && target.Enabled {
			return math.Abs(owner.Actor.WorldX-target.CenterX) < target.Reach
		}
	}
	return false
}

func validateState(value gameplay.DomainState) error {
	state, ok := value.(State)
	if !ok {
		return gameplay.ErrInternal
	}
	if state.Revision == 0 || state.Revision > gameplay.MaxSafeCounter {
		return gameplay.ErrInternal
	}
	if state.Arrival < 1 || state.Arrival > 3 || state.Area < 1 || state.Area > 5 || state.ReturnRoute < 1 || state.ReturnRoute > 3 || state.EntryArea < 1 || state.EntryArea > 5 || state.Phase < 1 || state.Phase > 7 {
		return gameplay.ErrInternal
	}
	if state.Completed != nil && *state.Completed > LessonCount {
		return gameplay.ErrInternal
	}
	if state.LessonIndex != nil && *state.LessonIndex >= LessonCount {
		return gameplay.ErrInternal
	}
	if state.AnswerIndex != nil && *state.AnswerIndex > 2 {
		return gameplay.ErrInternal
	}
	if state.CorrectCount != nil && *state.CorrectCount > 3 {
		return gameplay.ErrInternal
	}
	if state.ElapsedMS != nil && (math.IsNaN(*state.ElapsedMS) || math.IsInf(*state.ElapsedMS, 0) || *state.ElapsedMS < 0) {
		return gameplay.ErrInternal
	}
	return nil
}

func decodeUseTarget(body []byte) (gameplay.Intent, error) {
	var wire meetv2.SchoolUseTarget
	if err := proto.Unmarshal(body, &wire); err != nil {
		return nil, fmt.Errorf("cannot decode school target: %w", err)
	}
	if wire.ExpectedRevision == 0 || wire.ExpectedRevision > gameplay.MaxSafeCounter {
		return nil, gameplay.ErrPolicy
	}
	targetID, err := gameplay.ParseTargetID(wire.TargetId)
	if err != nil || !isInteriorTarget(targetID) {
		return nil, gameplay.ErrPolicy
	}
	return UseTargetIntent{ExpectedRevision: wire.ExpectedRevision, TargetID: targetID}, nil
}

func decodeAnswer(body []byte) (gameplay.Intent, error) {
	var wire meetv2.SchoolAnswer
	if err := proto.Unmarshal(body, &wire); err != nil {
		return nil, fmt.Errorf("cannot decode school answer: %w", err)
	}
	if wire.ExpectedRevision == 0 || wire.ExpectedRevision > gameplay.MaxSafeCounter || wire.AnswerIndex == nil || *wire.AnswerIndex > 2 {
		return nil, gameplay.ErrPolicy
	}
	return AnswerIntent{ExpectedRevision: wire.ExpectedRevision, AnswerIndex: *wire.AnswerIndex}, nil
}

func decodeContinue(body []byte) (gameplay.Intent, error) {
	var wire meetv2.SchoolContinue
	if err := proto.Unmarshal(body, &wire); err != nil {
		return nil, fmt.Errorf("cannot decode school continue: %w", err)
	}
	if wire.ExpectedRevision == 0 || wire.ExpectedRevision > gameplay.MaxSafeCounter {
		return nil, gameplay.ErrPolicy
	}
	return ContinueIntent{ExpectedRevision: wire.ExpectedRevision}, nil
}

func decodeChoose(body []byte) (gameplay.Intent, error) {
	var wire meetv2.SchoolChoose
	if err := proto.Unmarshal(body, &wire); err != nil {
		return nil, fmt.Errorf("cannot decode school choose: %w", err)
	}
	if wire.ExpectedRevision == 0 || wire.ExpectedRevision > gameplay.MaxSafeCounter || wire.Move < meetv2.BjjMove_BJJ_MOVE_FRAME || wire.Move > meetv2.BjjMove_BJJ_MOVE_HIP_SWITCH {
		return nil, gameplay.ErrPolicy
	}
	return ChooseIntent{ExpectedRevision: wire.ExpectedRevision, Move: gameplay.BjjMove(wire.Move)}, nil
}

func decodeReplay(body []byte) (gameplay.Intent, error) {
	var wire meetv2.SchoolReplay
	if err := proto.Unmarshal(body, &wire); err != nil {
		return nil, fmt.Errorf("cannot decode school replay: %w", err)
	}
	if wire.ExpectedRevision == 0 || wire.ExpectedRevision > gameplay.MaxSafeCounter {
		return nil, gameplay.ErrPolicy
	}
	return ReplayIntent{ExpectedRevision: wire.ExpectedRevision}, nil
}

func decodeClose(body []byte) (gameplay.Intent, error) {
	var wire meetv2.SchoolClose
	if err := proto.Unmarshal(body, &wire); err != nil {
		return nil, fmt.Errorf("cannot decode school close: %w", err)
	}
	if wire.ExpectedRevision == 0 || wire.ExpectedRevision > gameplay.MaxSafeCounter {
		return nil, gameplay.ErrPolicy
	}
	return CloseIntent{ExpectedRevision: wire.ExpectedRevision}, nil
}

func decodeServe(body []byte) (gameplay.Intent, error) {
	var wire meetv2.SchoolServe
	if err := proto.Unmarshal(body, &wire); err != nil {
		return nil, fmt.Errorf("cannot decode school serve: %w", err)
	}
	if wire.ExpectedRevision == 0 || wire.ExpectedRevision > gameplay.MaxSafeCounter || (wire.Snack != meetv2.SchoolSnack_SCHOOL_SNACK_APPLE && wire.Snack != meetv2.SchoolSnack_SCHOOL_SNACK_MILK) {
		return nil, gameplay.ErrPolicy
	}
	return ServeIntent{ExpectedRevision: wire.ExpectedRevision, Snack: uint32(wire.Snack)}, nil
}

func decodeReview(body []byte) (gameplay.Intent, error) {
	var wire meetv2.SchoolReview
	if err := proto.Unmarshal(body, &wire); err != nil {
		return nil, fmt.Errorf("cannot decode school review: %w", err)
	}
	if wire.ExpectedRevision == 0 || wire.ExpectedRevision > gameplay.MaxSafeCounter {
		return nil, gameplay.ErrPolicy
	}
	return ReviewIntent{ExpectedRevision: wire.ExpectedRevision}, nil
}

func IntentCodecs() []meet.IntentCodec {
	fields := (&meetv2.GameplayIntent{}).ProtoReflect().Descriptor().Fields()
	limits := []struct {
		kind gameplay.IntentKind
		size uint32
	}{
		{gameplay.IntentKindSchoolUseTarget, 40},
		{gameplay.IntentKindSchoolAnswer, 16},
		{gameplay.IntentKindSchoolContinue, 12},
		{gameplay.IntentKindSchoolChoose, 16},
		{gameplay.IntentKindSchoolReplay, 12},
		{gameplay.IntentKindSchoolClose, 12},
		{gameplay.IntentKindSchoolServe, 16},
		{gameplay.IntentKindSchoolReview, 12},
	}
	codecs := make([]meet.IntentCodec, 0, len(limits))
	for _, limit := range limits {
		codecs = append(codecs, meet.IntentCodec{
			Domain:          gameplay.DomainIDSchool,
			Kind:            limit.kind,
			Descriptor:      fields.ByNumber(protoreflect.FieldNumber(limit.kind)).Message(),
			MaxPayloadBytes: limit.size,
		})
	}
	return codecs
}

func OwnerCodecs() []meet.OwnerCodec {
	return []meet.OwnerCodec{
		{
			Domain:   gameplay.DomainIDSchool,
			StateArm: 60,
			Encode:   encodeState,
			Decode:   decodeState,
		},
	}
}

func encodeState(value gameplay.DomainState) (*meetv2.DomainState, error) {
	state, ok := value.(State)
	if !ok {
		return nil, gameplay.ErrInternal
	}
	wire := &meetv2.SchoolState{
		Revision:     state.Revision,
		ProgrammeDay: state.ProgrammeDay,
		Arrival:      meetv2.SchoolArrival(state.Arrival),
		Completed:    state.Completed,
		Area:         meetv2.SchoolArea(state.Area),
		ReturnRoute:  meetv2.SchoolReturnRoute(state.ReturnRoute),
		EntryArea:    meetv2.SchoolEntryArea(state.EntryArea),
		Phase:        meetv2.SchoolPhase(state.Phase),
		LessonIndex:  state.LessonIndex,
		AnswerIndex:  state.AnswerIndex,
		CorrectCount: state.CorrectCount,
		ElapsedMs:    state.ElapsedMS,
		RevisionMode: state.RevisionMode,
		Serving:      state.Serving,
	}
	if state.Move != nil {
		m := meetv2.BjjMove(*state.Move)
		wire.Move = &m
	}
	return &meetv2.DomainState{Value: &meetv2.DomainState_School{School: wire}}, nil
}

func decodeState(value *meetv2.DomainState) (gameplay.DomainState, error) {
	if value == nil {
		return nil, gameplay.ErrPolicy
	}
	wire := value.GetSchool()
	if wire == nil {
		return nil, gameplay.ErrPolicy
	}
	state := State{
		Revision:     wire.Revision,
		ProgrammeDay: wire.ProgrammeDay,
		Arrival:      uint32(wire.Arrival),
		Completed:    wire.Completed,
		Area:         uint32(wire.Area),
		ReturnRoute:  uint32(wire.ReturnRoute),
		EntryArea:    uint32(wire.EntryArea),
		Phase:        uint32(wire.Phase),
		LessonIndex:  wire.LessonIndex,
		AnswerIndex:  wire.AnswerIndex,
		CorrectCount: wire.CorrectCount,
		ElapsedMS:    wire.ElapsedMs,
		RevisionMode: wire.RevisionMode,
		Serving:      wire.Serving,
	}
	if wire.Move != nil {
		m := gameplay.BjjMove(*wire.Move)
		state.Move = &m
	}
	if err := validateState(state); err != nil {
		return nil, err
	}
	return state, nil
}
