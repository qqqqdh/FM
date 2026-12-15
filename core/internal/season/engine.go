// Package season runs sporting careers with optional contract accounting. Each round reads an
// immutable set of squads, then commits results in fixture order.
package season

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"hash"
	"math"
	"math/rand/v2"
	"slices"
	"sync"

	"touchline/core/internal/competition"
	"touchline/core/internal/finance"
	"touchline/core/internal/match"
	"touchline/core/internal/model"
	"touchline/core/internal/rules"
	"touchline/core/internal/squad"
)

type Summary struct {
	Market      *MarketStats   `json:"market,omitempty"`
	Financial   *Settlement    `json:"financial,omitempty"`
	Season      int            `json:"season"`
	Games       int            `json:"games"`
	Goals       int            `json:"goals"`
	HomeWins    int            `json:"homeWins"`
	Draws       int            `json:"draws"`
	AwayWins    int            `json:"awayWins"`
	Yellows     int            `json:"yellows"`
	Injuries    int            `json:"injuries"`
	GoalBins    [8]int         `json:"goalBins"`
	YellowBins  [8]int         `json:"yellowBins"`
	InjuryBins  [6]int         `json:"injuryBins"`
	Cups        int            `json:"cups"`
	CupGames    int            `json:"cupGames"`
	Moves       int            `json:"moves"`
	PlayoffLegs int            `json:"playoffLegs"`
	Minutes     int            `json:"minutes"`
	Membership  []int          `json:"membership"`
	ScheduleSHA string         `json:"scheduleSHA256"`
	CupDrawSHA  string         `json:"cupDrawSHA256"`
	StateSHA    string         `json:"stateSHA256"`
	MatchSHA    string         `json:"matchSHA256"`
	Champions   map[string]int `json:"champions"`
}

type Engine struct {
	OnFixture func(int, match.Result, string)
	cupID     string
	OnResult  func(int, match.Result, bool)
	market    *market
	s         *model.Career
	t         *rules.Tables
	intake    *intakeTables
	squads    [][]*model.Player
	players   map[int]*model.Player
	workers   int
	next      uint64
	q         competition.Qualification
	active    *calendarYear
	outcomes  hash.Hash
}

func New(s *model.Career, workers int) (*Engine, error) {
	t, err := rules.Load()
	if err != nil {
		return nil, err
	}
	intake, err := intakeRules()
	if err != nil {
		return nil, err
	}
	if s.Books != nil {
		// Legacy projections have no agreed wage. Freeze it once on import.
		for i := range s.Players {
			p := &s.Players[i]
			if r := p.Registration; r != nil && r.Squad == model.Youth && r.CallupWage == 0 {
				r.CallupWage = finance.MarketWage(t.OVR(p))
			}
		}
		if err := finance.Check(s); err != nil {
			return nil, err
		}
	}
	if err := squad.Validate(t, s); err != nil {
		return nil, err
	}
	if len(s.Clubs) == 0 || len(s.Leagues) == 0 {
		return nil, fmt.Errorf("opening save has no clubs or leagues")
	}
	if u := s.UserCup; u.Tactics.Formation != "" && (u.PlanID < 0 || u.PlanID >= len(s.Plans)) {
		return nil, fmt.Errorf("invalid user cup plan")
	}
	e := &Engine{s: s, t: t, intake: intake, workers: max(1, workers), squads: make([][]*model.Player, len(s.Clubs)), players: map[int]*model.Player{}}
	for i := range s.Players {
		p := &s.Players[i]
		if e.players[p.ID] != nil {
			return nil, fmt.Errorf("duplicate player %d", p.ID)
		}
		e.players[p.ID] = p
		if p.Active() {
			e.squads[p.Club] = append(e.squads[p.Club], p)
		}
	}
	for _, c := range s.Clubs {
		if c.League < 0 || c.League >= len(s.Leagues) || c.PlanID < 0 || c.PlanID >= len(s.Plans) {
			return nil, fmt.Errorf("invalid club %d", c.ID)
		}
		for _, f := range t.Formations {
			if _, ok := s.Plans[c.PlanID].Formations[f.Name]; !ok {
				return nil, fmt.Errorf("missing %s tactics for club %d", f.Name, c.ID)
			}
		}
	}
	e.q = competition.Qualify(s)
	return e, nil
}

func mix(x uint64) uint64 {
	x ^= x >> 30
	x *= 0xbf58476d1ce4e5b9
	x ^= x >> 27
	x *= 0x94d049bb133111eb
	return x ^ (x >> 31)
}
func (e *Engine) stream(step, id uint64) *rand.Rand {
	return rand.New(rand.NewPCG(mix(e.s.Seed+step*0x9e3779b97f4a7c15), mix(id+uint64(e.s.Season)*0x94d049bb133111eb)))
}
func (e *Engine) tick() uint64 { e.next++; return e.next }
func (e *Engine) parallel(n int, f func(int)) {
	var wg sync.WaitGroup
	w := min(n, e.workers)
	for j := 1; j < w; j++ {
		wg.Add(1)
		go func(first int) {
			defer wg.Done()
			for i := first; i < n; i += w {
				f(i)
			}
		}(j)
	}
	for i := 0; i < n; i += max(1, w) {
		f(i)
	}
	wg.Wait()
}

func (e *Engine) team(cid int, selection squad.Selection) match.Team {
	c := &e.s.Clubs[cid]
	p := &e.s.Plans[c.PlanID]
	t := match.Team{Club: c, Plan: p, Squad: e.squads[cid], Slots: p.Formations[selection.Formation], Coach: 1 + float64(c.Coach-65)*.001, Captain: -1}
	if cid == 0 {
		t.Coach = 1 + float64(e.s.UserCoach-2)*.012
		t.Captain = e.s.Captain
		t.Roles = e.s.Roles
	}
	for i, id := range selection.Lineup {
		t.XI[i] = e.players[id]
	}
	return t
}

func (e *Engine) teams(g competition.Game, cup bool) [2]match.Team {
	var out [2]match.Team
	for i, cid := range g {
		c := &e.s.Clubs[cid]
		v := squad.Selection{Formation: c.Tactics.Formation}
		if cup || len(c.Lineup) != 11 {
			v = squad.Select(e.t, e.s.Season, c, e.squads[cid], false)
		} else {
			copy(v.Lineup[:], c.Lineup)
		}
		out[i] = e.team(cid, v)
		if cup && cid == 0 && e.s.UserCup.Tactics.Formation != "" {
			u := e.s.UserCup
			local := *c
			local.Tactics = u.Tactics
			local.Tactics.Formation = v.Formation
			t := &out[i]
			t.Club = &local
			t.Plan = &e.s.Plans[u.PlanID]
			t.Slots = t.Plan.Formations[v.Formation]
			if u.Rotation {
				pool := make([]*model.Player, 0, len(t.Squad))
				for _, p := range t.Squad {
					if p.Injury == 0 && p.Banned == 0 {
						pool = append(pool, p)
					}
				}
				if len(pool) >= len(t.XI) {
					for slot := range t.XI {
						score := func(p *model.Player) float64 {
							v := float64(e.t.OVR(p)) + .6*p.Fitness
							if !slices.Contains(c.Lineup, p.ID) {
								v += 9
							}
							if p.Pos != t.Slots[slot].Broad {
								v -= 30
							}
							return v
						}
						slices.SortStableFunc(pool, func(a, b *model.Player) int {
							x, y := score(a), score(b)
							if x > y {
								return -1
							}
							if x < y {
								return 1
							}
							return 0
						})
						t.XI[slot] = pool[0]
						pool = pool[1:]
					}
				}
			}
		}
	}
	return out
}

func (e *Engine) fixtureKey(g competition.Game) uint64 { return uint64(g[0])<<32 | uint64(g[1]) }
func (e *Engine) log(m match.Result) {
	var b [32]byte
	for i, v := range [...]int{m.Home, m.Away, m.HG, m.AG} {
		binary.LittleEndian.PutUint64(b[8*i:], uint64(v))
	}
	e.outcomes.Write(b[:])
}
func (e *Engine) batch(row *Summary, games []competition.Game, cup, neutral bool) []competition.Score {
	step := e.tick()
	results := make([]match.Result, len(games))
	e.parallel(len(games), func(i int) {
		g := games[i]
		if !cup && e.active != nil && e.active.live != nil && (g[0] == 0 || g[1] == 0) {
			results[i] = e.active.live.Result
			return
		}
		t := e.teams(g, cup)
		results[i] = match.Play(e.stream(step, e.fixtureKey(g)), e.t, t[0], t[1], neutral)
	})
	scores := make([]competition.Score, len(games))
	step = e.tick()
	for i, m := range results {
		scores[i] = competition.Score{Home: m.HG, Away: m.AG}
		e.log(m)
		if e.OnFixture != nil {
			key := ""
			if cup {
				key = e.cupID
			}
			e.OnFixture(e.active.week, m, key)
		}
		if e.OnResult != nil && (m.Home == 0 || m.Away == 0) {
			e.OnResult(e.active.week, m, cup)
		}
		for side, cid := range games[i] {
			c := &e.s.Clubs[cid]
			if !cup || cid != 0 {
				c.Lineup = append(c.Lineup[:0], m.Final[side][:]...)
			}
		}
		if cup {
			for id, rec := range m.Records {
				p := e.players[id]
				p.CupMinutes += rec.Minutes
				p.CupGoals += rec.Goals
				press := e.s.Clubs[p.Club].Tactics.Press
				if p.Club == 0 && e.s.UserCup.Tactics.Formation != "" {
					press = e.s.UserCup.Tactics.Press
				}
				p.Fitness = match.Bound(p.Fitness-float64((4+press)*rec.Minutes)/90, 35, 100)
			}
			continue
		}
		if e.active != nil && e.active.live != nil && (m.Home == 0 || m.Away == 0) {
			e.league(row, m, e.active.live.PostMatchRandom())
		} else {
			e.league(row, m, e.stream(step, e.fixtureKey(games[i])))
		}
	}
	return scores
}

func (e *Engine) league(row *Summary, m match.Result, r squad.Random) {
	cardsBefore, injuriesBefore := row.Yellows, row.Injuries
	row.Games++
	goals := m.HG + m.AG
	row.Goals += goals
	row.GoalBins[min(7, goals)]++
	switch {
	case m.HG > m.AG:
		row.HomeWins++
	case m.HG < m.AG:
		row.AwayWins++
	default:
		row.Draws++
	}
	for side, cid := range []int{m.Home, m.Away} {
		gf, ga := m.HG, m.AG
		if side == 1 {
			gf, ga = ga, gf
		}
		c := &e.s.Clubs[cid]
		c.Add(gf, ga)
		load := 17 + float64(2*c.Tactics.Press+c.Tactics.Tempo)/3
		for _, p := range e.squads[cid] {
			rec := m.Records[p.ID]
			played := rec != nil && rec.Minutes > 0
			p.Banned = max(0, p.Banned-1)
			if played {
				p.Injury = max(0, p.Injury-1)
				before := p.LeagueStats.Minutes
				st := &p.LeagueStats
				st.Matches++
				st.Starts += rec.Starts
				st.Minutes += rec.Minutes
				st.Goals += rec.Goals
				st.Assists += rec.Assists
				st.Shots += rec.Shots
				st.OnTarget += rec.OnTarget
				if p.Pos == "GK" && ga == 0 && rec.Minutes >= 60 {
					st.CleanSheets++
				}
				row.Minutes += rec.Minutes
				squad.MinutesGrowth(e.t, p, before)
				p.Fitness = match.Bound(p.Fitness+10-(load+float64(r.IntN(4)))*float64(rec.Minutes)/90-float64(squad.Wear(p)), 35, 100)
			} else {
				squad.Recover(p, 1)
			}
			mood := 0
			if gf > ga {
				mood = 3
			} else if gf < ga {
				mood = -3
			}
			if played {
				mood++
			} else if p.Promised == "key" {
				mood -= 5
			}
			p.Morale = match.Bound(p.Morale+float64(mood), 20, 100)
			if !played {
				continue
			}
			if r.Float64() < .09 {
				p.Yellows++
				row.Yellows++
				if p.Yellows%3 == 0 {
					p.Banned = 1
				}
			}
			risk := .012
			if p.Fitness < 65 {
				risk += .035
			}
			wear := 1 + float64(squad.Wear(p))*.35
			if r.Float64() < risk*wear {
				prior := p.Injury
				p.Injury = max(1, int(math.Ceil(float64(2+r.IntN(4))*wear))-c.Medic)
				if p.Injury > prior {
					row.Injuries++
				}
				p.Fitness = min(65, p.Fitness)
			}
		}
	}
	row.YellowBins[min(7, row.Yellows-cardsBefore)]++
	row.InjuryBins[min(5, row.Injuries-injuriesBefore)]++
}

type calendarYear struct {
	previous []int
	live     *match.Live
	slot     int
	row      Summary
	cal      competition.Calendar
	cups     []*competition.Cup
	counts   map[string]int
	week     int
}

// Start prepares the 40-week calendar and restores a saved opening cup draw.
func (e *Engine) Start() error {
	if e.s.Books != nil {
		if err := squad.Validate(e.t, e.s); err != nil {
			return err
		}
	}
	if e.active != nil {
		return fmt.Errorf("season already in progress")
	}
	s := e.s
	e.next = 0
	e.outcomes = sha256.New()
	row := Summary{Season: s.Season, Membership: make([]int, len(s.Clubs)), Champions: map[string]int{}}
	counts := map[string]int{}
	for i, c := range s.Clubs {
		row.Membership[i] = c.League
		counts[s.Leagues[c.League].Name]++
	}
	cal, err := competition.Schedule(s)
	if err != nil {
		return err
	}
	for i := range cal {
		if cal[i] == nil {
			cal[i] = []competition.Game{}
		}
	}
	data, err := json.Marshal(cal)
	if err != nil {
		return fmt.Errorf("encode season calendar: %w", err)
	}
	row.ScheduleSHA = fmt.Sprintf("%x", sha256.Sum256(data))
	var cups []*competition.Cup
	draw := e.stream(e.tick(), 0)
	if len(s.OpeningCups) > 0 {
		cups, err = competition.OpeningCups(s.OpeningCups, len(s.Clubs))
	} else {
		cups, err = competition.Cups(s, draw, e.q)
	}
	if err != nil {
		return err
	}
	layout := make([]any, 0, len(cups))
	for _, c := range cups {
		layout = append(layout, []any{c.ID, c.Weeks, c.Next, c.GroupRounds})
	}
	data, err = json.Marshal(layout)
	if err != nil {
		return err
	}
	row.CupDrawSHA = fmt.Sprintf("%x", sha256.Sum256(data))

	s.OpeningCups = nil
	e.active = &calendarYear{row: row, cal: cal, cups: cups, counts: counts}
	return nil
}

// AdvanceWeek completes the next batch of league slots, cup rounds and training.
func (e *Engine) AdvanceWeek() error { return e.advanceWeek(false) }
func (e *Engine) advanceWeek(interactive bool) error {
	y := e.active
	if y == nil || y.week >= len(y.cal) {
		return fmt.Errorf("no scheduled week remaining")
	}
	w, games := y.week, y.cal[y.week]
	row, cups, s := &y.row, y.cups, e.s
	if y.live != nil && y.live.Minute != 90 {
		return fmt.Errorf("finish live fixture first")
	}
	if y.live == nil && s.Books != nil {
		if e.market != nil {
			if w == 0 {
				e.budgets()
			}
			e.negotiate()
		}
		homes := make([]int, len(s.Clubs))
		for _, g := range games {
			homes[g[0]]++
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
	slots := competition.Slots(games)
	for ; y.slot < len(slots); y.slot++ {
		slot := slots[y.slot]
		if y.live == nil {
			selected := make([]squad.Selection, len(s.Clubs))
			e.parallel(len(s.Clubs), func(cid int) {
				selected[cid] = squad.Select(e.t, s.Season, &s.Clubs[cid], e.squads[cid], true)
			})
			for cid, v := range selected {
				c := &s.Clubs[cid]
				c.Tactics.Formation = v.Formation
				c.Lineup = append(c.Lineup[:0], v.Lineup[:]...)
			}

			if interactive {
				for _, g := range slot {
					if g[0] != 0 && g[1] != 0 {
						continue
					}
					seed := e.stream(e.next+1, e.fixtureKey(g)).Uint32()
					m, err := match.StartLive(e.teams(g, false), seed)
					if err != nil {
						return err
					}
					y.live = m
					return nil
				}
			}
		} else {
			e.applyLiveTactics(y.live)
		}
		e.batch(row, slot, false, false)
		y.live = nil
	}
	y.slot = 0
	played := make([]bool, len(s.Clubs))
	for _, g := range games {
		played[g[0]], played[g[1]] = true, true
	}
	for cid, ok := range played {
		if !ok {
			for _, p := range e.squads[cid] {
				squad.Recover(p, 1)
			}
		}
	}
	for i, cup := range cups {
		e.cupID = cup.ID
		if err := cup.Step(w+1, e.stream(e.tick(), uint64(i)), func(gs []competition.Game, n bool) []competition.Score { return e.batch(row, gs, true, n) }); err != nil {
			return err
		}
	}
	step := e.tick()
	training := make([][]squad.Training, len(s.Clubs))
	e.parallel(len(s.Clubs), func(cid int) {
		r := e.stream(step, uint64(cid))
		training[cid] = make([]squad.Training, len(e.squads[cid]))
		for i, p := range e.squads[cid] {
			training[cid][i] = squad.TrainingPlan(r, e.t, s, p)
		}
	})
	for cid, plans := range training {
		for i, d := range plans {
			d.Apply(e.t, e.squads[cid][i])
		}
	}
	for i := range s.Academy {
		squad.Recover(&s.Academy[i], 1)
	}
	y.week++
	return nil
}

// Finish applies promotion and ageing after the last scheduled week.
func (e *Engine) prepareSummer() (Summary, error) {
	y := e.active
	if y == nil || y.week != len(y.cal) {
		return Summary{}, fmt.Errorf("season has unplayed weeks")
	}
	if y.previous != nil {
		return y.row, nil
	}
	row, cups, s := y.row, y.cups, e.s
	for _, cup := range cups {
		if cup.Winner < 0 {
			return row, fmt.Errorf("unfinished cup %s round %d", cup.ID, cup.Round)
		}
		row.Champions[cup.ID] = cup.Winner
		row.CupGames += cup.Games
	}
	row.Cups = len(cups)
	gf, ga, pts, played, playerGoals := 0, 0, 0, 0, 0
	for _, c := range s.Clubs {
		gf += c.GF
		ga += c.GA
		pts += c.Pts
		played += c.Played
	}
	for _, p := range s.Players {
		playerGoals += p.LeagueStats.Goals
	}
	if gf != row.Goals || ga != gf || played != 2*row.Games || pts != 3*row.Games-row.Draws || row.Minutes != 1980*row.Games || playerGoals != gf {
		return row, fmt.Errorf("season %d table or player totals diverged: goals %d/%d/%d minutes %d/%d", s.Season, gf, ga, playerGoals, row.Minutes, 1980*row.Games)
	}
	e.q = competition.Qualify(s)
	previous := make([]int, len(s.Clubs))
	for id, c := range s.Clubs {
		previous[id] = s.Leagues[c.League].Tier
	}
	moves, err := competition.Promote(s, e.stream(e.tick(), 0), func(h, a int, extra bool) competition.Score {
		g := competition.Game{h, a}
		t := e.teams(g, false)
		r := e.stream(e.tick(), e.fixtureKey(g))
		var m match.Result
		if extra {
			m = match.Extra(r, e.t, t[0], t[1])
		} else {
			row.PlayoffLegs++
			m = match.Play(r, e.t, t[0], t[1], false)
			for i, cid := range g {
				s.Clubs[cid].Lineup = append(s.Clubs[cid].Lineup[:0], m.Final[i][:]...)
			}
		}
		if e.OnFixture != nil {
			key := "승강 PO"
			if extra {
				key += " 연장"
			}
			e.OnFixture(y.week, m, key)
		}
		e.log(m)
		return competition.Score{Home: m.HG, Away: m.AG}
	})
	if err != nil {
		return row, err
	}
	row.Moves = len(moves)
	y.row, y.previous = row, previous
	if e.market != nil {
		e.prepareContracts()
	}
	return row, nil
}

func (e *Engine) SummerWeek() error {
	if e.market == nil || e.s.Books.Tick%52 >= 44 {
		return fmt.Errorf("여름 시장이 종료됐습니다")
	}
	if _, err := e.prepareSummer(); err != nil {
		return err
	}
	e.summerRound()
	return nil
}

func (e *Engine) Finish() (Summary, error) {
	row, err := e.prepareSummer()
	if err != nil {
		return row, err
	}
	s, previous, counts := e.s, e.active.previous, e.active.counts
	if e.market != nil {
		e.finishSummer()
	}

	for _, c := range s.Clubs {
		counts[s.Leagues[c.League].Name]--
	}
	for name, n := range counts {
		if n != 0 {
			return row, fmt.Errorf("club count changed in %s", name)
		}
	}
	for i := range s.Players {
		p := &s.Players[i]
		squad.Birthday(e.t, p, p.Registration != nil && p.Registration.Squad == model.Youth)
		squad.Recover(p, 12)
		p.Banned, p.Yellows, p.CupGoals, p.CupMinutes = 0, 0, 0, 0
		p.LeagueStats = model.PlayerStats{}
	}
	for i := range s.Academy {
		squad.Birthday(e.t, &s.Academy[i], true)
	}
	for i := range s.Clubs {
		s.Clubs[i].Table = model.Table{}
	}
	s.Season++
	if s.Books != nil {
		if err := finance.Rollover(s, e.t, previous); err != nil {
			return row, err
		}
		e.refresh()
		if e.market != nil {
			e.replenish()
			stats := e.market.stats
			row.Market = &stats
			e.market.stats = MarketStats{}
		}
		if s.IntakeSeason > 0 && s.IntakeSeason < s.Season {
			e.annualIntake()
			e.reindexIntake()
		}
		row.Financial = e.settlement()
	}
	row.MatchSHA = fmt.Sprintf("%x", e.outcomes.Sum(nil))
	state := sha256.New()
	enc := json.NewEncoder(state)
	if s.Books != nil {
		if err := enc.Encode(s.Books); err != nil {
			return row, err
		}
	}
	for _, v := range []any{s.Clubs, s.Players, s.Academy, e.q} {
		if err = enc.Encode(v); err != nil {
			return row, err
		}
	}
	row.StateSHA = fmt.Sprintf("%x", state.Sum(nil))
	e.active = nil
	return row, nil
}

func (e *Engine) Run() (Summary, error) {
	if err := e.Start(); err != nil {
		return Summary{}, err
	}
	for e.active.week < len(e.active.cal) {
		if err := e.AdvanceWeek(); err != nil {
			return Summary{}, err
		}
	}
	return e.Finish()
}
