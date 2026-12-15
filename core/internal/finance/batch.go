package finance

import (
	"slices"
	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

// Batch is valid while all registration changes go through its Commit.
type Batch struct {
	s       *model.Career
	players map[int]*model.Player
	members [][]*model.Player
	teams   []roster
}

func NewBatch(s *model.Career) *Batch {
	x := &Batch{s: s, players: make(map[int]*model.Player, len(s.Players)), members: make([][]*model.Player, len(s.Clubs)), teams: make([]roster, len(s.Clubs))}
	for i := range s.Players {
		p := &s.Players[i]
		x.players[p.ID] = p
		if p.Registration != nil {
			x.add(p)
		}
	}
	return x
}
func (x *Batch) Player(id int) *model.Player { return x.players[id] }
func (x *Batch) add(p *model.Player) {
	count(x.teams, p, 1)
	if p.Active() {
		x.members[p.Club] = append(x.members[p.Club], p)
	}
}
func (x *Batch) remove(p *model.Player) {
	count(x.teams, p, -1)
	if p.Active() {
		v := x.members[p.Club]
		i := slices.Index(v, p)
		x.members[p.Club] = slices.Delete(v, i, i+1)
	}
}
func (x *Batch) Squad(id int) []*model.Player { return x.members[id] }
func (x *Batch) Capacity(id int) (int, int, Money) {
	r := x.teams[id]
	a := x.s.Books.Accounts[id]
	return 25 - r.owned - r.borrowed, 2 - r.borrowed, a.PayrollLimit - r.wages
}
func (x *Batch) CanLeave(t *rules.Tables, p *model.Player) bool {
	return p.Loan == nil && x.departure(x.s, t, p, x.teams[p.Club]) == nil
}
func Reserve(s *model.Career, t *rules.Tables, p *model.Player, d model.Deal) error {
	return NewBatch(s).Reserve(s, t, p, d)
}
func Commit(s *model.Career, t *rules.Tables, p *model.Player, d model.Deal) error {
	return NewBatch(s).Commit(s, t, p, d)
}
func Grant(s *model.Career, id int) { post(s, id, "income", 0, s.Books.Accounts[id].Grant) }
