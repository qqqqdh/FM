package api

import (
	"fmt"
	"slices"
	"touchline/core/internal/finance"
	"touchline/core/internal/match"
	"touchline/core/internal/model"
	"touchline/core/internal/season"
)

type Args struct {
	Tactics                                                            model.Tactics
	Sort, Foot, Stat, Stat2, Status                                    string
	MinAge, MaxAge, MinOvr, MinFitness, MinStat, MinStat2, MaxContract int
	MaxPrice, MaxWage                                                  float64
	Budget                                                             bool
	Order                                                              model.Order
	Macro                                                              season.YouthRules
	Field, Value, Position, Search, Filter                             string
	Number, Player, Other, Page, Club                                  int
	League                                                             *int
	Deal                                                               model.Deal
}
type Request struct {
	ID, Revision int
	Type, Name   string
	Args         Args
}

func (s *Session) observe() {
	s.Engine.OnFixture = s.recordFixture
	s.Engine.OnResult = func(w int, m match.Result, cup bool) {
		s.trackGame(w, m, cup)
		s.Doc.Results = append(s.Doc.Results, Result{w, m.Home, m.Away, m.HG, m.AG, cup})
	}
}
func (s *Session) upgrade(key string) (model.Money, bool) {
	unit := map[string]int{"training": 6, "recovery": 12, "coach": 2, "medic": 2, "scout": 2, "stadium": 35, "youth": 6}[key]
	n := s.Doc.Upgrades[key] + 1
	return model.Money(unit * n * n * 10000), unit > 0 && (n <= 5 || key == "youth" && n <= 8)
}
func (s *Session) apply(r Request, progress func(int)) error {
	a, e, c := r.Args, s.Engine, s.Doc.Career
	user := &c.Clubs[0]
	p := e.Player(a.Player)
	live := e.Current()
	invalid := fmt.Errorf("입력값 또는 선수 상태를 확인하세요")
	if s.Doc.Approach != "" && (r.Name == "match" || r.Name == "weeks") {
		cupSetup(c, c.UserCup.Rotation, s.Doc.Approach)
	}
	switch r.Name {
	case "save":
		return nil
	case "match":
		if live != nil && live.Minute < 90 {
			return invalid
		}
		if live == nil && e.Week() < e.Weeks() {
			s.runOffice()
		}
		before := e.Week()
		_, err := e.LiveWeek()
		if err == nil && e.Week() > before {
			s.youthRound()
			s.finalRanks()
			s.trackYouth()
		}
		return err
	case "minutes":
		if live == nil || live.Minute >= 90 || a.Number < 1 || a.Number > 90 {
			return invalid
		}
		for range min(90-live.Minute, a.Number) {
			if err := e.AdvanceMinute(); err != nil {
				return err
			}
		}
		return nil
	case "auto":
		if live == nil || live.Minute == 90 {
			return invalid
		}
		live.Auto = !live.Auto
		return nil
	case "sub":
		if live == nil {
			return invalid
		}
		return live.Substitute(a.Player, a.Other)
	case "order":
		return e.SetOrder(a.Number, a.Order)
	case "tactic":
		return e.Tactic(a.Field, a.Value, a.Number)
	}
	if live != nil {
		return fmt.Errorf("경기를 마친 뒤 진행하세요")
	}
	switch r.Name {
	case "listing", "talk":
		if p == nil || !p.Active() || p.Club != 0 || p.Loan != nil || p.Registration.Contract == nil {
			return invalid
		}
		reg := p.Registration

		if r.Name == "talk" {
			if reg.Talked == c.Books.Tick {
				return fmt.Errorf("이번 주 면담 완료")
			}
			reg.Talked = c.Books.Tick
			p.Morale = min(100, p.Morale+3)
			return nil
		}
		if !slices.Contains([]string{"", "transfer", "loan"}, a.Field) || a.Deal.Fee < 0 {
			return invalid
		}
		reg.Listing = a.Field
		reg.Minimum = a.Deal.Fee
	case "join":
		return s.join()
	case "hire":
		return s.hire(a.Field, a.Number)
	case "weeks":
		if a.Number < 1 || a.Number > 40 || e.Week() >= e.Weeks() {
			return invalid
		}
		n := min(a.Number, e.Weeks()-e.Week())
		for i := range n {
			s.runOffice()
			if err := e.AdvanceWeek(); err != nil {
				return err
			}
			s.youthRound()
			s.finalRanks()
			s.trackYouth()
			progress(100 * (i + 1) / n)
		}
	case "rules", "macro":
		if !a.Macro.Valid() || user.IsReserve {
			return invalid
		}
		s.Doc.Macro = a.Macro
		if r.Name == "macro" {
			s.Doc.YouthReport = e.YouthOffers(s.Doc.Macro, 0)
		}
	case "lend":
		if p == nil || p.Registration.Owner != 0 || p.Registration.Squad != model.Youth || p.Loan != nil {
			return invalid
		}
		rule := s.Doc.Macro
		rule.FAEnabled = false
		rule.LoanEnabled = true
		s.Doc.YouthReport = e.YouthOffers(rule, p.ID)
	case "summer":
		if e.Week() != e.Weeks() || c.Books.Tick%52 >= 44 {
			return invalid
		}
		s.runOffice()
		err := e.SummerWeek()
		if err == nil {
			s.trackYouth()
		}
		return err
	case "season":
		if e.Week() != e.Weeks() {
			return invalid
		}
		kept := 0
		for i := range c.Players {
			q := &c.Players[i]
			reg := q.Registration
			if reg.Owner == 0 && reg.Contract != nil && reg.Contract.EndSeason > c.Season+1 && !reg.InYouthTeam {
				kept++
			}
		}
		if kept < 11 {
			return fmt.Errorf("다음 시즌에 11명이 남도록 먼저 재계약하세요")
		}
		archiveName := fmt.Sprintf("players-%d-%d.gz", c.Season, s.Doc.Revision)
		if err := atomic(s.file(archiveName), s.performances(), true); err != nil {
			return err
		}
		user.YouthLevel = s.Doc.Upgrades["youth"]
		row, err := e.Finish()
		if err != nil {
			return err
		}
		name := fmt.Sprintf("history-%d-%d.gz", row.Season, s.Doc.Revision)
		b := c.Books
		archive := struct {
			Reports   []Report
			Games     []Scoreline
			Table     []FinishLine
			Summary   season.Summary
			Results   []Result
			Accounts  []model.SeasonBooks
			Transfers []model.Transfer
		}{s.Doc.Reports, s.Doc.CalendarResults, s.Doc.Finals, row, s.Doc.Results, b.History, b.Transfers[:b.TransferStart]}
		if err = atomic(s.file(name), archive, true); err != nil {
			s.Doc.Revision++ // stop the host: Finish has already advanced the season
			return err
		}
		s.Doc.Archives = append(s.Doc.Archives, archiveName)
		s.Doc.History = append(s.Doc.History, name)
		s.Doc.CalendarResults = nil
		s.Doc.Finals = nil
		s.trackYouth()
		b.History = nil
		b.Transfers = slices.Clone(b.Transfers[b.TransferStart:])
		b.TransferStart = 0
		s.Doc.Results = nil
		s.Doc.Reports = nil
		finance.Grant(c, 0)
		return e.Start()
	case "training":
		if !slices.Contains([]string{"balanced", "attacking", "defending", "technique", "fitness", "rest"}, a.Value) || a.Number < 0 || a.Number > 2 {
			return invalid
		}
		c.TrainingFocus, c.Intensity = a.Value, a.Number
	case "plan":
		if a.Number < 0 || a.Number >= 3 {
			return invalid
		}
		switch a.Field {
		case "save":
			if len([]rune(a.Value)) > 40 {
				return invalid
			}
			s.Doc.Plans[a.Number] = &PlanSlot{a.Value, user.Tactics, c.Plans[user.PlanID], slices.Clone(c.Roles)}
		case "load":
			slot := s.Doc.Plans[a.Number]
			if slot == nil {
				return invalid
			}
			if err := e.ReplacePlan(slot.Tactics, slot.Plan); err != nil {
				return err
			}
			c.Roles = slices.Clone(slot.Roles)
		default:
			return invalid
		}
	case "role":
		if a.Number < 0 || a.Number >= 11 || !slices.Contains([]string{"attack", "balanced", "defend"}, a.Value) {
			return invalid
		}
		for len(c.Roles) < 11 {
			c.Roles = append(c.Roles, "balanced")
		}
		c.Roles[a.Number] = a.Value
	case "cupPlan":
		if a.Value != "same" && a.Value != "balanced" && a.Value != "attacking" && a.Value != "defensive" {
			return invalid
		}
		s.Doc.Approach = a.Value
		cupSetup(c, a.Number == 1, a.Value)
	case "preset":
		return e.Preset(a.Tactics)
	case "select":
		e.SelectXI()
	case "lineup":
		if p == nil || p.Club != 0 || !p.Active() || p.Injury > 0 || p.Banned > 0 || a.Number < 0 || a.Number >= len(user.Lineup) {
			return invalid
		}
		if j := slices.Index(user.Lineup, p.ID); j >= 0 {
			user.Lineup[j] = user.Lineup[a.Number]
		}
		user.Lineup[a.Number] = p.ID
	case "captain":
		if p == nil || p.Club != 0 || !p.Active() {
			return invalid
		}
		c.Captain = p.ID
	case "watch":
		if p == nil {
			return invalid
		}
		if j := slices.Index(s.Doc.Watch, p.ID); j >= 0 {
			s.Doc.Watch = slices.Delete(s.Doc.Watch, j, j+1)
		} else {
			s.Doc.Watch = append(s.Doc.Watch, p.ID)
		}
	case "scout":
		if p == nil || p.Registration.Owner == 0 && p.Registration.Squad != model.FreeAgent || s.Doc.Scouts[p.ID] > 0 {
			return invalid
		}
		cost, delay := s.scoutTerms(p.Age)
		if err := finance.Spend(c, cost); err != nil {
			return err
		}
		s.Doc.Scouts[p.ID] = c.Books.Tick + delay
	case "offer":
		if a.Deal.Release != 0 {
			return invalid
		}
		return e.Submit(a.Deal)
	case "approve":
		return e.ApproveSale(a.Deal)
	case "contract":
		d := a.Deal
		q := e.Player(d.Player)
		if q == nil || d.To != 0 || d.Release != 0 {
			return invalid
		}
		switch d.Kind {
		case "renew", "callup", "release", "return", "demote":
			if d.From != 0 {
				return invalid
			}
		case "option":
			if q.Club != 0 || q.Loan == nil {
				return invalid
			}
		case "promote":
			if q.Club <= 0 || c.Clubs[q.Club].Parent != 0 {
				return invalid
			}
		default:
			return invalid
		}
		return e.Commit(d)
	case "upgrade":
		cost, ok := s.upgrade(a.Field)
		if !ok {
			return invalid
		}
		if err := finance.Spend(c, cost); err != nil {
			return err
		}
		s.Doc.Upgrades[a.Field]++
		switch a.Field {
		case "training":
			user.Training++
		case "recovery":
			user.Recovery++
		case "medic":
			user.Medic = s.Doc.Upgrades["medic"] / 2
		case "coach":
			c.UserCoach = min(5, c.UserCoach+1)
		case "stadium":
			c.Books.Accounts[0].Gate += 10000
		}
	default:
		return fmt.Errorf("알 수 없는 명령")
	}
	return nil
}

func (s *Session) runOffice() {
	if s.Doc.Macro.Auto {
		s.Doc.YouthReport = s.Engine.YouthOffers(s.Doc.Macro, 0)
	}
}
