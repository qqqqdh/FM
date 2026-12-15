package api

import (
	"fmt"
	"slices"
	"touchline/core/internal/match"
)

type Report struct {
	Week, HG, AG  int
	Home, Away    string
	Cup           bool
	Shots, Target [2]int
	Goals         []string
	XG            [2]float64
	Live          bool
}

func (s *Session) trackGame(w int, m match.Result, cup bool) {
	r := Report{Week: w, Home: s.club(m.Home), Away: s.club(m.Away), HG: m.HG, AG: m.AG, Cup: cup}
	if l := s.Engine.Current(); l != nil && !cup {
		r.Live = true
		r.XG = l.XG
	}
	for id, x := range m.Records {
		p := s.Engine.Player(id)
		if p == nil || x == nil {
			continue
		}
		side := 0
		if p.Club == m.Away {
			side = 1
		}
		r.Shots[side] += x.Shots
		r.Target[side] += x.OnTarget
		if x.Goals > 0 {
			r.Goals = append(r.Goals, fmt.Sprintf("%s · %s %d골", s.club(p.Club), p.Name, x.Goals))
		}
	}
	slices.Sort(r.Goals)
	s.Doc.Reports = append(s.Doc.Reports, r)
}
