package api

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

type backup struct {
	Format string
	State  Document
	Files  map[string][]byte
}

func (s *Session) export() error {
	if s.Engine == nil {
		return fmt.Errorf("커리어가 없습니다")
	}
	snapshot, err := s.Engine.Snapshot()
	if err != nil {
		return err
	}
	b := backup{"TLGO1", s.Doc, map[string][]byte{}}
	b.State.Runtime = snapshot
	for _, name := range append(append([]string{}, s.Doc.History...), s.Doc.Archives...) {
		if !filepath.IsLocal(name) || filepath.Base(name) != name {
			return fmt.Errorf("기록 경로 오류")
		}
		data, err := os.ReadFile(s.file(name))
		if err != nil {
			return err
		}
		b.Files[name] = data
	}
	return atomic(s.file("export.tlgo"), b, true)
}
func (s *Session) restoreBackup() error {
	var b backup
	if err := read(s.file("input.json"), &b, true); err != nil {
		return err
	}
	d := b.State
	if b.Format != "TLGO1" || d.Version != 1 || d.Career == nil || len(d.Hash) == 0 {
		return fmt.Errorf("잘못된 Go 백업입니다")
	}
	for _, names := range [][]string{d.History, d.Archives} {
		for i, key := range names {
			data, ok := b.Files[key]
			if !ok || !strings.HasSuffix(key, ".gz") {
				return fmt.Errorf("누락된 기록")
			}
			z, err := gzip.NewReader(bytes.NewReader(data))
			if err != nil {
				return err
			}
			raw, err := io.ReadAll(io.LimitReader(z, 256<<20))
			z.Close()
			if err != nil || !json.Valid(raw) {
				return fmt.Errorf("시즌 기록 손상")
			}
			names[i] = fmt.Sprintf("restored-%x.gz", sha256.Sum256(data))
			if err = os.WriteFile(s.file(names[i]), data, 0600); err != nil {
				return err
			}
		}
	}
	return s.activate(d, true)
}
