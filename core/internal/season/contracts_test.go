package season

import (
	"encoding/json"
	"os"
	"testing"

	"touchline/core/internal/finance"
	"touchline/core/internal/model"
)

func TestContractOpening(t *testing.T) {
	path := os.Getenv("TOUCHLINE_CONTRACT_OPENING")
	if path == "" {
		t.Skip("set TOUCHLINE_CONTRACT_OPENING to the Noria contract projection")
	}
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	var s model.Career
	if err = json.NewDecoder(f).Decode(&s); err != nil {
		t.Fatal(err)
	}
	e, err := New(&s, 4)
	if err != nil {
		t.Fatal(err)
	}
	if err = e.Start(); err != nil {
		t.Fatal(err)
	}
	var prospect *model.Player
	for i := range s.Players {
		p := &s.Players[i]
		if p.Registration.Squad == model.Youth && p.Registration.Owner == 1 {
			prospect = p
			break
		}
	}
	if prospect == nil {
		t.Fatal("missing youth player")
	}
	before := len(e.squads[1])
	wage := prospect.Registration.CallupWage
	d := model.Deal{Kind: "callup", Player: prospect.ID, From: 1, To: 1}
	if err = e.Commit(d); err != nil {
		t.Fatal(err)
	}
	if len(e.squads[1]) != before+1 || prospect.Registration.Contract.Wage != wage {
		t.Fatal("stale match roster")
	}
	d = model.Deal{Kind: "loan", Player: prospect.ID, From: 1, To: 2, Years: 1, Share: 30, Fee: 12345}
	if err = e.Reserve(d); err != nil {
		t.Fatal(err)
	}
	if err = e.Commit(d); err != nil {
		t.Fatal(err)
	}
	if len(e.squads[1]) != before || prospect.Club != 2 || s.Books.Accounts[2].Reserved != 0 {
		t.Fatal("loan registration")
	}
	if err = e.AdvanceWeek(); err != nil {
		t.Fatal(err)
	}
	if err = finance.Check(&s); err != nil {
		t.Fatal(err)
	}
	if s.Books.Checks != 1 || len(s.Books.Transfers) != 2 {
		t.Fatal("missing journal entries")
	}
}
