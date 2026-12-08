package web

import "embed"

// Dist holds the built frontend. `make web` fills dist/ before the Go build.
//
//go:embed all:dist
var Dist embed.FS
