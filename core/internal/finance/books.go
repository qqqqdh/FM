// Package finance owns all account postings and registration transitions.
package finance

import (
	"fmt"
	"slices"

	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

type Money = model.Money

func MarketWage(ovr int) Money {
	a, b := max(0, ovr-60), max(0, ovr-90)
	return Money((1000 + 9*a*a + 10*b*b + 50) / 100 * 100)
}

func tier(s *model.Career, id int) int   { return s.Leagues[s.Clubs[id].League].Tier }
func valid(s *model.Career, id int) bool { return id >= 0 && id < len(s.Clubs) }

func post(s *model.Career, id int, kind string, player int, amount Money) {
	if amount == 0 {
		return
	}
	a := &s.Books.Accounts[id]
	a.Balance += amount
	a.Entries = append(a.Entries, model.Entry{Tick: s.Books.Tick, Kind: kind, Player: player, Amount: amount})
}

type roster struct {
	owned, borrowed, active int
	wages                   Money
}

func totals(s *model.Career) []roster {
	teams := make([]roster, len(s.Clubs))
	for i := range s.Players {
		p := &s.Players[i]
		count(teams, p, 1)
	}
	return teams
}

// Check validates registration and reservations before advancing the journal cursor.
func Check(s *model.Career) error {
	b := s.Books
	if b == nil || len(b.Accounts) != len(s.Clubs) || len(s.Academy) != 0 {
		return fmt.Errorf("invalid account or academy projection")
	}
	for i, c := range s.Clubs {
		if c.League < 0 || c.League >= len(s.Leagues) {
			return fmt.Errorf("invalid league for club %d", i)
		}
		a := b.Accounts[i]
		if a.WeeklyIncome < 0 || a.Gate < 0 || a.WageLimit < 0 || a.PayrollLimit < 0 || a.WeeklyIncome > maxAmount || a.Gate > maxAmount {
			return fmt.Errorf("invalid terms for club %d", i)
		}
	}
	ids := make(map[int]bool, len(s.Players))
	for i := range s.Players {
		p := &s.Players[i]
		r := p.Registration
		if ids[p.ID] || r == nil || r.Squad > model.FirstTeam || (r.Squad == model.FirstTeam) != (r.Contract != nil) {
			return fmt.Errorf("invalid player registration %d", p.ID)
		}
		ids[p.ID] = true
		if (r.Squad == model.Youth) != (r.CallupWage > 0) || r.CallupWage < 0 || r.CallupWage > maxAmount {
			return fmt.Errorf("invalid call-up terms %d", p.ID)
		}
		if r.Squad == model.FreeAgent {
			if p.Loan != nil || r.InYouthTeam || r.Owner != 0 || p.Club != 0 {
				return fmt.Errorf("registered free agent %d", p.ID)
			}
			continue
		}
		if !valid(s, r.Owner) || !valid(s, p.Club) || p.Loan == nil && p.Club != r.Owner {
			return fmt.Errorf("invalid owner %d", p.ID)
		}
		if r.Squad == model.Youth && (p.Age > 23 || r.InYouthTeam || slices.Contains(r.FirstTeamClubs, r.Owner)) {
			return fmt.Errorf("ineligible youth %d", p.ID)
		}
		if c := r.Contract; c != nil && (c.Wage <= 0 || c.Wage > maxAmount || c.EndSeason <= s.Season || c.SignedTier < 1 || c.SignedTier > 4 || !slices.Contains(r.FirstTeamClubs, r.Owner)) {
			return fmt.Errorf("invalid contract %d", p.ID)
		}
		if p.Loan != nil {
			l := p.Loan.Terms
			if l == nil || l.Club != p.Club || l.Club == r.Owner || l.WageShare < 0 || l.WageShare > 100 || l.YouthWage < 0 || l.YouthWage > maxAmount || p.Loan.Until <= s.Season || r.InYouthTeam {
				return fmt.Errorf("invalid loan %d", p.ID)
			}
		}
	}
	reserved := make([]Money, len(s.Clubs))
	for id, d := range b.Reservations {
		if !ids[id] || id != d.Player || !valid(s, d.To) || !amountsOK(d) {
			return fmt.Errorf("invalid reservation %d", id)
		}
		reserved[d.To] += d.Fee + d.Compensation
	}
	for id, team := range totals(s) {
		extra := 0
		if tier(s, id) >= 3 {
			extra = min(team.borrowed, 2)
		}
		if team.owned+team.borrowed > 25+extra || team.borrowed > 2 {
			return fmt.Errorf("club %d exceeds registration limit", id)
		}
		if b.Accounts[id].Reserved != reserved[id] {
			return fmt.Errorf("club %d reservation mismatch", id)
		}
	}
	return reconcile(b)
}

func reconcile(b *model.Books) error {
	net := Money(0)
	for id := range b.Accounts {
		a := &b.Accounts[id]
		if a.CheckedEntries > len(a.Entries) {
			return fmt.Errorf("club %d journal truncated", id)
		}
		balance := a.Opening + a.CheckedChange
		for _, v := range a.Entries[a.CheckedEntries:] {
			balance += v.Amount
			switch v.Kind {
			case "transfer", "compensation", "loan":
				net += v.Amount
			case "income", "gate", "payroll", "expense":
			default:
				return fmt.Errorf("unknown posting %q", v.Kind)
			}
		}
		if balance != a.Balance {
			return fmt.Errorf("club %d ledger mismatch", id)
		}
	}
	if net != 0 {
		return fmt.Errorf("unbalanced interclub fees %d", net)
	}
	// Publish checkpoints only after both sides of all transfers reconcile.
	for i := range b.Accounts {
		a := &b.Accounts[i]
		a.CheckedEntries = len(a.Entries)
		a.CheckedChange = a.Balance - a.Opening
	}
	return nil
}

func Week(s *model.Career, homes []int) error {
	if len(homes) != len(s.Clubs) {
		return fmt.Errorf("invalid home fixture counts")
	}
	if err := Check(s); err != nil {
		return err
	}
	for id, team := range totals(s) {
		a := &s.Books.Accounts[id]
		post(s, id, "income", 0, a.WeeklyIncome)
		post(s, id, "gate", 0, Money(homes[id])*a.Gate)
		post(s, id, "payroll", 0, -team.wages)
	}
	if err := reconcile(s.Books); err != nil {
		return err
	}
	s.Books.Checks++
	s.Books.Tick++
	if window(s.Books.Tick) != window(s.Books.Tick-1) {
		for id := range s.Books.Reservations {
			Cancel(s, id)
		}
	}
	return nil
}

func release(p *model.Player, season int) {
	p.Club = 0
	p.Loan = nil
	p.Registration = &model.Registration{Ambition: p.Registration.Ambition, Former: p.Registration.Owner, Released: season, FirstTeamClubs: p.Registration.FirstTeamClubs}
}

// Recheck the full season once before discarding its individual postings.
func closeBooks(b *model.Books, year int) error {
	if b.TransferStart < 0 || b.TransferStart > len(b.Transfers) {
		return fmt.Errorf("invalid transfer offset")
	}
	if n := len(b.History); n > 0 && b.History[n-1].Season >= year {
		return fmt.Errorf("season %d already closed", year)
	}
	summary := model.SeasonBooks{Season: year, Checks: b.Checks, Transactions: len(b.Transfers) - b.TransferStart, Clubs: make([]model.ClubTotals, len(b.Accounts))}
	var net Money
	for i, a := range b.Accounts {
		c := &summary.Clubs[i]
		c.Opening, c.Closing = a.Opening, a.Balance
		for _, entry := range a.Entries {
			switch entry.Kind {
			case "expense":
				c.Expenses -= entry.Amount
			case "income":
				c.Income += entry.Amount
			case "gate":
				c.Gate += entry.Amount
			case "payroll":
				c.Payroll -= entry.Amount
			case "transfer", "loan", "compensation":
				if entry.Amount > 0 {
					c.FeesIn += entry.Amount
				} else {
					c.FeesOut -= entry.Amount
				}
			default:
				return fmt.Errorf("unknown posting %q", entry.Kind)
			}
		}
		net += c.FeesIn - c.FeesOut
		if c.Opening+c.Income+c.Gate-c.Payroll-c.Expenses+c.FeesIn-c.FeesOut != c.Closing {
			return fmt.Errorf("club %d closing mismatch", i)
		}
	}
	if net != 0 {
		return fmt.Errorf("unbalanced closing fees %d", net)
	}
	b.History = append(b.History, summary)
	b.Checks, b.TransferStart = 0, len(b.Transfers)
	for i := range b.Accounts {
		a := &b.Accounts[i]
		a.Opening = a.Balance
		a.Entries = nil
		a.CheckedEntries, a.CheckedChange = 0, 0
	}
	return nil
}

// Rollover runs after birthdays, promotion and the season counter advance.
func Rollover(s *model.Career, t *rules.Tables, previous []int) error {
	if err := closeBooks(s.Books, s.Season-1); err != nil {
		return err
	}
	for id := range s.Books.Reservations {
		Cancel(s, id)
	}
	for i := range s.Players {
		p := &s.Players[i]
		r := p.Registration
		if r.Squad == model.FreeAgent {
			continue
		}
		if p.Loan != nil && p.Loan.Until <= s.Season {
			p.Loan = nil
			p.Club = r.Owner
		}
		c := r.Contract
		if r.Squad == model.Youth && p.Age >= 24 || c != nil && c.EndSeason <= s.Season {
			release(p, s.Season)
			continue
		}
		if c != nil && c.SignedTier == 1 && previous[r.Owner] == 1 && tier(s, r.Owner) == 2 {
			// 0.3.25 rounds the clause to 0.01억 after applying the floor.
			scaled := max(MarketWage(t.OVR(p))*70, c.Wage*75)
			c.Wage = min(c.Wage, (scaled+5000)/10000*100)
			p.Morale = max(0, p.Morale-5)
		}
		if r.InYouthTeam && p.Age >= 24 {
			r.InYouthTeam = false
		}
	}
	s.Books.Tick = s.Season * 52
	return Check(s)
}

func count(teams []roster, p *model.Player, sign int) {
	r := p.Registration
	if r.Squad == model.FreeAgent {
		return
	}
	owner := &teams[r.Owner]
	if p.Active() {
		teams[p.Club].active += sign
	}
	wage := Money(0)
	if r.Contract != nil {
		owner.owned += sign
		wage = r.Contract.Wage
	}
	if p.Loan == nil {
		owner.wages += Money(sign) * wage
		return
	}
	l := p.Loan.Terms
	if r.Squad == model.Youth {
		wage = l.YouthWage
	}
	retained := (wage*Money(l.WageShare) + 50) / 100
	owner.wages += Money(sign) * retained
	teams[l.Club].borrowed += sign
	teams[l.Club].wages += Money(sign) * (wage - retained)
}

func LoanPenalty(s *model.Career, p *model.Player) {
	fee := p.Loan.Terms.Fee / 4
	post(s, p.Club, "loan", p.ID, -fee)
	post(s, p.Registration.Owner, "loan", p.ID, fee)
}

func Spend(s *model.Career, amount Money) error {
	a := s.Books.Accounts[0]
	if amount <= 0 || amount > a.Balance-a.Reserved {
		return fmt.Errorf("가용 예산이 부족합니다")
	}
	post(s, 0, "expense", 0, -amount)
	return nil
}

// Payroll uses the same loan shares as the weekly journal.
func Payroll(s *model.Career, id int) Money { return totals(s)[id].wages }
