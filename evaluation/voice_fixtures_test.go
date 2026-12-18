package evaluation

import (
	"testing"
	"voice-morph/engine"
)

// Add synthetic test conditions only for report tests that compare DSP paths.
func installTestVoices(t *testing.T) {
	t.Helper()
	old := engine.Presets
	engine.Presets = append(append([]engine.Preset(nil), old...),
		engine.Preset{ID: "normal", Params: engine.DefaultParams},
		engine.Preset{ID: "natural-woman", Params: engine.Params{
			Speech: true, PitchRange: 1.1, TargetF0: 220, Timbre: 0.2,
			FormantShape: 0.35, Strength: 1, Gain: 1,
		}},
	)
	t.Cleanup(func() { engine.Presets = old })
}
