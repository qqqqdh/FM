package season

import (
	"encoding/json"
	"maps"
	"math/rand/v2"
	"os"
	"reflect"
	"testing"

	"touchline/core/internal/competition"
	"touchline/core/internal/match"
	"touchline/core/internal/model"
	"touchline/core/internal/squad"
)

// JS returns the upper 32 bits of a fraction. rand/v2.Float64 reads the
// low 53 bits of a Source, so shift the fraction into that exact position.
type jsRandom struct {
	seed  uint32
	draws int
	skip  []int
}

func (r *jsRandom) advance() { r.seed = r.seed*1664525 + 1013904223; r.draws++ }
func (r *jsRandom) skipDisplay() {
	for len(r.skip) > 0 && r.skip[0] == r.draws {
		r.advance()
		r.skip = r.skip[1:]
	}
}
func (r *jsRandom) Uint64() uint64   { r.skipDisplay(); r.advance(); return uint64(r.seed) << 21 }
func (r *jsRandom) Float64() float64 { r.advance(); return float64(r.seed) / 4294967296 }
func (r *jsRandom) IntN(n int) int   { return int(r.Float64() * float64(n)) }

func TestManagedAgainstJS(t *testing.T) {
	path := os.Getenv("TOUCHLINE_MATCH_ORACLE")
	if path == "" {
		t.Skip("generate with tools/season/parity.cjs and set TOUCHLINE_MATCH_ORACLE")
	}
	open := func(path string) *json.Decoder {
		f, err := os.Open(path)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { f.Close() })
		return json.NewDecoder(f)
	}
	var s model.Career
	if err := open(os.Getenv("TOUCHLINE_SPORTS_OPENING")).Decode(&s); err != nil {
		t.Fatal(err)
	}
	oracle := open(path)
	read := func(v any) {
		if err := oracle.Decode(v); err != nil {
			t.Fatal(err)
		}
	}
	var header struct {
		Hash       string
		Count      int
		Selections []squad.Selection
	}
	read(&header)
	if header.Hash != s.SaveSHA256 || header.Count != 26831 || len(header.Selections) != len(s.Clubs) {
		t.Fatal("wrong parity input")
	}
	s.TrainingFocus = "balanced"
	for i := range s.Players {
		p := &s.Players[i]
		p.Morale = float64(30 + i*17%71)
		p.Fitness = float64(46 + i*31%55)
		p.Injury, p.Banned, p.Yellows = 0, 0, i%3
		if i%17 == 0 {
			p.Injury = 2
		}
		if i%23 == 0 {
			p.Banned = 1
		}
	}
	e, err := New(&s, 4)
	if err != nil {
		t.Fatal(err)
	}
	for i, v := range squad.SelectAll(e.t, &s, 4) {
		if v != header.Selections[i] {
			t.Fatalf("starting XI club %d", i)
		}
		s.Clubs[i].Tactics.Formation = v.Formation
		s.Clubs[i].Lineup = append([]int(nil), v.Lineup[:]...)
	}
	var summary Summary
	play := func(i int, commit bool) {
		var game struct {
			H, A, Draws int
			Seed        uint32
			Neutral     bool
			Skip        []int
			match.Result
		}
		read(&game)
		r := &jsRandom{seed: game.Seed, skip: game.Skip}
		teams := e.teams(competition.Game{game.H, game.A}, false)
		m := match.Play(rand.New(r), e.t, teams[0], teams[1], game.Neutral)
		r.skipDisplay()
		if m.HG != game.HG || m.AG != game.AG || m.Final != game.Final || !reflect.DeepEqual(m.Records, game.Records) || r.draws != game.Draws || len(r.skip) != 0 {
			t.Fatalf("fixture %d (%d vs %d): score %d-%d vs JS %d-%d, draws %d/%d, XI equal %v, records equal %v", i, game.H, game.A, m.HG, m.AG, game.HG, game.AG, r.draws, game.Draws, m.Final == game.Final, reflect.DeepEqual(m.Records, game.Records))
		}
		if commit {
			e.league(&summary, m, r)
		}
	}
	for i := range header.Count {
		play(i, false)
	}
	var pairs int
	read(&pairs)
	if pairs != (len(s.Clubs)-1)/2 {
		t.Fatal("missing state fixtures")
	}
	for i := range pairs {
		play(i, true)
	}
	check := func(phase string) {
		for _, p := range s.Players {
			var v model.Player
			read(&v)
			if v.ID != p.ID || v.Fitness != p.Fitness || v.Morale != p.Morale || v.Injury != p.Injury || v.Banned != p.Banned || v.Yellows != p.Yellows || v.Atk != p.Atk || v.Def != p.Def || v.Tech != p.Tech || v.Pace != p.Pace || !maps.Equal(v.Attributes, p.Attributes) {
				t.Fatalf("%s player %d: got %+v expected %+v", phase, p.ID, p, v)
			}
		}
	}
	check("match")
	r := &jsRandom{seed: 42}
	for i := range s.Players {
		p := &s.Players[i]
		squad.TrainingPlan(r, e.t, &s, p).Apply(e.t, p)
	}
	check("training")
	t.Logf("%d fixtures, %d state fixtures, %d players in each snapshot", header.Count, pairs, len(s.Players))
}
