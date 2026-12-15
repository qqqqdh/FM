package competition

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"touchline/core/internal/model"
)

type Move struct{ Club, From, To int }
type entrant struct{ id, group, rank int }
type Leg func(home, away int, extra bool) Score

func Promote(s *model.Career, r *rand.Rand, leg Leg) ([]Move, error) {
	var moves []Move
	current := func(id int) int {
		for _, m := range moves {
			if m.Club == id {
				return s.Leagues[m.To].Tier
			}
		}
		return s.Leagues[s.Clubs[id].League].Tier
	}
	table := func(id int) model.Table { return s.Clubs[id].Table }
	tie := func(hi, lo entrant) entrant {
		a, b := leg(lo.id, hi.id, false), leg(hi.id, lo.id, false)
		diff := a.Away + b.Home - a.Home - b.Away
		if diff == 0 {
			x := leg(hi.id, lo.id, true)
			diff = x.Home - x.Away
			if diff == 0 && hi.rank == lo.rank && r.IntN(2) == 0 {
				return lo
			}
		}
		if diff < 0 {
			return lo
		}
		return hi
	}
	seed := func(a, b entrant) int {
		if a.rank != b.rank {
			return a.rank - b.rank
		}
		x, y := table(a.id), table(b.id)
		if x.Pts != y.Pts {
			return y.Pts - x.Pts
		}
		if x.GF-x.GA != y.GF-y.GA {
			return y.GF - y.GA - x.GF + x.GA
		}
		return a.group - b.group
	}
	bracket := func(field []entrant, winners int) []int {
		slices.SortStableFunc(field, seed)
		for len(field) > winners {
			n := min(len(field)/2, len(field)-winners)
			next := slices.Clone(field[:len(field)-2*n])
			pool := slices.Clone(field[len(next):])
			for len(pool) > 0 {
				hi := pool[0]
				pool = pool[1:]
				j := len(pool) - 1
				for i := len(pool) - 1; i >= 0; i-- {
					if pool[i].group != hi.group {
						j = i
						break
					}
				}
				next = append(next, tie(hi, pool[j]))
				pool = slices.Delete(pool, j, j+1)
			}
			field = next
			slices.SortStableFunc(field, seed)
		}
		var ids []int
		for _, t := range field {
			ids = append(ids, t.id)
		}
		return ids
	}
	seen := map[string]bool{}
	for _, l := range s.Leagues {
		if seen[l.Country] {
			continue
		}
		seen[l.Country] = true
		byTier := map[int]int{}
		for i, ll := range s.Leagues {
			if ll.Country == l.Country {
				byTier[ll.Tier] = i
			}
		}
		for tier := 1; tier < 4; tier++ {
			hi, ok := byTier[tier]
			lo, found := byTier[tier+1]
			if !ok || !found {
				continue
			}
			rg := s.Leagues[lo].Rule
			lowGroups := Groups(s, lo)
			slots := 2
			special := rg.Direct > 0 || rg.Playoff != nil || rg.SpanishFourth
			if special {
				slots = len(lowGroups) * rg.Direct
				if p := rg.Playoff; p != nil {
					if p.PerGroup {
						slots += p.Winners * len(lowGroups)
					} else {
						slots += p.Winners
					}
				}
				if rg.ChampionPlayoff > 0 {
					slots -= rg.ChampionPlayoff - 1
				}
				if rg.SpanishFourth {
					slots = 10
				}
			}
			forced := func(id int) bool {
				c := s.Clubs[id]
				return c.MinTier > tier || c.Parent >= 0 && current(c.Parent) >= tier
			}
			relegate := func(group []int, n int, more bool) []int {
				var forcedIDs, others []int
				for _, id := range group {
					if forced(id) {
						forcedIDs = append(forcedIDs, id)
					} else {
						others = append(others, id)
					}
				}
				slices.Reverse(others)
				if more {
					n = max(n, len(forcedIDs))
				}
				all := append(forcedIDs, others...)
				return all[:min(n, len(all))]
			}
			var down []int
			if n := s.Leagues[hi].Rule.Relegate; n > 0 {
				for _, g := range Groups(s, hi) {
					down = append(down, relegate(Rank(g, table), n, false)...)
				}
			} else {
				down = relegate(standings(s, hi), slots, true)
			}
			eligible := func(id int) bool {
				c := s.Clubs[id]
				return c.MinTier <= tier && (c.Parent < 0 || !slices.Contains(down, c.Parent) && current(c.Parent) < tier)
			}
			var up []int
			if !special {
				for _, id := range standings(s, lo) {
					if eligible(id) {
						up = append(up, id)
					}
				}
			} else {
				groups := make([][]entrant, len(lowGroups))
				var champions, entrants, extras []entrant
				for j, g := range lowGroups {
					for _, id := range Rank(g, table) {
						if eligible(id) && !(rg.NoReserves && s.Clubs[id].IsReserve) {
							groups[j] = append(groups[j], entrant{id, j, len(groups[j]) + 1})
						}
					}
					field := groups[j]
					if len(field) == 0 {
						return nil, fmt.Errorf("no eligible group in %s", s.Leagues[lo].Name)
					}
					championship := rg.ChampionPlayoff > 0 && (j-s.Season%len(groups)+len(groups))%len(groups) < rg.ChampionPlayoff
					if championship {
						champions = append(champions, field[0])
					} else {
						n := rg.Direct
						if rg.SpanishFourth {
							n = 1
						}
						for _, t := range field[:min(n, len(field))] {
							up = append(up, t.id)
						}
					}
					if p := rg.Playoff; p != nil {
						var part []entrant
						for _, t := range field {
							if t.rank >= p.From && t.rank <= p.To {
								part = append(part, t)
							}
							if t.rank == p.To+1 {
								extras = append(extras, t)
							}
						}
						if p.PerGroup {
							up = append(up, bracket(part, p.Winners)...)
						} else {
							entrants = append(entrants, part...)
						}
					}
				}
				if len(champions) > 0 {
					up = append(up, bracket(champions, 1)...)
				}
				if p := rg.Playoff; p != nil && !p.PerGroup {
					slices.SortStableFunc(extras, func(a, b entrant) int {
						x, y := table(a.id), table(b.id)
						if x.Pts != y.Pts {
							return y.Pts - x.Pts
						}
						if x.GF-x.GA != y.GF-y.GA {
							return y.GF - y.GA - x.GF + x.GA
						}
						return a.id - b.id
					})
					up = append(up, bracket(append(entrants, extras[:min(p.Extra, len(extras))]...), p.Winners)...)
				}
				if rg.SpanishFourth {
					if len(groups) != 5 {
						return nil, fmt.Errorf("Spanish fourth group count")
					}
					var pool []entrant
					for _, rank := range []int{2, 3} {
						off := 1 + r.IntN(4)
						for j, field := range groups {
							other := groups[(j+off)%5]
							if len(field) < 5 || len(other) < 5 {
								return nil, fmt.Errorf("Spanish fourth qualifiers")
							}
							pool = append(pool, tie(field[rank-1], other[6-rank]))
						}
					}
					slices.SortStableFunc(pool, func(a, b entrant) int {
						if a.rank != b.rank {
							return a.rank - b.rank
						}
						return a.group - b.group
					})
					for len(pool) > 0 {
						h := pool[0]
						pool = pool[1:]
						var options []int
						weak := 0
						other := slices.ContainsFunc(pool, func(x entrant) bool { return x.group != h.group })
						for k, x := range pool {
							if other && x.group == h.group {
								continue
							}
							if x.rank > weak {
								weak = x.rank
								options = nil
							}
							if x.rank == weak {
								options = append(options, k)
							}
						}
						k := options[r.IntN(len(options))]
						up = append(up, tie(h, pool[k]).id)
						pool = slices.Delete(pool, k, k+1)
					}
				}
			}
			n := min(len(down), len(up))
			for _, id := range down[:n] {
				moves = append(moves, Move{id, hi, lo})
			}
			for _, id := range up[:n] {
				moves = append(moves, Move{id, lo, hi})
			}
		}
	}
	changed := map[int]bool{}
	for _, m := range moves {
		if changed[m.Club] || s.Clubs[m.Club].League != m.From {
			return nil, fmt.Errorf("duplicate movement for club %d", m.Club)
		}
		changed[m.Club] = true
	}
	for _, m := range moves {
		s.Clubs[m.Club].League = m.To
	}
	// The save schema places the managed league at index zero.
	if li := s.Clubs[0].League; li != 0 {
		s.Leagues[0], s.Leagues[li] = s.Leagues[li], s.Leagues[0]
		for i := range s.Clubs {
			c := &s.Clubs[i]
			switch c.League {
			case 0:
				c.League = li
			case li:
				c.League = 0
			}
		}
	}
	return moves, nil
}
