package api

import (
	"slices"
	"touchline/core/internal/competition"
	"touchline/core/internal/match"
	"touchline/core/internal/model"
)

type Scoreline struct {
	W, H, A, X, Y int
	Cup           string `json:",omitempty"`
}
type Legend struct {
	ID, Apps, Minutes, Goals, Assists int
	Name                              string
}
type FinishLine struct {
	League, Rank int
	Record       model.Table
}

func (s *Session) recordFixture(w int, m match.Result, k string) {
	d := &s.Doc
	d.CalendarResults = append(d.CalendarResults, Scoreline{w, m.Home, m.Away, m.HG, m.AG, k})
	if m.Home != 0 && m.Away != 0 {
		return
	}
	if d.Legends == nil {
		d.Legends = map[int]*Legend{}
	}
	for id, r := range m.Records {
		p := s.Engine.Player(id)
		if p == nil || p.Club != 0 || r == nil || r.Minutes == 0 {
			continue
		}
		if d.Legends[id] == nil {
			d.Legends[id] = &Legend{ID: id, Name: p.Name}
		}
		v := d.Legends[id]
		v.Apps++
		v.Minutes += r.Minutes
		v.Goals += r.Goals
		v.Assists += r.Assists
	}
}
func (s *Session) finalRanks() {
	if s.Engine.Week() != s.Engine.Weeks() {
		return
	}
	d := &s.Doc
	c := d.Career
	d.Finals = make([]FinishLine, len(c.Clubs))
	ids := map[int][]int{}
	for _, v := range c.Clubs {
		ids[v.League] = append(ids[v.League], v.ID)
	}
	for league, group := range ids {
		for i, id := range competition.Rank(group, func(j int) model.Table { return c.Clubs[j].Table }) {
			d.Finals[id] = FinishLine{league, i + 1, c.Clubs[id].Table}
		}
	}
}
func (s *Session) scores(rows []Scoreline, league int, key string) []view {
	var out []view
	for _, g := range rows {
		if g.Cup == key && (league < 0 || s.Doc.Career.Clubs[g.H].League == league) {
			out = append(out, view{"week": g.W, "home": s.club(g.H), "away": s.club(g.A), "hg": g.X, "ag": g.Y})
		}
	}
	return out
}
func (s *Session) leaders(league int) view {
	c := s.Doc.Career
	ids := []int{}
	for i := range c.Players {
		p := &c.Players[i]
		if p.Club >= 0 && c.Clubs[p.Club].League == league && p.LeagueStats.Minutes > 0 {
			ids = append(ids, i)
		}
	}
	out := view{}
	for name, get := range map[string]func(model.PlayerStats) int{
		"득점": func(v model.PlayerStats) int { return v.Goals }, "도움": func(v model.PlayerStats) int { return v.Assists }, "무실점": func(v model.PlayerStats) int { return v.CleanSheets }, "출전 분": func(v model.PlayerStats) int { return v.Minutes }} {
		slices.SortFunc(ids, func(a, b int) int {
			diff := get(c.Players[b].LeagueStats) - get(c.Players[a].LeagueStats)
			if diff != 0 {
				return diff
			}
			return a - b
		})
		var entries []view
		for _, i := range ids[:min(10, len(ids))] {
			p := &c.Players[i]
			n := get(p.LeagueStats)
			if n == 0 {
				break
			}
			entries = append(entries, view{"id": p.ID, "name": p.Name, "team": s.club(p.Club), "n": n})
		}
		out[name] = entries
	}
	return out
}
