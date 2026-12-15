package api

import (
	"bytes"
	"compress/gzip"
	"embed"
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"touchline/core/internal/finance"
	"touchline/core/internal/model"
	"touchline/core/internal/rules"
	"touchline/core/internal/season"
	"touchline/core/internal/squad"
)

//go:embed *.json.gz
var assets embed.FS

type origin struct {
	Club               string `json:"club"`
	Stadium            string `json:"stadium"`
	League             string `json:"league"`
	ID                 int    `json:"id"`
	Budget, Scale      float64
	Origin, Rank, Size int
}
type registry struct {
	Catalog  []origin
	Profiles map[string][]map[string]float64
}

func unpack(name string, target any) error {
	b, err := assets.ReadFile(name + ".json.gz")
	if err != nil {
		return err
	}
	z, err := gzip.NewReader(bytes.NewReader(b))
	if err != nil {
		return err
	}
	defer z.Close()
	return json.NewDecoder(z).Decode(target)
}

func newWorld(chosen, seed int) (Document, error) {
	var d Document
	var db registry
	if err := unpack("clubs", &db); err != nil {
		return d, err
	}
	if chosen < 0 || chosen >= len(db.Catalog) {
		return d, fmt.Errorf("구단을 선택하세요")
	}
	if err := unpack("world", &d); err != nil {
		return d, err
	}
	c := d.Career
	spec := db.Catalog[chosen]
	k := -1
	for i, v := range c.Clubs {
		if v.Name == spec.Club {
			k = i
			break
		}
	}
	if k < 0 {
		return d, fmt.Errorf("구단 데이터 오류")
	}
	swap := func(i int) int {
		if i == 0 {
			return k
		}
		if i == k {
			return 0
		}
		return i
	}
	c.Seed = uint64(seed)
	c.Clubs[0], c.Clubs[k] = c.Clubs[k], c.Clubs[0]
	d.Personnel[0], d.Personnel[k] = d.Personnel[k], d.Personnel[0]
	acc := c.Books.Accounts
	acc[0], acc[k] = acc[k], acc[0]
	acc[0].Opening = won(spec.Budget)
	acc[0].Balance = acc[0].Opening
	for i := range c.Clubs {
		t := &c.Clubs[i]
		t.ID = i
		t.Parent = swap(t.Parent)
	}
	if k != 0 {
		// The manager and starting staff follow the user, not the template club.
		u, a := &c.Clubs[0], &c.Clubs[k]
		u.PlanID, a.PlanID = a.PlanID, u.PlanID
		u.Tactics, a.Tactics = a.Tactics, u.Tactics
		u.Training = 1
		a.Training = 6 - c.Leagues[a.League].Tier
		a.Coach, a.CoachStyle, a.Style = u.Coach, u.CoachStyle, u.Style
		u.Coach, u.CoachStyle, u.Style = 65, "", ""
		u.Lineup = nil
		d.Personnel[k], d.Personnel[0] = d.Personnel[0], Staff{}
		for i := range d.Personnel[k].Coach.Career {
			d.Personnel[k].Coach.Career[i].Club = k
		}
		for i := range d.Personnel[k].Director.Career {
			d.Personnel[k].Director.Career[i].Club = k
		}
		acc[k].Balance = acc[k].Grant
		acc[k].Opening = acc[k].Grant
	}
	rng := rand.New(rand.NewPCG(c.Seed, 2026))
	tab, err := rules.Load()
	if err != nil {
		return d, err
	}
	var roster []*model.Player
	for i := range c.Players {
		p := &c.Players[i]
		r := p.Registration
		if r.Squad == model.FreeAgent {
			continue
		}
		p.Club = swap(p.Club)
		r.Owner = swap(r.Owner)
		for j, v := range r.FirstTeamClubs {
			r.FirstTeamClubs[j] = swap(v)
		}
		// Vary the starting squad without changing player identity or position.
		shift := float64(rng.IntN(7) - 3)
		for key, v := range p.Attributes {
			p.Attributes[key] = max(1, min(110, v+shift))
		}
		p.Atk += shift
		p.Def += shift
		p.Tech += shift
		p.Pace += shift
		rating := tab.OVR(p)
		p.Potential = max(rating, min(110, p.Potential+int(shift)))
		p.Fitness = float64(93 + rng.IntN(8))
		if r.Contract != nil {
			r.Contract.Wage = finance.MarketWage(rating)
			r.Contract.EndSeason = 2027 + rng.IntN(3)
		}
		if p.Club == 0 && p.Active() {
			roster = append(roster, p)
		}
	}
	xi := squad.Select(tab, c.Season, &c.Clubs[0], roster, false)
	c.Clubs[0].Lineup = xi.Lineup[:]
	c.Captain = xi.Lineup[1]
	c.OpeningCups = nil
	d.Calendar = nil
	c.Clubs[0].YouthLevel = d.Upgrades["youth"]
	if err := season.OpeningIntake(c, k, tab); err != nil {
		return d, err
	}
	return d, receipts(c, nil, tab)
}
