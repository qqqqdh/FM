package model

// CupDraw stores the draw already announced in an opening save. Later draws
// are generated from sporting qualification in the Go simulation.
type CupDraw struct {
	Round, Games  int
	Winner        *int
	Table         map[int]Table
	ID, Kind      string
	Weeks, Places []int
	Groups        [][]int
	Next          [][2]int
}

type Table struct{ Played, Wins, Draws, Losses, GF, GA, Pts int }

func (t *Table) Add(gf, ga int) {
	t.Played++
	t.GF += gf
	t.GA += ga
	switch {
	case gf > ga:
		t.Wins++
		t.Pts += 3
	case gf == ga:
		t.Draws++
		t.Pts++
	default:
		t.Losses++
	}
}

type League struct {
	Country, Flag, Name                 string
	Tier, Rounds, CalendarSpan, Pyramid int
	CalendarStart                       *int
	GroupSizes                          []int
	European, Asian                     bool
	Rule                                PromotionRule
}
type PromotionRule struct {
	Direct, Relegate, ChampionPlayoff int
	SpanishFourth, NoReserves         bool
	Playoff                           *struct {
		From, To, Winners, Extra int
		PerGroup                 bool
	}
}
type XY struct{ X, Y float64 }
type Order struct {
	AttackY, DefendY                                                          *float64 `json:",omitempty"`
	Movement, Runs, Passing, Pressing, Dribbling, Shooting, Crossing, Marking string
	AttackX, DefendX                                                          *float64
}
type SlotPlan struct {
	Role, Broad            string
	Attack, Finish, Defend XY
	Order                  Order
	Link, Pivot            bool
}
type Plan struct {
	Transition, AttackPattern, FinalBall string
	Formations                           map[string][11]SlotPlan
}
