package match

import (
	"testing"

	"touchline/core/internal/model"
)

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
