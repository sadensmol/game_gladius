package meet

import (
	"bytes"
	"encoding/json"
	"errors"
	"regexp"
	"slices"
)

const (
	minAge = 3
	maxAge = 50
)

// errWrongMessage holds nothing of the message: what players send never reaches the log
var errWrongMessage = errors.New("a message is wrong")

var (
	genders = []string{"girl", "boy"}
	poses   = []string{"stand", "jump", "pushUp"}
	// the name of a place or of a color, too short and too plain for a text
	word = regexp.MustCompile(`^[A-Za-z0-9-]{1,32}$`)
)

type playerID int64

type entryNumber uint64

func (e *entryNumber) UnmarshalJSON(text []byte) error {
	var value uint64
	if bytes.Equal(bytes.TrimSpace(text), []byte("null")) || json.Unmarshal(text, &value) != nil || value > 1<<53-1 {
		return errWrongMessage
	}
	*e = entryNumber(value)
	return nil
}

type pushUpMillis uint16

func (m *pushUpMillis) UnmarshalJSON(text []byte) error {
	var value uint16
	if bytes.Equal(bytes.TrimSpace(text), []byte("null")) || json.Unmarshal(text, &value) != nil || value > 600 {
		return errWrongMessage
	}
	*m = pushUpMillis(value)
	return nil
}

type busyState bool

func (b *busyState) UnmarshalJSON(text []byte) error {
	text = bytes.TrimSpace(text)
	if !bytes.Equal(text, []byte("true")) && !bytes.Equal(text, []byte("false")) {
		return errWrongMessage
	}
	*b = busyState(bytes.Equal(text, []byte("true")))
	return nil
}

// character is all that another screen needs to draw a player
type character struct {
	// the share of the way between the two walls of the window
	X        float64      `json:"x"`
	Pose     string       `json:"pose"`
	PushUpMs pushUpMillis `json:"pushUpMs,omitempty"`
	Busy     busyState    `json:"busy,omitempty"`
	Gender   string       `json:"gender"`
	Age      int          `json:"age"`
	Kimono   string       `json:"kimono"`
}

func (c character) isRight() bool {
	return c.X >= 0 && c.X <= 1 &&
		slices.Contains(poses, c.Pose) &&
		(c.Pose == "pushUp" || c.PushUpMs == 0) &&
		slices.Contains(genders, c.Gender) &&
		c.Age >= minAge && c.Age <= maxAge &&
		word.MatchString(c.Kimono)
}

func (c character) canHighFive() bool {
	return !bool(c.Busy) && c.Pose != "pushUp"
}

type hereMessage struct {
	Type  string      `json:"type"`
	Place string      `json:"place"`
	Entry entryNumber `json:"entry,omitempty"`
	character
}

type awayMessage struct {
	Type string `json:"type"`
}

type giveFiveMessage struct {
	Type string   `json:"type"`
	To   playerID `json:"to"`
}

type otherPlayer struct {
	ID playerID `json:"id"`
	character
}

type playersMessage struct {
	Type    string        `json:"type"`
	Entry   entryNumber   `json:"entry,omitempty"`
	Players []otherPlayer `json:"players"`
	canFive bool
}

type takeFiveMessage struct {
	Type  string      `json:"type"`
	Entry entryNumber `json:"entry,omitempty"`
	From  playerID    `json:"from"`
}

// readMessage returns a hereMessage, an awayMessage or a giveFiveMessage
func readMessage(text []byte) (any, error) {
	var kind struct {
		Type string `json:"type"`
	}
	if json.Unmarshal(text, &kind) != nil {
		return nil, errWrongMessage
	}
	switch kind.Type {
	case "here":
		// a message without x stays wrong
		message := hereMessage{character: character{X: -1}}
		if !readFields(text, &message) || !word.MatchString(message.Place) || !message.character.isRight() {
			return nil, errWrongMessage
		}
		return message, nil
	case "away":
		var message awayMessage
		if !readFields(text, &message) {
			return nil, errWrongMessage
		}
		return message, nil
	case "five":
		var message giveFiveMessage
		if !readFields(text, &message) || message.To < 1 {
			return nil, errWrongMessage
		}
		return message, nil
	default:
		return nil, errWrongMessage
	}
}

// readFields reports whether the message has no other fields
func readFields(text []byte, message any) bool {
	decoder := json.NewDecoder(bytes.NewReader(text))
	decoder.DisallowUnknownFields()
	return decoder.Decode(message) == nil
}
