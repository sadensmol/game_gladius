package meet_test

import (
	"crypto/rand"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
)

func createWithNonce(nonce []byte) *meetv2.ClientFrame {
	belt := meetv2.Belt_BELT_WHITE
	return &meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_OpenGame{OpenGame: &meetv2.OpenGame{
		Request: &meetv2.OpenGame_Create{Create: &meetv2.CreateGame{
			SoloTimeMs: 480000,
			Profile:    &meetv2.GameplayProfile{Gender: meetv2.Gender_GENDER_GIRL, Age: 8, Kimono: "black", Belt: &belt, HomeStop: "varketili", Floor: 1},
			Inventory:  &meetv2.InventorySeed{},
			StartNonce: nonce,
		}},
	}}}
}

func randomNonce(t *testing.T) []byte {
	t.Helper()
	nonce := make([]byte, 32)
	_, err := rand.Read(nonce)
	require.NoError(t, err)
	return nonce
}

func joinWhenFree(t *testing.T, url string) *client {
	t.Helper()
	deadline := time.Now().Add(SOON)
	for {
		c := startGame(t, url)
		if c.openStatus() == meetv2.OpenStatus_OPEN_STATUS_CREATED || time.Now().After(deadline) {
			return c
		}
		require.NoError(t, c.conn.CloseNow())
		time.Sleep(20 * time.Millisecond)
	}
}

func createdResults(c *client) int {
	c.mu.Lock()
	defer c.mu.Unlock()
	created := 0
	for _, f := range c.seen {
		if result := f.GetOpenResult(); result != nil && result.Status == meetv2.OpenStatus_OPEN_STATUS_CREATED {
			created++
		}
	}
	return created
}

// regression: a repeated start of a dropped game skipped the room size check.
func TestARepeatedStartOfADroppedGameRespectsTheRoomSize(t *testing.T) {
	t.Parallel()
	_, url := newRoomServer(t, 1, 1)
	nonce := randomNonce(t)
	dropped := dialRaw(t, url)
	dropped.writeFrame(createWithNonce(nonce))
	require.Equal(t, meetv2.OpenStatus_OPEN_STATUS_CREATED, dropped.openStatus())
	require.NoError(t, dropped.conn.CloseNow())
	require.Equal(t, meetv2.OpenStatus_OPEN_STATUS_CREATED, joinWhenFree(t, url).openStatus())

	repeated := dialRaw(t, url)
	repeated.writeFrame(createWithNonce(nonce))

	assert.Equal(t, meetv2.OpenStatus_OPEN_STATUS_FULL, repeated.openStatus())
	assert.Nil(t, repeated.currentOwner())
}

// regression: a connection that lost its game took it back by repeating its open, past the room size.
func TestAConnectionThatLostItsGameCannotRepeatItsOpen(t *testing.T) {
	t.Parallel()
	_, url := newRoomServer(t, 1, 1)
	first := dialRaw(t, url)
	open := createWithNonce(randomNonce(t))
	first.writeFrame(open)
	require.Equal(t, meetv2.OpenStatus_OPEN_STATUS_CREATED, first.openStatus())
	takeover := resumeGame(t, url, first.credential())
	require.Equal(t, meetv2.OpenStatus_OPEN_STATUS_RESUMED, takeover.openStatus())
	require.NoError(t, takeover.conn.CloseNow())
	require.Equal(t, meetv2.OpenStatus_OPEN_STATUS_CREATED, joinWhenFree(t, url).openStatus())

	first.writeFrame(open)

	first.isCutOff()
	assert.Equal(t, 1, createdResults(first))
}

// regression: dropped games piled up in one room without a bound, until creates evicted games still held.
func TestARoomTakesNoNewGameWhileItHoldsSixteenDroppedGames(t *testing.T) {
	t.Parallel()
	clocks, url := newRoomServer(t, 3, 1)
	for range 16 {
		c := joinWhenFree(t, url)
		require.Equal(t, meetv2.OpenStatus_OPEN_STATUS_CREATED, c.openStatus())
		require.NoError(t, c.conn.CloseNow())
	}

	deadline := time.Now().Add(SOON)
	probe := startGame(t, url)
	extra := 0
	for probe.openStatus() == meetv2.OpenStatus_OPEN_STATUS_CREATED && time.Now().Before(deadline) {
		extra++
		require.NoError(t, probe.conn.CloseNow())
		time.Sleep(20 * time.Millisecond)
		probe = startGame(t, url)
	}
	assert.Equal(t, meetv2.OpenStatus_OPEN_STATUS_FULL, probe.openStatus())
	assert.Less(t, extra, 8, "new games after the sixteenth dropped one")

	passTheHold(clocks)
	assert.Equal(t, meetv2.OpenStatus_OPEN_STATUS_CREATED, joinWhenFree(t, url).openStatus())
}
