// Package match computes one managed fixture without changing either squad.
package match

import (
	"math"
	"math/rand/v2"
	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

func Bound(x, low, high float64) float64 { return min(high, max(low, x)) }

type Record struct{ Minutes, Starts, Goals, Assists, Shots, OnTarget int }
type Result struct {
	Home, Away, HG, AG int
	Records            map[int]*Record
	Final              [2][11]int
}
type Team struct {
	Club    *model.Club
	Plan    *model.Plan
	Squad   []*model.Player
	XI      [11]*model.Player
	Slots   [11]model.SlotPlan
	Coach   float64
	Captain int
	Roles   []string
}
type power struct{ attack, defense, control float64 }

func multiplier(on bool, yes, no float64) float64 {
	if on {
		return yes
	}
	return no
}
func strength(t Team, tab *rules.Tables, live *Live) power {
	var v power
	var styleSum float64
	captain := 1.0
	tac := t.Club.Tactics
	for i, p := range t.XI {
		slot := t.Slots[i]
		o := slot.Order
		d := p.Attributes
		fit := (.65 + max(30, p.Fitness-live.fatigue(t, i))*.0035) * (.9 + p.Morale*.0013) * rules.Suitability(p.Position, slot.Role)
		base := baseX[slot.Role]
		advance, high := 0., 0.
		if o.AttackX != nil {
			advance = (*o.AttackX - base) / 100
		}
		if o.DefendX != nil {
			high = (*o.DefendX - base) / 100
		}
		ai, di, ci := 1+advance*.28, 1-advance*.12-high*.22, 1+high*.12
		if o.Dribbling == "takeOn" {
			ai += (d["dribbling"] - 50) / 450
			ci -= .05
		} else if o.Dribbling == "safe" {
			ci += .04
		}
		if o.Marking == "cover" {
			di += .06
		} else if o.Marking == "tight" {
			di += (d["marking"] - 60) / 500
		}
		if slot.Role == "AM" {
			v.attack += (d["vision"] + d["passing"]) * .1 * fit
		}
		if slot.Role == "DM" {
			v.defense += (d["tackling"] + d["positioning"]) * .1 * fit
		}
		atk, def, ctrl := .8, .6, .65
		defSkill := d["tackling"]*.25 + d["marking"]*.2 + d["positioning"]*.15 + d["strength"]*.1
		switch slot.Broad {
		case "GK":
			atk = .1
			def = 1.8
			defSkill = d["reflexes"]*.4 + d["handling"]*.3
		case "DF":
			def = 1.3
		case "MF":
			ctrl = 1.5
		case "FW":
			atk = 1.6
		}
		if i < len(t.Roles) {
			switch t.Roles[i] {
			case "attack":
				atk *= 1.17
				def *= .85
			case "defend":
				atk *= .88
				def *= 1.15
			}
		}
		switch o.Runs {
		case "forward":
			atk *= 1.12
			def *= .9
		case "hold":
			atk *= .92
		}
		switch o.Movement {
		case "overlap":
			atk *= 1 + d["crossing"]/1200
		case "channel":
			atk *= 1 + d["positioning"]/1200
			def *= .96
		case "invert":
			def *= 1.04
			ctrl *= 1.15
		case "roam":
			def *= .96
			ctrl *= 1 + d["vision"]/1400
		}
		switch o.Passing {
		case "direct":
			atk *= 1.04
			ctrl *= .93
		case "short":
			ctrl *= 1.06
		}
		switch o.Pressing {
		case "intense":
			ctrl *= 1.06
		case "contain":
			ctrl *= .97
		}
		v.attack += ai * (p.Atk*.25 + d["finishing"]*.25 + d["dribbling"]*.15 + d["acceleration"]*.2 + d["heading"]*.15) * fit * atk
		v.defense += di * (p.Def*.3 + defSkill) * fit * def
		v.control += ci * (p.Tech*.25 + d["passing"]*.4 + d["vision"]*.35) * fit * ctrl
		if p.ID == t.Captain && t.Club.ID == 0 {
			captain = 1.015
		}
		for _, w := range tab.Styles[tac.Preset] {
			styleSum += d[w.Attribute] * w.Weight
		}
	}
	edge := Bound((styleSum/11-70)/400, -.05, .1)
	impact := styleImpact[tac.Preset]
	v.attack *= t.Coach * captain * (1 + edge*impact[0]) * (1 + float64(tac.Mentality)*.13 + float64(tac.Tempo-1)*.05 + float64(tac.Width-1)*.025 + float64(tac.Focus)*.012) / 10
	v.defense *= t.Coach * captain * (1 + edge*impact[1]) * (1 - float64(tac.Mentality)*.1 - multiplier(tac.Press == 2, .025, 0) - float64(tac.Line)*.03 - float64(tac.Width-1)*.025) / 10
	v.control *= t.Coach * (1 + edge*impact[2]) * (1 + float64(tac.Press)*.045 - float64(tac.Tempo-1)*.06 - float64(tac.Passing-1)*.055 + float64(tac.Line)*.035) / 10
	return v
}

var baseX = map[string]float64{"GK": 7, "CB": 25, "LB": 29, "RB": 29, "DM": 40, "CM": 50, "AM": 64, "LW": 70, "RW": 70, "ST": 80}
var styleImpact = map[string][3]float64{"티키타카": {.3, 0, 1}, "게겐프레싱": {.7, 0, .5}, "토탈 풋볼": {.5, .3, .6}, "포지셔널 플레이": {.3, .2, .8}, "로우 블록": {0, 1, .1}, "맨투맨 하이프레스": {.5, .5, .3}, "다이렉트 플레이": {1, 0, -.2}, "윙 플레이": {.8, 0, .2}, "수직적 점유 축구": {.7, 0, .7}, "관계주의 축구": {.4, .1, .8}, "유연한 하이브리드": {.4, .4, .4}}

func poisson(r *rand.Rand, mean float64) int {
	p := 1.
	limit := math.Exp(-mean)
	for i := 0; i < 99; i++ {
		p *= r.Float64()
		if p <= limit {
			return i
		}
	}
	return 99
}
func target(ball string, s model.SlotPlan) bool {
	x, y := s.Finish.X, math.Abs(s.Finish.Y-50)
	if y >= 25 {
		return false
	}
	switch ball {
	case "cutback":
		return x >= 67 && x < 86
	case "earlyCross":
		return x >= 78
	case "throughBall":
		return x >= 82
	case "lateRun":
		return (s.Role == "CM" || s.Role == "AM") && x >= 69
	}
	return false
}
func route(plan *model.Plan, a, b model.SlotPlan) bool {
	x, y, z, w := a.Finish.X, a.Finish.Y, b.Finish.X, b.Finish.Y
	lane := math.Abs(w - 50)
	half := lane >= 12 && lane <= 26
	switch plan.FinalBall {
	case "cutback":
		return target("cutback", b) && x >= 77 && math.Abs(y-50) > 25 && lane < 24 && z >= 62 && z-x < -2
	case "earlyCross":
		return target("earlyCross", b) && math.Abs(y-50) > 25 && x >= 45 && x < 76 && z-x > 8
	case "throughBall":
		return target("throughBall", b) && math.Abs(y-50) < 30 && z-x > 13
	case "lateRun":
		return target("lateRun", b) && x >= 60 && (x > z || math.Abs(y-w) > 18)
	}
	switch plan.AttackPattern {
	case "halfSpace":
		return z >= 64 && half && z-x > 4
	case "underlap":
		return math.Abs(y-50) > 26 && (y-50)*(w-50) > 0 && half && z >= 62 && z-x > 3
	case "switchPlay":
		return math.Abs(y-50) > 25 && lane > 26 && math.Abs(y-w) > 52
	case "cutback":
		return x >= 77 && math.Abs(y-50) > 25 && lane < 24 && z >= 62 && z-x < -2
	case "falseNine":
		return b.Link && z > x || a.Link && z-x > 10
	case "deepPivot":
		return b.Pivot && x < z || a.Pivot && z-x > 10
	}
	return false
}
func pick(r *rand.Rand, w [11]float64) int {
	total := 0.
	for _, v := range w {
		total += v
	}
	x := r.Float64() * total
	last := 0
	for i, v := range w {
		if v <= 0 {
			continue
		}
		last = i
		x -= v
		if x <= 0 {
			return i
		}
	}
	return last
}

// Both clubs use their own attacking frame, so rotate the defender by 180°.
func pressureAt(shot, defender model.XY, marking float64) float64 {
	distance := math.Hypot(shot.X-(100-defender.X), shot.Y-(100-defender.Y))
	return max(0, 1-distance/22) * marking / 100
}

func period(r *rand.Rand, tab *rules.Tables, res *Result, teams [2]Team, minutes int, neutral bool, late float64, live *Live) {
	pow := [2]power{strength(teams[0], tab, live), strength(teams[1], tab, live)}
	var xg [2]float64
	scores := [2]int{res.HG, res.AG}
	for side, t := range teams {
		opp := teams[1-side]
		a, b := pow[side], pow[1-side]
		tac := t.Club.Tactics
		e := 1.42 + (a.attack-b.defense)*.033 + Bound((a.control-b.control)*.008, -.34, .34)
		if opp.Club.Tactics.Line == 1 && tac.Passing == 2 {
			e += .12
		}
		if opp.Plan.Transition == "counterpress" {
			e += .12 * float64(tac.Passing-1)
		} else if opp.Plan.Transition == "regroup" {
			e -= .12 * float64(tac.Passing-1)
		}
		if side == 0 && !neutral {
			e += .2
		}
		e = Bound(e, .3, 3.8)
		gap := scores[1-side] - scores[side]
		if gap > 0 {
			e *= 1 + float64(min(2, gap))*.15*late
		} else if gap < 0 {
			e *= 1 - float64(min(2, -gap))*.08*late
		}
		var weights [11]float64
		kicker := -1
		volume := 0.
		n := 0
		for i, p := range t.XI {
			rec := res.Records[p.ID]
			if rec == nil {
				rec = &Record{}
				res.Records[p.ID] = rec
			}
			if live != nil && live.Minute == 0 {
				rec.Starts = 1
			}
			rec.Minutes += minutes
			if p.Pos == "GK" {
				continue
			}
			n++
			s := t.Slots[i]
			shot := s.Order.Shooting
			volume += multiplier(shot == "often", 1.25, multiplier(shot == "patient", .8, 1))
			skill := p.Attributes["finishing"]
			dest := target(t.Plan.FinalBall, s)
			if t.Plan.FinalBall == "earlyCross" && dest {
				skill = p.Attributes["heading"]
			}
			lane := math.Abs(s.Finish.Y - 50)
			weights[i] = max(.1, multiplier(p.Pos == "FW", 5, multiplier(p.Pos == "MF", 2, 1))*skill/60*(.5+s.Finish.X/100)*multiplier(tac.Focus == 1 && lane > 25 || tac.Focus == 2 && lane < 25, 1.3, 1)*multiplier(shot == "often", 1.5, multiplier(shot == "patient", .7, 1))*multiplier(dest, 1.6, 1))
			if kicker < 0 || p.Attributes["kicking"] > t.XI[kicker].Attributes["kicking"] {
				kicker = i
			}
		}
		if n == 0 {
			continue
		}
		shots := poisson(r, e/.16*float64(minutes)/90*volume/float64(n))
		for range shots {
			set := r.Float64() < .12
			i := kicker
			if !set {
				i = pick(r, weights)
			}
			p, s := t.XI[i], t.Slots[i]
			loc := s.Finish
			pressure := 0.
			for j, d := range opp.XI {
				if j > 0 {
					at := opp.Slots[j].Defend
					pressure += pressureAt(loc, at, d.Attributes["marking"])
				}
			}
			var passes [11]float64
			for j, v := range t.XI {
				if j == i || v.Pos == "GK" {
					continue
				}
				from := t.Slots[j]
				passing := v.Attributes["passing"] + v.Attributes["vision"] + multiplier(from.Order.Dribbling == "safe", 20, 0)
				passes[j] = max(.1, passing*(1-min(.6, math.Hypot(from.Finish.X-loc.X, from.Finish.Y-loc.Y)/180))*multiplier(!set && route(t.Plan, from, s), 2, 1))
			}
			j := pick(r, passes)
			from := t.Slots[j]
			header := !set && t.Plan.FinalBall == "earlyCross" && route(t.Plan, from, s)
			fin := p.Attributes["finishing"]
			if header {
				fin = p.Attributes["heading"]
			} else if set {
				fin = p.Attributes["kicking"]
			} else if loc.X < 82 {
				fin = math.Round(fin*.4 + p.Attributes["kicking"]*.6)
			}
			cross := ""
			if header {
				cross = "high"
			} else if math.Abs(from.Finish.Y-50) > 22 {
				cross = from.Order.Crossing
			}
			gk := opp.XI[0].Attributes
			chance := .19 + Bound((.6-pressure)*.035, -.04, .03) + (fin-70)/600 + (loc.X-75)*.0012 - math.Abs(loc.Y-50)*.0004 + (70-(gk["reflexes"]+gk["handling"])/2)/800
			switch s.Order.Shooting {
			case "patient":
				chance += .035
			case "often":
				chance -= .03
			}
			if cross == "high" {
				chance += (p.Attributes["heading"] - 65) / 800
			} else if cross == "low" {
				chance += (fin - 65) / 900
			}
			rec := res.Records[p.ID]
			rec.Shots++
			on := .38 + (fin-65)/400
			chance = Bound(chance, .05, .38)
			hit := r.Float64() < on
			goal := hit && r.Float64() < chance/on
			if live != nil {
				r.Float64() // JS draws the shot minute even for a one-minute period.
				xg[side] += chance
				live.LastAction = Action{Club: t.Club.ID, Player: p.ID, Type: "shot"}
			}
			if hit {
				rec.OnTarget++
			}
			if goal {
				rec.Goals++
				if side == 0 {
					res.HG++
				} else {
					res.AG++
				}
				var assist *int
				if !set && r.Float64() < .78 {
					res.Records[t.XI[j].ID].Assists++
					id := t.XI[j].ID
					assist = &id
				}
				if live != nil {
					live.LastAction.Type = "goal"
					live.Goals = append(live.Goals, Goal{live.Minute + 1, t.Club.ID, p.ID, assist})
				}
			}
		}
	}
	if live != nil {
		live.finishMinute(r, teams, pow, xg)
	}
}
func subs(t *Team, tab *rules.Tables, lead, minute, limit int, live *Live, side int) {
	fi, ok := tab.Formation(t.Club.Tactics.Formation)
	if !ok {
		// Never replace a player based on another formation's slots.
		return
	}
	slots := tab.Formations[fi].Slots
	used := map[int]bool{}
	for _, p := range t.XI {
		used[p.ID] = true
	}
	scores := map[int][rules.PositionCount]float64{}
	for _, p := range t.Squad {
		scores[p.ID] = tab.Scores(p, nil)
	}
	var replaced [11]bool
	if live != nil {
		for _, id := range live.Removed[side] {
			used[id] = true
		}
		limit -= len(live.Removed[side])
	}
	for range limit {
		best := 1.
		slot := -1
		var sub *model.Player
		for i, out := range t.XI {
			if i == 0 || replaced[i] || live != nil && live.Entered[out.ID] > 0 {
				continue
			}
			name := t.Slots[i].Role
			pos := slots[i]
			tired := out.Fitness - float64(minute)*float64(t.Club.Tactics.Press+1)*.055*(1.5-out.Attributes["stamina"]/100)
			for _, in := range t.Squad {
				if used[in.ID] || in.Injury != 0 || in.Banned != 0 || rules.Suitability(in.Position, name) < .85 {
					continue
				}
				gain := scores[in.ID][pos] - scores[out.ID][pos] + max(0, 80-tired)*.3
				if lead < 0 && (name == "ST" || name == "LW" || name == "RW" || name == "AM" || name == "CM") {
					gain += (in.Atk-out.Atk)*.25 + 1.5
				} else if lead > 0 && (name == "CB" || name == "LB" || name == "RB" || name == "DM" || name == "CM") {
					gain += (in.Def-out.Def)*.25 + 1
				}
				if gain > best {
					slot, sub, best = i, in, gain
				}
			}
		}
		if slot < 0 {
			break
		}
		used[sub.ID] = true
		replaced[slot] = true
		if live != nil {
			live.change(side, slot, sub.ID)
		}
		t.XI[slot] = sub
	}
}
func Play(r *rand.Rand, tab *rules.Tables, home, away Team, neutral bool) Result {
	teams := [2]Team{home, away}
	res := Result{Home: home.Club.ID, Away: away.Club.ID, Records: map[int]*Record{}}
	for _, t := range teams {
		for _, p := range t.XI {
			res.Records[p.ID] = &Record{Starts: 1}
		}
	}
	period(r, tab, &res, teams, 60, neutral, 0, nil)
	subs(&teams[0], tab, res.HG-res.AG, 60, 3, nil, 0)
	subs(&teams[1], tab, res.AG-res.HG, 60, 3, nil, 1)
	// The midpoint of the last 30 minutes is minute 75.
	period(r, tab, &res, teams, 30, neutral, (75.0-55)/35, nil)
	for side, t := range teams {
		for i, p := range t.XI {
			res.Final[side][i] = p.ID
		}
	}
	return res
}
func Extra(r *rand.Rand, tab *rules.Tables, home, away Team) Result {
	res := Result{Home: home.Club.ID, Away: away.Club.ID, Records: map[int]*Record{}}
	period(r, tab, &res, [2]Team{home, away}, 30, false, 0, nil)
	return res
}
