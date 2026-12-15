package api

import (
	"fmt"
	"slices"
	"touchline/core/internal/competition"
	"touchline/core/internal/finance"
	"touchline/core/internal/model"
)

func (s *Session) projection(id int) (view, error) {
	c, e := s.Doc.Career, s.Engine
	staff, err := s.staff(id)
	if err != nil {
		return nil, err
	}
	club := c.Clubs[id]
	a := c.Books.Accounts[id]
	pay := finance.Payroll(c, id)
	home := 0
	for w, week := range e.Fixtures() {
		if w >= e.Week() {
			for _, g := range week {
				if g[0] == id {
					home++
				}
			}
		}
	}
	left := max(0, e.Weeks()-e.Week())
	var teams []int
	for _, v := range c.Clubs {
		if v.League == club.League {
			teams = append(teams, v.ID)
		}
	}
	rank := slices.Index(competition.Rank(teams, func(i int) model.Table { return c.Clubs[i].Table }), id) + 1
	quality := map[int][]int{}
	var due []view
	var change model.Money
	for i := range c.Players {
		p := &c.Players[i]
		r := p.Registration
		if !p.Active() {
			continue
		}
		if p.Club >= 0 && c.Clubs[p.Club].League == club.League {
			quality[p.Club] = append(quality[p.Club], e.Rating(p))
		}
		if r.Owner == id && r.Contract != nil && r.Contract.EndSeason <= c.Season+1 {
			ask := finance.MarketWage(e.Rating(p))
			change += ask - r.Contract.Wage
			due = append(due, view{"name": p.Name, "id": p.ID, "end": r.Contract.EndSeason, "now": r.Contract.Wage, "ask": ask})
		}
	}
	strength := map[int]int{}
	for k, ps := range quality {
		slices.Sort(ps)
		for _, v := range ps[max(0, len(ps)-11):] {
			strength[k] += v
		}
	}
	predicted := 1
	for _, k := range teams {
		if strength[k] > strength[id] {
			predicted++
		}
	}
	n := len(teams)
	band := max(1, (n+6)/7)
	target := min(n, max((n*65+99)/100, predicted+2))
	switch a.Objective {
	case "title":
		target = min(3, n)
	case "promotion":
		target = band
	case "survival", "develop":
		target = max(1, n-band)
	}
	totals := map[string]model.Money{}
	for _, v := range a.Entries {
		totals[v.Kind] += v.Amount
	}
	closing := a.Balance + (a.WeeklyIncome-pay)*model.Money(left) + model.Money(home)*a.Gate
	return view{"name": club.Name, "staff": staff["current"], "objective": a.Objective, "target": target, "expected": predicted, "rank": rank, "played": club.Played, "wages": pay, "margin": a.WeeklyIncome - pay, "home": home, "left": left, "gate": a.Gate, "income": a.WeeklyIncome, "balance": a.Balance, "closing": closing, "change": change, "due": due, "totals": totals, "facilities": fmt.Sprintf("훈련 %d · 회복 %d · 의료 %d", club.Training, club.Recovery, club.Medic)}, nil
}
