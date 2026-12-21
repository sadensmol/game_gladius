package gameplay

type Outfit uint8

const (
	OutfitUnspecified Outfit = iota
	OutfitHome
	OutfitKimono
	OutfitSchoolUniform
)

func (a ActorState) EffectiveOutfit() Outfit {
	if a.Outfit != OutfitUnspecified {
		return a.Outfit
	}
	if a.KimonoOn {
		return OutfitKimono
	}
	return OutfitHome
}

func (o Outfit) CanGoOutside() bool {
	return o == OutfitKimono || o == OutfitSchoolUniform
}

func (o Outfit) CanEnterSchool() bool {
	return o == OutfitSchoolUniform
}

func (o Outfit) CanTrain() bool {
	return o == OutfitKimono
}

func (o Outfit) CanFight() bool {
	return o == OutfitKimono
}
