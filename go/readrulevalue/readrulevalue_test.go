package readrulevalue

import (
	"errors"
	"testing"
)

func samplePack() CountryPack {
	return CountryPack{
		Country:   "nl",
		Name:      "Netherlands",
		CheckedOn: "2026-12-30",
		Rules: []CountryRule{
			{ID: "r1", Values: map[string]any{"alert_seconds": int64(30), "enabled": true, "dup_key": int64(100)}},
			{ID: "r2", Values: map[string]any{"zero_grace": int64(0), "limit_max": int64(9007199254740991), "neg": int64(-10), "clé_日本語": int64(42), "dup_key": int64(999)}},
		},
	}
}

func TestNormalLookupAndFallback(t *testing.T) {
	got, err := ReadRuleValue(samplePack(), "alert_seconds", int64(60))
	if err != nil || got != int64(30) {
		t.Fatalf("got %v (err %v), want 30", got, err)
	}
	fb, err := ReadRuleValue(samplePack(), "missing", true)
	if err != nil || fb != true {
		t.Fatalf("got %v (err %v), want true", fb, err)
	}
}

func TestEmptyKeyReturnsFallback(t *testing.T) {
	got, err := ReadRuleValue(samplePack(), "", int64(15))
	if err != nil || got != int64(15) {
		t.Fatalf("got %v (err %v), want 15", got, err)
	}
}

func TestZeroAndNegativeValues(t *testing.T) {
	z, err := ReadRuleValue(samplePack(), "zero_grace", int64(99))
	if err != nil || z != int64(0) {
		t.Fatalf("got %v (err %v), want 0", z, err)
	}
	n, err := ReadRuleValue(samplePack(), "neg", int64(5))
	if err != nil || n != int64(-10) {
		t.Fatalf("got %v (err %v), want -10", n, err)
	}
}

func TestLimitMaxSafeInteger(t *testing.T) {
	got, err := ReadRuleValue(samplePack(), "limit_max", int64(0))
	if err != nil || got != int64(9007199254740991) {
		t.Fatalf("got %v (err %v), want 9007199254740991", got, err)
	}
}

func TestUnicodeKeyLookup(t *testing.T) {
	got, err := ReadRuleValue(samplePack(), "clé_日本語", int64(0))
	if err != nil || got != int64(42) {
		t.Fatalf("got %v (err %v), want 42", got, err)
	}
}

func TestDuplicateKeyOrderFirstRuleWins(t *testing.T) {
	got, err := ReadRuleValue(samplePack(), "dup_key", int64(0))
	if err != nil || got != int64(100) {
		t.Fatalf("got %v (err %v), want 100", got, err)
	}
}

func TestInvalidFallbackReturnsError(t *testing.T) {
	_, err := ReadRuleValue(samplePack(), "alert_seconds", "not-allowed")
	if !errors.Is(err, ErrInvalidFallback) {
		t.Fatalf("got %v, want ErrInvalidFallback", err)
	}
}
