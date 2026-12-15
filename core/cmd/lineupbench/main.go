// lineupbench keeps a single lineup snapshot resident for paired benchmarks.
// Each line of stdin is a worker count; stdout carries results and compute time.
package main

import (
	"bufio"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"strconv"
	"time"

	"touchline/core/internal/model"
	"touchline/core/internal/rules"
	"touchline/core/internal/squad"
)

// Hash the bit patterns in saved player order, before any timer starts.
// This catches rating errors that happen not to change a starting eleven.
func scoreHash(t *rules.Tables, s *model.Career) string {
	hash := sha256.New()
	var row [1 + 8*rules.PositionCount]byte
	for i := range s.Players {
		p := &s.Players[i]
		if p.Club < 0 {
			continue
		}
		var tactics *model.Tactics
		if p.Club != 0 {
			tactics = &s.Clubs[p.Club].Tactics
		}
		row[0] = byte(t.OVR(p))
		for pos, score := range t.Scores(p, tactics) {
			binary.LittleEndian.PutUint64(row[1+8*pos:], math.Float64bits(score))
		}
		hash.Write(row[:])
	}
	return fmt.Sprintf("%x", hash.Sum(nil))
}

func run() error {
	if len(os.Args) != 2 {
		return fmt.Errorf("usage: lineupbench lineup-snapshot.json")
	}
	file, err := os.Open(os.Args[1])
	if err != nil {
		return err
	}
	defer file.Close()
	var career model.Career
	if err = json.NewDecoder(file).Decode(&career); err != nil {
		return err
	}
	tables, err := rules.Load()
	if err != nil {
		return err
	}
	if err = squad.Validate(tables, &career); err != nil {
		return err
	}
	fmt.Printf(`{"ready":true,"scoreSHA256":"%s"}`+"\n", scoreHash(tables, &career))
	requests := bufio.NewScanner(os.Stdin)
	encoder := json.NewEncoder(os.Stdout)
	for requests.Scan() {
		workers, err := strconv.Atoi(requests.Text())
		if err != nil || workers < 1 {
			return fmt.Errorf("invalid worker count %q", requests.Text())
		}
		start := time.Now()
		teams := squad.SelectAll(tables, &career, workers)
		ms := float64(time.Since(start).Nanoseconds()) / 1e6
		if err = encoder.Encode(struct {
			MS    float64           `json:"ms"`
			Teams []squad.Selection `json:"teams"`
		}{ms, teams}); err != nil {
			return err
		}
	}
	return requests.Err()
}
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
