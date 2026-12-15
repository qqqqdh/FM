package season

import (
	"bytes"
	"compress/gzip"
	"testing"
)

func TestInvalidIntakeData(t *testing.T) {
	reject := func(raw []byte) {
		t.Helper()
		if tab, err := parseIntake(raw); err == nil || tab != nil {
			t.Fatal("invalid intake data accepted")
		}
	}
	reject([]byte("not gzip"))
	reject(intakeData[:len(intakeData)-1])
	for _, raw := range []string{"{", "{}"} {
		var b bytes.Buffer
		z := gzip.NewWriter(&b)
		if _, err := z.Write([]byte(raw)); err != nil {
			t.Fatal(err)
		}
		if err := z.Close(); err != nil {
			t.Fatal(err)
		}
		reject(b.Bytes())
	}
}
