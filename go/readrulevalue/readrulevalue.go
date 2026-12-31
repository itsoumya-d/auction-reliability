// Package readrulevalue looks up typed numeric or boolean rule values from a country pack. The Go version of `readRuleValue` in `src/pack.ts`.
package readrulevalue

import "errors"

// ErrInvalidFallback is returned when the fallback is not a number or boolean.
var ErrInvalidFallback = errors.New("fallback must be a number or boolean")

// CountryRule mirrors a single declarative rule entry in a country pack JSON file.
type CountryRule struct {
	ID        string         `json:"id"`
	What      string         `json:"what"`
	Values    map[string]any `json:"values"`
	SourceURL string         `json:"source_url"`
	CheckedOn string         `json:"checked_on"`
}

// CountryPack mirrors the country rule pack schema loaded from packs/<cc>/rules.json.
type CountryPack struct {
	Country   string        `json:"country"`
	Name      string        `json:"name"`
	CheckedOn string        `json:"checked_on"`
	Rules     []CountryRule `json:"rules"`
}

// ReadRuleValue returns the first matching value for key across pack.Rules, or fallback when absent.
func ReadRuleValue(pack CountryPack, key string, fallback any) (any, error) {
	switch fallback.(type) {
	case int64, float64, bool:
	default:
		return nil, ErrInvalidFallback
	}
	for _, rule := range pack.Rules {
		if val, ok := rule.Values[key]; ok {
			return val, nil
		}
	}
	return fallback, nil
}
