package season

import (
	"fmt"
	"touchline/core/internal/finance"
	"touchline/core/internal/model"
)

type Settlement struct {
	ShortSquads                                              int
	WeeksChecked, FirstTeam, Youth, FreeAgents, Transactions int
	Opening, Income, Payroll, Closing                        model.Money
}

func (e *Engine) settlement() *Settlement {
	s := e.s
	b := s.Books
	closed := b.History[len(b.History)-1]
	v := &Settlement{WeeksChecked: closed.Checks, Transactions: closed.Transactions}
	for _, team := range e.squads {
		if len(team) < 11 {
			v.ShortSquads++
		}
	}
	for _, a := range closed.Clubs {
		v.Opening += a.Opening
		v.Closing += a.Closing
		v.Income += a.Income + a.Gate
		v.Payroll += a.Payroll
	}
	for i := range s.Players {
		switch s.Players[i].Registration.Squad {
		case model.Youth:
			v.Youth++
		case model.FirstTeam:
			v.FirstTeam++
		case model.FreeAgent:
			v.FreeAgents++
		}
	}
	return v
}

func (e *Engine) refresh() {
	for id := range e.squads {
		e.squads[id] = e.squads[id][:0]
	}
	for i := range e.s.Players {
		p := &e.s.Players[i]
		if p.Active() {
			e.squads[p.Club] = append(e.squads[p.Club], p)
		}
	}
	for i := range e.s.Clubs {
		c := &e.s.Clubs[i]
		for _, id := range c.Lineup {
			p := e.players[id]
			if p == nil || !p.Active() || p.Club != i {
				c.Lineup = nil
				break
			}
		}
	}
}

func (e *Engine) Reserve(d model.Deal) error {
	if e.active != nil && e.active.live != nil {
		return fmt.Errorf("registration locked during match")
	}
	if e.market != nil && (d.Kind == "transfer" || d.Kind == "sign" || d.Kind == "loan") {
		return fmt.Errorf("submit a weekly offer")
	}
	if e.s.Books == nil {
		return fmt.Errorf("contract input required")
	}
	return finance.Reserve(e.s, e.t, e.players[d.Player], d)
}
func (e *Engine) Commit(d model.Deal) error {
	if e.active != nil && e.active.live != nil {
		return fmt.Errorf("registration locked during match")
	}
	if e.market != nil && (d.Kind == "transfer" || d.Kind == "sign" || d.Kind == "loan") {
		return fmt.Errorf("submit a weekly offer")
	}
	if e.s.Books == nil {
		return fmt.Errorf("contract input required")
	}
	if err := finance.Commit(e.s, e.t, e.players[d.Player], d); err != nil {
		return err
	}
	e.refresh()
	return nil
}
