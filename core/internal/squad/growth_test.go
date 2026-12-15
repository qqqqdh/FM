package squad

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"strconv"
	"testing"
	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

// The JS oracle is produced by the pinned agePlayer and advanceAcademyPlayer
// routines. This integration check also exercises the normalized save reader.
func TestBirthdayOracle(t *testing.T) {
	input := os.Getenv("TOUCHLINE_SPORTS_OPENING")
	if input == "" {
		t.Skip("set TOUCHLINE_SPORTS_OPENING to run the complete opening-save comparison")
	}
	oracle := os.Getenv("TOUCHLINE_GROWTH_ORACLE")
	read := func(path string, dst any) {
		f, err := os.Open(path)
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		if err = json.NewDecoder(f).Decode(dst); err != nil {
			t.Fatal(err)
		}
	}
	var s model.Career
	var expected struct {
		SaveSHA256 string
		Groups     map[string]struct {
			Count  int
			SHA256 string
		}
	}
	read(input, &s)
	read(oracle, &expected)
	if expected.SaveSHA256 != s.SaveSHA256 {
		t.Fatal("save hash mismatch")
	}
	tab, err := rules.Load()
	if err != nil {
		t.Fatal(err)
	}
	for _, group := range []string{"senior", "academy"} {
		players := s.Players
		if group == "academy" {
			players = s.Academy
		}
		digest := sha256.New()
		for i := range players {
			p := &players[i]
			Birthday(tab, p, group == "academy")
			ids := make([]string, 0, len(p.Attributes))
			for k := range p.Attributes {
				ids = append(ids, k)
			}
			slices.Sort(ids)
			line := []byte(strconv.Itoa(p.ID))
			for _, v := range []int{p.Age, int(p.Atk), int(p.Def), int(p.Tech), int(p.Pace), tab.OVR(p)} {
				line = append(line, ',')
				line = strconv.AppendInt(line, int64(v), 10)
			}
			for _, k := range ids {
				line = append(line, ',')
				line = strconv.AppendInt(line, int64(p.Attributes[k]), 10)
			}
			digest.Write(append(line, '\n'))
		}
		g := expected.Groups[group]
		actual := fmt.Sprintf("%x", digest.Sum(nil))
		if len(players) != g.Count || actual != g.SHA256 {
			t.Fatalf("%s: got %d %s, expected %d %s", group, len(players), actual, g.Count, g.SHA256)
		}
	}
}
func TestRecoveryAndMinuteThreshold(t *testing.T) {
	p := model.Player{Age: 36, Fitness: 55, Injury: 2}
	Recover(&p, 1)
	if p.Injury != 1 || p.Fitness != 56 {
		t.Fatal(p)
	}
	Recover(&p, 1)
	if p.Injury != 0 || p.Fitness != 57 {
		t.Fatal(p)
	}
	tbs, err := rules.Load()
	if err != nil {
		t.Fatal(err)
	}
	p = model.Player{Age: 20, Pos: "MF", Position: "CM", Atk: 65, Def: 65, Pace: 65, Tech: 65, Potential: 100, Attributes: map[string]float64{}}
	for _, pos := range tbs.Positions {
		for _, v := range pos.Weights {
			p.Attributes[v.Attribute] = 65
		}
	}
	p.LeagueStats.Minutes = 359
	MinutesGrowth(tbs, &p, 269)
	if p.Tech != 65 {
		t.Fatal("development before minute 360")
	}
	p.LeagueStats.Minutes = 360
	MinutesGrowth(tbs, &p, 359)
	if p.Tech != 66 {
		t.Fatal("missing midfield growth at minute 360")
	}
	p.Potential = tbs.OVR(&p)
	p.LeagueStats.Minutes = 720
	MinutesGrowth(tbs, &p, 630)
	if p.Tech != 66 {
		t.Fatal("growth at ceiling")
	}
}
