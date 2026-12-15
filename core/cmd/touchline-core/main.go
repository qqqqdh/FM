package main

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strconv"
	"touchline/core/internal/api"
)

const requestLimitEnv = "TOUCHLINE_MAX_REQUEST_BYTES"

func requestLimit(raw string) (uint32, error) {
	if raw == "" {
		return 1 << 20, nil
	}
	n, err := strconv.ParseUint(raw, 10, 32)
	if err != nil || n < 1024 || n > 16<<20 {
		return 0, fmt.Errorf("%s는 1024~16777216 사이의 바이트 수여야 합니다", requestLimitEnv)
	}
	return uint32(n), nil
}

func readFrame(r io.Reader, limit uint32) ([]byte, error) {
	var n uint32
	if err := binary.Read(r, binary.LittleEndian, &n); err != nil {
		return nil, err
	}
	if n == 0 || n > limit {
		return nil, fmt.Errorf("잘못된 요청 크기 %d바이트 (최대 %d바이트)", n, limit)
	}
	b := make([]byte, n)
	if _, err := io.ReadFull(r, b); err != nil {
		return nil, fmt.Errorf("불완전한 요청: %w", err)
	}
	return b, nil
}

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
	limit, err := requestLimit(os.Getenv(requestLimitEnv))
	if err != nil {
		return err
	}
	s := api.Session{Dir: os.Args[1]}
	if err := os.MkdirAll(s.Dir, 0700); err != nil {
		return err
	}
	if err := s.Load(); err != nil {
		return err
	}
	for {
		b, err := readFrame(os.Stdin, limit)
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		var r api.Request
		err = json.Unmarshal(b, &r)
		before := s.Doc.Revision
		var data any
		if err == nil {
			switch r.Type {
			case "query":
				data, err = s.Query(r)
			case "command":
				var progressErr error
				err = s.Command(r, func(p int) {
					if progressErr == nil {
						progressErr = send(map[string]int{"id": r.ID, "progress": p})
					}
				})
				if progressErr != nil && err == nil {
					return progressErr
				}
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
