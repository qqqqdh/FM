package competition

import (
	"math/rand/v2"
	"slices"
	"testing"
	"touchline/core/internal/model"
)

func TestCalendarAndDoubleHeaders(t *testing.T) {
	ids := make([]int, 12)
	for i := range ids {
		ids[i] = i
	}
	rounds := twelve(ids)
	if len(rounds) != 38 {
		t.Fatal(len(rounds))
	}
	homes := make([]int, 12)
	for _, r := range rounds {
		seen := map[int]bool{}
		for _, g := range r {
			if seen[g[0]] || seen[g[1]] || g[0] == g[1] {
				t.Fatal("duplicate booking", g)
			}
			seen[g[0]], seen[g[1]] = true, true
			homes[g[0]]++
		}
		if len(seen) != 12 {
			t.Fatal("incomplete round")
		}
	}
	for _, n := range homes {
		if n != 19 {
			t.Fatal("unbalanced home schedule", homes)
		}
	}
	if slots := Slots([]Game{{1, 2}, {3, 4}, {2, 3}, {5, 6}}); len(slots) != 2 || !slices.Equal(slots[0], []Game{{1, 2}, {3, 4}, {5, 6}}) {
		t.Fatal(slots)
	}
	r := robin([]int{0, 1, 2, 3, 4})
	appear := map[int]int{}
	for _, gs := range r {
		if len(gs) != 2 {
			t.Fatal("odd round")
		}
		for _, g := range gs {
			appear[g[0]]++
			appear[g[1]]++
		}
	}
	for i := 0; i < 5; i++ {
		if appear[i] != 4 {
			t.Fatal(i, appear)
		}
	}
}
func TestCupByesAndNeutralVenue(t *testing.T) {
	r := rand.New(rand.NewPCG(1, 2))
	cup := knock(r, "fa", "domestic", []int{0, 1, 2, 3, 4}, 3)
	finals := 0
	for w := 1; w <= 40; w++ {
		err := cup.Step(w, r, func(gs []Game, neutral bool) []Score {
			if neutral {
				if len(gs) != 1 {
					t.Fatal("neutral before final")
				}
				finals++
			}
			return make([]Score, len(gs))
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	if cup.Games != 4 || cup.Winner < 0 || cup.Winner > 4 || finals != 1 {
		t.Fatal(cup)
	}
}
func TestReserveCannotPassRelegatedParent(t *testing.T) {
	s := model.Career{Season: 2026, Leagues: []model.League{{Country: "X", Tier: 1}, {Country: "X", Tier: 2}}}
	for id, pts := range []int{90, 80, 20, 10, 95, 80, 70, 60} {
		c := model.Club{ID: id, League: id / 4, Parent: -1, MinTier: 1}
		c.Pts = pts
		s.Clubs = append(s.Clubs, c)
	}
	s.Clubs[4].IsReserve = true
	s.Clubs[4].Parent = 3
	// Club zero stays in the top league. The reserve wins tier two, but its parent drops.
	moves, err := Promote(&s, rand.New(rand.NewPCG(3, 4)), nil)
	if err != nil || len(moves) != 4 || s.Clubs[4].League != 1 || s.Clubs[5].League != 0 || s.Clubs[6].League != 0 {
		t.Fatal(moves, err)
	}
}
