package api

import (
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"touchline/core/internal/model"
	"touchline/core/internal/season"
)

type Result struct {
	Week, Home, Away, HG, AG int
	Cup                      bool
}
type PlanSlot struct {
	Name    string
	Tactics model.Tactics
	Plan    model.Plan
	Roles   []string
}
type Document struct {
	CalendarResults   []Scoreline
	Legends           map[int]*Legend
	Finals            []FinishLine
	Approach          string
	Youth             Academy
	Growth            map[int][]Progress
	Plans             [3]*PlanSlot
	Reports           []Report
	Personnel         []Staff
	Hires             []Hire
	Legacy            map[int][]Performance `json:"-"`
	Archives          []string
	Macro             season.YouthRules
	YouthReport       season.YouthReport
	Version, Revision int
	Career            *model.Career
	season.Runtime
	Results  []Result
	Watch    []int
	Scouts   map[int]int
	Upgrades map[string]int
	History  []string
}
type Session struct {
	Dir    string
	Doc    Document
	Engine *season.Engine
	log    []Request
}

func atomic(path string, v any, compress bool) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".save-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	defer f.Close()
	var w io.Writer = f
	if compress {
		z, err := gzip.NewWriterLevel(f, gzip.BestSpeed)
		if err != nil {
			return fmt.Errorf("저장 파일 압축 준비 실패: %w", err)
		}
		w = z
	}
	if err = json.NewEncoder(w).Encode(v); err != nil {
		return err
	}
	if compress {
		if err = w.(*gzip.Writer).Close(); err != nil {
			return err
		}
	}
	if err = f.Sync(); err != nil {
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	return os.Rename(f.Name(), path)
}
func read(path string, v any, compress bool) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	var r io.Reader = f
	if compress {
		z, err := gzip.NewReader(f)
		if err != nil {
			return err
		}
		defer z.Close()
		r = z
	}
	dec := json.NewDecoder(io.LimitReader(r, 1<<30))
	if err = dec.Decode(v); err != nil {
		return err
	}
	if err = dec.Decode(new(any)); err != io.EOF {
		return fmt.Errorf("저장 파일이 손상되었습니다")
	}
	return nil
}
func (s *Session) file(name string) string { return filepath.Join(s.Dir, name) }
func (s *Session) Save() error {
	snapshot, err := s.Engine.Snapshot()
	if err != nil {
		return err
	}
	doc := s.Doc
	doc.Runtime = snapshot
	if err := atomic(s.file("career.gz"), doc, true); err != nil {
		return err
	}
	s.log = nil
	return nil
}
func (s *Session) load(path string, legacy bool) error {
	var d Document
	if err := read(path, &d, !legacy); err != nil {
		return err
	}
	return s.activate(d, legacy)
}
func (s *Session) activate(d Document, legacy bool) error {
	if d.Career == nil || d.Career.Books == nil || (!legacy && d.Version != 1) {
		return fmt.Errorf("지원하지 않는 저장 형식입니다")
	}
	if d.Scouts == nil {
		d.Scouts = map[int]int{}
	}
	if d.Upgrades == nil {
		d.Upgrades = map[string]int{}
	}
	if len(d.Career.Clubs) == 0 {
		return fmt.Errorf("구단 정보 없음")
	}
	d.Career.Clubs[0].YouthLevel = d.Upgrades["youth"]
	e, err := season.New(d.Career, runtime.GOMAXPROCS(0))
	if err != nil {
		return err
	}
	if err = e.EnableMarket(); err != nil {
		return err
	}
	if err = e.Start(); err != nil {
		return err
	}
	if d.Calendar == nil && legacy {
		d.Calendar = e.Fixtures()
	}
	if err = e.Restore(d.Runtime); err != nil {
		return err
	}
	if legacy {
		if !d.Macro.Valid() {
			d.Macro = season.YouthRules{FAEnabled: true, LoanEnabled: true, FAMaxAge: 23, FAMinOvr: 80, FAMinPotential: 1, LoanMode: "either", LoanMaxPotential: 90, LoanAge: 23, LoanMinutes: 1350}
		}
		if len(d.Legacy) > 0 {
			name := fmt.Sprintf("legacy-%s.gz", d.Career.SaveSHA256)
			if err = atomic(s.file(name), d.Legacy, true); err != nil {
				return err
			}
			d.Archives = []string{name}
			d.Legacy = nil
		}
		d.Version = 1
		d.Revision = s.Doc.Revision + 1
	}
	d.Runtime = season.Runtime{}
	old := *s
	s.Doc, s.Engine = d, e
	s.observe()
	if legacy {
		e.MigrateIntake()
	}
	if legacy || s.Doc.Growth == nil {
		s.trackYouth()
	}
	if legacy {
		if err = s.Save(); err != nil {
			*s = old
			return err
		}
	}
	return nil
}
func (s *Session) Load() error {
	path := s.file("career.gz")
	if _, err := os.Stat(path); os.IsNotExist(err) {
		return nil
	}
	if err := s.load(path, false); err != nil {
		return err
	}
	var journal []Request
	if err := read(s.file("journal.json"), &journal, false); err != nil && !os.IsNotExist(err) {
		return err
	}
	for _, r := range journal {
		if r.Revision < s.Doc.Revision {
			continue
		}
		if r.Revision != s.Doc.Revision {
			return fmt.Errorf("잘못된 명령 순서")
		}
		if err := s.apply(r, func(int) {}); err != nil {
			return err
		}
		s.Doc.Revision++
		s.log = append(s.log, r)
	}
	// Replay 0.4.7 commands against their original roster first.
	s.Doc.Career.Clubs[0].YouthLevel = s.Doc.Upgrades["youth"]
	if s.Engine.MigrateIntake() {
		s.trackYouth()
		s.Doc.Revision++
		return s.Save()
	}
	return nil
}
func (s *Session) Command(r Request, progress func(int)) error {
	if r.Revision != s.Doc.Revision {
		return fmt.Errorf("다른 창에서 변경했습니다. 새로고침 후 다시 시도하세요")
	}
	if r.Name == "backup" {
		return s.export()
	}
	if r.Name == "create" {
		if r.Args.Field == "restore" {
			return s.restoreBackup()
		}
		var d Document
		var err error
		if r.Args.Field == "import" {
			d, err = importWorld(s.file("input.json"))
		} else {
			d, err = newWorld(r.Args.Club, r.Args.Number)
		}
		if err != nil {
			return err
		}
		return s.activate(d, true)
	}
	if s.Engine == nil {
		return fmt.Errorf("커리어를 먼저 열어 주세요")
	}
	if err := s.apply(r, progress); err != nil {
		return err
	}
	s.Doc.Revision++
	if r.Name == "save" || r.Name == "season" || len(s.log) >= 499 {
		return s.Save()
	}
	s.log = append(s.log, r)
	return atomic(s.file("journal.json"), s.log, false)
}
