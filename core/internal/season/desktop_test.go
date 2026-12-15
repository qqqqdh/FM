package season

import (
	"errors"
	"hash"
	"reflect"
	"testing"

	"touchline/core/internal/model"
)

type brokenHash struct {
	hash.Hash
	err error
}

func (h brokenHash) MarshalBinary() ([]byte, error) { return nil, h.err }

func TestSnapshotRejectsBrokenHash(t *testing.T) {
	e := &Engine{active: &calendarYear{}, market: &market{}}
	failure := errors.New("cannot marshal hash")
	e.outcomes = brokenHash{err: failure}
	if _, err := e.Snapshot(); !errors.Is(err, failure) {
		t.Fatalf("lost snapshot error: %v", err)
	}
	e.outcomes = brokenHash{}
	if _, err := e.Snapshot(); err == nil {
		t.Fatal("empty hash would be treated as a legacy save")
	}
}

func TestInvalidPlanLeavesClubUnchanged(t *testing.T) {
	e := marketWorld(t, 1)
	c := &e.s.Clubs[0]
	before := *c
	plan := e.s.Plans[c.PlanID]
	tactics := c.Tactics
	tactics.Formation = "missing"
	if err := e.ReplacePlan(tactics, plan); err == nil {
		t.Fatal("unknown formation accepted")
	}
	if err := e.ReplacePlan(c.Tactics, model.Plan{}); err == nil {
		t.Fatal("empty plan accepted")
	}
	if !reflect.DeepEqual(*c, before) || !reflect.DeepEqual(e.s.Plans[c.PlanID], plan) {
		t.Fatal("rejected plan changed the club")
	}
}
