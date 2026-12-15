package season

import (
	"crypto/sha256"
	"encoding/json"
	"reflect"
	"testing"
	"touchline/core/internal/competition"
	"touchline/core/internal/model"
)

func TestLiveWeekResume(t *testing.T) {
	e := marketWorld(t, 4)
	// Two user games in one week exercise the slot cursor and once-only payroll.
	e.active = &calendarYear{cal: competition.Calendar{{{0, 1}, {2, 3}, {2, 0}}}}
	e.outcomes = sha256.New()
	if e.AdvanceMinute() == nil {
		t.Fatal("minute outside match")
	}
	first, err := e.LiveWeek()
	if err != nil || first == nil {
		t.Fatal(err)
	}
	if first.SetTactic("formation", 1) == nil || first.SetTactic("press", 3) == nil {
		t.Fatal("invalid edit")
	}
	if first.SetTactic("press", 2) != nil || first.SetPhase("transition", "regroup") != nil {
		t.Fatal("valid edit")
	}
	if e.AdvanceWeek() == nil || e.Commit(model.Deal{}) == nil {
		t.Fatal("advanced before full time")
	}
	first.Auto = true
	for range 62 {
		if err = e.AdvanceMinute(); err != nil {
			t.Fatal(err)
		}
	}
	cp, err := e.Pause()
	if err != nil {
		t.Fatal(err)
	}
	for range 28 {
		if err = e.AdvanceMinute(); err != nil {
			t.Fatal(err)
		}
	}
	want, _ := json.Marshal(first)
	if err = e.Resume(cp); err != nil {
		t.Fatal(err)
	}
	resumed, err := e.LiveWeek()
	if err != nil || resumed.Minute != 62 {
		t.Fatal("resume")
	}
	for range 28 {
		if err = e.AdvanceMinute(); err != nil {
			t.Fatal(err)
		}
	}
	got, _ := json.Marshal(resumed)
	if !reflect.DeepEqual(want, got) || e.AdvanceMinute() == nil {
		t.Fatal("replay mismatch")
	}
	second, err := e.LiveWeek()
	if err != nil || second == nil || second.Away != 0 || e.Resume(cp) == nil {
		t.Fatal("round transition", err)
	}
	if second.Tactics.Press != 2 || second.Transition != "regroup" || e.s.Clubs[1].Tactics.Press == 2 || e.s.Plans[0].Transition == "regroup" {
		t.Fatal("tactics leaked or reset")
	}
	for range 90 {
		if err = e.AdvanceMinute(); err != nil {
			t.Fatal(err)
		}
	}
	if m, err := e.LiveWeek(); err != nil || m != nil {
		t.Fatal(err)
	}
	if e.active.row.Games != 3 || e.active.row.Minutes != 5940 || e.s.Books.Checks != 1 || e.active.week != 1 || e.s.Clubs[0].Played != 2 {
		t.Fatal("double or missing settlement", e.active.row)
	}
}
func TestManualChanges(t *testing.T) {
	e := marketWorld(t, 1)
	e.active = &calendarYear{cal: competition.Calendar{{{1, 0}}}}
	m, err := e.LiveWeek()
	if err != nil {
		t.Fatal(err)
	}
	xi := m.Final[1]
	bench := []int{}
	for _, p := range e.squads[0] {
		playing := false
		for _, id := range xi {
			if p.ID == id {
				playing = true
			}
		}
		if !playing {
			bench = append(bench, p.ID)
		}
	}
	e.players[bench[0]].Injury = 1
	if m.Substitute(xi[1], bench[0]) == nil || m.Substitute(xi[1], xi[2]) == nil || m.Substitute(xi[1], 120) == nil {
		t.Fatal("invalid substitute")
	}
	for i := 1; i <= 5; i++ {
		if i == 2 && m.Substitute(xi[2], xi[1]) == nil {
			t.Fatal("re-entry")
		}
		if err = m.Substitute(xi[i], bench[i]); err != nil {
			t.Fatal(err)
		}
	}
	if m.Substitute(xi[6], bench[6]) == nil || m.Substitute(xi[6], xi[1]) == nil {
		t.Fatal("sixth change")
	}
	m.Auto = true
	for range 90 {
		if err = e.AdvanceMinute(); err != nil {
			t.Fatal(err)
		}
	}
	if len(m.Removed[1]) != 5 || m.Records[bench[1]].Starts != 1 || m.Records[xi[1]] != nil {
		t.Fatal("incorrect starters")
	}
}
