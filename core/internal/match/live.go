package match

import (
	"fmt"
	"math"
	"math/rand/v2"
	"slices"

	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

type Goal struct {
	Minute, Club, Player int
	Assist               *int
}
type Action struct {
	Club, Player int
	Receiver     *int
	Type         string
}
type Change struct{ Minute, Club, Out, In int }

// Only the mutable fixture state is serialized. Bind restores the read-only
// roster pointers from the same pre-match career after a pause.
type Live struct {
	Result
	Minute, Possession                   int
	Seed                                 uint32
	Auto                                 bool
	XG                                   [2]float64
	Goals                                []Goal
	LastAction                           Action
	Removed                              [2][]int
	Entered                              map[int]int
	Changes                              []Change
	Tactics                              model.Tactics
	Transition, AttackPattern, FinalBall string
	teams                                [2]Team
	user                                 int
}

func StartLive(teams [2]Team, seed uint32) (*Live, error) {
	u := 0
	if teams[1].Club.ID == 0 {
		u = 1
	}
	t := teams[u]
	m := &Live{Seed: seed, Possession: 50, Entered: map[int]int{}, Tactics: t.Club.Tactics, Transition: t.Plan.Transition, AttackPattern: t.Plan.AttackPattern, FinalBall: t.Plan.FinalBall}
	m.Home, m.Away = teams[0].Club.ID, teams[1].Club.ID
	m.Records = map[int]*Record{}
	for side, t := range teams {
		for i, p := range t.XI {
			m.Final[side][i] = p.ID
		}
	}
	return m, m.Bind(teams)
}
func (m *Live) Bind(teams [2]Team) error {
	if m.Minute < 0 || m.Minute > 90 || m.Home == m.Away || m.Home != 0 && m.Away != 0 || teams[0].Club.ID != m.Home || teams[1].Club.ID != m.Away || m.Entered == nil || m.Records == nil {
		return fmt.Errorf("invalid live fixture")
	}
	u := 0
	if m.Away == 0 {
		u = 1
	}
	if teams[u].Club.Tactics.Formation != m.Tactics.Formation {
		return fmt.Errorf("formation changed")
	}
	seen := map[int]bool{}
	for side, t := range teams {
		if len(m.Removed[side]) > 5 {
			return fmt.Errorf("too many changes")
		}
		for i, id := range m.Final[side] {
			j := slices.IndexFunc(t.Squad, func(p *model.Player) bool { return p.ID == id })
			if j < 0 || seen[id] || slices.Contains(m.Removed[side], id) {
				return fmt.Errorf("invalid live player %d", id)
			}
			seen[id] = true
			teams[side].XI[i] = t.Squad[j]
		}
	}
	m.user = u
	m.teams = teams
	m.updatePlan()
	return nil
}
func (m *Live) updatePlan() {
	t := &m.teams[m.user]
	c, plan := *t.Club, *t.Plan
	c.Tactics = m.Tactics
	plan.AttackPattern, plan.FinalBall, plan.Transition = m.AttackPattern, m.FinalBall, m.Transition
	t.Club, t.Plan = &c, &plan
	t.Slots = positions(t.Slots, m.Tactics, &plan)
}
func (m *Live) SetTactic(field string, v int) error {
	t := &m.Tactics
	fields := map[string]*int{"mentality": &t.Mentality, "line": &t.Line, "press": &t.Press, "passing": &t.Passing, "focus": &t.Focus, "tempo": &t.Tempo, "width": &t.Width}
	lo := 0
	if field == "mentality" || field == "line" {
		lo = -1
	}
	if m.Minute >= 90 || fields[field] == nil || v < lo || v > lo+2 {
		return fmt.Errorf("invalid live tactic")
	}
	*fields[field] = v
	t.Preset = ""
	m.updatePlan()
	return nil
}
func (m *Live) SetPhase(field, value string) error {
	if m.Minute >= 90 {
		return fmt.Errorf("finished match")
	}
	switch {
	case field == "transition" && slices.Contains([]string{"balanced", "counterpress", "regroup"}, value):
		m.Transition = value
	case field == "attackPattern" && slices.Contains([]string{"balanced", "halfSpace", "underlap", "switchPlay", "cutback", "falseNine", "deepPivot"}, value):
		m.AttackPattern = value
	case field == "finalBall" && slices.Contains([]string{"balanced", "cutback", "earlyCross", "throughBall", "lateRun"}, value):
		m.FinalBall = value
	default:
		return fmt.Errorf("invalid tactical phase")
	}
	m.updatePlan()
	return nil
}
func (m *Live) change(side, slot, id int) {
	out := m.Final[side][slot]
	m.Changes = append(m.Changes, Change{m.Minute, m.teams[side].Club.ID, out, id})
	m.Removed[side] = append(m.Removed[side], out)
	m.Entered[id] = m.Minute
	m.Final[side][slot] = id
}
func (m *Live) Substitute(out, in int) error {
	side := m.user
	t := &m.teams[side]
	xi := m.Final[side][:]
	slot := slices.Index(xi, out)
	if m.Minute < 90 && slot >= 0 && len(m.Removed[side]) < 5 && !slices.Contains(xi, in) && !slices.Contains(m.Removed[side], in) {
		for _, p := range t.Squad {
			if p.ID == in && p.Injury == 0 && p.Banned == 0 {
				m.change(side, slot, in)
				t.XI[slot] = p
				return nil
			}
		}
	}
	return fmt.Errorf("invalid substitution")
}
func (m *Live) fatigue(t Team, i int) float64 {
	if m == nil {
		return 0
	}
	p := t.XI[i]
	pressing := t.Slots[i].Order.Pressing
	effort := multiplier(pressing == "intense", 1.25, multiplier(pressing == "contain", .9, 1))
	return float64(max(0, m.Minute-m.Entered[p.ID])*(t.Club.Tactics.Press+1)) * .055 * effort * (1.5 - p.Attributes["stamina"]/100)
}
func (m Live) FatigueAt(minute int) [2][11]float64 {
	m.Minute = minute
	var out [2][11]float64
	for side, t := range m.teams {
		for i := range t.XI {
			out[side][i] = m.fatigue(t, i)
		}
	}
	return out
}

// Match the JS 32-bit fraction in the low 53 bits consumed by rand/v2.
type liveSource uint32

func (r *liveSource) Uint64() uint64 { *r = *r*1664525 + 1013904223; return uint64(*r) << 21 }
func (m *Live) Advance(tab *rules.Tables) error {
	if m.Minute >= 90 || m.teams[0].Club == nil {
		return fmt.Errorf("no active minute")
	}
	if m.Minute == 60 || m.Minute == 75 {
		limit := 3
		if m.Minute == 75 {
			limit = 5
		}
		for side := range m.teams {
			if side != m.user || m.Auto {
				subs(&m.teams[side], tab, (m.HG-m.AG)*(1-2*side), m.Minute, limit, m, side)
			}
		}
	}
	period(rand.New((*liveSource)(&m.Seed)), tab, &m.Result, m.teams, 1, false, Bound((float64(m.Minute)-54.5)/35, 0, 1), m)
	m.Minute++
	return nil
}
func (m *Live) finishMinute(r *rand.Rand, teams [2]Team, pow [2]power, xg [2]float64) {
	for side, v := range xg {
		m.XG[side] += math.Round(v*100) / 100
		if m.Minute == 89 {
			m.XG[side] = math.Round(m.XG[side]*100) / 100
		}
	}
	pos := math.Round(Bound(50+(pow[0].control-pow[1].control)*.7, 28, 72))
	m.Possession = int(math.Round((float64(m.Possession*m.Minute) + pos) / float64(m.Minute+1)))
	if xg[0]+xg[1] > 0 {
		return
	}
	t := teams[0]
	if r.Float64() >= pos/100 {
		t = teams[1]
	}
	var weights [11]float64
	for i, p := range t.XI {
		weights[i] = multiplier(p.Pos == "GK", 5, p.Attributes["passing"])
	}
	i := pick(r, weights)
	a := t.Slots[i]
	a.Finish = a.Attack
	plan := model.Plan{AttackPattern: t.Plan.AttackPattern}
	for j, p := range t.XI {
		b := t.Slots[j]
		b.Finish = b.Attack
		weights[j] = multiplier(p.Pos == "GK", 5, p.Attributes["positioning"]) * multiplier(route(&plan, a, b), 2, 1)
	}
	weights[i] = 0
	receiver := t.XI[pick(r, weights)].ID
	kind := "pass"
	if a.Order.Dribbling == "takeOn" {
		kind = "carry"
	}
	m.LastAction = Action{t.Club.ID, t.XI[i].ID, &receiver, kind}
}

func (r *liveSource) Float64() float64       { r.Uint64(); return float64(*r) / 4294967296 }
func (r *liveSource) IntN(n int) int         { return int(r.Float64() * float64(n)) }
func (m *Live) PostMatchRandom() *liveSource { r := liveSource(m.Seed); return &r }

func (m *Live) UpdatedPlan() model.Plan {
	p := *m.teams[m.user].Plan
	old := p.Formations
	p.Formations = make(map[string][11]model.SlotPlan, len(old))
	for name, slots := range old {
		p.Formations[name] = positions(slots, m.Tactics, &p)
	}
	return p
}

func TacticalPreview(t Team) *Live {
	return &Live{Tactics: t.Club.Tactics, AttackPattern: t.Plan.AttackPattern, Transition: t.Plan.Transition, FinalBall: t.Plan.FinalBall, teams: [2]Team{t}}
}
