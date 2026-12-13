package meet

import (
	"errors"
	"math"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf16"

	"google.golang.org/protobuf/proto"

	"github.com/sadensmol/game_gladius/internal/meet/meetv1"
)

var errWrongMessage = errors.New("a message is wrong")
var word = regexp.MustCompile(`^[A-Za-z0-9-]{1,32}$`)

type playerID int64
type entryNumber uint64
type pushUpMillis uint16
type busyState bool

type character struct {
	X float64
	Pose string
	PushUpMs pushUpMillis
	Busy busyState
	Gender string
	Age int
	Kimono string
	Belt uint8
}

func (c character) canHighFive() bool {
	return !bool(c.Busy) && c.Pose != "pushUp"
}

type hereMessage struct {
	Type string
	Place string
	Entry entryNumber
	character
}
type awayMessage struct { Type string }
type giveFiveMessage struct { Type string; To playerID }
type otherPlayer struct { ID playerID; character }
type playersMessage struct { Type string; Entry entryNumber; Players []otherPlayer; canFive bool }
type takeFiveMessage struct { Type string; Entry entryNumber; From playerID }
type joinMessage struct { Time float64 }
type soloClockMessage struct { Time float64 }
type profileMessage struct { Name string }
type rosterRequestMessage struct { RequestID uint64; AfterID playerID }

func validTime(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0) && value >= 480000 && value <= 1<<53-1
}

func readMessage(data []byte) (any, error) {
	frame := &meetv1.ClientFrame{}
	if !validWire(data, frame.ProtoReflect().Descriptor(), 0) || proto.Unmarshal(data, frame) != nil || frame.Version != 1 {
		return nil, errWrongMessage
	}
	switch frame.Payload.(type) {
	case *meetv1.ClientFrame_Join:
		value := frame.GetJoin()
		if value == nil || value.SoloTimeMs == nil || !validTime(value.GetSoloTimeMs()) { return nil, errWrongMessage }
		return joinMessage{Time: value.GetSoloTimeMs()}, nil
	case *meetv1.ClientFrame_SoloClock:
		value := frame.GetSoloClock()
		if value == nil || value.GameTimeMs == nil || !validTime(value.GetGameTimeMs()) { return nil, errWrongMessage }
		return soloClockMessage{Time: value.GetGameTimeMs()}, nil
	case *meetv1.ClientFrame_Here:
		value := frame.GetHere()
		if value == nil || !word.MatchString(value.Place) || value.Entry > 1<<53-1 { return nil, errWrongMessage }
		c := value.Character
		if c == nil || c.X == nil || math.IsNaN(c.GetX()) || math.IsInf(c.GetX(), 0) || c.GetX() < 0 || c.GetX() > 1 ||
			c.Pose < meetv1.Pose_POSE_STAND || c.Pose > meetv1.Pose_POSE_PUSH_UP ||
			c.Gender < meetv1.Gender_GENDER_GIRL || c.Gender > meetv1.Gender_GENDER_BOY ||
			c.Age < 3 || c.Age > 50 || c.PushUpMs > 600 || (c.Pose != meetv1.Pose_POSE_PUSH_UP && c.PushUpMs != 0) ||
			c.GetBelt() < 0 || c.GetBelt() > meetv1.Belt_BELT_GREY_WHITE ||
			!slices.Contains([]string{"none", "white", "blue", "light-blue", "black", "grey", "yellow", "orange", "red", "green", "pink"}, c.Kimono) {
			return nil, errWrongMessage
		}
		return hereMessage{Type: "here", Place: value.Place, Entry: entryNumber(value.Entry), character: (*apiCharacter)(c).toDomain()}, nil
	case *meetv1.ClientFrame_Away:
		return awayMessage{Type: "away"}, nil
	case *meetv1.ClientFrame_Five:
		value := frame.GetFive()
		if value == nil || value.To < 1 || value.To > 1<<53-1 { return nil, errWrongMessage }
		return giveFiveMessage{Type: "five", To: playerID(value.To)}, nil
	case *meetv1.ClientFrame_Profile:
		value := frame.GetProfile()
		if value == nil { return nil, errWrongMessage }
		name := strings.TrimFunc(value.Name, func(r rune) bool { return (unicode.IsSpace(r) && r != '\u0085') || r == '\uFEFF' })
		if name == "" || len(name) > 80 || len(utf16.Encode([]rune(name))) > 20 { return nil, errWrongMessage }
		return profileMessage{Name: name}, nil
	case *meetv1.ClientFrame_RosterRequest:
		value := frame.GetRosterRequest()
		if value == nil || value.RequestId == 0 || value.RequestId > 1<<53-1 || value.AfterId > 1<<53-1 { return nil, errWrongMessage }
		return rosterRequestMessage{RequestID: value.RequestId, AfterID: playerID(value.AfterId)}, nil
	default:
		return nil, errWrongMessage
	}
}

type apiCharacter meetv1.Character

func (c *apiCharacter) toDomain() character {
	value := (*meetv1.Character)(c)
	return character{X: value.GetX(), Pose: []string{"", "stand", "jump", "pushUp"}[value.GetPose()], PushUpMs: pushUpMillis(value.GetPushUpMs()),
		Busy: busyState(value.GetBusy()), Gender: []string{"", "girl", "boy"}[value.GetGender()], Age: int(value.GetAge()), Kimono: value.GetKimono(), Belt: uint8(value.GetBelt())}
}

func (c character) toAPI() *meetv1.Character {
	pose := map[string]meetv1.Pose{"stand": meetv1.Pose_POSE_STAND, "jump": meetv1.Pose_POSE_JUMP, "pushUp": meetv1.Pose_POSE_PUSH_UP}[c.Pose]
	gender := meetv1.Gender_GENDER_GIRL
	if c.Gender == "boy" { gender = meetv1.Gender_GENDER_BOY }
	value := &meetv1.Character{X: proto.Float64(c.X), Pose: pose, Gender: gender, Age: uint32(c.Age), Kimono: c.Kimono, PushUpMs: uint32(c.PushUpMs), Busy: bool(c.Busy)}
	if c.Belt != 0 { value.Belt = meetv1.Belt(c.Belt).Enum() }
	return value
}
