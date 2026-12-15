package competition

import (
	"fmt"
	"slices"
	"touchline/core/internal/model"
)

type Game [2]int
type Calendar [][]Game

func robin(ids []int) Calendar {
	rotation := slices.Clone(ids)
	if len(rotation)%2 == 1 {
		rotation = append(rotation, -1)
	}
	var out Calendar
	for r := 0; r < len(rotation)-1; r++ {
		var games []Game
		for i := 0; i < len(rotation)/2; i++ {
			a, b := rotation[i], rotation[len(rotation)-1-i]
			if a < 0 || b < 0 {
				continue
			}
			if r%2 != 0 {
				a, b = b, a
			}
			games = append(games, Game{a, b})
		}
		out = append(out, games)
		last := rotation[len(rotation)-1]
		copy(rotation[2:], rotation[1:len(rotation)-1])
		rotation[1] = last
	}
	return out
}
func reverse(in Calendar) Calendar {
	out := make(Calendar, len(in))
	for r, games := range in {
		for _, g := range games {
			out[r] = append(out[r], Game{g[1], g[0]})
		}
	}
	return out
}
func twelve(ids []int) Calendar {
	first := robin(ids)
	out := append(slices.Clone(first), reverse(first)...)
	third := func(g Game) Game {
		i, j := slices.Index(ids, g[0]), slices.Index(ids, g[1])
		if i > j {
			i, j = j, i
		}
		if (j-i)%6 < 3 {
			return Game{ids[i], ids[j]}
		}
		return Game{ids[j], ids[i]}
	}
	for _, games := range first {
		round := make([]Game, len(games))
		for i, g := range games {
			round[i] = third(g)
		}
		out = append(out, round)
	}
	hi, lo := robin(ids[:6]), robin(ids[6:])
	for r := range hi {
		var round []Game
		for _, g := range append(hi[r], lo[r]...) {
			pair := third(g)
			round = append(round, Game{pair[1], pair[0]})
		}
		out = append(out, round)
	}
	return out
}
func balance(a, b []Game) {
	hosts := map[int]bool{}
	op := func(gs []Game) map[int]int {
		m := map[int]int{}
		for _, g := range gs {
			m[g[0]] = g[1]
			m[g[1]] = g[0]
		}
		return m
	}
	p, q := op(a), op(b)
	for _, g := range a {
		if hosts[g[0]] || hosts[g[1]] {
			continue
		}
		for c := g[0]; !hosts[c]; c = q[p[c]] {
			hosts[c] = true
		}
	}
	for i, g := range a {
		if !hosts[g[0]] {
			a[i] = Game{g[1], g[0]}
		}
	}
	for i, g := range b {
		if hosts[g[0]] {
			b[i] = Game{g[1], g[0]}
		}
	}
}
func Groups(s *model.Career, li int) [][]int {
	var ids []int
	for i := range s.Clubs {
		if s.Clubs[i].League == li {
			ids = append(ids, i)
		}
	}
	sizes := s.Leagues[li].GroupSizes
	n := 0
	for _, v := range sizes {
		n += v
	}
	if n != len(ids) || len(sizes) == 0 {
		return [][]int{ids}
	}
	groups := make([][]int, 0, len(sizes))
	for _, size := range sizes {
		groups = append(groups, ids[:size])
		ids = ids[size:]
	}
	return groups
}
func leagueRounds(s *model.Career, li int) Calendar {
	l := s.Leagues[li]
	groups := Groups(s, li)
	var total Calendar
	for _, ids := range groups {
		single := robin(ids)
		rounds := append(slices.Clone(single), reverse(single)...)
		if len(groups) == 1 && len(ids) == 12 && l.Rounds == 38 {
			rounds = twelve(ids)
		} else if extra := l.Rounds - len(rounds); len(groups) == 1 && extra > 0 {
			more := single
			if extra >= len(rounds) {
				more = rounds
			}
			added := reverse(more[:min(len(more), extra)])
			if extra < len(rounds) && len(ids)%2 == 0 {
				for j := 1; j < len(added); j += 2 {
					balance(added[j-1], added[j])
				}
			}
			rounds = append(rounds, added...)
		}
		for len(total) < len(rounds) {
			total = append(total, nil)
		}
		for j, g := range rounds {
			total[j] = append(total[j], g...)
		}
	}
	return total
}
func Schedule(s *model.Career) (Calendar, error) {
	calendar := make(Calendar, 40)
	for li, l := range s.Leagues {
		rounds := leagueRounds(s, li)
		n := len(rounds)
		span := l.CalendarSpan
		if span == 0 {
			switch {
			case n >= 34:
				span = 40
			case n >= 30:
				span = 38
			case n >= 26:
				span = 34
			case n >= 22:
				span = 32
			default:
				span = min(30, n+10)
			}
		}
		start := (40 - span) / 2
		if l.CalendarStart != nil {
			start = *l.CalendarStart
		}
		for i, games := range rounds {
			w := start + (2*i+1)*span/(2*n)
			if w < 0 || w >= len(calendar) {
				return nil, fmt.Errorf("league %d week %d", li, w)
			}
			calendar[w] = append(calendar[w], games...)
		}
	}
	return calendar, nil
}
func Slots(games []Game) [][]Game {
	if len(games) == 0 {
		return [][]Game{{}}
	}
	var rounds [][]Game
	var used []map[int]bool
	for _, g := range games {
		i := 0
		for i < len(rounds) && (used[i][g[0]] || used[i][g[1]]) {
			i++
		}
		if i == len(rounds) {
			rounds = append(rounds, nil)
			used = append(used, map[int]bool{})
		}
		used[i][g[0]] = true
		used[i][g[1]] = true
		rounds[i] = append(rounds[i], g)
	}
	return rounds
}
func Rank(ids []int, table func(int) model.Table) []int {
	out := slices.Clone(ids)
	slices.SortStableFunc(out, func(a, b int) int {
		x, y := table(a), table(b)
		if x.Pts != y.Pts {
			return y.Pts - x.Pts
		}
		if x.GF-x.GA != y.GF-y.GA {
			return (y.GF - y.GA) - (x.GF - x.GA)
		}
		if x.GF != y.GF {
			return y.GF - x.GF
		}
		return a - b
	})
	return out
}
