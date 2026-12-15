package season

import (
	"reflect"
	"testing"
	"touchline/core/internal/competition"
	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

// A full in-process round exercises the same worker pool and single-writer
// commit path as a world save. Cup rotation must preserve the user's league XI.
func smallWorld(tb *testing.T, workers int) (*Engine, Summary) {
	tb.Helper()
	t, err := rules.Load()
	if err != nil {
		tb.Fatal(err)
	}
	s := &model.Career{Seed: 42, Season: 2026, Leagues: []model.League{{Country: "test", Tier: 1}}}
	plan := model.Plan{Formations: map[string][11]model.SlotPlan{}}
	for _, f := range t.Formations {
		var slots [11]model.SlotPlan
		for i, pos := range f.Slots {
			role := t.Positions[pos].Name
			broad := "MF"
			switch role {
			case "GK":
				broad = "GK"
			case "CB", "LB", "RB":
				broad = "DF"
			case "ST", "LW", "RW":
				broad = "FW"
			}
			slots[i] = model.SlotPlan{Role: role, Broad: broad, Finish: model.XY{X: 65, Y: 50}}
		}
		plan.Formations[f.Name] = slots
	}
	s.Plans = []model.Plan{plan}
	for i := 0; i < 4; i++ {
		c := model.Club{ID: i, Parent: -1, Coach: 68, Tactics: model.Tactics{Formation: "4-4-2"}}
		for j := 0; j < 16; j++ {
			slot := plan.Formations["4-4-2"][j%11]
			p := model.Player{ID: 100*i + j, Club: i, Age: 20, Position: slot.Role, Pos: slot.Broad, Atk: 70, Def: 70, Tech: 70, Pace: 70, Potential: 100, Morale: 75, Fitness: 90, Attributes: map[string]float64{}}
			for _, v := range t.Positions {
				for _, term := range v.Weights {
					p.Attributes[term.Attribute] = 70
				}
			}
			s.Players = append(s.Players, p)
			if j < 11 {
				c.Lineup = append(c.Lineup, p.ID)
			}
		}
		s.Clubs = append(s.Clubs, c)
	}
	s.UserCup.Rotation = true
	s.UserCup.Tactics = s.Clubs[0].Tactics
	s.OpeningCups = []model.CupDraw{{ID: "cup", Kind: "domestic", Weeks: []int{3, 7}, Next: [][2]int{{0, 1}, {2, 3}}}}
	e, err := New(s, workers)
	if err != nil {
		tb.Fatal(err)
	}
	row, err := e.Run()
	if err != nil {
		tb.Fatal(err)
	}
	return e, row
}
func TestWorkersSportsStateAndSeasonTransition(t *testing.T) {
	first, one := smallWorld(t, 1)
	if one.Games != 12 || one.CupGames != 3 || one.Minutes != 12*1980 || first.s.Season != 2027 {
		t.Fatal(one)
	}
	for _, workers := range []int{4, 8} {
		e, row := smallWorld(t, workers)
		if !reflect.DeepEqual(row, one) || !reflect.DeepEqual(e.s, first.s) {
			t.Fatalf("%d workers diverged", workers)
		}
	}
	if _, err := first.Finish(); err == nil {
		t.Fatal("finished season twice")
	}
	if err := first.AdvanceWeek(); err == nil {
		t.Fatal("advanced outside season")
	}
	for _, p := range first.s.Players {
		if p.Age != 21 || p.LeagueStats.Minutes != 0 {
			t.Fatal("season rollover", p.ID)
		}
	}
}
func TestCupRotationIsLocal(t *testing.T) {
	e, _ := smallWorld(t, 2)
	c := &e.s.Clubs[0]
	before := append([]int(nil), c.Lineup...)
	e.s.UserCup.Tactics.Press = 2
	e.s.UserCup.Tactics.Mentality = 1
	e.outcomes.Reset()
	e.batch(&Summary{}, []competition.Game{{0, 1}}, true, false)
	if !reflect.DeepEqual(before, c.Lineup) || c.Tactics.Press != 0 || c.Tactics.Mentality != 0 {
		t.Fatal("cup preferences leaked into league")
	}
}
