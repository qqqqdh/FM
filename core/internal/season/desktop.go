package season

import (
	"encoding"
	"fmt"
	"slices"
	"touchline/core/internal/competition"
	"touchline/core/internal/finance"
	"touchline/core/internal/match"
	"touchline/core/internal/model"
	"touchline/core/internal/squad"
)

// Runtime contains the mutable parts that cannot be rebuilt from a roster.
// Team pointers, workers and lookup tables are reconstructed on load.
type Runtime struct {
	Previous                 []int
	Week, Slot               int
	Next                     uint64
	Qualification            competition.Qualification
	Calendar                 competition.Calendar
	Cups                     []*competition.Cup
	Row                      Summary
	Counts                   map[string]int
	Hash                     []byte
	Live                     *match.Live
	Stats                    MarketStats
	Initial                  []model.Account
	Seen                     [][2]int
	Pending, Approved, Queue []model.Deal
	Replies                  []Reply
	Loans                    map[int]LoanResult
	Promoted                 map[int]bool
}

func (e *Engine) Snapshot() (Runtime, error) {
	y, m := e.active, e.market
	h, ok := e.outcomes.(encoding.BinaryMarshaler)
	if !ok || y == nil || m == nil {
		return Runtime{}, fmt.Errorf("engine not ready for snapshot")
	}
	data, err := h.MarshalBinary()
	if err != nil {
		return Runtime{}, fmt.Errorf("save match hash: %w", err)
	}
	if len(data) == 0 {
		return Runtime{}, fmt.Errorf("empty match hash")
	}
	r := Runtime{Previous: y.previous, Week: y.week, Slot: y.slot, Next: e.next, Qualification: e.q, Calendar: y.cal, Cups: y.cups, Row: y.row, Counts: y.counts, Hash: data, Live: y.live, Stats: m.stats, Initial: m.initial, Queue: m.queue, Replies: m.replies, Loans: m.loans, Promoted: m.promoted}
	for k := range m.seen {
		r.Seen = append(r.Seen, k)
	}
	for _, o := range m.pending {
		r.Pending = append(r.Pending, o.d)
		if o.approved {
			r.Approved = append(r.Approved, o.d)
		}
	}
	return r, nil
}

// Restore starts from a validated career and a prepared engine. Legacy
// snapshots have fixtures and table totals but no native stream cursor.
func (e *Engine) Restore(r Runtime) error {
	y, m, s := e.active, e.market, e.s
	if r.Week < 0 || r.Week > len(r.Calendar) || len(r.Calendar) != len(y.cal) {
		return fmt.Errorf("invalid calendar")
	}
	for _, week := range r.Calendar {
		for _, g := range week {
			if g[0] < 0 || g[1] < 0 || g[0] >= len(s.Clubs) || g[1] >= len(s.Clubs) || g[0] == g[1] {
				return fmt.Errorf("invalid fixture")
			}
		}
	}
	if r.Slot < 0 || r.Slot > 0 && (r.Week == len(r.Calendar) || r.Slot >= len(competition.Slots(r.Calendar[r.Week]))) {
		return fmt.Errorf("invalid fixture slot")
	}
	y.cal, y.week = r.Calendar, r.Week
	if len(r.Hash) == 0 {
		for _, c := range s.Clubs {
			y.row.Games += c.Played
			y.row.Goals += c.GF
			y.row.Draws += c.Draws
		}
		y.row.Games /= 2
		y.row.Draws /= 2
		y.row.Minutes = y.row.Games * 1980
		y.slot = r.Slot
		if r.Live != nil {
			if r.Week >= len(y.cal) {
				return fmt.Errorf("invalid pending week")
			}
			g := competition.Game{r.Live.Home, r.Live.Away}
			if !slices.Contains(competition.Slots(y.cal[r.Week])[y.slot], g) {
				return fmt.Errorf("invalid pending fixture")
			}
			if err := r.Live.Bind(e.teams(g, false)); err != nil {
				return err
			}
			y.live = r.Live
			homes := make([]int, len(s.Clubs))
			for _, game := range y.cal[r.Week] {
				homes[game[0]]++
			}
			if err := finance.Week(s, homes); err != nil {
				return err
			}
			for i := range s.Players {
				if !s.Players[i].Active() {
					squad.Recover(&s.Players[i], 1)
				}
			}
		}
		for i := range s.Players {
			p := &s.Players[i]
			if p.Loan != nil {
				m.loans[p.ID] = LoanResult{Player: p.ID, From: p.Registration.Owner, To: p.Club, Start: s.Books.Tick}
			}
		}
		return nil
	}
	h, ok := e.outcomes.(encoding.BinaryUnmarshaler)
	if !ok {
		return fmt.Errorf("engine cannot restore match hash")
	}
	if err := h.UnmarshalBinary(r.Hash); err != nil {
		return fmt.Errorf("restore match hash: %w", err)
	}
	if len(r.Initial) != len(s.Clubs) || r.Row.Season != s.Season {
		return fmt.Errorf("invalid season snapshot")
	}
	y.previous = r.Previous
	e.next, e.q = r.Next, r.Qualification
	y.slot, y.cups, y.row, y.counts, y.live = r.Slot, r.Cups, r.Row, r.Counts, r.Live
	m.initial, m.stats, m.queue, m.replies, m.loans, m.promoted = r.Initial, r.Stats, r.Queue, r.Replies, r.Loans, r.Promoted
	m.seen = map[[2]int]bool{}
	for _, k := range r.Seen {
		m.seen[k] = true
	}
	for _, d := range r.Pending {
		m.pending = append(m.pending, offer{d: d, approved: slices.Contains(r.Approved, d)})
	}
	if y.live != nil {
		g := competition.Game{y.live.Home, y.live.Away}
		if y.week >= len(y.cal) || !slices.Contains(y.cal[y.week], g) {
			return fmt.Errorf("fixture missing")
		}
		return y.live.Bind(e.teams(g, false))
	}
	return nil
}
func (e *Engine) Week() int                                     { return e.active.week }
func (e *Engine) Weeks() int                                    { return len(e.active.cal) }
func (e *Engine) Fixtures() competition.Calendar                { return e.active.cal }
func (e *Engine) Cups() []*competition.Cup                      { return e.active.cups }
func (e *Engine) Current() *match.Live                          { return e.active.live }
func (e *Engine) Player(id int) *model.Player                   { return e.players[id] }
func (e *Engine) Rating(p *model.Player) int                    { return e.t.OVR(p) }
func (e *Engine) Price(p *model.Player, known bool) model.Money { return price(p, e.t.OVR(p), known) }
func (e *Engine) Queue() []model.Deal                           { return e.market.queue }

func (e *Engine) YouthMinutesGrowth(p *model.Player, minutes, played int) {
	old := p.LeagueStats.Minutes
	p.LeagueStats.Minutes = minutes
	squad.MinutesGrowth(e.t, p, minutes-played)
	p.LeagueStats.Minutes = old
}

func (e *Engine) SelectXI() {
	c := &e.s.Clubs[0]
	c.Lineup = nil
	v := squad.Select(e.t, e.s.Season, c, e.squads[0], false)
	c.Lineup = append([]int(nil), v.Lineup[:]...)
}
func (e *Engine) Tactic(field, value string, n int) error {
	c := &e.s.Clubs[0]
	m := e.Current()
	if field == "formation" {
		if _, ok := e.t.Formation(value); !ok || m != nil {
			return fmt.Errorf("포메이션을 변경할 수 없습니다")
		}
		c.Tactics.Formation = value
		c.Tactics.Preset = ""
		e.SelectXI()
		return nil
	}
	if m == nil {
		// Use the same validated setters as in a live fixture.
		p := &e.s.Plans[c.PlanID]
		t := match.Team{Club: c, Plan: p, Slots: p.Formations[c.Tactics.Formation]}
		m = match.TacticalPreview(t)
	}
	var err error
	if field == "attackPattern" || field == "finalBall" || field == "transition" {
		err = m.SetPhase(field, value)
	} else {
		err = m.SetTactic(field, n)
	}
	if err == nil && e.Current() == nil {
		e.applyLiveTactics(m)
	}
	return err
}

func (e *Engine) SetOrder(slot int, o model.Order) error {
	c := &e.s.Clubs[0]
	if slot < 0 || slot >= 11 || e.Current() != nil && e.Current().Minute >= 90 {
		return fmt.Errorf("경기 시작 전에 지시하세요")
	}
	for _, v := range []*float64{o.AttackX, o.AttackY, o.DefendX, o.DefendY} {
		if v != nil && (*v < 5 || *v > 95) {
			return fmt.Errorf("좌표는 5~95 사이입니다")
		}
	}
	if !slices.Contains([]string{"hold", "overlap", "invert", "channel", "roam"}, o.Movement) ||
		!slices.Contains([]string{"hold", "support", "forward"}, o.Runs) ||
		!slices.Contains([]string{"short", "mixed", "direct"}, o.Passing) ||
		!slices.Contains([]string{"contain", "normal", "intense"}, o.Pressing) ||
		!slices.Contains([]string{"safe", "balanced", "takeOn"}, o.Dribbling) ||
		!slices.Contains([]string{"patient", "balanced", "often"}, o.Shooting) ||
		!slices.Contains([]string{"low", "mixed", "high"}, o.Crossing) ||
		!slices.Contains([]string{"zonal", "tight", "cover"}, o.Marking) {
		return fmt.Errorf("잘못된 개인 지시")
	}
	e.storePlan(match.ChangeOrder(e.s.Plans[c.PlanID], c.Tactics, slot, o))
	if m := e.Current(); m != nil {
		m.UpdateOrder(slot, o)
	}
	return nil
}

func (e *Engine) ReplacePlan(t model.Tactics, p model.Plan) error {
	if _, ok := e.t.Formation(t.Formation); !ok {
		return fmt.Errorf("알 수 없는 포메이션 %q", t.Formation)
	}
	for _, f := range e.t.Formations {
		if _, ok := p.Formations[f.Name]; !ok {
			return fmt.Errorf("전술에 %s 포메이션이 없습니다", f.Name)
		}
	}
	e.s.Clubs[0].Tactics = t
	e.storePlan(p)
	e.SelectXI()
	return nil
}
func (e *Engine) Preset(t model.Tactics) error {
	c := &e.s.Clubs[0]
	if _, ok := e.t.Formation(t.Formation); !ok || e.Current() != nil {
		return fmt.Errorf("invalid preset")
	}
	m := match.TacticalPreview(match.Team{Club: c, Plan: &e.s.Plans[c.PlanID]})
	for k, v := range map[string]int{"press": t.Press, "line": t.Line, "width": t.Width, "mentality": t.Mentality, "focus": t.Focus, "tempo": t.Tempo, "passing": t.Passing} {
		if err := m.SetTactic(k, v); err != nil {
			return err
		}
	}
	return e.ReplacePlan(t, m.UpdatedPlan())
}
