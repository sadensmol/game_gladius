package config

import (
	"fmt"
	"os"
	"strconv"

	"github.com/caarlos0/env/v11"
)

// Serve holds the settings of `game_gladius serve`, read from the environment.
type Serve struct {
	HTTPAddr string `env:"GLADIUS_HTTP_ADDR" envDefault:":8080"`
	Rooms    Rooms
}

// Rooms holds how many games share one room and how many rooms one server keeps.
type Rooms struct {
	Size  int
	Count int
}

const maxRooms = 100

func Load() (Serve, error) {
	cfg, err := env.ParseAs[Serve]()
	if err != nil {
		return Serve{}, fmt.Errorf("cannot read the settings: %w", err)
	}
	if cfg.Rooms.Size, err = roomSetting("GLADIUS_ROOM_SIZE", 8); err != nil {
		return Serve{}, err
	}
	if cfg.Rooms.Count, err = roomSetting("GLADIUS_ROOMS", 12); err != nil {
		return Serve{}, err
	}
	return cfg, nil
}

func roomSetting(key string, fallback int) (int, error) {
	raw, ok := os.LookupEnv(key)
	if !ok || raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 1 || value > maxRooms {
		return 0, fmt.Errorf("cannot read the settings: %s must be a whole number from 1 to %d", key, maxRooms)
	}
	return value, nil
}
