package finance

import (
	"encoding/json"
	"testing"

	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

func career(n int) *model.Career {
	s := &model.Career{Season: 2026, Books: &model.Books{Tick: 2026 * 52}}
	for i := 0; i < 3; i++ {
		s.Clubs = append(s.Clubs, model.Club{ID: i, League: i, Tactics: model.Tactics{Formation: "4-4-2"}})
		s.Leagues = append(s.Leagues, model.League{Tier: i + 1})
		s.Books.Accounts = append(s.Books.Accounts, model.Account{Opening: 10000000, Balance: 10000000, WageLimit: 50000, PayrollLimit: 1000000})
		for j := 0; j < n; j++ {
			p := model.Player{ID: len(s.Players), Club: i, Pos: "MF", Position: "CM", Age: 21, Morale: 80}
			p.Registration = &model.Registration{Squad: model.FirstTeam, Owner: i, FirstTeamClubs: []int{i}, Contract: &model.Contract{Wage: 10000, SignedTier: i + 1, EndSeason: 2030}}
			s.Players = append(s.Players, p)
		}
	}
	s.Players = append(s.Players, model.Player{ID: len(s.Players), Age: 20, Position: "CM", Pos: "MF", Registration: &model.Registration{}})
	return s
}

func ruleTables(t *testing.T) *rules.Tables {
	t.Helper()
	tab, err := rules.Load()
	if err != nil {
		t.Fatal(err)
	}
	return tab
}

func apply(t *testing.T, s *model.Career, d model.Deal, ok bool) {
	t.Helper()
	before, err := json.Marshal(s)
	if err != nil {
		t.Fatal(err)
	}
	err = Commit(s, ruleTables(t), &s.Players[d.Player], d)
	if (err == nil) != ok {
		t.Fatalf("%+v: %v", d, err)
	}
	if !ok {
		after, err := json.Marshal(s)
		if err != nil {
			t.Fatal(err)
		}
		if string(before) != string(after) {
			t.Fatal("rejection changed career")
		}
	}
	if err := Check(s); err != nil {
		t.Fatal(err)
	}
}
func TestInvalidFormationRejectsDeparture(t *testing.T) {
	s := career(20)
	s.Clubs[1].Tactics.Formation = "missing"
	apply(t, s, model.Deal{Kind: "release", Player: 20, From: 1, To: 1}, false)
}

func TestYouthContractAndReturn(t *testing.T) {
	s := career(20)
	p := &s.Players[60]
	apply(t, s, model.Deal{Kind: "sign", Player: 60, To: 1, Youth: true, Compensation: 345, Former: 2}, true)
	if p.Active() || p.Registration.Contract != nil || s.Books.Accounts[2].Balance != 10000345 {
		t.Fatal("youth compensation")
	}
	call := model.Deal{Kind: "callup", Player: 60, From: 1, To: 1, Years: 3, Wage: 999}
	apply(t, s, call, false)
	call.Wage = 1000
	apply(t, s, call, true)
	c := *p.Registration.Contract
	if c.EndSeason != 2029 || c.SignedTier != 2 || c.SignedTick != s.Books.Tick {
		t.Fatal(c)
	}
	apply(t, s, model.Deal{Kind: "demote", Player: 60, From: 1, To: 1}, true)
	if p.Active() || totals(s)[1].wages != 201000 {
		t.Fatal("demotion changed payroll")
	}
	apply(t, s, call, false)
	apply(t, s, model.Deal{Kind: "return", Player: 60, From: 1, To: 1}, true)
	if *p.Registration.Contract != c {
		t.Fatal("placement extended contract")
	}
	apply(t, s, model.Deal{Kind: "renew", Player: 60, From: 1, To: 1, Years: 4, Wage: 1500}, true)
	apply(t, s, model.Deal{Kind: "release", Player: 60, From: 1, To: 1}, true)
	apply(t, s, model.Deal{Kind: "sign", Player: 60, To: 1, Youth: true}, false)
	apply(t, s, model.Deal{Kind: "sign", Player: 60, To: 1, Years: 2, Wage: 1000}, true)
}
func TestReservedTransferRechecksCashAndResale(t *testing.T) {
	s := career(20)
	p := &s.Players[0]
	d := model.Deal{Kind: "transfer", From: 0, To: 1, Fee: 9999999, Youth: true}
	for range 2 {
		if err := Reserve(s, ruleTables(t), p, d); err != nil {
			t.Fatal(err)
		}
	}
	if s.Books.Accounts[1].Reserved != d.Fee {
		t.Fatal("double reservation")
	}
	post(s, 1, "payroll", 0, -2)
	apply(t, s, d, false)
	Cancel(s, 0)
	d.Fee = 750
	apply(t, s, d, true)
	if p.Active() || p.Registration.Contract != nil || s.Books.Accounts[0].Balance != 10000750 {
		t.Fatal("transfer")
	}
	apply(t, s, d, false)
	d.From, d.To = 1, 2
	apply(t, s, d, false)
	s.Books.Tick += 11
	apply(t, s, d, true)
	s.Books.Accounts[0].Balance++
	if Check(s) == nil {
		t.Fatal("unposted balance accepted")
	}
}
func TestLoansRelegationAndAgeOut(t *testing.T) {
	s := career(20)
	p := &s.Players[0]
	apply(t, s, model.Deal{Kind: "sign", Player: 60, To: 1, Youth: true}, true)
	apply(t, s, model.Deal{Kind: "loan", Player: 60, From: 1, To: 2, Years: 1, Wage: 1001, Share: 30}, true)
	if s.Players[60].Registration.Contract != nil || !s.Players[60].Active() {
		t.Fatal("youth loan")
	}
	s.Books.Tick += 40
	apply(t, s, model.Deal{Kind: "loan", To: 2, Years: 1, Share: 25, Fee: 10}, true)
	teams := totals(s)
	if teams[0].wages != 192500 || teams[1].wages != 200300 || teams[2].wages != 208201 {
		t.Fatal(teams)
	}
	s.Season++
	s.Clubs[0].League = 1
	s.Players[60].Age = 24
	s.Players[1].Registration.Contract.EndSeason = s.Season
	if err := Rollover(s, ruleTables(t), []int{1, 2, 3}); err != nil {
		t.Fatal(err)
	}
	if p.Loan == nil || p.Registration.Contract.Wage != 7500 || p.Morale != 75 || p.Registration.Contract.EndSeason != 2030 {
		t.Fatal("owner relegation")
	}
	for _, id := range []int{1, 60} {
		if s.Players[id].Registration.Squad != model.FreeAgent {
			t.Fatal(id)
		}
	}
	s.Season++
	if err := Rollover(s, ruleTables(t), []int{2, 2, 3}); err != nil {
		t.Fatal(err)
	}
	if p.Loan != nil || p.Club != 0 || p.Registration.Contract.Wage != 7500 {
		t.Fatal("loan return")
	}
}
func TestRegistrationAndWageLimits(t *testing.T) {
	s := career(25)
	apply(t, s, model.Deal{Kind: "sign", Player: 75, To: 1, Youth: true}, true)
	apply(t, s, model.Deal{Kind: "callup", Player: 75, From: 1, To: 1, Years: 3, Wage: 1000}, false)
	apply(t, s, model.Deal{Kind: "loan", To: 1, Years: 1}, false)
	for i := 0; i < 3; i++ {
		apply(t, s, model.Deal{Kind: "loan", Player: i, To: 2, Years: 1}, i < 2)
	}
	s = career(16)
	apply(t, s, model.Deal{Kind: "transfer", To: 1, Years: 3, Wage: 1000}, false)
	s.Books.Accounts[1].PayrollLimit = 160000
	apply(t, s, model.Deal{Kind: "sign", Player: 48, To: 1, Years: 3, Wage: 1000}, false)
	s.Players[48].Age = 24
	apply(t, s, model.Deal{Kind: "sign", Player: 48, To: 1, Youth: true}, false)
}

func TestOptionWithPairedReleaseIsAtomic(t *testing.T) {
	s := career(25)
	apply(t, s, model.Deal{Kind: "loan", Player: 1, To: 2, BuyOption: 5000, Years: 1}, true)
	d := model.Deal{Kind: "option", Player: 1, To: 2, Fee: 5000, Years: 2, Wage: 10000}
	apply(t, s, d, false)
	d.Release = 51
	d.Wage = 1
	apply(t, s, d, false)
	d.Wage = 10000
	apply(t, s, d, true)
	if s.Players[51].Active() || s.Players[1].Loan != nil || s.Players[1].Registration.Owner != 2 || s.Books.Accounts[0].Balance != 10005000 {
		t.Fatal("option settlement")
	}
	apply(t, s, d, false)
}

func TestAuditDetectsMissingCounterparty(t *testing.T) {
	s := career(20)
	post(s, 0, "transfer", 1, 123)
	if Check(s) == nil {
		t.Fatal("one-sided transfer passed")
	}
}
