package api

import (
	"fmt"
	"slices"
	"touchline/core/internal/finance"
	"touchline/core/internal/model"
)

type Performance struct {
	Season, Club, ClubGames, Appearances, Starts, SubIn, Goals, CupGoals, Assists, Minutes, Shots, OnTarget, CleanSheets, CupMinutes int
	ClubName                                                                                                                         string
}
type Officer struct {
	Name, Style, Football, Investment string
	Ability                           int
	Career                            []struct {
		Club, From, To, Played, Points, BestRank, Seasons, TargetsMet, Promotions, Relegations int
		Spent, Sales                                                                           float64
	}
}
type Staff struct{ Coach, Director Officer }
type Hire struct {
	Role         string
	Officer      Officer
	Fee          model.Money
	Season, Week int
}

func (s *Session) performances() map[int][]Performance {
	c := s.Doc.Career
	out := map[int][]Performance{}
	for i := range c.Players {
		p := &c.Players[i]
		v := p.LeagueStats
		if !p.Active() && v.Minutes == 0 && p.CupMinutes == 0 {
			continue
		}
		team := p.Club
		if !p.Active() {
			team = p.Registration.Former
		}
		r := Performance{Season: c.Season, Club: team, ClubName: s.club(team), Appearances: v.Matches, Starts: v.Starts, SubIn: max(0, v.Matches-v.Starts), Goals: v.Goals, CupGoals: p.CupGoals, Assists: v.Assists, Minutes: v.Minutes, Shots: v.Shots, OnTarget: v.OnTarget, CleanSheets: v.CleanSheets, CupMinutes: p.CupMinutes}
		if team >= 0 && team < len(c.Clubs) {
			r.ClubGames = c.Clubs[team].Played
		}
		out[p.ID] = []Performance{r}
	}
	return out
}
func (s *Session) records(id int) ([]Performance, error) {
	rows := []Performance{}
	for _, name := range s.Doc.Archives {
		var data map[int][]Performance
		if err := read(s.file(name), &data, true); err != nil {
			return nil, err
		}
		rows = append(rows, data[id]...)
	}
	slices.SortStableFunc(rows, func(a, b Performance) int { return b.Season - a.Season })
	return rows, nil
}

var candidates = []Hire{
	{Role: "coach", Officer: Officer{Name: "한지훈", Style: "압박", Ability: 68}, Fee: 50000},
	{Role: "coach", Officer: Officer{Name: "마르코 리치", Style: "점유", Ability: 74}, Fee: 130000},
	{Role: "coach", Officer: Officer{Name: "다니엘 베가", Style: "역습", Ability: 82}, Fee: 260000},
	{Role: "director", Officer: Officer{Name: "이준서", Investment: "youth", Ability: 72}, Fee: 50000},
	{Role: "director", Officer: Officer{Name: "엘레나 코스타", Investment: "balanced", Ability: 78}, Fee: 110000},
	{Role: "director", Officer: Officer{Name: "올리버 리드", Investment: "winNow", Ability: 86}, Fee: 180000},
}

func (s *Session) staff(id int) (view, error) {
	if id < 0 || id >= len(s.Doc.Career.Clubs) {
		return nil, fmt.Errorf("구단 정보 오류")
	}
	var v Staff
	if id < len(s.Doc.Personnel) {
		v = s.Doc.Personnel[id]
	}
	return view{"current": v, "pool": candidates, "hires": s.Doc.Hires}, nil
}
func (s *Session) hire(role string, index int) error {
	if index < 0 || index >= len(candidates) || candidates[index].Role != role {
		return fmt.Errorf("후보 정보 오류")
	}
	d := &s.Doc
	c := d.Career
	h := candidates[index]
	var current Staff
	if len(d.Personnel) > 0 {
		current = d.Personnel[0]
	}
	if role == "coach" {
		if current.Coach.Name == h.Officer.Name {
			return fmt.Errorf("이미 재직 중입니다")
		}
		current.Coach = h.Officer
	} else {
		if current.Director.Name == h.Officer.Name {
			return fmt.Errorf("이미 재직 중입니다")
		}
		current.Director = h.Officer
	}
	if err := finance.Spend(c, h.Fee); err != nil {
		return err
	}
	if len(d.Personnel) == 0 {
		d.Personnel = make([]Staff, len(c.Clubs))
	}
	d.Personnel[0] = current
	h.Season = c.Season
	h.Week = s.Engine.Week()
	d.Hires = append(d.Hires, h)
	if role == "coach" {
		c.Clubs[0].Coach = h.Officer.Ability
		c.Clubs[0].CoachStyle = h.Officer.Style
		c.UserCoach = min(5, d.Upgrades["coach"]+(h.Officer.Ability-55)/9)
	}
	return nil
}
func (s *Session) scoutTerms(age int) (model.Money, int) {
	delay := max(1, 3-s.Doc.Upgrades["scout"]/2)
	if len(s.Doc.Personnel) > 0 {
		switch s.Doc.Personnel[0].Director.Investment {
		case "youth":
			if age <= 23 {
				return 2500, 1
			}
		case "balanced":
			return 3500, delay
		case "winNow":
			return 5000, 1
		}
	}
	return 5000, delay
}
