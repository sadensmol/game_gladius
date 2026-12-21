package gameplay

import "math"

type courseMember struct { gender Gender; age uint8; x float64; y float64; number int }
type coursePoint struct { x float64; y float64 }

func warmupCourse(profile GameplayProfile, fromX, doorX, elapsed float64) (float64, float64) {
	members := []courseMember{{gender: profile.Gender, age: profile.Age, x: fromX, y: 580},
		{gender: GenderGirl, age: 7, x: doorX, y: 525, number: 1}, {gender: GenderBoy, age: 12, x: doorX, y: 525, number: 2},
		{gender: GenderGirl, age: 25, x: doorX, y: 525, number: 3}, {gender: GenderBoy, age: 40, x: doorX, y: 525, number: 4}}
	var durations [5]float64
	var player [5]float64
	for _, member := range members {
		speed := walkSpeed(GameplayProfile{Gender: member.gender, Age: member.age})
		angle := math.Pi/10
		if member.number != 0 { angle += math.Pi/5*float64(5-member.number) }
		circle := coursePoint{x: 400+250*math.Cos(angle), y: 525+45*math.Sin(angle)}
		row := coursePoint{x: 170+45*float64(member.number), y: 580-7*float64(member.number)}
		delay := 0.0
		if member.number != 0 { delay = 1000+float64(member.number-1)*800 }
		course := [5]float64{delay+math.Hypot(circle.x-member.x, circle.y-member.y)/speed*1000,
			2080/(1.5*speed)*1000, math.Hypot(circle.x-row.x, circle.y-row.y)/speed*1000,
			300/(.8*speed)*1000+float64(4-member.number)*500, 300/(.8*speed)*1000+float64(member.number)*500}
		for index, duration := range course { durations[index] = math.Max(durations[index], duration) }
		if member.number == 0 { player = course }
	}
	angle := math.Pi/10
	circle := coursePoint{x: 400+250*math.Cos(angle), y: 525+45*math.Sin(angle)}
	total := 0.0
	for _, duration := range durations { total += duration }
	remaining := elapsed
	for stage, duration := range durations {
		if remaining >= duration { remaining -= duration; continue }
		fraction := math.Min(1, remaining/player[stage])
		switch stage {
		case 0: return fromX+(circle.x-fromX)*fraction, total
		case 1: return 400+250*math.Cos(angle+4*math.Pi*fraction), total
		case 2: return circle.x+(170-circle.x)*fraction, total
		case 3: return 170+300*math.Max(0, math.Min(1, (remaining-2000)/(player[3]-2000))), total
		case 4: return 470-300*fraction, total
		}
	}
	return 170, total
}

func advanceClub(t *Transaction, delta uint32) {
	if t.state.Place.Room != "club" { return }
	if !t.state.Actor.EffectiveOutfit().CanTrain() { return }
	club := &t.state.Core.Club
	if delta == 0 { return }
	if club.RepeatMS > 0 { club.RepeatMS -= uint16(min(delta, uint32(club.RepeatMS))) }
	if club.Phase == ClubPhasePenalty {
		if club.RepeatMS > 0 { t.state.Actor.PushUpMS = uint32(600-club.RepeatMS) } else { t.state.Actor.PushUpMS = 0 }
		if club.PushUps >= 100 && club.RepeatMS == 0 { club.Phase = ClubPhaseGreeting; club.FromX = t.state.Actor.WorldX; t.state.Actor.Pose = PoseStand } else { return }
	}
	if club.Phase == ClubPhaseGreeting || club.Phase == ClubPhaseWarmup {
		origin := math.Max(0, t.state.Place.Width-800)
		doorX := 0.0
		foundDoor := false
		if instance := t.runtime.instances[t.state.Place.Instance]; instance != nil {
			for _, target := range instance.place.Targets { if target.ID == "door" { doorX = target.Bounds.X+target.Bounds.Width/2-origin; foundDoor = true } }
		}
		if !foundDoor { t.err = ErrInternal; return }
		club.WarmUpMS += min(delta, 604800000-club.WarmUpMS)
		club.GreetingMS = min(uint32(1800), club.GreetingMS+min(delta, 1800))
		position, duration := warmupCourse(t.state.Profile, club.FromX-origin, doorX, float64(club.WarmUpMS))
		t.state.Actor.WorldX = origin+position
		club.Phase = ClubPhaseWarmup
		if float64(club.WarmUpMS) < duration { return }
		club.Phase = ClubPhaseGathering
		club.GatherMS = uint32(float64(club.WarmUpMS)-duration)
		delta = 0
	}
	if club.Phase == ClubPhaseGathering {
		club.GatherMS += min(delta, 604800000-club.GatherMS)
		if club.GatherMS >= 1800 { club.Phase = ClubPhaseReady }
	}
	if club.Phase == ClubPhasePractice {
		practice := &club.Practice
		if practice.Phase == PracticePhaseDemonstrating {
			practice.ElapsedMS += min(delta, 5400-practice.ElapsedMS)
			if practice.ElapsedMS >= 5400 { *practice = PracticeState{Phase: PracticePhaseChoosing, Feedback: PracticeFeedbackReady} }
		} else if practice.Phase == PracticePhaseMoving {
			practice.ElapsedMS += min(delta, 1500-practice.ElapsedMS)
			if practice.ElapsedMS >= 1500 {
				phase := PracticePhaseChoosing
				if practice.CorrectCount >= 3 { phase = PracticePhaseComplete }
				*practice = PracticeState{Phase: phase, CorrectCount: practice.CorrectCount, Feedback: PracticeFeedbackReady}
			}
		}
	}
}
