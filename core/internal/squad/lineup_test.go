package squad

import (
	"slices"
	"testing"

	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

func TestRosterOrderUserSelectionAndWorkers(t *testing.T) {
	r, err := rules.Load()
	if err != nil {
		t.Fatal(err)
	}
	s := model.Career{Season: 2031}
	for c := 0; c < 10; c++ {
		club := model.Club{ID: c, Tactics: model.Tactics{Formation: "4-4-2", Passing: 1}}
		for i := 0; i < 12; i++ {
			id := 100*c + 20 - i
			p := model.Player{ID: id, Club: c, Position: "CM", Fitness: 100, Attributes: map[string]float64{}}
			for _, role := range r.Positions {
				for _, term := range role.Weights {
					p.Attributes[term.Attribute] = 75
				}
			}
			s.Players = append(s.Players, p)
			if i > 0 {
				club.Lineup = append(club.Lineup, id)
			}
		}
		s.Clubs = append(s.Clubs, club)
	}
	if err := Validate(r, &s); err != nil {
		t.Fatal(err)
	}
	one := SelectAll(r, &s, 1)
	if !slices.Equal(one[0].Lineup[:], s.Clubs[0].Lineup) {
		t.Fatal("lost valid manual lineup")
	}
	if one[1].Lineup[0] != 120 {
		t.Fatal("tie must select first in roster, not lowest ID")
	}
	for _, workers := range []int{4, 8} {
		if !slices.Equal(one, SelectAll(r, &s, workers)) {
			t.Fatalf("%d workers changed result", workers)
		}
	}
	s.Players[1].Banned = 1
	if SelectAll(r, &s, 1)[0].Lineup[0] != 20 {
		t.Fatal("invalid manual selection should be replaced")
	}
	s.Players[1].Banned = 0
	s.Clubs[0].Tactics.Formation = "missing"
	if Validate(r, &s) == nil {
		t.Fatal("unknown saved formation accepted")
	}
	repaired := SelectAll(r, &s, 1)[0]
	if _, ok := r.Formation(repaired.Formation); !ok || repaired.Lineup[0] != 20 {
		t.Fatal("unknown formation reused for the manual XI")
	}
}

func TestLoanMinuteBoundaries(t *testing.T) {
	start, contract := 2031, 2031
	l := &model.Loan{StartSeason: &start, ContractSeason: &contract, StartMinutes: 700, Minutes: 450}
	p := model.Player{Loan: l}
	p.LeagueStats.Minutes = 1150
	if p.OwedMinutes(2031) {
		t.Fatal("exactly at promise")
	}
	p.LeagueStats.Minutes--
	if !p.OwedMinutes(2031) {
		t.Fatal("one minute short")
	}
	start = 2032
	if !p.OwedMinutes(2031) || p.OwedMinutes(2032) {
		t.Fatal("summer start and subsequent reset")
	}
	l.StartSeason = nil
	l.Until = 2033
	if !p.OwedMinutes(2031) {
		t.Fatal("legacy summer loan")
	}
}
