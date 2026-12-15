package main

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"touchline/core/internal/api"
)

func send(v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	if err = binary.Write(os.Stdout, binary.LittleEndian, uint32(len(b))); err != nil {
		return err
	}
	_, err = os.Stdout.Write(b)
	return err
}
func run() error {
	if len(os.Args) != 2 {
		return fmt.Errorf("expected save directory")
	}
	s := api.Session{Dir: os.Args[1]}
	if err := os.MkdirAll(s.Dir, 0700); err != nil {
		return err
	}
	if err := s.Load(); err != nil {
		return err
	}
	for {
		var n uint32
		if err := binary.Read(os.Stdin, binary.LittleEndian, &n); err != nil {
			if err == io.EOF {
				return nil
			}
			return err
		}
		if n == 0 || n > 65536 {
			return fmt.Errorf("invalid frame")
		}
		b := make([]byte, n)
		if _, err := io.ReadFull(os.Stdin, b); err != nil {
			return err
		}
		var r api.Request
		err := json.Unmarshal(b, &r)
		before := s.Doc.Revision
		var data any
		if err == nil {
			switch r.Type {
			case "query":
				data, err = s.Query(r)
			case "command":
				err = s.Command(r, func(p int) { send(map[string]int{"id": r.ID, "progress": p}) })
			default:
				err = fmt.Errorf("invalid request")
			}
		}
		// A command that advanced the revision but failed to persist must
		// never accept more writes. The next process replays only durable state.
		if err != nil && before != s.Doc.Revision {
			return fmt.Errorf("저장 실패. 마지막 저장 상태에서 다시 시작하세요. %w", err)
		}
		reply := map[string]any{"id": r.ID, "revision": s.Doc.Revision, "data": data}
		if err != nil {
			reply["error"] = err.Error()
		}
		if err = send(reply); err != nil {
			return err
		}
	}
}
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
