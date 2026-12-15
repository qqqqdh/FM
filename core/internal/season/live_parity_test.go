package season

import (
	"encoding/json"
	"maps"
	"math"
	"os"
	"reflect"
	"slices"
	"testing"
	"touchline/core/internal/competition"
	"touchline/core/internal/match"
	"touchline/core/internal/model"
)

func TestLiveAgainstJS(t *testing.T) {
	path := os.Getenv("TOUCHLINE_LIVE_ORACLE")
	if path == "" {
		t.Skip("generate with tools/season/live.cjs")
	}
	decoder := func(path string) *json.Decoder {
		f, err := os.Open(path)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { f.Close() })
		return json.NewDecoder(f)
	}
	var s model.Career
	if err := decoder(os.Getenv("TOUCHLINE_SPORTS_OPENING")).Decode(&s); err != nil {
		t.Fatal(err)
	}
	input := decoder(path)
	read := func(v any) {
		if err := input.Decode(v); err != nil {
			t.Fatal(err)
		}
	}
	var header struct {
		Hash  string
		Count int
	}
	read(&header)
	if header.Hash != s.SaveSHA256 || header.Count != 64 {
		t.Fatal("wrong live reference")
	}
	e, err := New(&s, 1)
	if err != nil {
		t.Fatal(err)
	}
	user := s.Clubs[0]
	changes, players := 0, 0
	for i := range header.Count {
		var g struct {
			Pair       competition.Game
			Seed       uint32
			Auto       bool
			XI         [2][]int
			Formations [2]string
		}
		read(&g)
		s.Clubs[0] = user
		var squad []*model.Player
		for side, id := range g.Pair {
			c := &s.Clubs[id]
			c.Tactics.Formation = g.Formations[side]
			c.Lineup = g.XI[side]
			squad = append(squad, e.squads[id]...)
		}
		saved := make([]model.Player, len(squad))
		for j, p := range squad {
			saved[j] = *p
			p.Attributes = maps.Clone(p.Attributes)
			p.Fitness = float64(50 + (i+p.ID*17)%51)
		}
		teams := e.teams(g.Pair, false)
		m, err := match.StartLive(teams, g.Seed)
		if err != nil {
			t.Fatal(err)
		}
		m.Auto = g.Auto
		for minute := range 90 {
			var v struct {
				Sub   []int
				Edits map[string]any
				Seed  uint32
				match.Result
				Fatigue    [2][11]float64
				Entered    map[int]int
				Removed    [2][]int
				Possession int
				LastAction match.Action
				XG         [2]float64
				Goals      []match.Goal
			}
			read(&v)
			for k, value := range v.Edits {
				if phase, ok := value.(string); ok {
					err = m.SetPhase(k, phase)
				} else {
					err = m.SetTactic(k, int(value.(float64)))
				}
				if err != nil {
					t.Fatal(err)
				}
			}
			if len(v.Sub) > 0 {
				if err = m.Substitute(v.Sub[0], v.Sub[1]); err != nil {
					t.Fatal(err)
				}
			}
			if minute == 45 || minute == 61 || minute == 76 {
				data, err := json.Marshal(m)
				if err != nil {
					t.Fatal(err)
				}
				m = &match.Live{}
				if err = json.Unmarshal(data, m); err != nil {
					t.Fatal(err)
				}
				if err = m.Bind(teams); err != nil {
					t.Fatal(err)
				}
			}
			if err = m.Advance(e.t); err != nil {
				t.Fatal(err)
			}
			if m.Seed != v.Seed || m.HG != v.HG || m.AG != v.AG || m.Final != v.Final || !reflect.DeepEqual(m.Records, v.Records) || !maps.Equal(m.Entered, v.Entered) || !slices.Equal(m.Removed[0], v.Removed[0]) || !slices.Equal(m.Removed[1], v.Removed[1]) || m.Possession != v.Possession || !reflect.DeepEqual(m.LastAction, v.LastAction) || m.XG != v.XG || len(m.Goals) != len(v.Goals) || len(v.Goals) > 0 && !reflect.DeepEqual(m.Goals, v.Goals) {
				t.Fatalf("game %d minute %d seed %d/%d XI %v stats %v possession %v/%v action %+v/%+v xg %v/%v", i, m.Minute, m.Seed, v.Seed, m.Final == v.Final, reflect.DeepEqual(m.Records, v.Records), m.Possession, v.Possession, m.LastAction, v.LastAction, m.XG, v.XG)
			}
			for side, team := range m.FatigueAt(minute) {
				for slot, f := range team {
					if math.Abs(f-v.Fatigue[side][slot]) > 1e-10 {
						t.Fatalf("game %d minute %d side %d slot %d fatigue %v/%v", i, minute, side, slot, f, v.Fatigue[side][slot])
					}
				}
			}
		}
		changes += len(m.Changes)
		players += len(squad)
		s.Clubs[0].Tactics = m.Tactics
		e.league(&Summary{}, m.Result, m.PostMatchRandom())
		var fitness []float64
		read(&fitness)
		if len(fitness) != len(squad) {
			t.Fatal("roster size")
		}
		for j, p := range squad {
			if math.Abs(p.Fitness-fitness[j]) > 1e-10 {
				t.Fatalf("game %d fitness %d %v/%v", i, p.ID, p.Fitness, fitness[j])
			}
			*p = saved[j]
		}
	}
	t.Logf("%d matches, %d minutes, %d substitutions, %d post-match fitness values", header.Count, header.Count*90, changes, players)
}
