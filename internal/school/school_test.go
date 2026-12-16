package school_test

import (
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"github.com/sadensmol/game_gladius/internal/school"
	"github.com/sadensmol/game_gladius/internal/world"
	"google.golang.org/protobuf/proto"
)

type testClock struct {
	mu  sync.Mutex
	now time.Time
	ch  chan time.Time
}

func newTestClock() *testClock {
	return &testClock{now: time.Unix(1_800_000_000, 0), ch: make(chan time.Time)}
}

func (c *testClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *testClock) Ticks() <-chan time.Time { return c.ch }

func (c *testClock) Advance(d time.Duration) {
	c.mu.Lock()
	c.now = c.now.Add(d)
	c.mu.Unlock()
}

func schoolStateOf(t *testing.T, owner gameplay.OwnerSnapshot) school.State {
	t.Helper()
	for _, d := range owner.Domains {
		if s, ok := d.(school.State); ok {
			return s
		}
	}
	t.Fatal("school state missing")
	return school.State{}
}

func submit(t *testing.T, rt *gameplay.Runtime, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, body gameplay.Intent) gameplay.IntentResult {
	t.Helper()
	commit, err := rt.Submit(conn, gameplay.IntentEnvelope{
		Generation: owner.Generation,
		Request:    owner.AppliedRequest + 1,
		Entry:      owner.Entry,
		Body:       body,
	})
	if err != nil {
		t.Fatalf("submit %T: %v", body, err)
	}
	*owner = commit.Owner
	return commit.Result
}

func walkTo(t *testing.T, rt *gameplay.Runtime, clock *testClock, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, targetX float64) {
	t.Helper()
	for i := 0; i < 60; i++ {
		diff := targetX - owner.Actor.WorldX
		if diff > -60 && diff < 60 {
			submit(t, rt, conn, owner, gameplay.MoveIntent{Direction: gameplay.DirectionStill})
			return
		}
		dir := gameplay.DirectionRight
		if diff < 0 {
			dir = gameplay.DirectionLeft
		}
		submit(t, rt, conn, owner, gameplay.MoveIntent{Direction: dir})
		clock.Advance(200 * time.Millisecond)
		submit(t, rt, conn, owner, gameplay.MoveIntent{Direction: gameplay.DirectionStill})
	}
	t.Fatalf("failed to reach %.1f from %.1f", targetX, owner.Actor.WorldX)
}

func doorStep(t *testing.T, rt *gameplay.Runtime, clock *testClock, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, id gameplay.TargetID, wait time.Duration) {
	t.Helper()
	for _, tgt := range owner.Place.Targets {
		if tgt.ID == id {
			walkTo(t, rt, clock, conn, owner, tgt.CenterX)
			res := submit(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: id})
			if res.Status != gameplay.IntentStatusApplied {
				t.Fatalf("door %s refused: %+v", id, res)
			}
			clock.Advance(wait)
			del, err := rt.Delivery(conn)
			if err != nil || del.Owner == nil {
				t.Fatalf("delivery %s: %v", id, err)
			}
			*owner = *del.Owner
			return
		}
	}
	t.Fatalf("door %s not found in %s", id, owner.Place.Room)
}

func TestSchoolCodecsAndDecoders(t *testing.T) {
	if err := school.Register(nil); !errors.Is(err, gameplay.ErrPolicy) {
		t.Fatalf("expected ErrPolicy on nil runtime, got %v", err)
	}
	if len(school.IntentCodecs()) != 8 {
		t.Fatalf("expected 8 school intent codecs")
	}
	ownerCodecs := school.OwnerCodecs()
	if len(ownerCodecs) != 1 {
		t.Fatalf("expected 1 owner codec")
	}
	day := uint64(1)
	comp := uint32(2)
	li := uint32(1)
	ai := uint32(0)
	cc := uint32(1)
	mv := gameplay.BjjMoveFrame
	el := 500.0
	st := school.State{
		Revision: 3, ProgrammeDay: &day, Arrival: 2, Completed: &comp,
		Area: 3, ReturnRoute: 2, EntryArea: 2, Phase: 6,
		LessonIndex: &li, AnswerIndex: &ai, CorrectCount: &cc, Move: &mv, ElapsedMS: &el,
		RevisionMode: true, Serving: false,
	}
	encoded, err := ownerCodecs[0].Encode(st)
	if err != nil {
		t.Fatalf("encode: %v", err)
	}
	decoded, err := ownerCodecs[0].Decode(encoded)
	if err != nil || decoded.(school.State).Revision != 3 {
		t.Fatalf("decode: %+v %v", decoded, err)
	}
	if _, err := ownerCodecs[0].Decode(nil); !errors.Is(err, gameplay.ErrPolicy) {
		t.Fatalf("expected ErrPolicy on nil decode")
	}

	rt := gameplay.NewWithClock(newTestClock())
	t.Cleanup(func() { _ = rt.Close() })
	if err := school.Register(rt); err != nil {
		t.Fatalf("register: %v", err)
	}
	regs := map[gameplay.IntentKind]gameplay.Registration{}
	for _, r := range rt.Registrations() {
		regs[r.Kind] = r
	}
	// exercise every decoder with valid and invalid payloads
	b, _ := proto.Marshal(&meetv2.SchoolUseTarget{ExpectedRevision: 1, TargetId: "classroomA"})
	if _, err := regs[gameplay.IntentKindSchoolUseTarget].Decode(b); err != nil {
		t.Fatalf("decode useTarget: %v", err)
	}
	b, _ = proto.Marshal(&meetv2.SchoolUseTarget{ExpectedRevision: 0, TargetId: "classroomA"})
	if _, err := regs[gameplay.IntentKindSchoolUseTarget].Decode(b); err == nil {
		t.Fatalf("expected error on rev 0")
	}
	ans := uint32(1)
	b, _ = proto.Marshal(&meetv2.SchoolAnswer{ExpectedRevision: 2, AnswerIndex: &ans})
	if _, err := regs[gameplay.IntentKindSchoolAnswer].Decode(b); err != nil {
		t.Fatalf("decode answer: %v", err)
	}
	b, _ = proto.Marshal(&meetv2.SchoolContinue{ExpectedRevision: 2})
	if _, err := regs[gameplay.IntentKindSchoolContinue].Decode(b); err != nil {
		t.Fatalf("decode continue: %v", err)
	}
	b, _ = proto.Marshal(&meetv2.SchoolChoose{ExpectedRevision: 2, Move: meetv2.BjjMove_BJJ_MOVE_FRAME})
	if _, err := regs[gameplay.IntentKindSchoolChoose].Decode(b); err != nil {
		t.Fatalf("decode choose: %v", err)
	}
	b, _ = proto.Marshal(&meetv2.SchoolReplay{ExpectedRevision: 2})
	if _, err := regs[gameplay.IntentKindSchoolReplay].Decode(b); err != nil {
		t.Fatalf("decode replay: %v", err)
	}
	b, _ = proto.Marshal(&meetv2.SchoolClose{ExpectedRevision: 2})
	if _, err := regs[gameplay.IntentKindSchoolClose].Decode(b); err != nil {
		t.Fatalf("decode close: %v", err)
	}
	b, _ = proto.Marshal(&meetv2.SchoolServe{ExpectedRevision: 2, Snack: meetv2.SchoolSnack_SCHOOL_SNACK_APPLE})
	if _, err := regs[gameplay.IntentKindSchoolServe].Decode(b); err != nil {
		t.Fatalf("decode serve: %v", err)
	}
	b, _ = proto.Marshal(&meetv2.SchoolReview{ExpectedRevision: 2})
	if _, err := regs[gameplay.IntentKindSchoolReview].Decode(b); err != nil {
		t.Fatalf("decode review: %v", err)
	}
}

func TestSchoolFullLessonCafeAndMidnightLifecycle(t *testing.T) {
	clock := newTestClock()
	rt := gameplay.NewWithClock(clock)
	t.Cleanup(func() { _ = rt.Close() })
	if err := meet.RegisterCore(rt); err != nil {
		t.Fatalf("core: %v", err)
	}
	if err := rt.SetWorld(world.New()); err != nil {
		t.Fatalf("world: %v", err)
	}
	if err := school.Register(rt); err != nil {
		t.Fatalf("school: %v", err)
	}
	if err := rt.Seal(); err != nil {
		t.Fatalf("seal: %v", err)
	}
	conn, err := rt.ReserveConnection()
	if err != nil {
		t.Fatalf("reserve: %v", err)
	}
	var nonce [32]byte
	nonce[0] = 9
	belt := gameplay.BeltWhite
	reply, err := rt.Open(conn, gameplay.CreateRequest{
		Seed: gameplay.BootstrapSeed{
			SoloTimeMS: 860_000, // Monday 14:20
			Profile: gameplay.GameplayProfile{
				Gender: gameplay.GenderGirl, Age: 20, Kimono: gameplay.KimonoBlack,
				Belt: &belt, HomeStop: gameplay.StationAvlabari, Floor: 1,
			},
		},
		StartNonce: nonce,
	})
	if err != nil || reply.Owner == nil {
		t.Fatalf("open: %+v %v", reply, err)
	}
	owner := *reply.Owner

	// travel to avlabari school98 hall
	doorStep(t, rt, clock, conn, &owner, "toiletDoor", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, &owner, 662)
	submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "wardrobe"})
	submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "kimono"})
	doorStep(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	doorStep(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	doorStep(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	doorStep(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, &owner, 662)
	submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "door"})
	clock.Advance(1000 * time.Millisecond)
	del, _ := rt.Delivery(conn)
	owner = *del.Owner
	submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "door"})
	clock.Advance(1500 * time.Millisecond)
	del, _ = rt.Delivery(conn)
	owner = *del.Owner
	doorStep(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	doorStep(t, rt, clock, conn, &owner, "school", 500*time.Millisecond)

	// enter classroomA via SchoolUseTarget
	st := schoolStateOf(t, owner)
	walkTo(t, rt, clock, conn, &owner, 300)
	if res := submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "classroomA"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("enter classroomA: %+v", res)
	}
	clock.Advance(500 * time.Millisecond)
	del, _ = rt.Delivery(conn)
	owner = *del.Owner

	// approach teacher, wrong answer -> continue -> right answer -> continue -> replay -> drill complete -> review -> close
	walkTo(t, rt, clock, conn, &owner, 580)
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "teacher"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("teacher: %+v", res)
	}
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.AnswerIntent{ExpectedRevision: st.Revision, AnswerIndex: 1}) // wrong
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.ContinueIntent{ExpectedRevision: st.Revision}) // back to question
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.AnswerIntent{ExpectedRevision: st.Revision, AnswerIndex: 0}) // correct
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.ContinueIntent{ExpectedRevision: st.Revision}) // demonstrating
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.ReplayIntent{ExpectedRevision: st.Revision})
	clock.Advance(5400 * time.Millisecond)
	del, _ = rt.Delivery(conn)
	owner = *del.Owner
	// wrong move resets count, then 3 correct moves complete lesson 0
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.ChooseIntent{ExpectedRevision: st.Revision, Move: gameplay.BjjMoveBridge})
	for _, mv := range []gameplay.BjjMove{gameplay.BjjMoveFrame, gameplay.BjjMoveHipEscape, gameplay.BjjMoveTechnicalStandUp} {
		st = schoolStateOf(t, owner)
		if res := submit(t, rt, conn, &owner, school.ChooseIntent{ExpectedRevision: st.Revision, Move: mv}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("choose move %d: %+v", mv, res)
		}
		clock.Advance(1500 * time.Millisecond)
		del, _ = rt.Delivery(conn)
		owner = *del.Owner
	}
	st = schoolStateOf(t, owner)
	if st.Completed == nil || *st.Completed != 1 {
		t.Fatalf("expected Completed=1, got %+v", st)
	}
	submit(t, rt, conn, &owner, school.CloseIntent{ExpectedRevision: st.Revision})
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.ReviewIntent{ExpectedRevision: st.Revision}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("review: %+v", res)
	}
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.CloseIntent{ExpectedRevision: st.Revision})

	// go back to hall -> cafe -> counter/serve/seat/sink -> hall -> street
	walkTo(t, rt, clock, conn, &owner, 85)
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "hall"})
	clock.Advance(500 * time.Millisecond)
	del, _ = rt.Delivery(conn)
	owner = *del.Owner

	walkTo(t, rt, clock, conn, &owner, 700)
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "cafe"})
	clock.Advance(500 * time.Millisecond)
	del, _ = rt.Delivery(conn)
	owner = *del.Owner

	walkTo(t, rt, clock, conn, &owner, 345)
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "counter"})
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.ServeIntent{ExpectedRevision: st.Revision, Snack: uint32(meetv2.SchoolSnack_SCHOOL_SNACK_APPLE)}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("serve apple: %+v", res)
	}
	walkTo(t, rt, clock, conn, &owner, 555)
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "seat"})
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "seat"})
	walkTo(t, rt, clock, conn, &owner, 700)
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "sink"})
	clock.Advance(2000 * time.Millisecond)
	del, _ = rt.Delivery(conn)
	owner = *del.Owner

	// exit cafe -> hall -> street
	walkTo(t, rt, clock, conn, &owner, 85)
	st = schoolStateOf(t, owner)
	submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "hall"})
	clock.Advance(500 * time.Millisecond)
	del, _ = rt.Delivery(conn)
	owner = *del.Owner
	doorStep(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	if owner.Place.Room != "street" {
		t.Fatalf("expected return to street, got %s", owner.Place.Room)
	}
}
