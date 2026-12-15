package api

import (
	"testing"
	"touchline/core/internal/season"
)

func TestSelectedLowerDivision(t *testing.T) {
	var db registry
	if err := unpack("clubs", &db); err != nil {
		t.Fatal(err)
	}
	spec := db.Catalog[len(db.Catalog)-1]
	d, err := newWorld(spec.ID, 98765)
	if err != nil {
		t.Fatal(err)
	}
	c := d.Career
	if c.Clubs[0].Name != spec.Club || c.Books.Accounts[0].Balance != won(spec.Budget) || c.Leagues[c.Clubs[0].League].Name != spec.League {
		t.Fatal("wrong user club or budget")
	}
	e, err := season.New(c, 4)
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range c.Clubs[0].Lineup {
		if p := e.Player(id); p == nil || p.Club != 0 {
			t.Fatal("invalid selected XI")
		}
	}
	if err = e.EnableMarket(); err != nil {
		t.Fatal(err)
	}
	if err = e.Start(); err != nil {
		t.Fatal(err)
	}
	if err = e.AdvanceWeek(); err != nil {
		t.Fatal(err)
	}
	s := Session{Doc: d, Engine: e}
	before := c.Books.Accounts[0].Balance
	if err = s.hire("director", 0); err == nil || c.Books.Accounts[0].Balance != before {
		t.Fatal("wrong role must not be charged")
	}
	if err = s.hire("director", 3); err != nil {
		t.Fatal(err)
	}
	if price, weeks := s.scoutTerms(20); price != 2500 || weeks != 1 {
		t.Fatal("missing scouting discount")
	}
	if err = s.hire("director", 3); err == nil || c.Books.Accounts[0].Balance != before-50000 {
		t.Fatal("duplicate charge")
	}
}
