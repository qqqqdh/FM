package match

import (
	"math"
	"touchline/core/internal/model"
)

type Dot struct {
	Player, Club int
	X, Y         float64
}

func (m *Live) Pitch() []Dot {
	result := make([]Dot, 0, 22)
	possession := m.LastAction.Club
	if m.Minute == 0 {
		possession = m.Home
	}
	for side, t := range m.teams {
		for i, p := range t.XI {
			at := t.Slots[i].Defend
			if t.Club.ID == possession {
				at = t.Slots[i].Attack
			}
			activity := 3.
			if i == 0 {
				activity = 1
			}
			x := Bound(at.X+math.Sin(float64(m.Minute)*.7+float64(i))*activity, 4, 96)
			y := Bound(at.Y+math.Sin(float64(m.Minute)*1.2+float64(i))*activity, 5, 95)
			if side == 1 {
				x, y = 100-x, 100-y
			}
			result = append(result, Dot{p.ID, p.Club, x, y})
		}
	}
	return result
}
func ChangeOrder(plan model.Plan, t model.Tactics, slot int, o model.Order) model.Plan {
	before := plan.Formations
	plan.Formations = make(map[string][11]model.SlotPlan, len(before))
	for name, slots := range before {
		slots[slot].Order = o
		plan.Formations[name] = positions(slots, t, &plan)
	}
	return plan
}

func (m *Live) UpdateOrder(slot int, o model.Order) {
	t := &m.teams[m.user]
	plan := ChangeOrder(*t.Plan, m.Tactics, slot, o)
	t.Plan = &plan
	t.Slots = plan.Formations[m.Tactics.Formation]
}
