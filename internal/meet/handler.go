// Package meet lets the players who are in the same place see each other.
package meet

import (
	"net/http"
	"time"
)

const writeTimeout = 10 * time.Second

func Handler() http.Handler {
	return coreHandler(time.Now)
}

func HandlerWithClock(now func() time.Time) http.Handler {
	return coreHandler(now)
}
