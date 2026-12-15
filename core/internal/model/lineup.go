// Package model contains the sporting state shared by lineup and season rules.
package model

type Player struct {
	Name                         string        `json:",omitempty"`
	Registration                 *Registration `json:",omitempty"`
	Pos, Promised                string
	Age, Potential, Yellows      int
	Atk, Def, Tech, Pace, Morale float64
	Profile                      map[string]float64
	ID, Club, Injury, Banned     int
	Position                     string
	Fitness                      float64
	Attributes                   map[string]float64
	Loan                         *Loan
	LeagueStats                  PlayerStats
	CupMinutes, CupGoals         int
}

type PlayerStats struct{ Matches, Minutes, Starts, Goals, Assists, Shots, OnTarget, CleanSheets int }

type Loan struct {
	Terms                        *LoanTerms `json:",omitempty"`
	StartSeason, ContractSeason  *int
	Until, StartMinutes, Minutes int
}

// A summer loan can start after the last league match. Older saves can omit
// startSeason, and accumulated minutes may belong to the previous club.
func (p *Player) OwedMinutes(season int) bool {
	l := p.Loan
	if l == nil || l.Minutes <= 0 {
		return false
	}
	if l.StartSeason == nil && l.Until > season+1 {
		return true
	}
	base := l.StartMinutes
	if l.StartSeason != nil {
		start := *l.StartSeason
		if start > season {
			return true
		}
		if start < season || (l.ContractSeason != nil && *l.ContractSeason < start) {
			base = 0
		}
	}
	return max(0, p.LeagueStats.Minutes-base) < l.Minutes
}

type Tactics struct {
	Tempo, Width, Focus, Mentality int
	Formation, Preset              string
	Passing, Press, Line           int
}

type Club struct {
	YouthLevel                                                        int `json:",omitempty"`
	Name                                                              string
	League, MinTier, Parent, PlanID, Coach, Medic, Training, Recovery int
	IsReserve                                                         bool
	Table
	ID                int
	Style, CoachStyle string
	Tactics           Tactics
	Lineup            []int
}

type Career struct {
	IntakeSeason int    `json:",omitempty"`
	Books        *Books `json:",omitempty"`
	OpeningCups  []CupDraw
	UserCup      struct {
		Rotation bool
		Tactics  Tactics
		PlanID   int
	}
	EngineHash, SaveSHA256        string
	Seed                          uint64
	Leagues                       []League
	Plans                         []Plan
	Academy                       []Player
	Captain, UserCoach, Intensity int
	TrainingFocus                 string
	Roles                         []string
	Season                        int
	Clubs                         []Club
	Players                       []Player
}
