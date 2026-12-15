package api

import (
	"fmt"
	"slices"
	"strings"
	"touchline/core/internal/competition"
	"touchline/core/internal/finance"
	"touchline/core/internal/model"
)

type view = map[string]any

func (s *Session) club(id int) string {
	if id < 0 || id >= len(s.Doc.Career.Clubs) {
		return "미정"
	}
	return s.Doc.Career.Clubs[id].Name
}
func (s *Session) person(p *model.Player, detail bool) view {
	e, c := s.Engine, s.Doc.Career
	reg := p.Registration
	free := reg.Squad == model.FreeAgent
	own := !free && reg.Owner == 0
	team := s.club(p.Club)
	if free {
		team = "FA"
	}
	due := s.Doc.Scouts[p.ID]
	known := own || due > 0 && due <= c.Books.Tick
	rating := e.Rating(p)
	v := view{"id": p.ID, "name": p.Name, "club": team, "team": p.Club, "owner": reg.Owner, "own": own, "free": free, "pos": p.Position, "age": p.Age, "ovr": rating, "value": e.Price(p, known), "ask": finance.MarketWage(rating), "fitness": int(p.Fitness), "morale": int(p.Morale), "injury": p.Injury, "ban": p.Banned, "minutes": p.LeagueStats.Minutes, "goals": p.LeagueStats.Goals, "watch": slices.Contains(s.Doc.Watch, p.ID), "scout": due, "youth": reg.Squad == model.Youth, "demoted": reg.InYouthTeam, "loan": p.Loan != nil, "active": p.Active()}
	v["listing"] = reg.Listing
	v["minimum"] = reg.Minimum
	v["ambition"] = reg.Ambition
	v["promise"] = p.Promised
	v["cupGoals"] = p.CupGoals
	v["foot"] = foot(p.ID)
	v["stats"] = p.LeagueStats
	if known {
		v["potential"] = p.Potential
	}
	if reg.Contract != nil {
		v["end"] = reg.Contract.EndSeason
		if own || p.Club == 0 {
			v["wage"] = reg.Contract.Wage
		}
	}
	if own {
		v["agreed"] = reg.CallupWage
	}
	if detail {
		v["scoutCost"], v["scoutWeeks"] = s.scoutTerms(p.Age)
		v["skills"] = p.Attributes
		v["stats"] = p.LeagueStats
		v["terms"] = p.Loan
		v["reserve"] = !free && p.Club > 0 && c.Clubs[p.Club].Parent == 0
	}
	return v
}
func (s *Session) list(name string, a Args) view {
	e, c := s.Engine, s.Doc.Career
	type candidate struct {
		p      *model.Player
		rating int
		key    float64
	}
	var pool []candidate
	term := strings.ToLower(strings.TrimSpace(a.Search))
	for i := range c.Players {
		p := &c.Players[i]
		r := p.Registration
		free := r.Squad == model.FreeAgent
		switch name {
		case "squad", "training":
			if !p.Active() || p.Club != 0 {
				continue
			}
		case "club":
			if free || p.Club != a.Club || !p.Active() {
				continue
			}
		case "youth":
			if free || r.Owner != 0 || r.Squad != model.Youth && !r.InYouthTeam && p.Loan == nil {
				continue
			}
		case "scouting":
			if !slices.Contains(s.Doc.Watch, p.ID) && s.Doc.Scouts[p.ID] == 0 {
				continue
			}
		case "market.players":
			if !free && (p.Club == 0 || p.Loan != nil || !p.Active()) || a.Filter == "free" && !free || a.Filter == "youth" && (!free || p.Age > 23) || a.Filter == "watch" && !slices.Contains(s.Doc.Watch, p.ID) {
				continue
			}
			if a.League != nil && (free || c.Clubs[p.Club].League != *a.League) {
				continue
			}
		}
		if a.Position != "" && p.Position != a.Position && p.Pos != a.Position {
			continue
		}
		if term != "" && !strings.Contains(strings.ToLower(p.Name), term) && (free || !strings.Contains(strings.ToLower(s.club(p.Club)), term)) {
			continue
		}
		rating := e.Rating(p)
		key, ok := s.filterPlayer(p, a, rating)
		if ok {
			pool = append(pool, candidate{p, rating, key})
		}
	}
	slices.SortStableFunc(pool, func(a, b candidate) int {
		if a.key > b.key {
			return -1
		}
		if b.key > a.key {
			return 1
		}
		return b.rating - a.rating
	})
	first := min(len(pool), min(max(a.Page, 0), len(pool))*30)
	rows := []view{}
	for _, v := range pool[first:min(first+30, len(pool))] {
		rows = append(rows, s.person(v.p, false))
	}
	return view{"rows": rows, "count": len(pool)}
}
func (s *Session) Query(r Request) (any, error) {
	e, c, a := s.Engine, s.Doc.Career, r.Args
	if r.Name == "catalog" {
		var db registry
		if err := unpack("clubs", &db); err != nil {
			return nil, err
		}
		return db.Catalog, nil
	}
	if e == nil {
		return view{"empty": true}, nil
	}
	me := c.Clubs[0]
	acc := c.Books.Accounts[0]
	l := e.Current()
	switch r.Name {
	case "overview":
		var fixtures []view
		for w, week := range e.Fixtures() {
			if w < e.Week() {
				continue
			}
			for _, g := range week {
				if g[0] == 0 || g[1] == 0 {
					fixtures = append(fixtures, view{"week": w, "home": s.club(g[0]), "away": s.club(g[1])})
				}
			}
		}
		var results []view
		for _, g := range s.Doc.Results {
			results = append(results, view{"week": g.Week, "home": s.club(g.Home), "away": s.club(g.Away), "hg": g.HG, "ag": g.AG, "cup": g.Cup})
		}
		return view{"club": me, "league": c.Leagues[me.League].Name, "season": c.Season, "week": e.Week(), "weeks": e.Weeks(), "tick": c.Books.Tick, "balance": acc.Balance, "income": acc.WeeklyIncome, "reserved": acc.Reserved, "live": l != nil, "fixtures": fixtures, "results": results, "archives": len(s.Doc.Archives), "history": s.Doc.History, "training": c.TrainingFocus, "intensity": c.Intensity, "captain": c.Captain, "queued": len(e.Queue())}, nil
	case "academy":
		return s.academy(), nil
	case "reports":
		return s.Doc.Reports, nil
	case "preview":
		for week := e.Week(); week < len(e.Fixtures()); week++ {
			for _, g := range e.Fixtures()[week] {
				if g[0] == 0 || g[1] == 0 {
					other := c.Clubs[g[0]+g[1]]
					return view{"week": week, "other": other.Name, "tactics": other.Tactics, "home": g[0] == 0}, nil
				}
			}
		}
		return view{}, nil
	case "seasonPlayers":
		if a.Number < 0 || a.Number >= len(s.Doc.Archives) {
			return nil, fmt.Errorf("기록 없음")
		}
		var data map[int][]Performance
		if err := read(s.file(s.Doc.Archives[a.Number]), &data, true); err != nil {
			return nil, err
		}
		rows := []view{}
		for _, p := range c.Players {
			for _, v := range data[p.ID] {
				if v.Club == 0 {
					rows = append(rows, view{"id": p.ID, "name": p.Name, "record": v})
				}
			}
		}
		return rows, nil
	case "transactions":
		rows := []view{}
		for _, v := range c.Books.Transfers {
			if v.To == 0 || v.From == 0 {
				if p := e.Player(v.Player); p != nil {
					rows = append(rows, view{"name": p.Name, "from": s.club(v.From), "to": s.club(v.To), "deal": v})
				}
			}
		}
		return rows, nil
	case "records":
		return s.records(a.Player)
	case "staff":
		return s.staff(a.Club)
	case "player":
		if p := e.Player(a.Player); p != nil {
			return s.person(p, true), nil
		}
	case "market.players", "scouting", "squad", "training", "club", "youth":
		return s.list(r.Name, a), nil
	case "legends":
		return s.Doc.Legends, nil
	case "league":
		idx := me.League
		if a.League != nil {
			idx = *a.League
		}
		var names []string
		var ids []int
		for _, v := range c.Leagues {
			names = append(names, v.Name)
		}
		for _, v := range c.Clubs {
			if v.League == idx {
				ids = append(ids, v.ID)
			}
		}
		ranked := competition.Rank(ids, func(id int) model.Table { return c.Clubs[id].Table })
		var rows []view
		for _, id := range ranked {
			v := c.Clubs[id]
			rows = append(rows, view{"name": v.Name, "id": id, "record": v.Table})
		}
		var next []view
		for w, week := range e.Fixtures() {
			if w < e.Week() {
				continue
			}
			for _, g := range week {
				if c.Clubs[g[0]].League == idx {
					next = append(next, view{"week": w, "home": s.club(g[0]), "away": s.club(g[1])})
				}
			}
		}
		return view{"leaders": s.leaders(idx), "results": s.scores(s.Doc.CalendarResults, idx, ""), "next": next, "league": idx, "names": names, "rows": rows}, nil
	case "cups":
		var rows []view
		for _, cup := range e.Cups() {
			var games [][2]string
			for _, g := range cup.Next {
				if g[0] == 0 || g[1] == 0 || a.Value == cup.ID {
					games = append(games, [2]string{s.club(g[0]), s.club(g[1])})
				}
			}
			var groups [][]view
			var played []view
			if a.Value == cup.ID {
				played = s.scores(s.Doc.CalendarResults, -1, cup.ID)
				for _, group := range cup.Groups {
					var table []view
					for _, id := range competition.Rank(group, func(i int) model.Table { return cup.Table[i] }) {
						table = append(table, view{"id": id, "name": s.club(id), "record": cup.Table[id]})
					}
					groups = append(groups, table)
				}
			}
			title := cup.ID
			if cup.Kind == "domestic" || cup.Kind == "league-cup" {
				name := ""
				if len(cup.Next) > 0 {
					name = s.Doc.Career.Leagues[c.Clubs[cup.Next[0][0]].League].Country
				} else if cup.Winner >= 0 {
					name = c.Leagues[c.Clubs[cup.Winner].League].Country
				}
				if name != "" {
					title = name + " FA컵"
					if cup.Kind == "league-cup" {
						title = name + " 리그컵"
					}
				}
			}
			rows = append(rows, view{"title": title, "groups": groups, "played": played, "rotation": c.UserCup.Rotation, "approach": s.Doc.Approach, "id": cup.ID, "kind": cup.Kind, "round": cup.Round, "total": len(cup.Weeks), "winner": s.club(cup.Winner), "games": games})
		}
		return rows, nil
	case "macro":
		return view{"rules": s.Doc.Macro, "report": s.Doc.YouthReport}, nil
	case "projection":
		return s.projection(a.Club)
	case "office":
		costs := view{}
		for k := range s.Doc.Upgrades {
			if cost, ok := s.upgrade(k); ok {
				costs[k] = cost
			}
		}
		return view{"entries": acc.Entries[max(0, len(acc.Entries)-50):], "levels": s.Doc.Upgrades, "costs": costs, "gate": acc.Gate, "wageLimit": acc.WageLimit, "payrollLimit": acc.PayrollLimit}, nil
	case "inbox":
		var rows []view
		for _, reply := range e.Replies() {
			d := reply.Deal
			p := e.Player(d.Player)
			rows = append(rows, view{"player": p.Name, "team": s.club(d.To), "reply": reply})
		}
		return view{"replies": rows, "queue": e.Queue()}, nil
	case "tactics", "live":
		t := me.Tactics
		plan := c.Plans[me.PlanID]
		xi := me.Lineup
		v := view{"live": l, "rows": s.list("squad", Args{})["rows"]}
		if l != nil {
			t = l.Tactics
			plan.Transition, plan.AttackPattern, plan.FinalBall = l.Transition, l.AttackPattern, l.FinalBall
			side := 0
			if l.Away == 0 {
				side = 1
			}
			xi = l.Final[side][:]
			v["home"] = s.club(l.Home)
			v["away"] = s.club(l.Away)
			v["fatigue"] = l.FatigueAt(l.Minute)[side]
			v["pitch"] = l.Pitch()
			names := map[int]string{}
			for _, dot := range l.Pitch() {
				names[dot.Player] = e.Player(dot.Player).Name
			}
			for id := range l.Records {
				names[id] = e.Player(id).Name
			}
			v["names"] = names
		}
		var names [3]string
		for i, slot := range s.Doc.Plans {
			if slot != nil {
				names[i] = slot.Name
			}
		}
		v["plans"] = names
		v["roles"] = c.Roles
		v["xi"] = xi
		v["tactics"] = t
		v["transition"] = plan.Transition
		v["attackPattern"] = plan.AttackPattern
		v["finalBall"] = plan.FinalBall
		var forms []string
		for name := range plan.Formations {
			forms = append(forms, name)
		}
		slices.Sort(forms)
		v["forms"] = forms
		v["slots"] = plan.Formations[t.Formation]
		if l != nil {
			v["slots"] = l.UpdatedPlan().Formations[t.Formation]
		}
		return v, nil
	case "history":
		if a.Number < 0 || a.Number >= len(s.Doc.History) {
			break
		}
		var past struct {
			Reports []Report
			Table   []FinishLine
			Summary struct {
				Season    int
				Champions map[string]int
			}
			Results  []Result
			Accounts []model.SeasonBooks
		}
		if err := read(s.file(s.Doc.History[a.Number]), &past, true); err != nil {
			return nil, err
		}
		winners := map[string]string{}
		for k, id := range past.Summary.Champions {
			winners[k] = s.club(id)
		}
		var standings []view
		if len(past.Table) > 0 {
			for i, v := range past.Table {
				if v.League == past.Table[0].League {
					standings = append(standings, view{"id": i, "name": s.club(i), "record": v.Record, "rank": v.Rank})
				}
			}
		}
		if len(past.Accounts) == 0 || len(past.Accounts[0].Clubs) == 0 {
			return nil, fmt.Errorf("결산 자료 없음")
		}
		return view{"winners": winners, "standings": standings, "reports": past.Reports, "season": past.Summary.Season, "champions": past.Summary.Champions, "results": past.Results, "account": past.Accounts[0].Clubs[0]}, nil
	}
	return nil, fmt.Errorf("조회 대상을 찾지 못했습니다")
}

func foot(id int) string {
	if id%10 < 3 {
		return "left"
	}
	if id%10 == 3 {
		return "both"
	}
	return "right"
}
func (s *Session) filterPlayer(p *model.Player, a Args, rating int) (float64, bool) {
	r := p.Registration
	end := 0
	wage := 0.
	if r.Contract != nil {
		end = r.Contract.EndSeason - s.Doc.Career.Season
		wage = float64(r.Contract.Wage) / 10000
	}
	if a.MinAge > p.Age || a.MaxAge > 0 && p.Age > a.MaxAge || a.MinOvr > rating || a.MinFitness > int(p.Fitness) || a.Foot != "" && a.Foot != foot(p.ID) || a.MaxContract > 0 && end > a.MaxContract || a.MaxWage > 0 && wage > a.MaxWage || p.Attributes[a.Stat] < float64(a.MinStat) || p.Attributes[a.Stat2] < float64(a.MinStat2) {
		return 0, false
	}
	start := slices.Contains(s.Doc.Career.Clubs[0].Lineup, p.ID)
	if a.Status == "start" && !start || a.Status == "bench" && start || a.Status == "out" && p.Injury+p.Banned == 0 || a.Status == "available" && p.Injury+p.Banned > 0 {
		return 0, false
	}
	value := 0.
	if a.MaxPrice > 0 || a.Budget || a.Sort == "value" || a.Sort == "cheap" {
		if r.Squad != model.FreeAgent {
			value = float64(s.Engine.Price(p, r.Owner == 0 || s.Doc.Scouts[p.ID] > 0 && s.Doc.Scouts[p.ID] <= s.Doc.Career.Books.Tick)) / 10000
		}
		acc := s.Doc.Career.Books.Accounts[0]
		if a.MaxPrice > 0 && value > a.MaxPrice || a.Budget && value > float64(acc.Balance-acc.Reserved)/10000 {
			return 0, false
		}
	}
	switch a.Sort {
	case "age":
		return -float64(p.Age), true
	case "pos":
		return float64(map[string]int{"GK": 4, "DF": 3, "MF": 2, "FW": 1}[p.Pos]), true
	case "value":
		return value, true
	case "cheap":
		return -value, true
	case "stat":
		return p.Attributes[a.Stat], true
	case "wage":
		return -wage, true
	case "fitness":
		return p.Fitness, true
	case "goals":
		return float64(p.LeagueStats.Goals), true
	case "minutes":
		return float64(p.LeagueStats.Minutes), true
	case "assists":
		return float64(p.LeagueStats.Assists), true
	}
	return float64(rating), true
}
