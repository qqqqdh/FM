// Command seasonbench runs the Go sports core on a normalized opening save.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"time"
	"touchline/core/internal/model"
	"touchline/core/internal/season"
)

func run() error {
	input := flag.String("input", "", "opening sports projection")
	out := flag.String("out", "", "write completed seasons as JSON")
	workers := flag.Int("workers", 4, "parallel fixture workers")
	years := flag.Int("seasons", 10, "number of complete seasons")
	weeks := flag.Int("time-weeks", 0, "time the first N sporting weeks and print milliseconds")
	market := flag.Bool("market", false, "enable weekly negotiations")
	seed := flag.Uint64("seed", 0, "override simulation seed")
	flag.Parse()
	if *input == "" || (*out == "" && *weeks == 0) || *years < 1 || *workers < 1 || *weeks < 0 || *weeks > 40 {
		return fmt.Errorf("specify input, out, positive seasons and workers")
	}
	f, err := os.Open(*input)
	if err != nil {
		return err
	}
	var s model.Career
	err = json.NewDecoder(f).Decode(&s)
	f.Close()
	if err != nil {
		return err
	}
	if *seed != 0 {
		s.Seed = *seed
	}
	e, err := season.New(&s, *workers)
	if err != nil {
		return err
	}
	if *market {
		if err = e.EnableMarket(); err != nil {
			return err
		}
	}
	if *weeks > 0 {
		if err = e.Start(); err != nil {
			return err
		}
		var ms []float64
		for range *weeks {
			start := time.Now()
			if err = e.AdvanceWeek(); err != nil {
				return err
			}
			ms = append(ms, float64(time.Since(start))/float64(time.Millisecond))
		}
		return json.NewEncoder(os.Stdout).Encode(struct {
			SaveSHA256   string
			Milliseconds []float64
		}{s.SaveSHA256, ms})
	}
	report := struct {
		EngineHash string           `json:"engineHash"`
		SaveSHA    string           `json:"saveSHA256"`
		Seed       uint64           `json:"seed"`
		Workers    int              `json:"workers"`
		Rows       []season.Summary `json:"rows"`
	}{s.EngineHash, s.SaveSHA256, s.Seed, *workers, nil}
	for range *years {
		start := time.Now()
		row, err := e.Run()
		if err != nil {
			return err
		}
		report.Rows = append(report.Rows, row)
		data, err := json.Marshal(report)
		if err != nil {
			return err
		}
		if err = os.WriteFile(*out, data, 0644); err != nil {
			return err
		}
		fmt.Printf("Go %d: %d league, %d cup games, %d moves (%s)\n", row.Season, row.Games, row.CupGames, row.Moves, time.Since(start).Round(time.Millisecond))
	}
	return nil
}
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
