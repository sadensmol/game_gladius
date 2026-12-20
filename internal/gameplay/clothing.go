package gameplay

type Outfit uint8

const (
	OutfitUnspecified Outfit = iota
	OutfitHome
	OutfitKimono
	OutfitSchoolUniform
)

func (a ActorState) EffectiveOutfit() Outfit {
	return OutfitUnspecified
}

func (o Outfit) CanGoOutside() bool {
	return false
}

func (o Outfit) CanEnterSchool() bool {
	return false
}

func (o Outfit) CanTrain() bool {
	return false
}

func (o Outfit) CanFight() bool {
	return false
}
