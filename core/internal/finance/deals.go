package finance

import (
	"fmt"
	"slices"

	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

// Leave headroom for percentage calculations and fee addition.
const maxAmount Money = 1 << 50

func amountsOK(d model.Deal) bool {
	for _, n := range []Money{d.Fee, d.Compensation, d.Wage, d.BuyOption} {
		if n < 0 || n > maxAmount {
			return false
		}
	}
	return d.Share >= 0 && d.Share <= 100 && d.Minutes >= 0 && d.Minutes <= 1800
}

func Cancel(s *model.Career, id int) {
	if d, ok := s.Books.Reservations[id]; ok {
		s.Books.Accounts[d.To].Reserved -= d.Fee + d.Compensation
		delete(s.Books.Reservations, id)
	}
}

func loanStart(s *model.Career) int {
	if s.Books.Tick%52 >= 40 {
		return s.Season + 1
	}
	return s.Season
}
func window(tick int) int {
	season, w := tick/52, tick%52
	switch {
	case w < 5:
		return season * 3
	case w >= 11 && w < 14:
		return season*3 + 1
	case w >= 40:
		return season*3 + 2
	}
	return 0
}

func (x *Batch) departure(s *model.Career, t *rules.Tables, p *model.Player, team roster) error {
	if !p.Active() {
		return nil
	}
	if team.active <= 16 {
		return fmt.Errorf("minimum 16 active players")
	}
	group, ready, owned := 0, 0, 0
	for _, q := range x.members[p.Club] {
		if q == p || !q.Active() || q.Club != p.Club {
			continue
		}
		fit := q.Injury == 0 && q.Banned == 0
		if fit && q.Pos == p.Pos {
			group++
		}
		if q.Position == p.Position {
			if fit {
				ready++
			}
			if q.Loan == nil {
				owned++
			}
		}
	}
	minimum := 3
	if p.Pos == "GK" {
		minimum = 1
	}
	if group < minimum {
		return fmt.Errorf("insufficient %s cover", p.Pos)
	}
	c := s.Clubs[p.Club]
	if c.ID == 0 || c.IsReserve {
		return nil
	}
	f, ok := t.Formation(c.Tactics.Formation)
	if !ok {
		return fmt.Errorf("unknown formation %q for club %d", c.Tactics.Formation, c.ID)
	}
	needed := 0
	for _, slot := range t.Formations[f].Slots {
		if t.Positions[slot].Name == p.Position {
			needed++
		}
	}
	if needed == 0 {
		return nil
	}
	if ready < needed {
		return fmt.Errorf("unfilled %s slot", p.Position)
	}
	if p.Position == "GK" {
		needed++
	}
	if p.Position != "CB" && owned < needed {
		return fmt.Errorf("insufficient owned %s", p.Position)
	}
	return nil
}

func (x *Batch) validate(s *model.Career, t *rules.Tables, p *model.Player, d model.Deal) error {
	if x.s != s || s.Books == nil || p == nil || p.ID != d.Player || x.Player(d.Player) != p || p.Registration == nil || !valid(s, d.To) || !amountsOK(d) {
		return fmt.Errorf("invalid deal")
	}
	r := p.Registration
	if (p.Loan != nil) != (d.Kind == "option") || r.Owner != d.From {
		return fmt.Errorf("ownership changed or on loan")
	}
	b := s.Books
	held, reserved := b.Reservations[p.ID]
	if reserved && held != d {
		return fmt.Errorf("different reserved deal")
	}
	a := b.Accounts[d.To]
	cost := d.Fee + d.Compensation
	if reserved {
		a.Reserved -= cost
	}
	if cost > 0 && cost > a.Balance-a.Reserved {
		return fmt.Errorf("insufficient available cash")
	}
	teams := x.teams
	buyer := teams[d.To]
	if d.Release != 0 {
		if d.Youth || d.Kind != "sign" && d.Kind != "transfer" && d.Kind != "option" && d.Kind != "loan" {
			return fmt.Errorf("unexpected paired release")
		}
		out := x.Player(d.Release)
		if out == nil || out == p || out.Club != d.To || out.Loan != nil || out.Registration.Contract == nil {
			return fmt.Errorf("invalid paired release")
		}
		if _, held := b.Reservations[out.ID]; held {
			return fmt.Errorf("release player reserved")
		}
		if err := x.departure(s, t, out, buyer); err != nil {
			return err
		}
		buyer.owned--
		buyer.wages -= out.Registration.Contract.Wage
	}
	internal := d.To == r.Owner && r.Squad != model.FreeAgent
	if d.Kind != "loan" && (d.Share != 0 || d.Minutes != 0 || d.BuyOption != 0) {
		return fmt.Errorf("unexpected loan terms")
	}
	if d.Kind != "sign" && d.Compensation != 0 || d.Kind != "transfer" && d.Kind != "option" && d.Kind != "loan" && d.Fee != 0 {
		return fmt.Errorf("invalid fee type")
	}
	if d.Kind != "transfer" && d.Kind != "sign" && d.Youth {
		return fmt.Errorf("unexpected youth flag")
	}
	switch d.Kind {
	case "option":
		l := p.Loan.Terms
		if l.Club != d.To || l.BuyOption <= 0 || d.Fee != l.BuyOption || r.LastPurchase != 0 && r.LastPurchase == window(b.Tick) {
			return fmt.Errorf("invalid loan option")
		}
		wage := l.YouthWage
		if r.Contract != nil {
			wage = r.Contract.Wage
		}
		buyer.wages -= wage - (wage*Money(l.WageShare)+50)/100
		buyer.borrowed--
	case "sign":
		if r.Squad != model.FreeAgent || d.Compensation > 0 && (!valid(s, d.Former) || d.Former == d.To) {
			return fmt.Errorf("invalid FA signing")
		}
	case "promote":
		if r.Contract == nil || p.Age > 23 || !s.Clubs[r.Owner].IsReserve || s.Clubs[r.Owner].Parent != d.To || d.Wage != 0 || d.Years != 0 || window(b.Tick) == 0 || r.LastPurchase == window(b.Tick) {
			return fmt.Errorf("invalid reserve promotion")
		}
		if err := x.departure(s, t, p, teams[r.Owner]); err != nil {
			return err
		}
	case "transfer", "loan":
		if internal || r.Squad == model.FreeAgent || window(b.Tick) == 0 {
			return fmt.Errorf("invalid seller or closed window")
		}
		if d.Kind == "transfer" && r.LastPurchase == window(b.Tick) {
			return fmt.Errorf("resale in same window")
		}
		if err := x.departure(s, t, p, teams[r.Owner]); err != nil {
			return err
		}
	case "callup":
		if !internal || r.Squad != model.Youth || d.Years != 3 || d.Wage != r.CallupWage || d.Wage <= 0 {
			return fmt.Errorf("first call-up requires the agreed wage and three years")
		}
	case "renew":
		if !internal || r.Contract == nil || s.Season+d.Years <= r.Contract.EndSeason {
			return fmt.Errorf("renewal must extend contract")
		}
		buyer.wages -= r.Contract.Wage
	case "release", "demote", "return":
		if !internal || d.Wage != 0 || d.Years != 0 {
			return fmt.Errorf("invalid placement or release")
		}
		if d.Kind == "release" {
			return x.departure(s, t, p, buyer)
		}
		if r.Squad != model.FirstTeam || r.InYouthTeam != (d.Kind == "return") {
			return fmt.Errorf("invalid placement")
		}
		if d.Kind == "demote" {
			if p.Age > 23 {
				return fmt.Errorf("over youth age")
			}
			return x.departure(s, t, p, buyer)
		}
		return nil
	default:
		return fmt.Errorf("unknown action %q", d.Kind)
	}
	if d.Youth {
		if p.Age > 23 || slices.Contains(r.FirstTeamClubs, d.To) || d.Wage <= 0 || (!reserved && d.Wage < MarketWage(t.OVR(p))) || d.Years != 0 {
			return fmt.Errorf("ineligible youth signing")
		}
		return nil
	}
	pay := d.Wage
	if d.Kind == "promote" {
		pay = r.Contract.Wage
	} else if d.Kind == "loan" {
		if buyer.borrowed >= 2 || d.Years != 1 || r.InYouthTeam {
			return fmt.Errorf("invalid loan")
		}
		if r.Contract != nil {
			if r.Contract.EndSeason <= loanStart(s)+1 || d.Wage != 0 {
				return fmt.Errorf("contract must cover loan")
			}
			pay = r.Contract.Wage
		}
		pay -= (pay*Money(d.Share) + 50) / 100
	} else if d.Kind != "callup" && (d.Years < 1 || d.Years > 14 || pay < MarketWage(t.OVR(p))) {
		return fmt.Errorf("term or wage below demand")
	}
	limit := 25
	if d.Kind == "loan" && tier(s, d.To) >= 3 {
		limit = 27
	}
	if d.Kind != "renew" && buyer.owned+buyer.borrowed >= limit {
		return fmt.Errorf("registration full")
	}
	if d.Kind == "renew" && pay <= r.Contract.Wage {
		return nil
	}
	if pay > a.WageLimit || buyer.wages+pay > a.PayrollLimit {
		return fmt.Errorf("wage limit")
	}
	return nil
}

func (x *Batch) Reserve(s *model.Career, t *rules.Tables, p *model.Player, d model.Deal) error {
	d = agreedTerms(s, t, p, d)
	if d.Kind != "transfer" && d.Kind != "sign" && d.Kind != "loan" && d.Kind != "option" {
		return fmt.Errorf("not a purchase")
	}
	if err := x.validate(s, t, p, d); err != nil {
		return err
	}
	b := s.Books
	if b.Reservations == nil {
		b.Reservations = make(map[int]model.Deal)
	}
	if _, ok := b.Reservations[d.Player]; !ok {
		b.Reservations[d.Player] = d
		b.Accounts[d.To].Reserved += d.Fee + d.Compensation
	}
	return nil
}

// Original youth offers omitted the future wage. Quote it at signing, and
// keep a reserved offer fixed even if the player's rating changes.
func agreedTerms(s *model.Career, t *rules.Tables, p *model.Player, d model.Deal) model.Deal {
	if p == nil || p.Registration == nil {
		return d
	}
	if d.Youth && d.Wage == 0 && s.Books != nil {
		if held, ok := s.Books.Reservations[p.ID]; ok {
			d.Wage = held.Wage
		} else {
			d.Wage = MarketWage(t.OVR(p))
		}
	}
	if d.Kind == "callup" {
		if d.Wage == 0 {
			d.Wage = p.Registration.CallupWage
		}
		if d.Years == 0 {
			d.Years = 3
		}
	}
	return d
}

// Commit is called by the season owner. No writes precede the final checks.
func (x *Batch) Commit(s *model.Career, t *rules.Tables, p *model.Player, d model.Deal) error {
	d = agreedTerms(s, t, p, d)
	if err := x.validate(s, t, p, d); err != nil {
		return err
	}
	b := s.Books
	r := p.Registration
	Cancel(s, p.ID)
	x.remove(p)
	if d.Release != 0 {
		out := x.Player(d.Release)
		x.remove(out)
		release(out, s.Season)
		b.Transfers = append(b.Transfers, model.Transfer{Tick: b.Tick, Deal: model.Deal{Kind: "release", Player: d.Release, From: d.To, To: d.To}})
	}
	switch d.Kind {
	case "promote":
		r.Owner, p.Club = d.To, d.To
		if !slices.Contains(r.FirstTeamClubs, d.To) {
			r.FirstTeamClubs = append(r.FirstTeamClubs, d.To)
		}
	case "release":
		release(p, s.Season)
	case "demote", "return":
		r.InYouthTeam = d.Kind == "demote"
	case "loan":
		start := loanStart(s)
		base := p.LeagueStats.Minutes
		if start > s.Season {
			base = 0
		}
		p.Loan = &model.Loan{StartSeason: &start, Until: start + 1, StartMinutes: base, Minutes: d.Minutes, Terms: &model.LoanTerms{Fee: d.Fee, Club: d.To, WageShare: d.Share, YouthWage: d.Wage, BuyOption: d.BuyOption}}
		p.Club = d.To
	default:
		if d.Kind == "sign" || d.Kind == "transfer" || d.Kind == "option" {
			p.Loan = nil
			r.LastPurchase = window(b.Tick)
			r.InYouthTeam = false
		}
		r.Owner, p.Club = d.To, d.To
		if d.Youth {
			r.CallupWage = d.Wage
			r.Squad = model.Youth
			r.Contract = nil
		} else {
			r.CallupWage = 0
			r.Squad = model.FirstTeam
			r.Contract = &model.Contract{Wage: d.Wage, EndSeason: s.Season + d.Years, SignedTick: b.Tick, SignedTier: tier(s, d.To)}
			if !slices.Contains(r.FirstTeamClubs, d.To) {
				r.FirstTeamClubs = append(r.FirstTeamClubs, d.To)
			}
		}
	}
	x.add(p)
	if d.Fee > 0 {
		kind := d.Kind
		if kind == "option" {
			kind = "transfer"
		}
		post(s, d.To, kind, p.ID, -d.Fee)
		post(s, d.From, kind, p.ID, d.Fee)
	}
	if d.Compensation > 0 {
		post(s, d.To, "compensation", p.ID, -d.Compensation)
		post(s, d.Former, "compensation", p.ID, d.Compensation)
	}
	b.Transfers = append(b.Transfers, model.Transfer{Tick: b.Tick, Deal: d})
	return nil
}
