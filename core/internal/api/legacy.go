package api

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"touchline/core/internal/competition"
	"touchline/core/internal/match"
	"touchline/core/internal/model"
	"touchline/core/internal/rules"
	"touchline/core/internal/season"
)

func won(n float64) model.Money { return model.Money(math.Round(n * 10000)) }

type legacyPlayer struct {
	model.Player
	Salary                                                float64
	Contract, SignedTier, JoinedAt, AcademyClub, Ambition int
	Retired                                               bool
	TrainingCompensation                                  struct{ Club, Season int }
	Loan                                                  *struct {
		model.Loan
		Owner, WageShare   int
		Academy            bool
		Fee, PurchasePrice float64
	}
	History []Performance
}
type legacyClub struct {
	Parachute struct {
		Amount float64
		Left   int
	}
	model.Club
	CoachID, DirectorID int
	Objective           string
	Facilities          map[string]int
	MarketSpending      struct {
		Season                                    int
		GrantReduction, Carryover, Income, Amount float64
	}
	Tactics struct {
		model.Tactics
		Transition, AttackPattern, FinalBall string
	}
}
type legacyFile struct {
	Version, Season, Week, WeekSlot, SummerWeek, TotalWeeks, Captain, Intensity int
	Seed                                                                        uint64
	Budget                                                                      float64
	Training                                                                    string
	Roles                                                                       []string
	Facilities, Staff                                                           map[string]int
	Watch                                                                       []int
	Scouting                                                                    []struct{ Player, Remaining int }
	YouthMacroEnabled                                                           bool
	YouthMacroRules                                                             season.YouthRules
	Players, Academy, AIAcademy                                                 []legacyPlayer
	Clubs                                                                       []legacyClub
	Leagues                                                                     []struct {
		Name, Flag string
		Tier       int
	}
	CountryFinances    map[string]struct{ Scale float64 }
	Coaches, Directors []Officer
	Instructions       []model.Order
	CupPlan            struct {
		Rotation bool
		Approach string
	}
	Fixtures     competition.Calendar
	Competitions []struct {
		ID, Kind, Phase       string
		Round                 int
		Winner                *int
		Weeks, QualifierSlots []int
		Groups                [][]struct {
			ID int
			model.Table
		}
		Next    [][2]*int
		Results []json.RawMessage
	}
	Results []struct{ H, A, HG, AG, Week int }
	Pending *struct {
		Minute             int
		Auto               bool
		EnteredAt          map[int]int
		Removed, AIRemoved []int
		Half               struct {
			H, A, HG, AG, Possession int
			HomeXg, AwayXg           float64
			LastAction               match.Action
			PlayerStats              map[int]*match.Record
			Events                   []struct {
				Kind string
				match.Goal
			}
		}
	}
}

func importWorld(path string) (Document, error) {
	var d Document
	var old legacyFile
	var db registry
	b, err := os.ReadFile(path)
	if err != nil {
		return d, err
	}
	hash := fmt.Sprintf("%x", sha256.Sum256(b))
	if hash == "7ab10840b6f8f249340b3f338c7b32fc2631a1e0834a7ec8d5b8b2df4a7cb47d" {
		err = unpack("observer", &d)
		return d, err
	}
	bad := fmt.Errorf("0.3.25 커리어 JSON의 형식이나 구단 정보가 올바르지 않습니다")
	if err = json.Unmarshal(b, &old); err != nil {
		return d, fmt.Errorf("%w (%v)", bad, err)
	}
	if old.Version != 3 || old.Season < 2026 || old.TotalWeeks != 40 || old.TotalWeeks != len(old.Fixtures) || len(old.Players) > 100000 {
		return d, bad
	}
	if err = unpack("clubs", &db); err != nil {
		return d, err
	}
	if err = unpack("world", &d); err != nil {
		return d, err
	}
	c := d.Career
	if len(c.Clubs) != len(old.Clubs) || len(c.Leagues) != len(old.Leagues) {
		return d, bad
	}
	c.IntakeSeason = old.Season // JS already ran its intake, including players since promoted or released.
	c.SaveSHA256 = hash
	c.Seed = old.Seed
	c.Season = old.Season
	c.Captain = old.Captain
	c.Roles = old.Roles
	c.TrainingFocus = old.Training
	c.Intensity = old.Intensity
	c.UserCoach = old.Staff["coach"]
	d.Calendar = old.Fixtures
	d.Week = old.Week
	d.Slot = old.WeekSlot
	d.Macro = old.YouthMacroRules
	d.Macro.Auto = old.YouthMacroEnabled
	d.Watch = old.Watch
	d.Scouts = map[int]int{}
	for _, v := range old.Scouting {
		d.Scouts[v.Player] = 52*c.Season + d.Week + v.Remaining
	}
	for k, v := range old.Facilities {
		d.Upgrades[k] = v
	}
	for k, v := range old.Staff {
		d.Upgrades[k] = v
	}
	c.Books.Tick = c.Season*52 + d.Week + old.SummerWeek
	tiers := make([]int, len(c.Clubs))
	for i, v := range c.Clubs {
		tiers[i] = c.Leagues[v.League].Tier
	}
	origins := map[string]origin{}
	for _, v := range db.Catalog {
		origins[v.Club] = v
	}
	byName := map[string]int{}
	for i, v := range c.Clubs {
		byName[v.Name] = i
	}
	leagues := map[string]model.League{}
	for _, v := range c.Leagues {
		leagues[v.Name] = v
	}
	for i, v := range old.Leagues {
		l, ok := leagues[v.Name]
		if !ok || l.Flag != v.Flag || l.Tier != v.Tier {
			return d, bad
		}
		c.Leagues[i] = l
		delete(leagues, v.Name)
	}
	base := c.Clubs
	accounts := c.Books.Accounts
	c.Clubs = make([]model.Club, len(base))
	c.Books.Accounts = make([]model.Account, len(base))
	oldIDs := map[int]int{-1: -1}
	for i, v := range old.Clubs {
		j, ok := byName[v.Name]
		if !ok || v.ID != i || v.League < 0 || v.League >= len(c.Leagues) {
			return d, bad
		}
		if _, dupe := oldIDs[j]; dupe {
			return d, bad
		}
		oldIDs[j] = i
		t := base[j]
		t.ID = i
		t.League = v.League
		t.Table = v.Table
		t.Lineup = v.Lineup
		t.Tactics = v.Tactics.Tactics
		t.Style = v.Style
		t.CoachStyle = v.CoachStyle
		f := v.Facilities
		var staff Staff
		if i == 0 {
			f = d.Upgrades
			t.Medic = f["medic"] / 2
		} else {
			if v.CoachID > 0 && v.CoachID <= len(old.Coaches) {
				staff.Coach = old.Coaches[v.CoachID-1]
				t.Coach = staff.Coach.Ability
			}
			if v.DirectorID > 0 && v.DirectorID <= len(old.Directors) {
				staff.Director = old.Directors[v.DirectorID-1]
			}
		}
		d.Personnel[i] = staff
		t.YouthLevel = f["youth"]
		t.Training = f["training"]
		t.Recovery = f["recovery"]
		c.Clubs[i] = t
		a := accounts[j]
		a.Objective = v.Objective
		o := origins[v.Name]
		l := c.Leagues[v.League]
		tier := l.Tier
		scale := old.CountryFinances[l.Flag].Scale
		if scale == 0 {
			scale = o.Scale
		}
		size := (1 - .5*float64(o.Rank)/float64(max(1, o.Size-1))) * math.Pow(.8, float64(max(0, tiers[j]-tier)))
		a.Grant = won(math.Round(1800 * scale * size / float64(tier*tier*tier)))
		a.Opening = a.Grant
		if m := v.MarketSpending; m.Season == c.Season {
			a.Opening += won(m.Carryover + m.Income - m.Amount - m.GrantReduction)
		}
		if i == 0 {
			a.Opening = won(old.Budget)
		}
		a.Balance = a.Opening
		a.Gate = won(1.5 + 1.25*float64(f["stadium"]))
		if tier == 1 {
			a.Gate += 65000
		}
		c.Books.Accounts[i] = a
	}
	for i := range c.Clubs {
		c.Clubs[i].Parent = oldIDs[c.Clubs[i].Parent]
	}
	user := &c.Clubs[0]
	t := old.Clubs[0].Tactics
	plan := c.Plans[base[0].PlanID]
	plan.Transition = t.Transition
	plan.AttackPattern = t.AttackPattern
	plan.FinalBall = t.FinalBall
	for i, o := range old.Instructions {
		if i >= 11 {
			return d, bad
		}
		plan = match.ChangeOrder(plan, user.Tactics, i, o)
	}
	user.PlanID = len(c.Plans)
	c.Plans = append(c.Plans, plan)
	d.Approach = old.CupPlan.Approach
	cupSetup(c, old.CupPlan.Rotation, d.Approach)
	c.Players = nil
	tab, err := rules.Load()
	if err != nil {
		return d, err
	}
	d.Legacy = map[int][]Performance{}
	for _, group := range [][]legacyPlayer{old.Players, old.Academy, old.AIAcademy} {
		for _, v := range group {
			p := v.Player
			if len(v.History) > 0 {
				d.Legacy[p.ID] = v.History
			}
			if v.Retired {
				continue
			}
			if !tab.HasPosition(p.Position) || len(p.Attributes) != 15 {
				return d, fmt.Errorf("선수 %d의 능력치 오류", p.ID)
			}
			key := p.Position
			switch key {
			case "LB", "RB":
				key = "FB"
			case "LW", "RW":
				key = "W"
			}
			opts := db.Profiles[key]
			if len(opts) == 0 {
				return d, bad
			}
			p.Profile = opts[int(uint32(p.ID)*2654435761>>12)%len(opts)]
			r := &model.Registration{Owner: p.Club, Squad: model.FirstTeam, Ambition: v.Ambition, Former: v.TrainingCompensation.Club, Released: v.TrainingCompensation.Season}
			if p.Club == -1 {
				r.Owner = 0
				r.Squad = model.FreeAgent
			}
			if p.Club == -2 {
				r.Owner = v.AcademyClub
				r.Squad = model.Youth
			}
			if loan := v.Loan; loan != nil {
				r.Owner = loan.Owner
				p.Loan = &loan.Loan
				p.Loan.Terms = &model.LoanTerms{Fee: won(loan.Fee), Club: p.Club, WageShare: loan.WageShare, BuyOption: won(loan.PurchasePrice)}
				if loan.Academy {
					r.Squad = model.Youth
					p.Loan.Terms.YouthWage = won(v.Salary)
				}
			} else {
				p.Club = r.Owner
			}
			if r.Owner < 0 || r.Owner >= len(base) {
				return d, bad
			}
			if r.Squad == model.FirstTeam {
				tier := v.SignedTier
				if tier == 0 {
					tier = c.Leagues[c.Clubs[r.Owner].League].Tier
				}
				r.Contract = &model.Contract{Wage: won(v.Salary), SignedTier: tier, SignedTick: v.JoinedAt, EndSeason: v.Contract}
				r.FirstTeamClubs = []int{r.Owner}
			}
			p.Registration = r
			c.Players = append(c.Players, p)
		}
	}
	c.OpeningCups = nil
	for _, v := range old.Competitions {
		if v.Phase == "inactive" {
			continue
		}
		cup := model.CupDraw{ID: v.ID, Kind: v.Kind, Weeks: v.Weeks, Round: v.Round, Winner: v.Winner, Places: v.QualifierSlots, Table: map[int]model.Table{}, Games: len(v.Results)}
		for _, group := range v.Groups {
			var ids []int
			for _, row := range group {
				ids = append(ids, row.ID)
				cup.Table[row.ID] = row.Table
			}
			cup.Groups = append(cup.Groups, ids)
		}
		for _, g := range v.Next {
			pair := [2]int{-1, -1}
			for i, id := range g {
				if id != nil {
					pair[i] = *id
				}
			}
			cup.Next = append(cup.Next, pair)
		}
		c.OpeningCups = append(c.OpeningCups, cup)
	}
	for _, m := range old.Results {
		if m.H == 0 || m.A == 0 {
			d.Results = append(d.Results, Result{m.Week, m.H, m.A, m.HG, m.AG, false})
		}
	}
	if v := old.Pending; v != nil {
		m := v.Half
		if m.H < 0 || m.A < 0 || m.H >= len(base) || m.A >= len(base) || v.Minute < 0 || v.Minute > 90 || m.H != 0 && m.A != 0 {
			return d, bad
		}
		l := &match.Live{Minute: v.Minute, Seed: uint32(old.Seed), Auto: v.Auto, Possession: m.Possession, XG: [2]float64{m.HomeXg, m.AwayXg}, LastAction: m.LastAction, Entered: v.EnteredAt, Tactics: user.Tactics, Transition: plan.Transition, AttackPattern: plan.AttackPattern, FinalBall: plan.FinalBall}
		l.Home = m.H
		l.Away = m.A
		l.HG = m.HG
		l.AG = m.AG
		l.Records = m.PlayerStats
		for i, id := range []int{m.H, m.A} {
			copy(l.Final[i][:], c.Clubs[id].Lineup)
			l.Removed[i] = v.AIRemoved
			if id == 0 {
				l.Removed[i] = v.Removed
			}
		}
		for _, g := range m.Events {
			if g.Kind == "goal" {
				l.Goals = append(l.Goals, g.Goal)
			}
		}
		d.Live = l
	}
	return d, receipts(c, &old, tab)
}

func cupSetup(c *model.Career, rotation bool, approach string) {
	user := c.Clubs[0]
	c.UserCup.Rotation = rotation
	c.UserCup.Tactics = user.Tactics
	c.UserCup.PlanID = user.PlanID
	u := &c.UserCup.Tactics
	switch approach {
	case "attacking":
		u.Mentality = 1
		u.Press = 2
		u.Tempo = 2
		u.Line = 1
	case "defensive":
		u.Mentality = -1
		u.Press = 0
		u.Tempo = 2
		u.Line = -1
		u.Passing = 2
	case "balanced":
		u.Mentality = 0
		u.Press = 1
		u.Tempo = 1
	}
}
