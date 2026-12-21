package gameplay_test

import (
	"testing"
	"time"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/hydration"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/school"
	"github.com/sadensmol/game_gladius/internal/shop"
	"github.com/sadensmol/game_gladius/internal/world"
)

func newFullRuntime(t *testing.T) (*gameplay.Runtime, *testClock) {
	t.Helper()
	clock := newTestClock()
	rt := gameplay.NewWithClock(clock)
	t.Cleanup(func() { _ = rt.Close() })
	if err := meet.RegisterCore(rt); err != nil {
		t.Fatalf("register core: %v", err)
	}
	if err := rt.SetWorld(world.New()); err != nil {
		t.Fatalf("set world: %v", err)
	}
	if err := hydration.Register(rt); err != nil {
		t.Fatalf("register hydration: %v", err)
	}
	if err := school.Register(rt); err != nil {
		t.Fatalf("register school: %v", err)
	}
	if err := shop.Register(rt); err != nil {
		t.Fatalf("register shop: %v", err)
	}
	if err := rt.Seal(); err != nil {
		t.Fatalf("seal: %v", err)
	}
	return rt, clock
}

func openPlayer(t *testing.T, rt *gameplay.Runtime, soloTimeMS float64, stop gameplay.Station, age uint8, nonceByte byte) (gameplay.ConnectionID, gameplay.OwnerSnapshot) {
	t.Helper()
	conn, err := rt.ReserveConnection()
	if err != nil {
		t.Fatalf("reserve: %v", err)
	}
	belt := gameplay.BeltWhite
	var nonce [32]byte
	nonce[0] = nonceByte
	reply, err := rt.Open(conn, gameplay.CreateRequest{
		Seed: gameplay.BootstrapSeed{
			SoloTimeMS: soloTimeMS,
			Profile: gameplay.GameplayProfile{
				Gender:   gameplay.GenderGirl,
				Age:      age,
				Kimono:   gameplay.KimonoBlack,
				Belt:     &belt,
				HomeStop: stop,
				Floor:    1,
			},
		},
		StartNonce: nonce,
	})
	if err != nil || reply.Result.Status != gameplay.OpenStatusCreated || reply.Owner == nil {
		t.Fatalf("open failed: reply=%+v err=%v", reply, err)
	}
	return conn, *reply.Owner
}

func travelHomeToStreet(t *testing.T, rt *gameplay.Runtime, clock *testClock, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot) {
	t.Helper()
	enterDoor(t, rt, clock, conn, owner, "toiletDoor", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, owner, 662)
	if res := submit(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: "wardrobe"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("wardrobe: %+v", res)
	}
	if res := submit(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: "kimono"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("kimono: %+v", res)
	}
	enterDoor(t, rt, clock, conn, owner, "leftDoor", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, owner, "door", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, owner, 662)
	if res := submit(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: "door"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("summon lift: %+v", res)
	}
	clock.Advance(1000 * time.Millisecond)
	deliver(t, rt, conn, owner)
	if res := submit(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: "door"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("ride lift: %+v", res)
	}
	clock.Advance(2000 * time.Millisecond)
	deliver(t, rt, conn, owner)
	enterDoor(t, rt, clock, conn, owner, "leftDoor", 500*time.Millisecond)
}

func findPeer(t *testing.T, rt *gameplay.Runtime, conn gameplay.ConnectionID, age uint8) gameplay.PublicPlayer {
	t.Helper()
	del, err := rt.Delivery(conn)
	if err != nil || del.Public == nil {
		t.Fatalf("delivery failed: del=%+v err=%v", del, err)
	}
	for _, peer := range del.Public.Players {
		if peer.Age == age {
			return peer
		}
	}
	t.Fatalf("peer age %d not found in %+v", age, del.Public.Players)
	return gameplay.PublicPlayer{}
}

func TestGiveFiveVictimBusyAndPerVictimCooldownInShop(t *testing.T) {
	rt, clock := newFullRuntime(t)
	victimConn, victim := openPlayer(t, rt, 480_000, gameplay.StationVarketili, 18, 1)
	peerAConn, peerA := openPlayer(t, rt, 480_000, gameplay.StationVarketili, 19, 2)
	peerBConn, peerB := openPlayer(t, rt, 480_000, gameplay.StationVarketili, 20, 3)

	for _, p := range []struct {
		conn  gameplay.ConnectionID
		owner *gameplay.OwnerSnapshot
	}{
		{victimConn, &victim},
		{peerAConn, &peerA},
		{peerBConn, &peerB},
	} {
		travelHomeToStreet(t, rt, clock, p.conn, p.owner)
		enterDoor(t, rt, clock, p.conn, p.owner, "shop", 500*time.Millisecond)
		if p.owner.Place.Room != "varketiliShop" {
			t.Fatalf("expected varketiliShop, got %s", p.owner.Place.Room)
		}
		for _, tgt := range p.owner.Place.Targets {
			if tgt.ID == "shopCounter" {
				walkTo(t, rt, clock, p.conn, p.owner, tgt.CenterX)
			}
		}
	}

	victimPeer := findPeer(t, rt, peerAConn, 18)
	if victimPeer.Busy {
		t.Fatalf("expected idle victim not busy")
	}

	if res := submit(t, rt, peerAConn, &peerA, gameplay.GiveFiveIntent{To: victimPeer.ID}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("peerA give five: %+v", res)
	}
	deliver(t, rt, victimConn, &victim)
	if victim.Actor.Pose != gameplay.PoseJump || victim.Actor.JumpMS == 0 {
		t.Fatalf("expected victim jumping, got pose=%d jumpMs=%d", victim.Actor.Pose, victim.Actor.JumpMS)
	}
	if seenByB := findPeer(t, rt, peerBConn, 18); !seenByB.Busy {
		t.Fatalf("expected jumping victim reported busy to peerB")
	}

	clock.Advance(100 * time.Millisecond)
	res := submit(t, rt, peerBConn, &peerB, gameplay.GiveFiveIntent{To: victimPeer.ID})
	if res.Status != gameplay.IntentStatusRefused || res.Refusal == nil || *res.Refusal != gameplay.RefusalBusy {
		t.Fatalf("expected RefusalBusy while victim jumping, got %+v", res)
	}

	// 600ms more finishes the 520ms jump while still within the 1s per-victim cooldown
	clock.Advance(600 * time.Millisecond)
	deliver(t, rt, victimConn, &victim)
	if victim.Actor.JumpMS != 0 {
		t.Fatalf("expected victim landed, got jumpMs=%d", victim.Actor.JumpMS)
	}
	res = submit(t, rt, peerBConn, &peerB, gameplay.GiveFiveIntent{To: victimPeer.ID})
	if res.Status != gameplay.IntentStatusRefused || res.Refusal == nil || *res.Refusal != gameplay.RefusalBusy {
		t.Fatalf("expected RefusalBusy during victim cooldown, got %+v", res)
	}

	if res := submit(t, rt, victimConn, &victim, shop.BuyIntent{SKU: shop.SKUSoap}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("victim buy soap blocked: %+v", res)
	}
	if res := submit(t, rt, victimConn, &victim, shop.ReturnIntent{SourceID: shop.SourceSoap}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("victim return soap blocked: %+v", res)
	}

	clock.Advance(400 * time.Millisecond)
	if res := submit(t, rt, peerBConn, &peerB, gameplay.GiveFiveIntent{To: victimPeer.ID}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("expected peerB give five after cooldown, got %+v", res)
	}
}

func TestGiveFiveRefusesVictimInRestaurantMenuAndSchoolLesson(t *testing.T) {
	rt, clock := newFullRuntime(t)
	victimConn, victim := openPlayer(t, rt, 480_000, gameplay.StationTechnicalUniversity, 18, 11)
	peerConn, peer := openPlayer(t, rt, 480_000, gameplay.StationTechnicalUniversity, 19, 12)

	travelToClubStreet(t, rt, clock, victimConn, &victim)
	enterDoor(t, rt, clock, victimConn, &victim, "restaurant", 500*time.Millisecond)
	walkTo(t, rt, clock, victimConn, &victim, 400)

	travelToClubStreet(t, rt, clock, peerConn, &peer)
	enterDoor(t, rt, clock, peerConn, &peer, "restaurant", 500*time.Millisecond)
	walkTo(t, rt, clock, peerConn, &peer, 400)

	if res := submit(t, rt, victimConn, &victim, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionOpen}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("open restaurant menu: %+v", res)
	}
	seen := findPeer(t, rt, peerConn, 18)
	if !seen.Busy {
		t.Fatalf("expected restaurant choosing victim busy")
	}
	res := submit(t, rt, peerConn, &peer, gameplay.GiveFiveIntent{To: seen.ID})
	if res.Status != gameplay.IntentStatusRefused || res.Refusal == nil || *res.Refusal != gameplay.RefusalBusy {
		t.Fatalf("expected RefusalBusy in restaurant menu, got %+v", res)
	}

	rt2, clock2 := newFullRuntime(t)
	// 14:20 = 860_000ms (school open time for lesson 0 in classroomA)
	sVictimConn, sVictim := openPlayer(t, rt2, 860_000, gameplay.StationAvlabari, 18, 21)
	sPeerConn, sPeer := openPlayer(t, rt2, 860_000, gameplay.StationAvlabari, 19, 22)

	for _, p := range []struct {
		conn  gameplay.ConnectionID
		owner *gameplay.OwnerSnapshot
	}{
		{sVictimConn, &sVictim},
		{sPeerConn, &sPeer},
	} {
		enterDoor(t, rt2, clock2, p.conn, p.owner, "toiletDoor", 500*time.Millisecond)
		walkTo(t, rt2, clock2, p.conn, p.owner, 662)
		if res := submit(t, rt2, p.conn, p.owner, gameplay.UseTargetIntent{TargetID: "wardrobe"}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("wardrobe: %+v", res)
		}
		if res := submit(t, rt2, p.conn, p.owner, gameplay.UseTargetIntent{TargetID: "schoolUniform"}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("school uniform: %+v", res)
		}
		enterDoor(t, rt2, clock2, p.conn, p.owner, "leftDoor", 500*time.Millisecond)
		enterDoor(t, rt2, clock2, p.conn, p.owner, "door", 500*time.Millisecond)
		enterDoor(t, rt2, clock2, p.conn, p.owner, "door", 500*time.Millisecond)
		enterDoor(t, rt2, clock2, p.conn, p.owner, "door", 500*time.Millisecond)
		walkTo(t, rt2, clock2, p.conn, p.owner, 662)
		if res := submit(t, rt2, p.conn, p.owner, gameplay.UseTargetIntent{TargetID: "door"}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("summon lift: %+v", res)
		}
		clock2.Advance(1000 * time.Millisecond)
		deliver(t, rt2, sVictimConn, &sVictim)
		deliver(t, rt2, sPeerConn, &sPeer)
		if res := submit(t, rt2, p.conn, p.owner, gameplay.UseTargetIntent{TargetID: "door"}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("ride lift: %+v", res)
		}
		clock2.Advance(2000 * time.Millisecond)
		deliver(t, rt2, sVictimConn, &sVictim)
		deliver(t, rt2, sPeerConn, &sPeer)
		enterDoor(t, rt2, clock2, p.conn, p.owner, "leftDoor", 500*time.Millisecond)
		enterDoor(t, rt2, clock2, p.conn, p.owner, "school", 500*time.Millisecond)
		walkTo(t, rt2, clock2, p.conn, p.owner, 260)
		var rev uint64
		for _, dom := range p.owner.Domains {
			if st, ok := dom.(school.State); ok {
				rev = st.Revision
			}
		}
		if res := submit(t, rt2, p.conn, p.owner, school.UseTargetIntent{ExpectedRevision: rev, TargetID: "classroomA"}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("enter classroomA: %+v", res)
		}
		clock2.Advance(500 * time.Millisecond)
		deliver(t, rt2, p.conn, p.owner)
		for _, tgt := range p.owner.Place.Targets {
			if tgt.ID == "teacher" {
				walkTo(t, rt2, clock2, p.conn, p.owner, tgt.CenterX)
			}
		}
	}

	var teacherRev uint64
	for _, dom := range sVictim.Domains {
		if st, ok := dom.(school.State); ok {
			teacherRev = st.Revision
		}
	}
	if res := submit(t, rt2, sVictimConn, &sVictim, school.UseTargetIntent{ExpectedRevision: teacherRev, TargetID: "teacher"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("start school lesson: %+v", res)
	}
	schoolSeen := findPeer(t, rt2, sPeerConn, 18)
	if !schoolSeen.Busy {
		t.Fatalf("expected school lesson victim busy")
	}
	res = submit(t, rt2, sPeerConn, &sPeer, gameplay.GiveFiveIntent{To: schoolSeen.ID})
	if res.Status != gameplay.IntentStatusRefused || res.Refusal == nil || *res.Refusal != gameplay.RefusalBusy {
		t.Fatalf("expected RefusalBusy in school lesson, got %+v", res)
	}
}
