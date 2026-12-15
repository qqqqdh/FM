package match

import "touchline/core/internal/model"

// Rebuild from role anchors on every edit. Scaling already clamped coordinates
// would make repeated width and line changes irreversible.
func positions(slots [11]model.SlotPlan, t model.Tactics, p *model.Plan) [11]model.SlotPlan {
	count, seen := map[string]int{}, map[string]int{}
	for _, s := range slots {
		count[s.Role]++
	}
	for i, s := range slots {
		role, o := s.Role, s.Order
		n := seen[role]
		seen[role]++
		wing := role == "LW" || role == "RW"
		back := role == "LB" || role == "RB"
		mid := role == "CM" || role == "AM"
		left := role == "LW" || role == "LB" || role == "CM" && n == 0
		wide := wing || count["LW"] == 0 && back
		inner := count["LW"] > 0 && back || count["LW"] == 0 && mid
		outer := multiplier(left, 10, 90)
		x := baseX[role]
		y := 50 + float64(2*n-count[role]+1)*10
		if wing || back {
			y = multiplier(left, 15, 85)
		}
		point := func(x, y float64, tx, ty *float64) model.XY {
			x += float64(3 * t.Line)
			y = 50 + (y-50)*(1+float64(t.Width-1)*.2)
			if tx != nil {
				x = *tx
			}
			if ty != nil {
				y = *ty
			}
			return model.XY{X: Bound(x, 5, 95), Y: Bound(y, 5, 95)}
		}
		dx, dy := x, y
		if role != "GK" {
			dx -= 10
			switch p.Transition {
			case "counterpress":
				dx += 5
			case "regroup":
				dx -= 5
				dy = 50 + (dy-50)*.9
			}
		}
		if o.Marking == "cover" {
			dx -= 6
		}
		slots[i].Defend = point(dx, dy, o.DefendX, o.DefendY)
		switch o.Movement {
		case "invert":
			x += 9
			y = 50 + (y-50)*.3
		case "overlap":
			x += 12
			y = multiplier(y < 50, 7, 93)
		case "channel":
			x += 10
			y = multiplier(y < 50, 32, 68)
		}
		switch o.Runs {
		case "forward":
			x += 12
		case "hold":
			x -= 6
		}
		anchor := func(a, b float64) { x += (a - x) * .85; y += (b - y) * .85 }
		inside := multiplier(left, 30, 70)
		switch p.AttackPattern {
		case "halfSpace":
			if wing || count["LW"] == 0 && inner {
				anchor(77, inside)
			}
		case "underlap":
			if wide {
				anchor(62, outer)
			} else if inner {
				anchor(77, inside)
			}
		case "switchPlay":
			if wide {
				anchor(multiplier(wing, 70, 59), outer)
			}
		case "cutback":
			if wide {
				anchor(92, outer)
			} else if mid {
				anchor(70, multiplier(left, 41, 59))
			}
		case "falseNine":
			if s.Link {
				anchor(59, 50)
			} else if wing || role == "ST" {
				anchor(88, multiplier(role == "ST", 54, inside))
			}
		case "deepPivot":
			if s.Pivot {
				anchor(34, 50)
			} else if role == "CB" && (n == 0 || n == count[role]-1) {
				anchor(23, multiplier(n == 0, 28, 72))
			}
		}
		slots[i].Attack = point(x, y, o.AttackX, o.AttackY)
		finish := func(a, b float64) { x += (a - x) * .9; y += (b - y) * .9 }
		runner := role == "ST"
		if p.AttackPattern == "falseNine" {
			runner = wing || runner && !s.Link
		}
		lane := 50.
		if wing {
			lane = multiplier(left, 36, 64)
		} else if count["ST"] > 1 {
			lane = multiplier(s.Link, 41, 59)
		}
		switch p.FinalBall {
		case "cutback":
			useBack := p.AttackPattern == "halfSpace" || count["LW"] == 0
			if useBack && back || !useBack && wing {
				finish(93, outer)
			} else if mid {
				finish(72, multiplier(left, 42, 58))
			}
		case "earlyCross":
			if back {
				finish(62, outer)
			} else if runner {
				finish(86, lane)
			}
		case "throughBall":
			if runner {
				finish(90, lane)
			}
		case "lateRun":
			if mid && !(p.AttackPattern == "deepPivot" && s.Pivot && count["AM"] > 0) {
				finish(80, multiplier(left, 40, 60))
			}
		}
		slots[i].Finish = point(x, y, o.AttackX, o.AttackY)
	}
	return slots
}
