// Package meet lets the players who are in the same place see each other.
package meet

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/coder/websocket"
	"github.com/rs/zerolog/log"
	"google.golang.org/protobuf/proto"
	"github.com/sadensmol/game_gladius/internal/meet/meetv1"
)

const (
	maxMessageBytes = 512
	// 20 a second; a slow network holds messages back and then brings many at once
	maxMessages     = 100
	messageInterval = 5 * time.Second
	playersInterval = 100 * time.Millisecond
	pingInterval    = 20 * time.Second
	// for one message or one ping
	writeTimeout = 10 * time.Second
)

var errTooManyMessages = errors.New("there are too many messages")

// Handler opens one connection per player. It stores nothing.
func Handler() http.Handler {
	h := &hub{players: map[playerID]*player{}, now: time.Now}
	return http.HandlerFunc(h.connect)
}

func HandlerWithClock(now func() time.Time) http.Handler {
	if now == nil { now = time.Now }
	h := &hub{players: map[playerID]*player{}, now: now}
	return http.HandlerFunc(h.connect)
}

func (h *hub) connect(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	p, ok := h.join()
	if !ok {
		log.Ctx(ctx).Warn().Msgf("refused a player: %d are connected", maxPlayers)
		http.Error(w, "too many players", http.StatusServiceUnavailable)
		return
	}
	conn, err := websocket.Accept(w, r, nil)
	if err != nil {
		h.leave(p)
		log.Ctx(ctx).Warn().Err(err).Msgf("cannot connect a player")
		return
	}
	defer conn.CloseNow()
	log.Ctx(ctx).Info().Msgf("a player came, %d are connected", h.count())

	err = h.play(ctx, conn, p)
	log.Ctx(ctx).Info().Msgf("a player left with status %d, %d are connected", websocket.CloseStatus(err), h.count())
	if !errors.Is(err, errWrongMessage) && !errors.Is(err, errTooManyMessages) {
		return
	}
	log.Ctx(ctx).Warn().Err(err).Msgf("ended the connection of a player")
	if conn.Close(websocket.StatusPolicyViolation, "refused") != nil {
		log.Ctx(ctx).Info().Msgf("a refused player did not say goodbye")
	}
}

// play ends with the connection. Its error can hold the goodbye words of the player, so only its status reaches the log.
func (h *hub) play(ctx context.Context, conn *websocket.Conn, p *player) error {
	defer h.leave(p)
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	go func() {
		defer cancel()
		if err := h.tell(ctx, conn, p); ctx.Err() == nil {
			log.Ctx(ctx).Info().Msgf("cannot reach a player, status %d", websocket.CloseStatus(err))
		}
	}()
	err := h.listen(ctx, conn, p)
	if errors.Is(err, errWrongMessage) || errors.Is(err, errTooManyMessages) {
		if closeErr := conn.Close(websocket.StatusPolicyViolation, "refused"); closeErr != nil {
			log.Ctx(ctx).Info().Msgf("a refused player did not say goodbye")
		}
	}
	return err
}

func (h *hub) listen(ctx context.Context, conn *websocket.Conn, p *player) error {
	conn.SetReadLimit(maxMessageBytes)
	joining, cancelJoin := context.WithTimeout(ctx, 10*time.Second)
	defer cancelJoin()
	var since time.Time
	count := 0
	for {
		readCtx := ctx
		if !p.joined { readCtx = joining }
		kind, text, err := conn.Read(readCtx)
		if err != nil {
			return fmt.Errorf("cannot hear a player: %w", err)
		}
		if now := time.Now(); now.Sub(since) >= messageInterval {
			since, count = now, 0
		}
		count++
		if count > maxMessages {
			return errTooManyMessages
		}
		if kind != websocket.MessageBinary {
			return errWrongMessage
		}
		message, err := readMessage(text)
		if err != nil {
			return err
		}
		if _, joining := message.(joinMessage); !p.joined && !joining { return errWrongMessage }
		switch message := message.(type) {
		case joinMessage:
			if err := h.register(p, message); err != nil { return err }
			cancelJoin()
		case soloClockMessage:
			h.checkpoint(p, message)
		case hereMessage:
			h.here(p, message)
		case awayMessage:
			h.away(p)
		case giveFiveMessage:
			h.giveFive(p, message.To)
		case profileMessage:
			h.setName(p, message)
		case rosterRequestMessage:
			select { case <-p.rosters: default: }
			select { case p.rosters <- message: default: }
		}
	}
}

// tell sends only the newest players to a slow reader
func (h *hub) tell(ctx context.Context, conn *websocket.Conn, p *player) error {
	ping := time.NewTicker(pingInterval)
	defer ping.Stop()
	clock := time.NewTicker(time.Second)
	defer clock.Stop()
	changed := p.changed
	fives := p.fives
	var pause <-chan time.Time
	for {
		var err error
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-p.sessionChanged:
			if session := h.session(p); session != nil { err = send(ctx, conn, session) }
		case request := <-p.rosters:
			err = send(ctx, conn, h.roster(request))
		case <-clock.C:
			if session := h.session(p); session != nil && session.Mode == meetv1.ClockMode_CLOCK_MODE_SHARED { err = send(ctx, conn, session) }
		case <-changed:
			changed, pause = nil, time.After(playersInterval)
			fives = nil
			err = send(ctx, conn, h.others(p))
		case <-pause:
			changed = p.changed
			fives = p.fives
		case five := <-fives:
			select {
			case <-p.changed:
			default:
			}
			snapshot := h.others(p)
			changed, pause = nil, time.After(playersInterval)
			fives = nil
			if err = send(ctx, conn, snapshot); err == nil && snapshot.canFive && snapshot.Entry == five.Entry &&
				slices.ContainsFunc(snapshot.Players, func(peer otherPlayer) bool { return peer.ID == five.From && peer.character.canHighFive() }) {
				err = send(ctx, conn, five)
			}
		case <-ping.C:
			pingCtx, cancel := context.WithTimeout(ctx, writeTimeout)
			err = conn.Ping(pingCtx)
			cancel()
		}
		if err != nil {
			return fmt.Errorf("cannot tell a player: %w", err)
		}
	}
}

func send(ctx context.Context, conn *websocket.Conn, message any) error {
	frame := &meetv1.ServerFrame{Version: 1}
	switch value := message.(type) {
	case *meetv1.Session:
		frame.Payload = &meetv1.ServerFrame_Session{Session: value}
	case playersMessage:
		players := &meetv1.Players{Entry: uint64(value.Entry)}
		for _, p := range value.Players { players.Players = append(players.Players, &meetv1.OtherPlayer{Id: uint64(p.ID), Character: p.character.toAPI()}) }
		frame.Payload = &meetv1.ServerFrame_Players{Players: players}
	case takeFiveMessage:
		frame.Payload = &meetv1.ServerFrame_Five{Five: &meetv1.TakeFive{Entry: uint64(value.Entry), From: uint64(value.From)}}
	case *meetv1.Roster:
		frame.Payload = &meetv1.ServerFrame_Roster{Roster: value}
	default: return errWrongMessage
	}
	text, err := proto.Marshal(frame)
	if err != nil {
		return fmt.Errorf("cannot write a message: %w", err)
	}
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	if err := conn.Write(ctx, websocket.MessageBinary, text); err != nil {
		return fmt.Errorf("cannot send a message: %w", err)
	}
	return nil
}
