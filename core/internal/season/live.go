package season

import (
	"encoding/json"
	"fmt"

	"touchline/core/internal/competition"
	"touchline/core/internal/match"
	"touchline/core/internal/model"
)

// LiveWeek pauses before each user league fixture. Calling it after minute
// 90 commits the round and returns the next fixture, or nil at week's end.
func (e *Engine) LiveWeek() (*match.Live, error) {
	if y := e.active; y != nil && y.live != nil && y.live.Minute < 90 {
		return y.live, nil
	}
	if err := e.advanceWeek(true); err != nil {
		return nil, err
	}
	return e.active.live, nil
}
func (e *Engine) AdvanceMinute() error {
	if e.active == nil || e.active.live == nil {
		return fmt.Errorf("no live fixture")
	}
	return e.active.live.Advance(e.t)
}

// Checkpoints are local to this engine and the current round. Full career
// persistence belongs to the save converter.
type Checkpoint struct {
	year       *calendarYear
	week, slot int
	data       []byte
}

func (e *Engine) Pause() (*Checkpoint, error) {
	y := e.active
	if y == nil || y.live == nil {
		return nil, fmt.Errorf("no live fixture")
	}
	data, err := json.Marshal(y.live)
	if err != nil {
		return nil, err
	}
	return &Checkpoint{y, y.week, y.slot, data}, nil
}
func (e *Engine) Resume(c *Checkpoint) error {
	y := e.active
	if c == nil || y == nil || y.live == nil || y != c.year || c.week != y.week || c.slot != y.slot {
		return fmt.Errorf("checkpoint belongs to a different fixture")
	}
	var m match.Live
	if err := json.Unmarshal(c.data, &m); err != nil {
		return err
	}
	if err := m.Bind(e.teams(competition.Game{y.live.Home, y.live.Away}, false)); err != nil {
		return err
	}
	y.live = &m
	return nil
}
func (e *Engine) applyLiveTactics(m *match.Live) {
	s := e.s
	c := &s.Clubs[0]
	p := s.Plans[c.PlanID]
	if c.Tactics == m.Tactics && p.Transition == m.Transition && p.AttackPattern == m.AttackPattern && p.FinalBall == m.FinalBall {
		return
	}
	c.Tactics = m.Tactics
	e.storePlan(m.UpdatedPlan())
}
func (e *Engine) storePlan(plan model.Plan) {
	s := e.s
	c := &s.Clubs[0]
	// The projection deduplicates plans across clubs and cup presets.
	shared := s.UserCup.PlanID == c.PlanID
	for _, other := range s.Clubs[1:] {
		if other.PlanID == c.PlanID {
			shared = true
			break
		}
	}
	if shared {
		c.PlanID = len(s.Plans)
		s.Plans = append(s.Plans, plan)
	} else {
		s.Plans[c.PlanID] = plan
	}
}
