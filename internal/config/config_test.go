package config_test

import (
	"fmt"
	"os"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/sadensmol/game_gladius/internal/config"
)

const (
	SIZE  = "GLADIUS_ROOM_SIZE"
	COUNT = "GLADIUS_ROOMS"
)

func settings(t *testing.T, values map[string]string) {
	t.Helper()
	for _, key := range []string{SIZE, COUNT} {
		t.Setenv(key, "")
		require.NoError(t, os.Unsetenv(key))
	}
	for key, value := range values {
		t.Setenv(key, value)
	}
}

func TestLoadRooms(t *testing.T) {
	cases := map[string]struct {
		values map[string]string
		rooms  config.Rooms
	}{
		"defaults":           {rooms: config.Rooms{Size: 8, Count: 12}},
		"the owner's values": {values: map[string]string{SIZE: "10", COUNT: "3"}, rooms: config.Rooms{Size: 10, Count: 3}},
		"the smallest":       {values: map[string]string{SIZE: "1", COUNT: "1"}, rooms: config.Rooms{Size: 1, Count: 1}},
		"the largest":        {values: map[string]string{SIZE: "100", COUNT: "100"}, rooms: config.Rooms{Size: 100, Count: 100}},
		"one key set":        {values: map[string]string{COUNT: "2"}, rooms: config.Rooms{Size: 8, Count: 2}},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			settings(t, tc.values)

			cfg, err := config.Load()

			require.NoError(t, err)
			assert.Equal(t, tc.rooms, cfg.Rooms)
		})
	}
}

func TestLoadRoomsRefusesAWrongValue(t *testing.T) {
	for _, key := range []string{SIZE, COUNT} {
		for _, value := range []string{"0", "-1", "101", "eight"} {
			t.Run(fmt.Sprintf("%s=%s", key, value), func(t *testing.T) {
				settings(t, map[string]string{key: value})

				_, err := config.Load()

				require.Error(t, err)
				assert.Contains(t, err.Error(), key)
			})
		}
	}
}
