package rules

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"math"
	"touchline/core/internal/model"
)

//go:embed lineup-0.3.25.json
var definitions []byte

const PositionCount = 10
const Slots = 11

type Term struct {
	Attribute string
	Weight    float64
}
type Position struct {
	Name    string
	Scale   [2]float64
	Weights []Term
}
type Formation struct {
	Name  string
	Slots [Slots]int
}
type Tables struct {
	Positions      []Position
	Styles         map[string][]Term
	Preferred      map[string]string
	Formations     []Formation
	positionIndex  map[string]int
	formationIndex map[string]int
}

func Load() (*Tables, error) {
	t, err := parseTables(definitions)
	if err != nil {
		return nil, fmt.Errorf("lineup-0.3.25.json: %w", err)
	}
	return t, nil
}

func parseTables(raw []byte) (*Tables, error) {
	var data struct {
		Positions  []Position
		Styles     map[string][]Term
		Preferred  map[string]string
		Formations []struct {
			Name  string
			Slots []string
		}
	}
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, err
	}
	t := &Tables{Positions: data.Positions, Styles: data.Styles, Preferred: data.Preferred, positionIndex: map[string]int{}, formationIndex: map[string]int{}}
	if len(t.Positions) != PositionCount {
		return nil, fmt.Errorf("expected %d positions, got %d", PositionCount, len(t.Positions))
	}
	for i, p := range t.Positions {
		if p.Name == "" || t.HasPosition(p.Name) {
			return nil, fmt.Errorf("empty or duplicate position %q", p.Name)
		}
		t.positionIndex[p.Name] = i
	}
	if len(data.Formations) == 0 {
		return nil, fmt.Errorf("no formations")
	}
	for i, formation := range data.Formations {
		f := Formation{Name: formation.Name}
		if _, exists := t.Formation(f.Name); exists || f.Name == "" || len(formation.Slots) != Slots {
			return nil, fmt.Errorf("invalid or duplicate formation %q", f.Name)
		}
		for j, slot := range formation.Slots {
			pos, ok := t.positionIndex[slot]
			if !ok {
				return nil, fmt.Errorf("unknown slot %q in formation %q", slot, f.Name)
			}
			f.Slots[j] = pos
		}
		t.Formations = append(t.Formations, f)
		t.formationIndex[f.Name] = i
	}
	return t, nil
}

func (t *Tables) Formation(name string) (int, bool) { i, ok := t.formationIndex[name]; return i, ok }
func (t *Tables) HasPosition(name string) bool      { _, ok := t.positionIndex[name]; return ok }

// Preserve JS multiplication and accumulation order around OVR rounding and
// exact lineup ties. The explicit conversions prevent fused multiply-add.
func weighted(attributes map[string]float64, terms []Term) float64 {
	sum := 0.0
	for _, term := range terms {
		sum += float64(attributes[term.Attribute] * term.Weight)
	}
	return sum
}

func (t *Tables) OVR(p *model.Player) int {
	position := t.Positions[t.positionIndex[p.Position]]
	linear := float64(weighted(p.Attributes, position.Weights)*position.Scale[0]) + position.Scale[1]
	return max(1, min(110, int(math.Round(linear-float64(math.Max(0, linear-86)*.1)))))
}

func group(position string) int {
	switch position {
	case "CB", "LB", "RB":
		return 1
	case "DM", "CM", "AM":
		return 2
	default:
		return 3
	}
}

func Suitability(position, slot string) float64 {
	switch {
	case position == slot:
		return 1
	case position == "GK" || slot == "GK":
		return .3
	case group(position) == group(slot):
		return .88
	default:
		return .68
	}
}

func (t *Tables) Scores(p *model.Player, tactics *model.Tactics) [PositionCount]float64 {
	a := p.Attributes
	rating := float64(t.OVR(p))
	bonus, deep, style := 0.0, 0.0, 0.0
	if tactics != nil {
		switch tactics.Passing {
		case 0:
			bonus = ((a["passing"]+a["vision"])/2 - 70) * .45
		case 2:
			bonus = ((a["acceleration"]+a["strength"])/2 - 70) * .35
		}
		if tactics.Press == 2 {
			bonus += float64(((a["stamina"]+a["acceleration"])/2 - 70) * .35)
		}
		if tactics.Line == -1 {
			deep = ((a["marking"]+a["positioning"])/2 - 70) * .3
		}
		if weights := t.Styles[tactics.Preset]; len(weights) > 0 {
			style = (weighted(a, weights) - 70) * .4
		}
	}
	fitness := .35 + float64(p.Fitness/100*.65)
	stamina := a["stamina"] * .06
	var scores [PositionCount]float64
	for i, pos := range t.Positions {
		b := bonus
		switch pos.Name {
		case "CB", "LB", "RB", "DM":
			b += deep
		}
		value := rating + (b + style)
		scores[i] = float64(float64(value*fitness)*Suitability(p.Position, pos.Name)) + stamina
	}
	return scores
}
