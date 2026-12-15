package rules

import (
	"encoding/json"
	"testing"
)

func TestInvalidLineupData(t *testing.T) {
	var data struct {
		Positions  []Position
		Formations []struct {
			Name  string
			Slots []string
		}
	}
	if err := json.Unmarshal(definitions, &data); err != nil {
		t.Fatal(err)
	}
	reject := func(raw []byte) {
		t.Helper()
		if tab, err := parseTables(raw); err == nil || tab != nil {
			t.Fatal("invalid lineup data accepted")
		}
	}
	check := func() {
		t.Helper()
		raw, err := json.Marshal(data)
		if err != nil {
			t.Fatal(err)
		}
		reject(raw)
	}
	reject([]byte("{"))
	reject([]byte("{}"))
	data.Formations[0].Slots[0] = "unknown"
	check()
	data.Formations = nil
	check()
}
