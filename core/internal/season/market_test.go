package season

import (
	"reflect"
	"testing"

	"touchline/core/internal/finance"
	"touchline/core/internal/model"
)

func marketWorld(t *testing.T, workers int) *Engine {
	t.Helper()
	old, _ := smallWorld(t, workers)
	s := old.s
	s.Books = &model.Books{Tick: s.Season * 52, Accounts: make([]model.Account, len(s.Clubs))}
	for i := range s.Clubs {
		s.Books.Accounts[i] = model.Account{Balance: 100000000, Opening: 100000000, WageLimit: 100000, PayrollLimit: 2000000}
		for j := 0; j < 4; j++ {
			p := *old.squads[i][j+1]
			p.ID = 100*i + 20 + j
			s.Players = append(s.Players, p)
		}
	}
	for i := range s.Players {
		p := &s.Players[i]
		p.Potential = 70
		p.Age = 25
		p.Injury = 0
		p.Banned = 0
		p.Registration = &model.Registration{Owner: p.Club, Squad: model.FirstTeam, FirstTeamClubs: []int{p.Club}, Contract: &model.Contract{Wage: 2000, EndSeason: s.Season + 5, SignedTier: 1}}
	}
	e, err := New(s, workers)
	if err != nil {
		t.Fatal(err)
	}
	if err = e.EnableMarket(); err != nil {
		t.Fatal(err)
	}
	return e
}
func TestWeeklyUserOffer(t *testing.T) {
	e := marketWorld(t, 2)
	d := model.Deal{Kind: "transfer", Player: 120, From: 1, To: 0, Years: 4, Wage: 8000, Fee: 2000000}
	if e.Commit(d) == nil || e.Reserve(d) == nil || e.Submit(d) != nil || e.Submit(d) == nil || e.players[120].Club != 1 {
		t.Fatal("weekly submission bypassed")
	}
	e.negotiate()
	if e.players[120].Club != 0 || e.s.Books.Accounts[0].Reserved != 0 {
		t.Fatal(e.Replies())
	}
	if err := finance.Check(e.s); err != nil {
		t.Fatal(err)
	}
}
func TestApprovalAndFallback(t *testing.T) {
	for _, approve := range []bool{false, true} {
		e := marketWorld(t, 4)
		a := model.Deal{Kind: "transfer", Player: 20, From: 0, To: 1, Fee: 100000001, Wage: 8000, Years: 4}
		b := a
		b.To = 2
		b.Fee = 1000000
		b.Wage = 6000
		e.market.pending = []offer{{d: a}, {d: b}}
		if approve {
			if e.ApproveSale(a) != nil || e.ApproveSale(b) != nil {
				t.Fatal("approval")
			}
		}
		e.negotiate()
		if !approve && e.players[20].Club != 0 || approve && (e.players[20].Club != 2 || e.market.stats.Failed == 0) {
			t.Fatal("incorrect sale", e.Replies())
		}
		if err := finance.Check(e.s); err != nil {
			t.Fatal(err)
		}
	}
}
func TestMarketWorkers(t *testing.T) {
	run := func(w int) *Engine {
		e := marketWorld(t, w)
		for range 5 {
			e.negotiate()
			e.s.Books.Tick++
		}
		return e
	}
	a, b := run(1), run(4)
	if a.market.stats.Offers == 0 || !reflect.DeepEqual(a.s, b.s) || !reflect.DeepEqual(a.market, b.market) {
		t.Fatal("worker-dependent negotiation")
	}
}
func TestZeroMinuteLoan(t *testing.T) {
	e := marketWorld(t, 2)
	p := e.players[120]
	p.LeagueStats.Minutes = 300
	d := model.Deal{Kind: "loan", Player: 120, From: 1, To: 2, Years: 1, Fee: 10000, Minutes: 450}
	if !e.settle(finance.NewBatch(e.s), d) {
		t.Fatal("loan failed")
	}
	e.s.Books.Tick += 40
	e.prepareContracts()
	e.finishSummer()
	if len(e.market.stats.Completed) != 1 || e.market.stats.Completed[0].Minutes != 0 {
		t.Fatal("missing zero-minute spell")
	}
	a := e.s.Books.Accounts[2]
	if len(a.Entries) < 2 || a.Entries[1].Amount != -2500 {
		t.Fatal(a.Entries)
	}
	if err := finance.Check(e.s); err != nil {
		t.Fatal(err)
	}
}

func TestCounterAndDeadline(t *testing.T) {
	for _, w := range []int{1, 4} {
		e := marketWorld(t, 2)
		e.s.Books.Tick += w
		p := e.players[120]
		value := price(p, e.t.OVR(p), true)
		d := model.Deal{Kind: "transfer", Player: p.ID, From: 1, To: 0, Fee: value * 9 / 10, Wage: 8000, Years: 4}
		if err := e.Submit(d); err != nil {
			t.Fatal(err)
		}
		e.negotiate()
		matched := false
		for _, r := range e.Replies() {
			if r.Deal != d {
				continue
			}
			matched = true
			if w == 1 && (r.Status != "counter" || r.Ask != value-value/50) || w == 4 && r.Status != "declined" {
				t.Fatal(r)
			}
		}
		if !matched {
			t.Fatal("missing decision")
		}
	}
}

func TestFailedCommitUsesNextOffer(t *testing.T) {
	e := marketWorld(t, 2)
	a := model.Deal{Kind: "transfer", Player: 20, From: 0, To: 1, Fee: 1000000, Wage: 100001, Years: 4}
	b := a
	b.To = 2
	b.Wage = 5000
	e.market.pending = []offer{{d: a, approved: true}, {d: b, approved: true}}
	e.negotiate()
	if e.players[20].Club != 2 || e.s.Books.Accounts[1].Reserved != 0 || e.market.stats.Failed == 0 {
		t.Fatal(e.Replies())
	}
}

func TestReserveInternalContract(t *testing.T) {
	e := marketWorld(t, 2)
	e.s.Clubs[1].Parent = 2
	e.s.Clubs[1].IsReserve = true
	p := e.players[120]
	p.Age = 20
	contract := *p.Registration.Contract
	x := finance.NewBatch(e.s)
	d := model.Deal{Kind: "promote", Player: p.ID, From: 1, To: 3}
	if x.Commit(e.s, e.t, p, d) == nil {
		t.Fatal("unrelated club")
	}
	d.To = 2
	if err := x.Commit(e.s, e.t, p, d); err != nil {
		t.Fatal(err)
	}
	if p.Club != 2 || *p.Registration.Contract != contract || len(x.Squad(1)) != 19 || len(x.Squad(2)) != 21 {
		t.Fatal("invalid internal promotion")
	}
	if err := finance.Check(e.s); err != nil {
		t.Fatal(err)
	}
}

func TestUserCannotSetTokenBuyOption(t *testing.T) {
	e := marketWorld(t, 2)
	d := model.Deal{Kind: "loan", From: 1, To: 0, Player: 120, Fee: 500000, Years: 1, Minutes: 450, BuyOption: 1}
	if e.Submit(d) == nil {
		t.Fatal("token buy option accepted")
	}
	d.BuyOption = 0
	if err := e.Submit(d); err != nil {
		t.Fatal(err)
	}
}
