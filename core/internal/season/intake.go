package season

import (
	"bytes"
	"compress/gzip"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"math/rand/v2"
	"slices"
	"sync"

	"touchline/core/internal/finance"
	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

//go:embed intake.json.gz
var intakeData []byte

type intakeTables struct {
	Hash     string
	Opening  map[string][]string
	Bonus    map[string]int
	Profiles map[string][]map[string]float64
	Keys     []string
	Bias     map[string]map[string]float64
	Names    map[string]struct{ First, Last []string }
	Aliases  map[string]string
}

var intakeRules = sync.OnceValues(func() (*intakeTables, error) {
	t, err := parseIntake(intakeData)
	if err != nil {
		return nil, fmt.Errorf("intake.json.gz: %w", err)
	}
	return t, nil
})

func parseIntake(data []byte) (*intakeTables, error) {
	z, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	defer z.Close()
	// Read through the footer so an invalid gzip checksum is reported too.
	raw, err := io.ReadAll(z)
	if err != nil {
		return nil, err
	}
	var t intakeTables
	if err := json.Unmarshal(raw, &t); err != nil {
		return nil, err
	}
	if len(t.Keys) != 14 || t.Hash == "" || t.Opening == nil {
		return nil, fmt.Errorf("invalid intake attributes or opening cohort")
	}
	if _, ok := t.Names["WEST"]; !ok {
		return nil, fmt.Errorf("missing default name pool")
	}
	for key, pool := range t.Names {
		if len(pool.First) == 0 || len(pool.Last) == 0 {
			return nil, fmt.Errorf("empty name pool %q", key)
		}
	}
	for _, key := range []string{"GK", "CB", "FB", "DM", "CM", "AM", "W", "ST"} {
		if len(t.Profiles[key]) == 0 {
			return nil, fmt.Errorf("missing intake profiles for %q", key)
		}
	}
	return &t, nil
}

var userSlots = []string{"GK", "DF", "MF", "FW", "MF"}
var positions = map[string][]string{"GK": {"GK"}, "DF": {"LB", "CB", "CB", "RB"}, "MF": {"DM", "CM", "AM", "CM"}, "FW": {"LW", "ST", "RW", "ST"}}
var rotation = []string{"GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"}

// OpeningIntake replaces the two affected template cohorts before the first save.
func OpeningIntake(c *model.Career, former int, tab *rules.Tables) error {
	data, err := intakeRules()
	if err != nil {
		return err
	}
	c.Players = slices.DeleteFunc(c.Players, func(p model.Player) bool {
		r := p.Registration
		return r.Squad == model.Youth && (r.Owner == 0 || r.Owner == former)
	})
	g := newIntake(c, tab, data)
	g.add(0, userSlots)
	if former != 0 {
		g.addAI(former)
	}
	c.IntakeSeason = c.Season
	return nil
}

// MigrateIntake counts the original intake, not today's roster. A sale,
// release, loan or call-up must never earn another replacement.
func (e *Engine) MigrateIntake() bool {
	if !e.migrateIntake() {
		return false
	}
	e.reindexIntake()
	return true
}
func (e *Engine) reindexIntake() {
	s := e.s
	// Appending a cohort can relocate the player slice.
	for i := range s.Players {
		p := &s.Players[i]
		e.players[p.ID] = p
	}
	e.refresh()
}
func (e *Engine) migrateIntake() bool {
	c := e.s
	if c.IntakeSeason != 0 {
		return false
	}
	c.IntakeSeason = c.Season
	if c.SaveSHA256 != e.intake.Hash {
		return false
	}
	if c.Season > 2026 {
		e.annualIntake()
		return true
	}
	if c.Clubs[0].IsReserve {
		return false
	}
	missing := slices.Clone(userSlots)
	for _, group := range e.intake.Opening[c.Clubs[0].Name] {
		i := slices.Index(missing, group)
		if i < 0 && len(missing) > 0 {
			i = len(missing) - 1
		}
		if i >= 0 {
			missing = slices.Delete(missing, i, i+1)
		}
	}
	if len(missing) == 0 {
		return false
	}
	newIntake(c, e.t, e.intake).add(0, missing)
	return true
}

func (e *Engine) annualIntake() {
	c := e.s
	g := newIntake(c, e.t, e.intake)
	g.add(0, userSlots)
	for i := 1; i < len(c.Clubs); i++ {
		g.addAI(i)
	}
	c.IntakeSeason = c.Season
}

type intake struct {
	c    *model.Career
	t    *rules.Tables
	data *intakeTables
	id   int
	used map[string]bool
}

func newIntake(c *model.Career, tab *rules.Tables, data *intakeTables) *intake {
	g := &intake{c: c, t: tab, data: data, used: map[string]bool{}}
	for i := range c.Players {
		p := &c.Players[i]
		g.id = max(g.id, p.ID)
		g.used[p.Name] = true
	}
	return g
}
func (g *intake) addAI(id int) {
	c := g.c
	if c.Clubs[id].IsReserve {
		return
	}
	count := 2
	if c.Leagues[c.Clubs[id].League].Tier == 4 {
		count = 1
	}
	for i := range count {
		pos := rotation[(id*2+max(0, c.Season-2026)*count+i)%len(rotation)]
		group := "FW"
		switch pos {
		case "GK":
			group = "GK"
		case "CB", "LB", "RB":
			group = "DF"
		case "DM", "CM", "AM":
			group = "MF"
		}
		g.player(id, group, pos)
	}
}
func (g *intake) add(id int, groups []string) {
	if g.c.Clubs[id].IsReserve {
		return
	}
	for _, group := range groups {
		list := positions[group]
		g.player(id, group, list[(g.id+1)%len(list)])
	}
}
func (g *intake) player(id int, group, pos string) {
	c, t := g.c, g.data
	club := c.Clubs[id]
	l := c.Leagues[club.League]
	level := club.YouthLevel
	if level == 0 {
		level = max(1, 4-l.Tier)
		if id == 0 {
			level = 1
		}
	}
	g.id++
	rng := rand.New(rand.NewPCG(c.Seed^uint64(c.Season)<<32, uint64(g.id)))
	pool, ok := t.Names[t.Aliases[l.Flag]]
	if !ok {
		pool = t.Names["WEST"]
	}
	name := ""
	for range 26 {
		first, last := pool.First[rng.IntN(len(pool.First))], pool.Last[rng.IntN(len(pool.Last))]
		name = first + " " + last
		switch l.Flag {
		case "KR", "CN":
			name = last + first
		case "JP":
			name = last + " " + first
		}
		if !g.used[name] {
			break
		}
	}
	g.used[name] = true
	base := 40 + 2*min(8, level) + rng.IntN(9) + int(math.Floor(float64(t.Bonus[l.Flag])/2+.5))
	age := 16 + rng.IntN(3)
	ceiling := base + 14 + rng.IntN(12) + int(math.Round(float64(max(0, level-5)*7)*math.Pow(rng.Float64(), 2)))
	if rng.Float64() < .05 {
		talent := rng.Float64()
		ceiling = max(ceiling+12+int(talent*9), 92+int(talent*16))
	}
	potential := min(110, max(56, ceiling))
	a := float64(base)
	if potential >= 80 {
		a += math.Round(float64(potential-base-8) * .7 * math.Pow(rng.Float64(), 3))
	}
	p := model.Player{ID: g.id, Club: id, Name: name, Age: age, Position: pos, Pos: group, Promised: "prospect", Fitness: 100, Morale: 85, Atk: a, Def: a, Tech: a, Pace: a + 5}
	switch group {
	case "FW":
		p.Atk += 10
	case "MF":
		p.Tech += 10
	default:
		p.Def += 10
	}
	t.detail(&p)
	rating := g.t.OVR(&p)
	p.Potential = max(rating, potential)
	p.Registration = &model.Registration{Squad: model.Youth, Owner: id, CallupWage: finance.MarketWage(rating), Ambition: 40 + p.ID%61}
	c.Players = append(c.Players, p)
}

// Mirrors detail() in 0.3.25, including the unsigned JS profile hash.
func (t *intakeTables) detail(p *model.Player) {
	key := p.Position
	switch key {
	case "LB", "RB":
		key = "FB"
	case "LW", "RW":
		key = "W"
	}
	options := t.Profiles[key]
	p.Profile = options[int((uint32(p.ID)*2654435761)>>12)%len(options)]
	bias := t.Bias["field"]
	if p.Pos == "GK" {
		bias = t.Bias["GK"]
	}
	bases := []float64{p.Atk, p.Tech, p.Tech, p.Tech, p.Tech, p.Def, p.Def, p.Def, p.Pace, (p.Pace + p.Def) / 2, (p.Atk + p.Def) / 2, p.Atk, p.Def, p.Def}
	a := map[string]float64{}
	for i, k := range t.Keys {
		a[k] = p.Profile[k] + bias[k] + float64((p.ID*7+i*11)%9-4)
	}
	for _, ks := range [][]string{{"finishing", "heading"}, {"passing", "vision", "dribbling", "crossing"}, {"acceleration", "stamina"}} {
		mean := 0.
		for _, k := range ks {
			mean += a[k]
		}
		mean /= float64(len(ks))
		for _, k := range ks {
			a[k] -= mean
		}
	}
	clamp := func(x float64) float64 { return max(1, min(110, math.Round(x))) }
	for i, k := range t.Keys {
		a[k] = clamp(bases[i] + a[k])
	}
	a["kicking"] = clamp(a["passing"]*.5 + a["finishing"]*.3 + a["vision"]*.2 + float64((p.ID*13+5)%9-4))
	p.Attributes = a
}
