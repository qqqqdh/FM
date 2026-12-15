package api

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"touchline/core/internal/model"
	"touchline/core/internal/rules"
	"touchline/core/internal/squad"
)

type Academy struct {
	Season, Start, Round int
	Clubs                []int
	Table                map[int]*model.Table
	Games                []Result
	Players              map[int]*model.PlayerStats
}
type Progress struct {
	Season, Week, Rating, Club, Minutes, Goals int
	Loan, Option, Sold, Exercised              bool
}

func (s *Session) trainees() map[int][]*model.Player {
	teams := map[int][]*model.Player{}
	c := s.Doc.Career
	for i := range c.Players {
		p := &c.Players[i]
		r := p.Registration
		if p.Age > 23 || p.Loan != nil || p.Injury > 0 || p.Banned > 0 || r.Squad == model.FreeAgent || p.Club == 0 && r.Squad != model.Youth && !r.InYouthTeam {
			continue
		}
		teams[p.Club] = append(teams[p.Club], p)
	}
	return teams
}
func (s *Session) join() error {
	c, e := s.Doc.Career, s.Engine
	if c.Clubs[0].IsReserve || s.Doc.Youth.Season == c.Season || e.Weeks()-e.Week() < 14 {
		return fmt.Errorf("일반 구단만 시즌 종료 14주 전까지 한 번 참가할 수 있습니다")
	}
	if n := len(s.trainees()[0]); n < 11 {
		return fmt.Errorf("출전 가능한 유스 %d명 · 11명이 필요합니다", n)
	}
	y := Academy{Season: c.Season, Start: e.Week(), Table: map[int]*model.Table{}, Players: map[int]*model.PlayerStats{}}
	for _, club := range c.Clubs {
		if !club.IsReserve && c.Leagues[club.League].Flag == c.Leagues[c.Clubs[0].League].Flag {
			y.Clubs = append(y.Clubs, club.ID)
			y.Table[club.ID] = &model.Table{}
			if len(y.Clubs) == 8 {
				break
			}
		}
	}
	if len(y.Clubs) < 8 {
		return fmt.Errorf("같은 국가 구단 부족")
	}
	s.Doc.Youth = y
	return nil
}
func (s *Session) youthRound() {
	c, e, y := s.Doc.Career, s.Engine, &s.Doc.Youth
	if y.Season != c.Season || y.Round >= 14 || e.Week() < y.Start+(y.Round+1)*(e.Weeks()-y.Start)/14 {
		return
	}
	order := slices.Clone(y.Clubs)
	for range y.Round % 7 {
		last := order[7]
		copy(order[2:], order[1:7])
		order[1] = last
	}
	rosters := s.trainees()
	tab := rules.Load()
	rng := rand.New(rand.NewPCG(c.Seed+uint64(c.Season), uint64(y.Round+1)))
	power := map[int]float64{}
	for _, id := range order {
		ps := rosters[id]
		slices.SortStableFunc(ps, func(a, b *model.Player) int { return e.Rating(b) - e.Rating(a) })
		ps = ps[:min(11, len(ps))]
		rosters[id] = ps
		for _, p := range ps {
			power[id] += float64(e.Rating(p)) / float64(len(ps))
		}
		if id != 0 {
			base := float64(48 + 3*max(1, 4-c.Leagues[c.Clubs[id].League].Tier))
			if len(ps) == 0 {
				power[id] = base
			} else {
				power[id] = (base + power[id]) / 2
			}
		}
	}
	for i := range 4 {
		h, a := order[i], order[7-i]
		if y.Round >= 7 {
			h, a = a, h
		}
		score := func(u, v int) int { return max(0, min(5, int(rng.Float64()*3+(power[u]-power[v])/15))) }
		hg, ag := score(h, a), score(a, h)
		if len(rosters[0]) < 11 {
			if h == 0 {
				hg, ag = 0, 3
			}
			if a == 0 {
				hg, ag = 3, 0
			}
		}
		y.Table[h].Add(hg, ag)
		y.Table[a].Add(ag, hg)
		y.Games = append(y.Games, Result{e.Week() - 1, h, a, hg, ag, false})
		for _, id := range []int{h, a} {
			ps := rosters[id]
			if id == 0 && len(ps) < 11 {
				continue
			}
			gf, ga := hg, ag
			if id == a {
				gf, ga = ag, hg
			}
			for _, p := range ps {
				if y.Players[p.ID] == nil {
					y.Players[p.ID] = &model.PlayerStats{}
				}
				v := y.Players[p.ID]
				v.Matches++
				v.Starts++
				v.Minutes += 90
				if ga == 0 && p.Pos == "GK" {
					v.CleanSheets++
				}
				old := p.LeagueStats.Minutes
				p.LeagueStats.Minutes = v.Minutes
				squad.MinutesGrowth(tab, p, v.Minutes-90)
				p.LeagueStats.Minutes = old
			}
			if len(ps) > 1 {
				for range gf {
					j := rng.IntN(len(ps))
					y.Players[ps[j].ID].Goals++
					helper := (j + 1 + rng.IntN(len(ps)-1)) % len(ps)
					y.Players[ps[helper].ID].Assists++
				}
			}
		}
	}
	y.Round++
}
func (s *Session) trackYouth() {
	d := &s.Doc
	c := d.Career
	if d.Growth == nil {
		d.Growth = map[int][]Progress{}
	}
	for i := range c.Players {
		p := &c.Players[i]
		r := p.Registration
		rows := d.Growth[p.ID]
		if len(rows) == 0 && (r.Owner != 0 || r.Squad != model.Youth && !r.InYouthTeam && p.Loan == nil) {
			continue
		}
		now := Progress{Season: c.Season, Week: c.Books.Tick % 52, Rating: s.Engine.Rating(p), Minutes: p.LeagueStats.Minutes, Goals: p.LeagueStats.Goals, Club: p.Club, Loan: p.Loan != nil && r.Owner == 0, Sold: r.Owner != 0}
		if now.Loan {
			now.Option = p.Loan.Terms.BuyOption > 0
			now.Minutes = max(0, now.Minutes-p.Loan.StartMinutes)
		}
		if len(rows) > 0 {
			prev := rows[len(rows)-1]
			now.Exercised = prev.Exercised
			if now.Sold && !prev.Sold {
				for _, x := range c.Books.Transfers {
					if x.Player == p.ID && x.From == 0 && x.Kind == "option" {
						now.Exercised = true
					}
				}
			}
			if now == prev {
				continue
			}
			if prev.Season == now.Season && prev.Loan == now.Loan && prev.Club == now.Club && prev.Week%4 != 0 && len(rows) > 1 && rows[len(rows)-2].Club == prev.Club {
				rows = rows[:len(rows)-1]
			}
		}
		d.Growth[p.ID] = append(rows, now)
	}
}
func (s *Session) academy() view {
	d := &s.Doc
	y := d.Youth
	var teams, players, results []view
	for _, id := range y.Clubs {
		teams = append(teams, view{"name": s.club(id), "t": y.Table[id]})
	}
	for _, g := range y.Games {
		results = append(results, view{"home": s.club(g.Home), "away": s.club(g.Away), "week": g.Week, "hg": g.HG, "ag": g.AG})
	}
	for i := range d.Career.Players {
		p := &d.Career.Players[i]
		rows := d.Growth[p.ID]
		if len(rows) == 0 {
			continue
		}
		last := rows[len(rows)-1]
		players = append(players, view{"id": p.ID, "name": p.Name, "club": s.club(last.Club), "series": rows, "record": y.Players[p.ID]})
	}
	return view{"teams": teams, "results": results, "round": y.Round, "season": y.Season, "players": players, "eligible": len(s.trainees()[0])}
}
