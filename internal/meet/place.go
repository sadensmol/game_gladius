package meet

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
)

func publicPlace(value string) bool {
	stations := []string{"varketili", "samgori", "isani", "aragveli300", "avlabari", "libertySquare", "rustaveli", "marjanishvili", "stationSquare", "tsereteli", "technicalUniversity"}
	if slices.Contains(stations, value) || slices.Contains([]string{"stationSquare2", "passage", "universityStreet", "clubStreet", "club", "mcdonalds", "school98", "street-technicalUniversity"}, value) { return true }
	for _, station := range stations[:10] {
		if value == fmt.Sprintf("%sStreet", station) || value == fmt.Sprintf("%sSight", station) { return true }
	}
	parts := strings.Split(value, "-")
	if len(parts) == 2 && slices.Contains([]string{"ground", "lift"}, parts[0]) { return slices.Contains(stations, parts[1]) }
	if len(parts) == 3 && parts[0] == "corridor" { return slices.Contains(stations, parts[1]) && slices.Contains([]string{"1", "2", "3", "4", "5"}, parts[2]) }
	if len(parts) == 2 && slices.Contains([]string{"ft", "ftb", "st", "stb"}, parts[0]) {
		origin, err := strconv.ParseUint(parts[1], 10, 64)
		if err != nil || origin > 1<<53-1 || strconv.FormatUint(origin, 10) != parts[1] { return false }
		if parts[0] == "ftb" || parts[0] == "stb" { return origin%10000 == 5000 }
		return origin%10000 == 0
	}
	return false
}
