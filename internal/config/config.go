package config

import (
	"fmt"

	"github.com/caarlos0/env/v11"
)

// Serve holds the settings of `game_gladius serve`, read from the environment.
type Serve struct {
	HTTPAddr string `env:"GLADIUS_HTTP_ADDR" envDefault:":8080"`
	Rooms    Rooms
}

// Rooms holds how many games share one room and how many rooms one server keeps.
type Rooms struct {
	Size  int `env:"GLADIUS_ROOM_SIZE"`
	Count int `env:"GLADIUS_ROOMS"`
}

func Load() (Serve, error) {
	cfg, err := env.ParseAs[Serve]()
	if err != nil {
		return Serve{}, fmt.Errorf("cannot read the settings: %w", err)
	}
	return cfg, nil
}
