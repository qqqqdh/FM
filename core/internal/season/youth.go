package season

import (
	"slices"
	"touchline/core/internal/finance"
	"touchline/core/internal/model"
)

type YouthRules struct {
	Auto, FAEnabled, LoanEnabled, RequireOption                                               bool
	FAMaxAge, FAMinOvr, FAMinPotential, LoanMaxPotential, LoanAge, LoanMinutes, LoanWageShare int
	LoanMode                                                                                  string
}

func (r YouthRules) Valid() bool {
	return r.FAMaxAge >= 15 && r.FAMaxAge <= 23 && r.FAMinOvr >= 1 && r.FAMinOvr <= 110 && r.FAMinPotential >= 1 && r.FAMinPotential <= 110 && r.LoanAge >= 15 && r.LoanAge <= 23 && r.LoanMaxPotential >= 1 && r.LoanMaxPotential <= 110 && r.LoanMinutes >= 0 && r.LoanMinutes <= 1800 && r.LoanWageShare >= 0 && r.LoanWageShare <= 100 && slices.Contains([]string{"both", "either", "age", "potential"}, r.LoanMode)
}

type YouthReport struct{ Tick, Offers, Loans, Waiting int }

// Explicitly requested academy offers still enter the next market round.
// A loan is never a sale. A purchase option requires the manager's opt-in.
func (e *Engine) YouthOffers(r YouthRules, only int) YouthReport {
	s, m := e.s, e.market
	report := YouthReport{Tick: s.Books.Tick}
	if !r.Valid() || s.Clubs[0].IsReserve {
		return report
	}
	var free, youth []*model.Player
	for i := range s.Players {
		p := &s.Players[i]
		reg := p.Registration
		if only != 0 && only != p.ID {
			continue
		}
		if r.FAEnabled && reg.Squad == model.FreeAgent && p.Age <= r.FAMaxAge && p.Potential >= r.FAMinPotential && e.Rating(p) >= r.FAMinOvr && !slices.Contains(reg.FirstTeamClubs, 0) {
			free = append(free, p)
		}
		if !r.LoanEnabled || reg.Owner != 0 || reg.Squad != model.Youth || p.Loan != nil {
			continue
		}
		age, pot := p.Age == r.LoanAge, p.Potential <= r.LoanMaxPotential
		if only != 0 || r.LoanMode == "age" && age || r.LoanMode == "potential" && pot || r.LoanMode == "both" && age && pot || r.LoanMode == "either" && (age || pot) {
			youth = append(youth, p)
		}
	}
	slices.SortStableFunc(free, func(a, b *model.Player) int {
		if a.Potential != b.Potential {
			return b.Potential - a.Potential
		}
		return e.Rating(b) - e.Rating(a)
	})
	for _, p := range free {
		d := model.Deal{Kind: "sign", Player: p.ID, Youth: true, Wage: finance.MarketWage(e.Rating(p))}
		if e.Submit(d) == nil {
			report.Offers++
		}
	}
	if len(youth) == 0 {
		return report
	}
	if !open(s.Books.Tick % 52) {
		report.Waiting = len(youth)
		return report
	}
	x := finance.NewBatch(s)
	ratings := map[int]int{}
	for i := range s.Players {
		p := &s.Players[i]
		if p.Active() {
			ratings[p.ID] = e.Rating(p)
		}
	}
	n := make([]demand, len(s.Clubs))
	flag := s.Leagues[s.Clubs[0].League].Flag
	for id, c := range s.Clubs {
		if id != 0 && s.Leagues[c.League].Flag == flag {
			n[id] = e.demand(x, id, ratings)
		}
	}
	for _, p := range youth {
		if slices.ContainsFunc(m.pending, func(o offer) bool { return o.d.Player == p.ID }) {
			continue
		}
		v := e.Price(p, true)
		pay := p.Registration.CallupWage
		rating := e.Rating(p)
		best, score := 0, -100
		for id, t := range n {
			if t.loans <= 0 || t.slots <= 0 && t.tier < 3 || t.cash < v*15/100 || t.wage < pay*money(100-r.LoanWageShare)/100 {
				continue
			}
			diff := rating - t.level
			if diff < -10 || diff > 12 || t.starters[p.Position] == 0 {
				continue
			}
			fit := diff + 8*boolInt(t.need == p.Position)
			if fit > score {
				best, score = id, fit
			}
		}
		if best == 0 {
			report.Waiting++
			continue
		}
		d := model.Deal{Kind: "loan", Player: p.ID, To: best, Years: 1, Wage: pay, Fee: v * 15 / 100, Share: r.LoanWageShare, Minutes: r.LoanMinutes}
		if r.RequireOption {
			d.BuyOption = v * 105 / 100
		}
		m.pending = append(m.pending, offer{d: d, approved: true})
		n[best].loans--
		report.Loans++
	}
	return report
}
