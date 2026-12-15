package api

import (
	"os"
	"testing"
	"touchline/core/internal/finance"
	"touchline/core/internal/model"
	"touchline/core/internal/season"
)

func verifyIntake(t *testing.T, c *model.Career, start int) {
	t.Helper()
	counts := make([]int, len(c.Clubs))
	for i := start; i < len(c.Players); i++ {
		p := &c.Players[i]
		r := p.Registration
		if r.Squad != model.Youth {
			continue
		}
		if p.Age < 16 || p.Age > 18 || r.CallupWage <= 0 || r.Contract != nil || len(p.Attributes) != 15 {
			t.Fatal("invalid youth", p.Name)
		}
		counts[r.Owner]++
	}
	for id, v := range c.Clubs {
		want := 2
		if c.Leagues[v.League].Tier == 4 {
			want = 1
		}
		if id == 0 {
			want = 5
		}
		if v.IsReserve {
			want = 0
		}
		if counts[id] != want {
			t.Fatalf("%d %s (%d) got %d want %d", c.Season, v.Name, id, counts[id], want)
		}
	}
	if err := finance.Check(c); err != nil {
		t.Fatal(err)
	}
}
func TestIntakeDivisions(t *testing.T) {
	var base Document
	if err := unpack("world", &base); err != nil {
		t.Fatal(err)
	}
	var db registry
	if err := unpack("clubs", &db); err != nil {
		t.Fatal(err)
	}
	seen := map[int]bool{}
	for _, v := range base.Career.Clubs {
		tier := base.Career.Leagues[v.League].Tier
		if v.IsReserve {
			tier = 0
		}
		if seen[tier] {
			continue
		}
		for _, spec := range db.Catalog {
			if spec.Club == v.Name {
				d, err := newWorld(spec.ID, 123)
				if err != nil {
					t.Fatal(err)
				}
				verifyIntake(t, d.Career, 0)
				seen[tier] = true
				t.Log(tier, v.Name)
				break
			}
		}
		if len(seen) == 5 {
			return
		}
	}
	t.Fatal(seen)
}
func TestIntakeDecade(t *testing.T) {
	if os.Getenv("TL_INTAKE_DECADE") == "" {
		t.Skip("full world run")
	}
	d, err := newWorld(0, 42)
	if err != nil {
		t.Fatal(err)
	}
	c := d.Career
	e, err := season.New(c, 4)
	if err != nil {
		t.Fatal(err)
	}
	if err = e.EnableMarket(); err != nil {
		t.Fatal(err)
	}
	for range 10 {
		// Keep the test manager's first team eligible without playing the renewal UI.
		for i := range c.Players {
			r := c.Players[i].Registration
			if r.Owner == 0 && r.Contract != nil {
				r.Contract.EndSeason = c.Season + 3
			}
		}
		start := len(c.Players)
		if _, err = e.Run(); err != nil {
			t.Fatal(c.Season, err)
		}
		verifyIntake(t, c, start)
		for i := range c.Players {
			if e.Player(c.Players[i].ID) != &c.Players[i] {
				t.Fatal("stale player index")
			}
		}
		t.Logf("%d: %d clubs, %d new players", c.Season, len(c.Clubs), len(c.Players)-start)
	}
}
