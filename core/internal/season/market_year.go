package season

import (
	"slices"
	"touchline/core/internal/finance"
	"touchline/core/internal/model"
)

// Recompute lower-league headroom from recurring income and two years of surplus.
func (e *Engine) budgets() {
	s := e.s
	for id := 1; id < len(s.Clubs); id++ {
		a := &s.Books.Accounts[id]
		base := e.market.initial[id]
		room := max(0, a.Balance-max(750000, base.Grant*2)) / 104
		a.PayrollLimit = max(base.PayrollLimit, a.WeeklyIncome) + room
		a.WageLimit = max(base.WageLimit, a.WeeklyIncome/16) + room/8
	}
}
func (e *Engine) prepareContracts() {
	s, m := e.s, e.market
	x := finance.NewBatch(s)
	for i := range s.Players {
		p := &s.Players[i]
		if p.Loan == nil || p.Loan.Until > s.Season+1 {
			continue
		}
		if rec, ok := m.loans[p.ID]; ok {
			if p.OwedMinutes(s.Season) {
				finance.LoanPenalty(s, p)
			}
			rec.End = s.Books.Tick
			rec.Minutes = max(0, p.LeagueStats.Minutes-p.Loan.StartMinutes)
			m.stats.Completed = append(m.stats.Completed, rec)
			delete(m.loans, p.ID)
		}
		l := p.Loan.Terms
		if l.Club != 0 && l.BuyOption > 0 && !p.OwedMinutes(s.Season) && l.BuyOption <= price(p, e.t.OVR(p), false)*11/10 {
			e.settle(x, model.Deal{Kind: "option", From: p.Registration.Owner, To: l.Club, Player: p.ID, Fee: l.BuyOption, Years: 4, Wage: finance.MarketWage(e.t.OVR(p))})
		}
	}
	for i := range s.Players {
		p := &s.Players[i]
		c := p.Registration.Contract
		if c == nil || c.EndSeason > s.Season+1 || p.Loan != nil {
			continue
		}
		id := p.Club
		office := id == 0 && s.Leagues[s.Clubs[0].League].Country == "OFFICE"
		if id == 0 && !office {
			continue
		}
		if !office && len(x.Squad(id)) > 19 && (p.Age >= 33 || p.LeagueStats.Minutes < 180 && p.Age >= 26) {
			continue
		}
		d := model.Deal{Kind: "renew", Player: p.ID, From: id, To: id, Years: 4 + p.ID%3, Wage: finance.MarketWage(e.t.OVR(p))}
		if x.Commit(s, e.t, p, d) == nil {
			m.stats.Renewals++
		}
	}
}
func (e *Engine) summerRound() {
	s, m := e.s, e.market
	w := s.Books.Tick % 52

	if m.summerHook != nil {
		m.summerHook(w)
	}
	e.negotiate()
	s.Books.Tick++
}
func (e *Engine) finishSummer() {
	s, m := e.s, e.market
	for s.Books.Tick%52 < 44 {
		e.summerRound()
	}
	for id := 1; id < len(s.Clubs); id++ {
		m.stats.Clubs++
		if s.Books.Accounts[id].Balance < 0 {
			m.stats.Negative++
		}
	}
}
func (e *Engine) replenish() {
	e.market.promoted = nil
	s := e.s
	for id := 1; id < len(s.Clubs); id++ {
		finance.Grant(s, id)
	}
	e.budgets()
	x := finance.NewBatch(s)
	free := []*model.Player{}
	youth := make([][]*model.Player, len(s.Clubs))
	ratings := map[int]int{}
	for i := range s.Players {
		p := &s.Players[i]
		ratings[p.ID] = e.t.OVR(p)
		if p.Registration.Squad == model.FreeAgent {
			free = append(free, p)
		}
		if p.Registration.Squad == model.Youth && p.Loan == nil {
			youth[p.Club] = append(youth[p.Club], p)
		}
	}
	slices.SortStableFunc(free, func(a, b *model.Player) int { return ratings[b.ID] - ratings[a.ID] })
	order := e.stream(uint64(s.Books.Tick), 1).Perm(len(s.Clubs))
	for _, id := range order {
		if id == 0 {
			continue
		}
		for _, p := range youth[id] {
			if len(x.Squad(id)) >= 19 {
				break
			}
			if x.Commit(s, e.t, p, model.Deal{Kind: "callup", From: id, To: id, Player: p.ID}) == nil {
				e.market.stats.Callups++
			}
		}
		for len(x.Squad(id)) < 19 {
			n := e.demand(x, id, ratings)
			if n.slots <= 0 {
				break
			}
			found := false
			for pass := 0; pass < 2 && !found; pass++ {
				for _, p := range free {
					if p.Registration.Squad != model.FreeAgent || pass == 0 && p.Position != n.need || ratings[p.ID] > n.level+8 && len(x.Squad(id)) >= 16 {
						continue
					}
					wage := finance.MarketWage(ratings[p.ID])
					if wage > n.wage {
						continue
					}
					d := model.Deal{Kind: "sign", Player: p.ID, To: id, Years: 3, Wage: wage}
					e.compensation(&d)
					if e.settle(x, d) {
						found = true
						break
					}
				}
			}
			if !found {
				break
			}
		}
	}
	e.refresh()
}

func (e *Engine) compensation(d *model.Deal) {
	p := e.players[d.Player]
	r := p.Registration
	d.Former, d.Compensation = 0, 0
	if r.Released == e.s.Season && r.Former != d.To {
		d.Former = r.Former
		d.Compensation = price(p, e.t.OVR(p), true) / 10
	}
}

// Internal moves keep the player's contract, and count separately from paid transfers.
func (e *Engine) promoteReserves(x *finance.Batch, ratings map[int]int) {
	s, m := e.s, e.market
	if m.promoted == nil {
		m.promoted = map[int]bool{}
	}
	for _, c := range s.Clubs {
		if !c.IsReserve || c.Parent <= 0 || c.ID == 0 || m.promoted[c.ID] {
			continue
		}
		slots, _, room := x.Capacity(c.Parent)
		if slots <= 0 {
			continue
		}
		n := e.demand(x, c.Parent, ratings)
		var best *model.Player
		for _, p := range x.Squad(c.ID) {
			if p.Age > 23 || p.Loan != nil || p.Position != n.need || ratings[p.ID] < n.level-10 || p.Registration.Contract.Wage > room || !x.CanLeave(e.t, p) {
				continue
			}
			if best == nil || ratings[p.ID]+p.Potential > ratings[best.ID]+best.Potential {
				best = p
			}
		}
		if best == nil {
			continue
		}
		d := model.Deal{Kind: "promote", Player: best.ID, From: c.ID, To: c.Parent}
		if x.Commit(s, e.t, best, d) == nil {
			m.promoted[c.ID] = true
			m.stats.Promotions++
		}
	}
}
