package squad

import (
	"math"
	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

func clamp(x, lo, hi float64) float64 { return max(lo, min(hi, x)) }
func Wear(p *model.Player) int        { return max(0, min(4, int(math.Floor(float64(p.Age-30)/3))+1)) }
func Recover(p *model.Player, weeks int) {
	for range weeks {
		injured := p.Injury > 0
		p.Injury = max(0, p.Injury-1)
		gain, cap := 15-2*Wear(p), 100
		if injured {
			gain = max(1, 4-Wear(p))
			cap = 75
			if p.Injury > 0 {
				cap = 65
			}
		}
		p.Fitness = clamp(p.Fitness+float64(gain), 35, float64(cap))
	}
}

var detailGroups = [][]string{{"finishing", "heading"}, {"tackling", "marking", "positioning", "reflexes", "handling"}, {"passing", "vision", "dribbling", "crossing", "kicking"}, {"acceleration", "stamina", "strength"}}

func Develop(t *rules.Tables, p *model.Player, stat, amount int) {
	base := []*float64{&p.Atk, &p.Def, &p.Tech, &p.Pace}[stat]
	next := clamp(*base+float64(amount), 40, 110)
	gain := next - *base
	if gain == 0 {
		return
	}
	keys := detailGroups[stat]
	var before [5]float64
	mean := 0.
	for i, k := range keys {
		before[i] = p.Attributes[k]
		mean += before[i]
	}
	mean /= float64(len(keys))
	hi, lo := -1, -1
	highest, lowest := math.Inf(-1), math.Inf(1)
	if gain > 0 {
		for i, k := range keys {
			score := p.Profile[k] - (before[i]-mean)*.5
			if before[i]-mean < 18 && before[i]+gain < 110 && score > highest {
				hi, highest = i, score
			}
		}
		for i := len(keys) - 1; i >= 0; i-- {
			k := keys[i]
			score := p.Profile[k] - (before[i]-mean)*.5
			if i != hi && before[i]-mean > -18 && before[i]+gain > 1 && score < lowest {
				lo, lowest = i, score
			}
		}
	}
	for i, k := range keys {
		x := gain
		if hi >= 0 && lo >= 0 {
			if i == hi {
				x++
			}
			if i == lo {
				x--
			}
		}
		p.Attributes[k] = clamp(before[i]+x, 1, 110)
	}
	if amount > 0 && t.OVR(p) > p.Potential {
		for i, k := range keys {
			p.Attributes[k] = before[i]
		}
		return
	}
	*base = next
}
func MinutesGrowth(t *rules.Tables, p *model.Player, before int) {
	if p.Age > 23 || p.LeagueStats.Minutes/360 <= before/360 || t.OVR(p) >= p.Potential {
		return
	}
	stat := 0
	switch p.Pos {
	case "GK", "DF":
		stat = 1
	case "MF":
		stat = 2
	}
	Develop(t, p, stat, 1)
}
func gain(t *rules.Tables, p *model.Player) int {
	room := p.Potential - t.OVR(p)
	switch {
	case p.Age <= 21 && room >= 18:
		return 3
	case p.Age <= 23 && room >= 10:
		return 2
	case room >= 3:
		return 1
	default:
		return 0
	}
}
func Birthday(t *rules.Tables, p *model.Player, academy bool) {
	p.Age++
	g := gain(t, p)
	if academy {
		for i := range detailGroups {
			if t.OVR(p) < p.Potential {
				Develop(t, p, i, max(1, g))
			}
		}
		return
	}
	if p.Age > 24 {
		g = 0
	}
	age := p.Age
	if p.Pos == "GK" {
		age--
	}
	ability, tech, phys := 0, 0, 0
	switch {
	case age >= 38:
		ability, tech, phys = 6, 4, 8
	case age >= 35:
		ability, tech, phys = 4, 2, 6
	case age >= 32:
		ability, tech, phys = 1, 0, 3
	case age >= 30:
		phys = 1
	}
	keys := [4]string{"acceleration", "stamina", "strength", "reflexes"}
	var prior [4]float64
	for i, k := range keys {
		prior[i] = p.Attributes[k]
	}
	for i, loss := range []int{ability, ability, tech, phys} {
		Develop(t, p, i, g-loss)
	}
	if phys > 0 {
		for i, k := range keys {
			p.Attributes[k] = clamp(prior[i]-float64(phys), 1, 110)
		}
	}
}

type Random interface {
	Float64() float64
	IntN(int) int
}

type Training struct {
	Fitness, Morale float64
	Injury, Stat    int
}

// TrainingPlan evaluates a player on the same snapshot as the rest of the squad.
// Attribute maps remain read-only until the season owner applies the plan.
func TrainingPlan(r Random, t *rules.Tables, s *model.Career, p *model.Player) Training {
	d := Training{Fitness: p.Fitness, Morale: p.Morale, Injury: p.Injury, Stat: -1}
	if p.Injury > 0 || p.Club < 0 {
		return d
	}
	c := &s.Clubs[p.Club]
	level := c.Training
	coach := clamp(math.Round(float64(c.Coach-50)/6), 1, 5)
	intensity := 1
	d.Fitness = clamp(p.Fitness+float64(c.Recovery), 35, 100)
	fitnessBonus := 0
	if c.ID == 0 {
		intensity = s.Intensity
		coach = float64(s.UserCoach)
		if s.TrainingFocus == "rest" {
			d.Fitness = clamp(d.Fitness+10-float64(Wear(p)), 0, 100)
			d.Morale = clamp(p.Morale+2, 0, 100)
			return d
		}
		if s.TrainingFocus == "fitness" {
			fitnessBonus = 4
		}
	}
	d.Fitness = clamp(d.Fitness+float64(fitnessBonus-2*intensity), 35, 100)
	ovr := t.OVR(p)
	if ovr < p.Potential {
		age, elite := 0., 1.
		switch {
		case p.Age <= 21:
			age = 1.25
		case p.Age <= 23:
			age = 1
		case p.Age <= 29:
			age = .7
		case p.Age <= 31:
			age = .2
		case p.Age <= 34:
			age = .08
		}
		switch {
		case ovr >= 90:
			elite = .15
		case ovr >= 85:
			elite = .3
		case ovr >= 80:
			elite = .6
		}
		if p.Age <= 23 {
			elite = (1 + elite) / 2
		}
		chance := (.04 + coach*.012 + float64(level)*.015 + float64(intensity)*.025) * age * elite * min(1, float64(p.Potential-ovr)/8)
		if r.Float64() < chance {
			stat := r.IntN(4)
			if c.ID == 0 {
				switch s.TrainingFocus {
				case "attacking":
					stat = 0
				case "defending":
					stat = 1
				case "technique":
					stat = 2
				case "fitness":
					stat = 3
				}
			}
			d.Stat = stat
		}
	}
	if c.ID == 0 && intensity == 2 && r.Float64() < .012*(1-float64(c.Recovery)*.1)*(1+float64(Wear(p))*.35) {
		d.Injury = max(1, int(math.Ceil(2*(1+float64(Wear(p))*.35)))-c.Medic)
		d.Fitness = min(65, d.Fitness)
	}
	return d
}
func (d Training) Apply(t *rules.Tables, p *model.Player) {
	p.Fitness, p.Morale, p.Injury = d.Fitness, d.Morale, d.Injury
	if d.Stat >= 0 {
		Develop(t, p, d.Stat, 1)
	}
}
