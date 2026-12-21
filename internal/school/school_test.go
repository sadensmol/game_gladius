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

func deliver(t *testing.T, rt *gameplay.Runtime, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot) {
	t.Helper()
	del, err := rt.Delivery(conn)
	if err != nil || del.Owner == nil {
		t.Fatalf("delivery failed: del=%+v err=%v", del, err)
	}
	*owner = *del.Owner
}

func walkTo(t *testing.T, rt *gameplay.Runtime, clock *testClock, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, targetX float64) {
	t.Helper()
	for range 60 {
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
			deliver(t, rt, conn, owner)
			return
		}
	}
	t.Fatalf("door %s not found in %s", id, owner.Place.Room)
}

func mustMarshal(t *testing.T, msg proto.Message) []byte {
	t.Helper()
	b, err := proto.Marshal(msg)
	if err != nil {
		t.Fatalf("marshal %T: %v", msg, err)
	}
	return b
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
	if err != nil {
		t.Fatalf("decode: %v", err)
	}
	got, ok := decoded.(school.State)
	if !ok || got.Revision != 3 || got.ProgrammeDay == nil || *got.ProgrammeDay != 1 ||
		got.Arrival != 2 || got.Completed == nil || *got.Completed != 2 ||
		got.Area != 3 || got.ReturnRoute != 2 || got.EntryArea != 2 || got.Phase != 6 ||
		got.LessonIndex == nil || *got.LessonIndex != 1 ||
		got.AnswerIndex == nil || *got.AnswerIndex != 0 ||
		got.CorrectCount == nil || *got.CorrectCount != 1 ||
		got.Move == nil || *got.Move != gameplay.BjjMoveFrame ||
		got.ElapsedMS == nil || *got.ElapsedMS != 500.0 ||
		!got.RevisionMode || got.Serving {
		t.Fatalf("decoded state mismatch: got %+v want %+v", got, st)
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

	ans := uint32(1)
	badAns := uint32(3)
	decoderCases := []struct {
		kind    gameplay.IntentKind
		valid   proto.Message
		want    gameplay.Intent
		invalid proto.Message
	}{
		{
			kind:    gameplay.IntentKindSchoolUseTarget,
			valid:   &meetv2.SchoolUseTarget{ExpectedRevision: 1, TargetId: "classroomA"},
			want:    school.UseTargetIntent{ExpectedRevision: 1, TargetID: "classroomA"},
			invalid: &meetv2.SchoolUseTarget{ExpectedRevision: 0, TargetId: "classroomA"},
		},
		{
			kind:    gameplay.IntentKindSchoolAnswer,
			valid:   &meetv2.SchoolAnswer{ExpectedRevision: 2, AnswerIndex: &ans},
			want:    school.AnswerIntent{ExpectedRevision: 2, AnswerIndex: 1},
			invalid: &meetv2.SchoolAnswer{ExpectedRevision: 2, AnswerIndex: &badAns},
		},
		{
			kind:    gameplay.IntentKindSchoolContinue,
			valid:   &meetv2.SchoolContinue{ExpectedRevision: 2},
			want:    school.ContinueIntent{ExpectedRevision: 2},
			invalid: &meetv2.SchoolContinue{ExpectedRevision: 0},
		},
		{
			kind:    gameplay.IntentKindSchoolChoose,
			valid:   &meetv2.SchoolChoose{ExpectedRevision: 2, Move: meetv2.BjjMove_BJJ_MOVE_FRAME},
			want:    school.ChooseIntent{ExpectedRevision: 2, Move: gameplay.BjjMoveFrame},
			invalid: &meetv2.SchoolChoose{ExpectedRevision: 2, Move: meetv2.BjjMove_BJJ_MOVE_UNSPECIFIED},
		},
		{
			kind:    gameplay.IntentKindSchoolReplay,
			valid:   &meetv2.SchoolReplay{ExpectedRevision: 2},
			want:    school.ReplayIntent{ExpectedRevision: 2},
			invalid: &meetv2.SchoolReplay{ExpectedRevision: 0},
		},
		{
			kind:    gameplay.IntentKindSchoolClose,
			valid:   &meetv2.SchoolClose{ExpectedRevision: 2},
			want:    school.CloseIntent{ExpectedRevision: 2},
			invalid: &meetv2.SchoolClose{ExpectedRevision: 0},
		},
		{
			kind:    gameplay.IntentKindSchoolServe,
			valid:   &meetv2.SchoolServe{ExpectedRevision: 2, Snack: meetv2.SchoolSnack_SCHOOL_SNACK_APPLE},
			want:    school.ServeIntent{ExpectedRevision: 2, Snack: uint32(meetv2.SchoolSnack_SCHOOL_SNACK_APPLE)},
			invalid: &meetv2.SchoolServe{ExpectedRevision: 2, Snack: meetv2.SchoolSnack_SCHOOL_SNACK_UNSPECIFIED},
		},
		{
			kind:    gameplay.IntentKindSchoolReview,
			valid:   &meetv2.SchoolReview{ExpectedRevision: 2},
			want:    school.ReviewIntent{ExpectedRevision: 2},
			invalid: &meetv2.SchoolReview{ExpectedRevision: 0},
		},
	}
	for _, tc := range decoderCases {
		reg, ok := regs[tc.kind]
		if !ok {
			t.Fatalf("missing school registration for kind %d", tc.kind)
		}
		gotIntent, err := reg.Decode(mustMarshal(t, tc.valid))
		if err != nil {
			t.Fatalf("decode kind %d valid: %v", tc.kind, err)
		}
		if gotIntent != tc.want {
			t.Fatalf("decode kind %d mismatch: got %#v want %#v", tc.kind, gotIntent, tc.want)
		}
		if _, err := reg.Decode(mustMarshal(t, tc.invalid)); !errors.Is(err, gameplay.ErrPolicy) {
			t.Fatalf("expected ErrPolicy for invalid kind %d payload, got %v", tc.kind, err)
		}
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

	doorStep(t, rt, clock, conn, &owner, "toiletDoor", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, &owner, 662)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "wardrobe"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("wardrobe: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "schoolUniform"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("school uniform: %+v", res)
	}
	doorStep(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	doorStep(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	doorStep(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	doorStep(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, &owner, 662)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "door"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("summon lift: %+v", res)
	}
	clock.Advance(1000 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "door"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("ride lift: %+v", res)
	}
	clock.Advance(2000 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	doorStep(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	doorStep(t, rt, clock, conn, &owner, "school", 500*time.Millisecond)

	st := schoolStateOf(t, owner)
	walkTo(t, rt, clock, conn, &owner, 300)
	if res := submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "classroomA"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("enter classroomA: %+v", res)
	}
	clock.Advance(500 * time.Millisecond)
	deliver(t, rt, conn, &owner)

	walkTo(t, rt, clock, conn, &owner, 580)
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "teacher"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("teacher: %+v", res)
	}
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.AnswerIntent{ExpectedRevision: st.Revision, AnswerIndex: 1}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("wrong answer: %+v", res)
	}
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.ContinueIntent{ExpectedRevision: st.Revision}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("continue after wrong answer: %+v", res)
	}
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.AnswerIntent{ExpectedRevision: st.Revision, AnswerIndex: 0}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("correct answer: %+v", res)
	}
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.ContinueIntent{ExpectedRevision: st.Revision}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("continue to drill: %+v", res)
	}
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.ReplayIntent{ExpectedRevision: st.Revision}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("replay drill: %+v", res)
	}
	clock.Advance(5400 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.ChooseIntent{ExpectedRevision: st.Revision, Move: gameplay.BjjMoveBridge}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("wrong move: %+v", res)
	}
	for _, mv := range []gameplay.BjjMove{gameplay.BjjMoveFrame, gameplay.BjjMoveHipEscape, gameplay.BjjMoveTechnicalStandUp} {
		st = schoolStateOf(t, owner)
		if res := submit(t, rt, conn, &owner, school.ChooseIntent{ExpectedRevision: st.Revision, Move: mv}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("choose move %d: %+v", mv, res)
		}
		clock.Advance(1500 * time.Millisecond)
		deliver(t, rt, conn, &owner)
	}
	st = schoolStateOf(t, owner)
	if st.Completed == nil || *st.Completed != 1 {
		t.Fatalf("expected Completed=1, got %+v", st)
	}
	if res := submit(t, rt, conn, &owner, school.CloseIntent{ExpectedRevision: st.Revision}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("close after completion: %+v", res)
	}
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.ReviewIntent{ExpectedRevision: st.Revision}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("review: %+v", res)
	}
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.CloseIntent{ExpectedRevision: st.Revision}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("close review: %+v", res)
	}

	walkTo(t, rt, clock, conn, &owner, 85)
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "hall"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("return to hall: %+v", res)
	}
	clock.Advance(500 * time.Millisecond)
	deliver(t, rt, conn, &owner)

	walkTo(t, rt, clock, conn, &owner, 700)
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "cafe"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("enter cafe: %+v", res)
	}
	clock.Advance(500 * time.Millisecond)
	deliver(t, rt, conn, &owner)

	walkTo(t, rt, clock, conn, &owner, 345)
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "counter"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("cafe counter: %+v", res)
	}
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.ServeIntent{ExpectedRevision: st.Revision, Snack: uint32(meetv2.SchoolSnack_SCHOOL_SNACK_APPLE)}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("serve apple: %+v", res)
	}
	walkTo(t, rt, clock, conn, &owner, 555)
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "seat"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("sit in cafe: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.StandIntent{}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("stand from cafe seat via StandIntent: %+v", res)
	}
	walkTo(t, rt, clock, conn, &owner, 700)
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "sink"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("wash at cafe sink: %+v", res)
	}
	clock.Advance(2000 * time.Millisecond)
	deliver(t, rt, conn, &owner)

	clock.Advance(30 * time.Minute)
	deliver(t, rt, conn, &owner)
	afterMidnight := schoolStateOf(t, owner)
	if afterMidnight.ProgrammeDay == nil || *afterMidnight.ProgrammeDay != 1 || afterMidnight.Completed != nil && *afterMidnight.Completed != 0 {
		t.Fatalf("expected midnight rollover to reset daily programme, got %+v", afterMidnight)
	}

	walkTo(t, rt, clock, conn, &owner, 85)
	st = schoolStateOf(t, owner)
	if res := submit(t, rt, conn, &owner, school.UseTargetIntent{ExpectedRevision: st.Revision, TargetID: "hall"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("cafe to hall: %+v", res)
	}
	clock.Advance(500 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	doorStep(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	if owner.Place.Room != "street" {
		t.Fatalf("expected return to street, got %s", owner.Place.Room)
	}
}
