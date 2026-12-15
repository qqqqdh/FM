package finance

import (
	"encoding/json"
	"testing"

	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

func TestAgreedWageSurvivesDevelopment(t *testing.T) {
	s := career(20)
	p := &s.Players[60]
	apply(t, s, model.Deal{Kind: "sign", Player: 60, To: 1, Youth: true, Wage: 1200}, true)
	if totals(s)[1].wages != 200000 {
		t.Fatal("charged before call-up")
	}
	p.Attributes = map[string]float64{}
	tab := rules.Load()
	for _, pos := range tab.Positions {
		for _, term := range pos.Weights {
			p.Attributes[term.Attribute] = 98
		}
	}
	if MarketWage(tab.OVR(p)) <= 1200 {
		t.Fatal("growth fixture")
	}
	call := model.Deal{Kind: "callup", Player: 60, From: 1, To: 1}
	s.Books.Accounts[1].WageLimit = 1199
	apply(t, s, call, false)
	s.Books.Accounts[1].WageLimit = 50000
	call.Wage = 1500
	apply(t, s, call, false)
	call.Wage = 0
	apply(t, s, call, true)
	if c := p.Registration.Contract; c.Wage != 1200 || c.EndSeason != 2029 || p.Registration.CallupWage != 0 {
		t.Fatal(c)
	}
}

func TestIncrementalJournalAndClosing(t *testing.T) {
	s := career(20)
	b := s.Books
	a := &b.Accounts[0]
	a.WeeklyIncome = 200000
	a.Gate = 150
	for year := 2026; year < 2036; year++ {
		opening := a.Balance
		for range 40 {
			if err := Week(s, []int{1, 0, 0}); err != nil {
				t.Fatal(err)
			}
			if a.CheckedEntries != len(a.Entries) {
				t.Fatal("unchecked postings")
			}
		}
		if year == 2026 {
			a.Entries[0].Amount++
			if err := Check(s); err != nil {
				t.Fatal("weekly audit reread a closed batch")
			}
			if err := closeBooks(b, year); err == nil || len(b.History) != 0 || len(a.Entries) != 120 {
				t.Fatal("discarded corrupt journal")
			}
			a.Entries[0].Amount--
			post(s, 0, "transfer", 1, 30)
			if Check(s) == nil || a.CheckedEntries != 120 {
				t.Fatal("advanced cursor on failed audit")
			}
			post(s, 1, "transfer", 1, -30)
			if err := Check(s); err != nil {
				t.Fatal(err)
			}
			data, err := json.Marshal(b)
			if err != nil {
				t.Fatal(err)
			}
			var reloaded model.Books
			if err = json.Unmarshal(data, &reloaded); err != nil {
				t.Fatal(err)
			}
			if reloaded.Accounts[0].CheckedEntries != 0 || reconcile(&reloaded) != nil {
				t.Fatal("restore")
			}
		}
		if err := closeBooks(b, year); err != nil {
			t.Fatal(err)
		}
		h := b.History[year-2026]
		c := h.Clubs[0]
		if h.Checks != 40 || c.Opening != opening || c.Gate != 6000 || c.Payroll != 8000000 || c.Income != 8000000 || a.Opening != c.Closing || c.Closing != opening+6000+c.FeesIn {
			t.Fatal(h)
		}
		if b.Checks != 0 || a.Entries != nil || a.CheckedEntries != 0 {
			t.Fatal("journal retained")
		}
	}
}
