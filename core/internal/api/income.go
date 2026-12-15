package api

import (
	"math"
	"slices"
	"touchline/core/internal/finance"
	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

// Recompute recurring receipts from the selected roster instead of reusing
// the template's commercial and wage data when the season or team changes.
func receipts(c *model.Career, old *legacyFile) error {
	tab := rules.Load()
	for i := range c.Players {
		p := &c.Players[i]
		if r := p.Registration; r.Squad == model.Youth && r.CallupWage == 0 {
			r.CallupWage = finance.MarketWage(tab.OVR(p))
		}
	}
	if err := finance.Check(c); err != nil {
		return err
	}
	n := len(c.Clubs)
	due := make([]float64, n)
	ratings := make([][]int, n)
	sums := make([]float64, len(c.Leagues))
	counts := make([]int, len(c.Leagues))
	groups := map[string]map[int][]float64{}
	weeks := 40
	if old != nil {
		weeks = old.TotalWeeks
	}
	for i := range c.Players {
		p := &c.Players[i]
		if !p.Active() {
			continue
		}
		r := p.Registration
		salary := model.Money(0)
		if r.Contract != nil {
			salary = r.Contract.Wage
		} else if p.Loan != nil {
			salary = p.Loan.Terms.YouthWage
		}
		amount := float64(salary) / 10000
		if p.Loan != nil {
			part := amount * float64(p.Loan.Terms.WageShare) / 100
			due[r.Owner] += part
			amount -= part
		}
		due[p.Club] += amount
		ratings[p.Club] = append(ratings[p.Club], tab.OVR(p))
	}
	for i, t := range c.Clubs {
		l := c.Leagues[t.League]
		sums[t.League] += due[i]
		counts[t.League]++
		if groups[l.Flag] == nil {
			groups[l.Flag] = map[int][]float64{}
		}
		grant := float64(c.Books.Accounts[i].Grant) / 10000
		if old != nil {
			if m := old.Clubs[i].MarketSpending; m.Season == c.Season {
				grant -= m.GrantReduction
			}
		}
		groups[l.Flag][l.Tier] = append(groups[l.Flag][l.Tier], grant)
	}
	support := map[string][5]float64{}
	for flag, buckets := range groups {
		grant := [5]float64{0, 0, .5, 1.5, 1.25}
		below := 0.
		for tier := 4; tier >= 2; tier-- {
			a := buckets[tier]
			if len(a) == 0 {
				continue
			}
			slices.Sort(a)
			median := (a[len(a)/2] + a[(len(a)-1)/2]) / 2
			grant[tier] = max(grant[tier], math.Ceil((below-median)*100/float64(weeks)-1e-8)/100)
			below = median + grant[tier]*float64(weeks)
		}
		support[flag] = grant
	}
	for i, t := range c.Clubs {
		l := c.Leagues[t.League]
		base := 5.5
		if l.Tier != 1 {
			base = max(1, .95*(sums[t.League]-due[i])/float64(max(1, counts[t.League]-1)))
		}
		total := 0
		slices.Sort(ratings[i])
		for _, v := range ratings[i][max(0, len(ratings[i])-18):] {
			total += v
		}
		coef := [5]float64{0, 1, .5, .25, .1}
		bonus := math.Round(max(0, float64(total)/18-75)*1.75*coef[l.Tier]*100) / 100
		if old != nil {
			p := old.Clubs[i].Parachute
			if p.Left == 2 {
				bonus += math.Round(p.Amount*50) / 100
			} else if p.Left == 1 {
				bonus += math.Round(p.Amount*25) / 100
			}
		}
		c.Books.Accounts[i].WeeklyIncome = won(math.Round((base+bonus+support[l.Flag][l.Tier])*100) / 100)
	}
	return nil
}
