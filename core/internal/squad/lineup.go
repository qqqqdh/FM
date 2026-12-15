package squad

import (
	"cmp"
	"fmt"
	"math"
	"runtime"
	"slices"
	"sync"

	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

type Selection struct {
	Formation string           `json:"formation"`
	Lineup    [rules.Slots]int `json:"lineup"`
}

type candidate struct {
	id        int
	scores    [rules.PositionCount]float64
	loanBonus float64
}

// Select keeps candidates in saved roster order. Pre-ranking each position once
// replaces the repeated scan of the remaining squad in all eight formations.
func Select(t *rules.Tables, season int, c *model.Club, roster []*model.Player, compareFormations bool) Selection {
	available := make([]*model.Player, 0, len(roster))
	for _, p := range roster {
		if p.Injury == 0 && p.Banned == 0 {
			available = append(available, p)
		}
	}
	current, known := t.Formation(c.Tactics.Formation)
	if known && c.ID == 0 && len(c.Lineup) == rules.Slots {
		valid := true
		for _, id := range c.Lineup {
			if !slices.ContainsFunc(available, func(p *model.Player) bool { return p.ID == id }) {
				valid = false
				break
			}
		}
		if valid {
			result := Selection{Formation: c.Tactics.Formation}
			copy(result.Lineup[:], c.Lineup)
			return result
		}
	}
	if len(available) < rules.Slots {
		available = roster
	}
	players := make([]candidate, len(available))
	tactics := &c.Tactics
	if c.ID == 0 {
		tactics = nil
	}
	for i, p := range available {
		players[i] = candidate{id: p.ID, scores: t.Scores(p, tactics)}
		if c.ID != 0 && p.OwedMinutes(season) {
			players[i].loanBonus = 20
		}
	}
	order := make([]int, rules.PositionCount*len(players))
	var ranked [rules.PositionCount][]int
	for pos := range ranked {
		ids := order[pos*len(players) : (pos+1)*len(players)]
		for i := range ids {
			ids[i] = i
		}
		slices.SortFunc(ids, func(i, j int) int {
			a, b := &players[i], &players[j]
			if d := cmp.Compare(b.scores[pos]+b.loanBonus, a.scores[pos]+a.loanBonus); d != 0 {
				return d
			}
			return cmp.Compare(i, j)
		})
		ranked[pos] = ids
	}
	bestScore := math.Inf(-1)
	var best Selection
	used := make([]bool, len(players))
	try := func(f rules.Formation) {
		clear(used)
		result := Selection{Formation: f.Name}
		score := 0.0
		for slot, pos := range f.Slots {
			for _, i := range ranked[pos] {
				if used[i] {
					continue
				}
				used[i] = true
				result.Lineup[slot] = players[i].id
				// The loan bonus affects selection only, never formation scoring.
				score += players[i].scores[pos]
				break
			}
		}
		preference := 0
		if t.Preferred[c.CoachStyle] == f.Name {
			preference += 2
		}
		if t.Preferred[c.Style] == f.Name {
			preference++
		}
		score += float64(preference)
		if score > bestScore {
			best, bestScore = result, score
		}
	}
	if known {
		try(t.Formations[current])
	}
	// Saves and tactics are validated at entry. If a caller passes an
	// unknown formation, rebuild the XI using the best valid formation.
	if !known || c.ID != 0 && compareFormations {
		for i, f := range t.Formations {
			if !known || i != current {
				try(f)
			}
		}
	}
	return best
}

// Validate the lineup projection once when loading the career. Legacy
// attributes and detailed positions are normalized by the 0.3.25 loader.
func Validate(t *rules.Tables, s *model.Career) error {
	counts := make([]int, len(s.Clubs))
	for _, p := range s.Players {
		if !p.Active() {
			continue
		}
		if p.Club >= len(counts) || !t.HasPosition(p.Position) || len(p.Attributes) != 15 {
			return fmt.Errorf("invalid lineup input for player %d", p.ID)
		}
		counts[p.Club]++
	}
	for i, c := range s.Clubs {
		if _, ok := t.Formation(c.Tactics.Formation); !ok || c.ID != i || counts[i] < rules.Slots {
			return fmt.Errorf("invalid squad or formation for club %d", c.ID)
		}
	}
	return nil
}

// SelectAll rebuilds rosters from the same ordered player list as fixLineups.
// Workers only read this snapshot and own disjoint result entries.
func SelectAll(t *rules.Tables, s *model.Career, workers int) []Selection {
	rosters := make([][]*model.Player, len(s.Clubs))
	for i := range s.Players {
		p := &s.Players[i]
		if p.Active() {
			rosters[p.Club] = append(rosters[p.Club], p)
		}
	}
	results := make([]Selection, len(s.Clubs))
	if workers <= 0 {
		workers = runtime.GOMAXPROCS(0)
	}
	workers = min(workers, len(results))
	var wg sync.WaitGroup
	run := func(first int) {
		for i := first; i < len(results); i += workers {
			results[i] = Select(t, s.Season, &s.Clubs[i], rosters[i], true)
		}
	}
	for i := 1; i < workers; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); run(i) }()
	}
	run(0)
	wg.Wait()
	return results
}
