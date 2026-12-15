package main

import (
	"bytes"
	"encoding/binary"
	"io"
	"testing"
)

func TestRequestLimit(t *testing.T) {
	for raw, want := range map[string]uint32{"": 1 << 20, "1024": 1024, "65537": 65537, "16777216": 16 << 20} {
		if got, err := requestLimit(raw); err != nil || got != want {
			t.Errorf("limit %q = %d, %v", raw, got, err)
		}
	}
	for _, raw := range []string{"0", "-1", "1023", "1e5", "16777217", "4294967296"} {
		if _, err := requestLimit(raw); err == nil {
			t.Errorf("accepted %q", raw)
		}
	}
}

func TestReadFrame(t *testing.T) {
	const limit = 65537
	frame := func(n uint32, body []byte) *bytes.Reader {
		return bytes.NewReader(append(binary.LittleEndian.AppendUint32(nil, n), body...))
	}
	body := bytes.Repeat([]byte("a"), limit)
	r := frame(limit, body)
	if got, err := readFrame(r, limit); err != nil || !bytes.Equal(got, body) {
		t.Fatalf("exact limit: %d bytes, %v", len(got), err)
	}
	if _, err := readFrame(r, limit); err != io.EOF {
		t.Errorf("expected clean EOF, got %v", err)
	}
	for _, n := range []uint32{0, limit + 1, ^uint32(0)} {
		r := frame(n, body)
		if _, err := readFrame(r, limit); err == nil || r.Len() != len(body) {
			t.Errorf("did not reject length %d before reading payload", n)
		}
	}
	for _, r := range []*bytes.Reader{bytes.NewReader([]byte{1}), frame(4, nil), frame(4, []byte{1})} {
		if _, err := readFrame(r, limit); err == nil || err == io.EOF {
			t.Error("truncated frame treated as complete or clean EOF")
		}
	}
}
