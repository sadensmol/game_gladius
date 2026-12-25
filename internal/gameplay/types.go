package gameplay

import "time"

type OwnerID string
type RoomID string
type PlaceID string
type SourceID string
type TargetID string
type ItemKind string
type HolderID string
type TrainSeat string
type TrainRoute string
type Gender string
type Belt string
type Kimono string
type Station string
type DomainID string
type Generation uint64
type Request uint64
type Sequence uint64
type Entry uint64
type ConnectionID uint64
type Direction int8
type IntentKind uint32
type Pose uint32
type MotionKind uint32
type ReachKind uint32
type OccupantKind uint32
type SelectedAction uint32
type Refusal uint32
type IntentStatus uint32
type OpenStatus uint32
type OpenKind uint32
type ClockMode uint32
type RestaurantAction uint32
type ClubAction uint32
type Dish uint32
type BjjMove uint32
type RestKind uint32
type CookedDish uint32
type RestaurantStep uint32
type PracticePhase uint32
type PracticeFeedback uint32
type ClubPhase uint32
type WashPart uint32
type DoorKind uint32
type PortalOrigin uint32
type SourcePolicy uint32
type CoreOperation uint32
type LifecycleKind uint32
type ArrivalKind uint32
type CombatSlot uint32
type CombatMove uint32
type CombatRole uint32
type CombatPhase uint32
type CombatResult uint32
type CombatPosition uint32

const MaxSafeCounter uint64 = 9007199254740991

const (
	DomainIDCore DomainID = "core"
	DomainIDSchool DomainID = "school"
	DomainIDHydration DomainID = "hydration"
	DomainIDShop DomainID = "shop"
	DomainIDTransport DomainID = "transport"
	DomainIDPet DomainID = "pet"
	GenderGirl Gender = "girl"
	GenderBoy Gender = "boy"
	BeltNone Belt = "none"
	BeltWhite Belt = "white"
	BeltGreyWhite Belt = "grey-white"
	KimonoNone Kimono = "none"
	KimonoWhite Kimono = "white"
	KimonoBlue Kimono = "blue"
	KimonoLightBlue Kimono = "light-blue"
	KimonoBlack Kimono = "black"
	KimonoGrey Kimono = "grey"
	KimonoYellow Kimono = "yellow"
	KimonoOrange Kimono = "orange"
	KimonoRed Kimono = "red"
	KimonoGreen Kimono = "green"
	KimonoPink Kimono = "pink"
	StationVarketili Station = "varketili"
	StationSamgori Station = "samgori"
	StationIsani Station = "isani"
	StationAragveli300 Station = "aragveli300"
	StationAvlabari Station = "avlabari"
	StationLibertySquare Station = "libertySquare"
	StationRustaveli Station = "rustaveli"
	StationMarjanishvili Station = "marjanishvili"
	StationStationSquare Station = "stationSquare"
	StationTsereteli Station = "tsereteli"
	StationTechnicalUniversity Station = "technicalUniversity"
	TrainSeatSeat1 TrainSeat = "seat1"
	TrainSeatSeat2 TrainSeat = "seat2"
	TrainSeatSeat3 TrainSeat = "seat3"
	TrainSeatSeat4 TrainSeat = "seat4"
	TrainRouteFirstTrain TrainRoute = "firstTrain"
	TrainRouteFirstTrainBack TrainRoute = "firstTrainBack"
	TrainRouteSecondTrain TrainRoute = "secondTrain"
	TrainRouteSecondTrainBack TrainRoute = "secondTrainBack"
	HolderIDBedsideTable HolderID = "bedsideTable"
	HolderIDWardrobe HolderID = "wardrobe"
	HolderIDFridge HolderID = "fridge"
	HolderIDWallCabinet HolderID = "wallCabinet"
	HolderIDBaseCabinet HolderID = "baseCabinet"
	HolderIDWashCabinet HolderID = "washCabinet"
	ItemKindPlate ItemKind = "plate"
	ItemKindMug ItemKind = "mug"
	ItemKindPasta ItemKind = "pasta"
	ItemKindApple ItemKind = "apple"
	ItemKindMilk ItemKind = "milk"
	ItemKindCookies ItemKind = "cookies"
	ItemKindJam ItemKind = "jam"
	ItemKindPie ItemKind = "pie"
	ItemKindCake ItemKind = "cake"
	ItemKindCookedPasta ItemKind = "cookedPasta"
	ItemKindSoap ItemKind = "soap"
	ItemKindShampoo ItemKind = "shampoo"
	ItemKindTowel ItemKind = "towel"
	ItemKindPhone ItemKind = "phone"
	ItemKindToothbrush ItemKind = "toothbrush"
	ItemKindBurger ItemKind = "burger"
	ItemKindFries ItemKind = "fries"
	ItemKindNuggets ItemKind = "nuggets"
	ItemKindCola ItemKind = "cola"
	ItemKindIceCream ItemKind = "iceCream"
	ItemKindApplePie ItemKind = "applePie"
	DirectionLeft Direction = -1
	DirectionStill Direction = 0
	DirectionRight Direction = 1
	PoseUnspecified Pose = 0
	PoseStand Pose = 1
	PoseJump Pose = 2
	PosePushUp Pose = 3
	PoseSit Pose = 4
	MotionKindUnspecified MotionKind = 0
	MotionKindWalk MotionKind = 1
	MotionKindRun MotionKind = 2
	MotionKindForwardRoll MotionKind = 3
	MotionKindBackRoll MotionKind = 4
	MotionKindFrame MotionKind = 5
	MotionKindHipEscape MotionKind = 6
	MotionKindTechnicalStandUp MotionKind = 7
	MotionKindBridge MotionKind = 8
	MotionKindHipSwitch MotionKind = 9
	ReachKindUnspecified ReachKind = 0
	ReachKindCenter ReachKind = 1
	ReachKindDrawnEdge ReachKind = 2
	OccupantKindEmpty OccupantKind = 0
	OccupantKindPlayer OccupantKind = 1
	OccupantKindNPC OccupantKind = 2
	SelectedActionUnspecified SelectedAction = 0
	SelectedActionEat SelectedAction = 1
	SelectedActionCook SelectedAction = 2
	SelectedActionWashHands SelectedAction = 3
	RefusalNone Refusal = 0
	RefusalNotReady Refusal = 1
	RefusalWrongPlace Refusal = 2
	RefusalOutOfReach Refusal = 3
	RefusalBusy Refusal = 4
	RefusalFull Refusal = 5
	RefusalNotOwned Refusal = 6
	RefusalOccupied Refusal = 7
	RefusalBlocked Refusal = 8
	RefusalExpired Refusal = 9
	RefusalStale Refusal = 10
	IntentStatusUnspecified IntentStatus = 0
	IntentStatusApplied IntentStatus = 1
	IntentStatusRefused IntentStatus = 2
	IntentStatusResync IntentStatus = 3
	IntentStatusUnsupported IntentStatus = 4
	OpenStatusUnspecified OpenStatus = 0
	OpenStatusCreated OpenStatus = 1
	OpenStatusResumed OpenStatus = 2
	OpenStatusExpired OpenStatus = 3
	OpenStatusFull OpenStatus = 4
	OpenStatusInvalidSeed OpenStatus = 5
	OpenStatusNotReady OpenStatus = 6
	OpenKindUnspecified OpenKind = 0
	OpenKindCreate OpenKind = 1
	OpenKindResume OpenKind = 2
	ClockModeUnspecified ClockMode = 0
	ClockModeSolo ClockMode = 1
	ClockModeShared ClockMode = 2
	RestaurantActionUnspecified RestaurantAction = 0
	RestaurantActionOpen RestaurantAction = 1
	RestaurantActionClose RestaurantAction = 2
	RestaurantActionToggle RestaurantAction = 3
	RestaurantActionOrder RestaurantAction = 4
	RestaurantActionEatNext RestaurantAction = 5
	RestaurantActionTakeaway RestaurantAction = 6
	ClubActionUnspecified ClubAction = 0
	ClubActionPushUp ClubAction = 1
	ClubActionBegin ClubAction = 2
	ClubActionReplay ClubAction = 3
	ClubActionClose ClubAction = 4
	ClubActionChoose ClubAction = 5
	DishUnspecified Dish = 0
	DishBurger Dish = 1
	DishFries Dish = 2
	DishNuggets Dish = 3
	DishCola Dish = 4
	DishIceCream Dish = 5
	DishApplePie Dish = 6
	BjjMoveUnspecified BjjMove = 0
	BjjMoveFrame BjjMove = 1
	BjjMoveHipEscape BjjMove = 2
	BjjMoveTechnicalStandUp BjjMove = 3
	BjjMoveBridge BjjMove = 4
	BjjMoveHipSwitch BjjMove = 5
	RestKindUnspecified RestKind = 0
	RestKindNone RestKind = 1
	RestKindBed RestKind = 2
	RestKindSofa RestKind = 3
	RestKindToilet RestKind = 4
	RestKindBath RestKind = 5
	RestKindChair1 RestKind = 6
	RestKindChair2 RestKind = 7
	RestKindChair3 RestKind = 8
	CookedDishUnspecified CookedDish = 0
	CookedDishPie CookedDish = 1
	CookedDishCookedPasta CookedDish = 2
	RestaurantStepUnspecified RestaurantStep = 0
	RestaurantStepNone RestaurantStep = 1
	RestaurantStepChoosing RestaurantStep = 2
	RestaurantStepCooking RestaurantStep = 3
	RestaurantStepServed RestaurantStep = 4
	PracticePhaseUnspecified PracticePhase = 0
	PracticePhaseIdle PracticePhase = 1
	PracticePhaseDemonstrating PracticePhase = 2
	PracticePhaseChoosing PracticePhase = 3
	PracticePhaseMoving PracticePhase = 4
	PracticePhaseComplete PracticePhase = 5
	PracticeFeedbackUnspecified PracticeFeedback = 0
	PracticeFeedbackReady PracticeFeedback = 1
	PracticeFeedbackRetry PracticeFeedback = 2
	ClubPhaseUnspecified ClubPhase = 0
	ClubPhaseIdle ClubPhase = 1
	ClubPhasePenalty ClubPhase = 2
	ClubPhaseGreeting ClubPhase = 3
	ClubPhaseWarmup ClubPhase = 4
	ClubPhaseGathering ClubPhase = 5
	ClubPhaseReady ClubPhase = 6
	ClubPhasePractice ClubPhase = 7
	WashPartUnspecified WashPart = 0
	WashPartSink WashPart = 1
	WashPartWashbasin WashPart = 2
	DoorKindUnspecified DoorKind = 0
	DoorKindDoor DoorKind = 1
	DoorKindKnock DoorKind = 2
	DoorKindLift DoorKind = 3
	PortalOriginNone PortalOrigin = 0
	PortalOriginAvlabariHomeStreet PortalOrigin = 1
	PortalOriginAvlabariVisitorStreet PortalOrigin = 2
	PortalOriginVarketiliHomeStreet PortalOrigin = 3
	PortalOriginVarketiliVisitorStreet PortalOrigin = 4
	SourcePolicyUnspecified SourcePolicy = 0
	SourcePolicyExclusive SourcePolicy = 1
	SourcePolicyPortion SourcePolicy = 2
	CoreOperationUnspecified CoreOperation = 0
	CoreOperationStopMotion CoreOperation = 1
	CoreOperationTransition CoreOperation = 2
	CoreOperationRestChair1 CoreOperation = 3
	CoreOperationWashSink CoreOperation = 4
	LifecycleKindUnspecified LifecycleKind = 0
	LifecycleKindCreated LifecycleKind = 1
	LifecycleKindPlaceCommitted LifecycleKind = 2
	LifecycleKindPaused LifecycleKind = 3
	LifecycleKindResumed LifecycleKind = 4
	LifecycleKindAttached LifecycleKind = 5
	LifecycleKindDetached LifecycleKind = 6
	LifecycleKindProfileEdited LifecycleKind = 7
	LifecycleKindNaturalMidnight LifecycleKind = 8
	LifecycleKindCalendarCorrected LifecycleKind = 9
	ArrivalKindUnspecified ArrivalKind = 0
	ArrivalKindLiteral ArrivalKind = 1
	ArrivalKindRightOfTarget ArrivalKind = 2
	CombatSlotUnspecified CombatSlot = 0
	CombatSlotAttack CombatSlot = 1
	CombatSlotDefense CombatSlot = 2
	CombatMoveUnspecified CombatMove = 0
	CombatMoveDoubleLeg CombatMove = 1
	CombatMoveSingleLeg CombatMove = 2
	CombatMoveBodyLock CombatMove = 3
	CombatMoveSprawl CombatMove = 4
	CombatMoveFrame CombatMove = 5
	CombatMoveHipEscape CombatMove = 6
	CombatMoveClosedGuard CombatMove = 7
	CombatMoveKneeCut CombatMove = 8
	CombatMoveMount CombatMove = 9
	CombatMoveToreando CombatMove = 10
	CombatMoveArmbar CombatMove = 11
	CombatMoveTriangle CombatMove = 12
	CombatMoveScissorSweep CombatMove = 13
	CombatMoveAmericana CombatMove = 14
	CombatMoveKimura CombatMove = 15
	CombatMoveCollarChoke CombatMove = 16
	CombatMoveTechnicalStandUp CombatMove = 17
	CombatMoveKneeShield CombatMove = 18
	CombatMovePosture CombatMove = 19
	CombatMoveBase CombatMove = 20
	CombatMoveElbowTuck CombatMove = 21
	CombatMoveBridge CombatMove = 22
	CombatRoleUnspecified CombatRole = 0
	CombatRoleAttacker CombatRole = 1
	CombatRoleDefender CombatRole = 2
	CombatPhaseUnspecified CombatPhase = 0
	CombatPhaseWindup CombatPhase = 1
	CombatPhaseAction CombatPhase = 2
	CombatPhaseRecovery CombatPhase = 3
	CombatResultUnspecified CombatResult = 0
	CombatResultWon CombatResult = 1
	CombatResultLost CombatResult = 2
	CombatResultDefended CombatResult = 3
	CombatResultEscaped CombatResult = 4
	CombatResultDraw CombatResult = 5
	CombatResultCancelled CombatResult = 6
	CombatResultPractice CombatResult = 7
	CombatPositionStanding CombatPosition = 0
	CombatPositionDown CombatPosition = 1
	CombatPositionGuard CombatPosition = 2
	CombatPositionSideControl CombatPosition = 3
	CombatPositionMount CombatPosition = 4
)

func (v OwnerID) String() string { return string(v) }
func (v RoomID) String() string { return string(v) }
func (v PlaceID) String() string { return string(v) }
func (v SourceID) String() string { return string(v) }
func (v TargetID) String() string { return string(v) }
func (v ItemKind) String() string { return string(v) }
func (v HolderID) String() string { return string(v) }
func (v TrainSeat) String() string { return string(v) }
func ParseOwnerID(value string) (OwnerID, error) {
	if !ownerPattern.MatchString(value) { return "", ErrPolicy }
	return OwnerID(value), nil
}
func ParseRoomID(value string) (RoomID, error) {
	if !validIdentifier(value, 32) { return "", ErrPolicy }
	return RoomID(value), nil
}
func ParsePlaceID(value string) (PlaceID, error) {
	if !validIdentifier(value, 64) { return "", ErrPolicy }
	return PlaceID(value), nil
}
func ParseSourceID(value string) (SourceID, error) {
	if !validIdentifier(value, 40) { return "", ErrPolicy }
	return SourceID(value), nil
}
func ParseTargetID(value string) (TargetID, error) {
	if !validIdentifier(value, 24) { return "", ErrPolicy }
	return TargetID(value), nil
}
func ParseItemKind(value string) (ItemKind, error) {
	if !validIdentifier(value, 16) { return "", ErrPolicy }
	return ItemKind(value), nil
}

type GameplayProfile struct {
	Gender Gender
	Age uint8
	Kimono Kimono
	Belt *Belt
	HomeStop Station
	Floor uint8
}
type BootstrapSeed struct {
	SoloTimeMS float64
	Profile GameplayProfile
	Inventory InventoryState
	ReturnedSources []InventoryEntry
}
type Box struct { X, Y, Width, Height float64 }
type Anchor struct { WorldX, FloorY float64 }
type EntryDetails interface {
	Domain() DomainID
	Item() ItemKind
	Clone() EntryDetails
}
type DomainState interface {
	Domain() DomainID
	Clone() DomainState
}
type InventoryEntry struct {
	Item ItemKind
	SourceID *SourceID
	Details EntryDetails
}
type ItemUse struct { Slot uint8; ElapsedMS uint32 }
type InventoryState struct {
	Slots [4]*InventoryEntry
	Selected *uint8
	Using *ItemUse
}
type ActorState struct {
	WorldX, FloorY float64
	Pose Pose
	Seat *TrainSeat
	Direction Direction
	JumpMS, PushUpMS uint32
	KimonoOn bool
	Running bool
	Outfit Outfit
	Facing Direction
}
type PublicMotion struct {
	Kind MotionKind
	ElapsedMS, DurationMS uint32
	FloorY, SizeShare float64
}
type TargetSpec struct {
	ID TargetID
	Bounds Box
	CenterX, CenterY, Reach float64
	ReachKind ReachKind
	Enabled bool
}
type SeatAnchor struct { Seat TrainSeat; Anchor Anchor }
type SeatState struct {
	Seat TrainSeat
	Occupant OccupantKind
	PublicPlayerID *uint64
	NPC *uint32
	Anchor *Anchor
}
type NpcState struct {
	ID uint32
	Picture string
	WorldX float64
	Seat *TrainSeat
	Motion *PublicMotion
}
type NpcPrototype struct {
	ID uint32
	Picture string
	Spawn Anchor
	Seat *TrainSeat
	Gender Gender
	Age uint8
	DrawingScale float64
}
type TrainSpec struct {
	Route TrainRoute
	OriginGameMS uint64
	PeriodGameMS, LegGameMS, DwellGameMS uint32
}
type JourneyState struct {
	Train string
	CurrentStop Station
	DoorsOpen bool
	NextEventGameMS float64
}
type LiftSpec struct {
	Station Station
	InitialFloor int8
	FloorCount uint8
	FloorRealMS, BoardRealMS uint32
}
type LiftState struct {
	Trip uint64
	FromFloor, ToFloor, CurrentFloor int8
	RemainingMS uint32
	DoorsOpen bool
}
type Place struct {
	ID PlaceID
	Room RoomID
	PrivateOwner *OwnerID
	PeerVisible bool
	Width, FloorY, MinX, MaxX float64
	Targets []TargetSpec
	SeatAnchors []SeatAnchor
	Train *TrainSpec
	NpcPrototypes []NpcPrototype
	Lift *LiftSpec
}
type PlaceState struct {
	Room RoomID
	Instance PlaceID
	Width, FloorY, MinX, MaxX float64
	Targets []TargetSpec
	Seats []SeatState
	NPCs []NpcState
	Journey *JourneyState
	Lift *LiftState
}
type SourceState struct { SourceID SourceID; Owned, Open bool; ReadyAtGameMS *float64 }
type ActivityState struct { ID string; ElapsedMS, Phase, Progress uint32 }
type OwnerSnapshot struct {
	Generation Generation
	Sequence Sequence
	AppliedRequest Request
	Entry Entry
	GameTimeMS float64
	Place PlaceState
	Actor ActorState
	Inventory InventoryState
	Sources []SourceState
	Activities []ActivityState
	Paused bool
	Domains []DomainState
	Profile GameplayProfile
	Core CoreState
}
type OwnerView struct {
	ID OwnerID
	Profile GameplayProfile
	Place Place
	Actor ActorState
	Inventory InventoryState
	Sources []SourceState
	Activities []ActivityState
	Paused bool
	Core CoreState
	Domains []DomainState
}
type WorldTime struct { GameTimeMS float64; ElapsedMS int64; Shared bool }
type WorldView struct { Now time.Time; Calendar WorldTime; Place Place; Occupancy []SeatState }
type SessionView struct { Epoch string; Sequence Sequence; Mode ClockMode; GameTimeMS float64; Generation Generation }
type PublicPlayer struct {
	ID uint64
	X float64
	Pose Pose
	PushUpMS uint32
	Gender Gender
	Age uint8
	Kimono Kimono
	Belt *Belt
	Busy bool
	Seat *TrainSeat
	Motion *PublicMotion
	Combat *PublicCombat
	CombatHold *PublicCombatHold
	Outfit Outfit
	Facing Direction
}
type PublicSnapshot struct { Generation Generation; Sequence Sequence; Entry Entry; Players []PublicPlayer; World *PlaceState }
type Decision struct { Applied bool; Refusal Refusal }
type IntentResult struct { Generation Generation; Request Request; Status IntentStatus; Refusal *Refusal; OwnerSequence Sequence }
type OpenResult struct { Status OpenStatus; Generation Generation; OwnerSequence Sequence }
type SleepState struct { TargetGameMS float64; ElapsedMS, DurationMS uint32; Nap bool }
type RestState struct { Kind RestKind; PreRestX float64; ToiletOpen bool; Sleep *SleepState }
type CookingState struct { Dish CookedDish; ReadyAtGameMS float64 }
type TableUse struct { Dish Dish; ElapsedMS uint32 }
type RestaurantState struct { Step RestaurantStep; Dishes []Dish; LeftMS uint32; Eating *TableUse }
type PracticeState struct { Phase PracticePhase; ElapsedMS uint32; CorrectCount uint8; Feedback PracticeFeedback; Move *BjjMove }
type ClubState struct {
	Phase ClubPhase
	PushUps, RepeatMS uint16
	WarmUpMS uint32
	FromX float64
	GatherMS, GreetingMS uint32
	Practice PracticeState
}
type WashState struct { Part WashPart; ElapsedMS uint32 }
type DoorState struct {
	Kind DoorKind
	Target TargetID
	Destination PlaceID
	ElapsedMS uint32
	FromFloor, ToFloor int8
	Late bool
	Arrival Anchor
	PortalOrigin *PortalOrigin
}
type RetainedTrainArrival struct { Train TrainRoute; OriginGameMS uint64; Stop Station; RemainingOpenGameMS float64; Publishable bool }
type NavigationState struct { Origin PortalOrigin; RetainedTrain *RetainedTrainArrival }
type CombatState struct {
	Attack CombatMove
	Defense CombatMove
	Active *CombatExchange
	Hold *CombatHold
}
type CombatHold struct {
	ID uint64
	PartnerID uint64
	Position CombatPosition
	Top bool
	Attack, Defense *CombatMove
	IdleMS uint32
}
type PublicCombatHold struct {
	ID uint64
	Position CombatPosition
	Top bool
}
type CombatExchange struct {
	ID uint64
	OpponentID *uint64
	Role CombatRole
	Move *CombatMove
	Phase CombatPhase
	ElapsedMS, DurationMS uint32
	Result CombatResult
	IncomingMove *CombatMove
}
type PublicCombat struct {
	ID uint64
	Move *CombatMove
	Phase CombatPhase
	ElapsedMS, DurationMS uint32
	Result CombatResult
	Role CombatRole
}
type CoreState struct {
	Rest RestState
	Holders []HolderID
	Cooking *CookingState
	Restaurant RestaurantState
	Club ClubState
	Wash *WashState
	Transition *DoorState
	Navigation *NavigationState
	Combat *CombatState
}
type WorldSpawn struct { Place Place; Arrival Anchor }
type WorldTransition struct {
	Destination Place
	Arrival Anchor
	Kind DoorKind
	DurationMS uint32
	FromFloor, ToFloor int8
	PortalOrigin PortalOrigin
}
type IWorld interface {
	Initial(GameplayProfile, OwnerID) (WorldSpawn, error)
	Resolve(PlaceID) (Place, error)
	Transition(OwnerView, TargetID, WorldTime) (WorldTransition, error)
}
type ArrivalRule struct { Kind ArrivalKind; Anchor Anchor; Target TargetID; Gap float64 }
type ShopOriginBinding struct { Origin PortalOrigin; Source PlaceID; Portal TargetID; ReturnArrival ArrivalRule }
type ShopWorldBindings struct { Origins [2]ShopOriginBinding; Interior Place; Checkout TargetSpec; EnterArrival ArrivalRule }
type Requirements struct { PublicWorld bool; Domains []DomainID; Intents []IntentKind; Sources []SourceID; ShopWorld *ShopWorldBindings }
type Registration struct { Domain DomainID; Kind IntentKind; Decode func([]byte) (Intent, error); Apply func(*Transaction, Intent) Decision }
type TargetRegistration struct { Domain DomainID; Room RoomID; ID TargetID; Apply func(*Transaction) Decision; Operations []CoreOperation }
type SourceRegistration struct {
	ID SourceID
	Item ItemKind
	Domain DomainID
	Returnable bool
	Create func(OwnerView) (InventoryEntry, error)
	Validate func(InventoryEntry) error
	Policy SourcePolicy
	AfterTake func(*Transaction, InventoryEntry) error
	BeforeReturn func(*Transaction, InventoryEntry) error
	RestoreReturned func(*Transaction, InventoryEntry) error
}
type DomainRegistration struct {
	ID DomainID
	Validate func(DomainState) error
	ValidateOwner func(OwnerView) error
	Advance func(*Transaction, time.Duration) Decision
	Initialize func(OwnerView) (DomainState, error)
	Gate func(OwnerView, WorldView, Intent) Refusal
	ProjectMotion func(OwnerView, WorldView) *PublicMotion
	Lifecycle func(*Transaction, DomainLifecycle) Decision
}
type DomainLifecycle struct { Kind LifecycleKind; Before *OwnerView; CalendarBefore WorldTime }
type ActiveTime struct { Real time.Duration; WorldMS float64 }
type ClubPolicyRegistration struct {
	Domain DomainID
	Allow func(OwnerView, ClubAction) Decision
	Busy func(OwnerView) bool
	Resting func(OwnerView) bool
}
type IClock interface { Now() time.Time; Ticks() <-chan time.Time }
type OpenRequest interface { OpenKind() OpenKind }
type CreateRequest struct { Seed BootstrapSeed; StartNonce [32]byte }
type ResumeRequest struct { Credential [32]byte; ConfirmedSequence Sequence }
func (v CreateRequest) OpenKind() OpenKind { return OpenKindCreate }
func (v ResumeRequest) OpenKind() OpenKind { return OpenKindResume }
type OpenReply struct { Result OpenResult; Session *SessionView; Owner *OwnerSnapshot; Credential *[32]byte }
type FiveEvent struct { Entry Entry; From uint64; Generation Generation; PublicSequence Sequence }
type Delivery struct { Session *SessionView; Owner *OwnerSnapshot; Public *PublicSnapshot; Fives []FiveEvent }
type Commit struct { Result IntentResult; Owner OwnerSnapshot; Notify []ConnectionID }
type RosterEntry struct { ID uint64; Name string }
type RosterPage struct { Generation Generation; RequestID uint64; Players []RosterEntry; NextAfterID uint64 }
