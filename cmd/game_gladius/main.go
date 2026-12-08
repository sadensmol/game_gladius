package main

import (
	"context"
	"fmt"
	"io/fs"
	"os"
	"os/signal"
	"syscall"

	"github.com/rs/zerolog"

	"github.com/sadensmol/game_gladius/internal/app"
	"github.com/sadensmol/game_gladius/internal/config"
	"github.com/sadensmol/game_gladius/web"
)

var version = "dev"

const usage = "usage: game_gladius version | serve"

func main() {
	os.Exit(run(os.Args[1:]))
}

func run(args []string) int {
	if len(args) != 1 {
		fmt.Fprintln(os.Stderr, usage)
		return 2
	}
	switch args[0] {
	case "version":
		fmt.Printf("game_gladius %s\n", version)
		return 0
	case "serve":
		cfg, err := config.Load()
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
		static, err := fs.Sub(web.Dist, "dist")
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer stop()
		ctx = zerolog.New(os.Stderr).With().Timestamp().Logger().WithContext(ctx)
		if err := app.Serve(ctx, cfg, version, static); err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
		return 0
	default:
		fmt.Fprintln(os.Stderr, usage)
		return 2
	}
}
