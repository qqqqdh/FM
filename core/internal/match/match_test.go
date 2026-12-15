package match

import (
	"testing"

	"touchline/core/internal/model"
	"touchline/core/internal/rules"
)

func TestUnknownFormationSkipsSubstitutions(t *testing.T) {
	tab, err := rules.Load()
	if err != nil {
		t.Fatal(err)
	}
	team := Team{Club: &model.Club{Tactics: model.Tactics{Formation: "missing"}}}
	for i := range team.XI {
		team.XI[i] = &model.Player{ID: i, Position: "CM"}
		team.Slots[i].Role = "CM"
	}
	team.Squad = []*model.Player{{ID: 22, Position: "CM", Fitness: 100}}
	before := team.XI
	subs(&team, tab, 0, 60, 3, nil, 0)
	if before != team.XI {
		t.Fatal("made a substitution using the wrong formation")
	}
}

func TestPressureRotatesBothAxes(t *testing.T) {
	shot := model.XY{X: 82, Y: 15}
	for _, tc := range []struct{ x, y, want float64 }{
		{18, 85, .8}, {18, 15, 0}, {18, 74, .4}, {82, 85, 0},
	} {
		got := pressureAt(shot, model.XY{X: tc.x, Y: tc.y}, 80)
		if got != tc.want {
			t.Errorf("defender at (%v,%v): got %v, want %v", tc.x, tc.y, got, tc.want)
		}
	}
}
