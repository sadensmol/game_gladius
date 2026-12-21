package gameplay

const (
	IntentKindUnspecified IntentKind = 0
	IntentKindMove IntentKind = 10
	IntentKindJump IntentKind = 11
	IntentKindUseTarget IntentKind = 12
	IntentKindSit IntentKind = 13
	IntentKindStand IntentKind = 14
	IntentKindSelectSlot IntentKind = 15
	IntentKindUseSelected IntentKind = 16
	IntentKindPause IntentKind = 17
	IntentKindResume IntentKind = 18
	IntentKindEditProfile IntentKind = 19
	IntentKindReturnSource IntentKind = 40
	IntentKindGiveFive IntentKind = 41
	IntentKindRestaurant IntentKind = 42
	IntentKindClub IntentKind = 43
	IntentKindCombatSelect IntentKind = 44
	IntentKindCombatUse IntentKind = 45
	IntentKindShopBuy IntentKind = 50
	IntentKindShopReturn IntentKind = 51
	IntentKindSchoolUseTarget IntentKind = 60
	IntentKindSchoolAnswer IntentKind = 61
	IntentKindSchoolContinue IntentKind = 62
	IntentKindSchoolChoose IntentKind = 63
	IntentKindSchoolReplay IntentKind = 64
	IntentKindSchoolClose IntentKind = 65
	IntentKindSchoolServe IntentKind = 66
	IntentKindSchoolReview IntentKind = 67
	IntentKindHydrationDrink IntentKind = 70
	IntentKindHydrationRefill IntentKind = 71
	IntentKindHydrationSuspend IntentKind = 72
	IntentKindHydrationContinue IntentKind = 73
)

type Intent interface { Kind() IntentKind }
type IntentEnvelope struct { Generation Generation; Request Request; Entry Entry; Body Intent }
type MoveIntent struct { Direction Direction; Running bool }
type JumpIntent struct{}
type UseTargetIntent struct { TargetID TargetID }
type SitIntent struct { Seat TrainSeat }
type StandIntent struct{}
type SelectSlotIntent struct { Slot uint8 }
type UseSelectedIntent struct { Action SelectedAction }
type PauseIntent struct{}
type ResumeIntent struct{}
type EditProfileIntent struct { Profile GameplayProfile }
type ReturnSourceIntent struct { SourceID SourceID }
type GiveFiveIntent struct { To uint64 }
type RestaurantIntent struct { Action RestaurantAction; Dish *Dish }
type ClubIntent struct { Action ClubAction; Move *BjjMove }
type CombatSelectIntent struct { Slot CombatSlot; Move CombatMove }
type CombatUseIntent struct { Slot CombatSlot; TargetID *uint64 }

func (v MoveIntent) Kind() IntentKind { return IntentKindMove }
func (v JumpIntent) Kind() IntentKind { return IntentKindJump }
func (v UseTargetIntent) Kind() IntentKind { return IntentKindUseTarget }
func (v SitIntent) Kind() IntentKind { return IntentKindSit }
func (v StandIntent) Kind() IntentKind { return IntentKindStand }
func (v SelectSlotIntent) Kind() IntentKind { return IntentKindSelectSlot }
func (v UseSelectedIntent) Kind() IntentKind { return IntentKindUseSelected }
func (v PauseIntent) Kind() IntentKind { return IntentKindPause }
func (v ResumeIntent) Kind() IntentKind { return IntentKindResume }
func (v EditProfileIntent) Kind() IntentKind { return IntentKindEditProfile }
func (v ReturnSourceIntent) Kind() IntentKind { return IntentKindReturnSource }
func (v GiveFiveIntent) Kind() IntentKind { return IntentKindGiveFive }
func (v RestaurantIntent) Kind() IntentKind { return IntentKindRestaurant }
func (v ClubIntent) Kind() IntentKind { return IntentKindClub }
func (v CombatSelectIntent) Kind() IntentKind { return IntentKindCombatSelect }
func (v CombatUseIntent) Kind() IntentKind { return IntentKindCombatUse }
