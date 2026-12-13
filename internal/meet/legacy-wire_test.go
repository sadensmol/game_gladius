package meet_test

import (
	"encoding/json"
	"math"
	"strings"

	"google.golang.org/protobuf/encoding/protowire"
	"google.golang.org/protobuf/proto"
	"github.com/sadensmol/game_gladius/internal/meet/meetv1"
)

func legacyServerFrame(frame *meetv1.ServerFrame) (wireMessage, bool) {
	if value := frame.GetPlayers(); value != nil {
		message := wireMessage{Type: "players", Entry: value.Entry, Players: []wirePlayer{}}
		for _, p := range value.Players {
			c := p.GetCharacter()
			if c == nil { continue }
			message.Players = append(message.Players, wirePlayer{ID: int64(p.Id), X: c.GetX(), Pose: []string{"", "stand", "jump", "pushUp"}[c.Pose],
				Gender: []string{"", "girl", "boy"}[c.Gender], Age: int(c.Age), Kimono: c.Kimono, PushUpMs: int(c.PushUpMs), Busy: c.Busy})
		}
		return message, true
	}
	if value := frame.GetFive(); value != nil { return wireMessage{Type: "five", Entry: value.Entry, From: int64(value.From)}, true }
	return wireMessage{}, false
}

func legacyClientFrame(text string) []byte {
	var value map[string]json.RawMessage
	if json.Unmarshal([]byte(text), &value) != nil { return []byte{0} }
	var kind string
	if json.Unmarshal(value["type"], &kind) != nil { return []byte{0} }
	frame := &meetv1.ClientFrame{Version: 1}
	bad := false
	number := func(key string) float64 {
		raw, present := value[key]
		if !present { return 0 }
		var n float64
		if string(raw) == "null" || json.Unmarshal(raw, &n) != nil { bad = true }
		if key != "x" && math.Trunc(n) != n { bad = true }
		return n
	}
	stringField := func(key string) string {
		var s string
		if raw, present := value[key]; present && json.Unmarshal(raw, &s) != nil { bad = true }
		return s
	}
	switch kind {
	case "here":
		c := &meetv1.Character{Age: uint32(number("age")), Kimono: stringField("kimono"), PushUpMs: uint32(number("pushUpMs"))}
		if _, present := value["x"]; present { c.X = proto.Float64(number("x")) }
		c.Pose = map[string]meetv1.Pose{"stand": 1, "jump": 2, "pushUp": 3}[stringField("pose")]
		c.Gender = map[string]meetv1.Gender{"girl": 1, "boy": 2}[stringField("gender")]
		if raw, present := value["busy"]; present {
			if string(raw) == "null" || json.Unmarshal(raw, &c.Busy) != nil { bad = true }
		}
		entry := uint64(number("entry"))
		if number("entry") < 0 { entry = 1<<63 }
		frame.Payload = &meetv1.ClientFrame_Here{Here: &meetv1.Here{Place: stringField("place"), Entry: entry, Character: c}}
	case "away": frame.Payload = &meetv1.ClientFrame_Away{Away: &meetv1.Away{}}
	case "five": frame.Payload = &meetv1.ClientFrame_Five{Five: &meetv1.GiveFive{To: uint64(number("to"))}}
	default: return []byte{0}
	}
	// JSON-only scalar shapes migrate to a wrong wire type on Here.place.
	if bad { return []byte{8, 1, 34, 2, 8, 1} }
	bytes, err := proto.Marshal(frame)
	if err != nil { panic(err) }
	for key, raw := range value {
		if key == "name" || key == "text" || key == "tell-nobody" {
			bytes = protowire.AppendTag(bytes, 20, protowire.BytesType)
			bytes = protowire.AppendBytes(bytes, raw)
		}
	}
	if strings.HasSuffix(text, " ") && len(text) >= 512 {
		if (len(text)-len(bytes))%2 != 0 { bytes = append(bytes, 122, 1, 0) }
		for len(bytes) < len(text) { bytes = append(bytes, 120, 0) }
	}
	return bytes
}
