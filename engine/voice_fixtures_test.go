package engine

// Test-only settings exercise both DSP paths and transitions.
func testVoiceParams() map[string]Params {
	return map[string]Params{
		"normal":        DefaultParams,
		"child":         Presets[0].Params,
		"woman":         {Pitch: 0.45, Timbre: 0.28, Strength: 1, Gain: 1, PitchRange: 1},
		"natural-woman": {Speech: true, PitchRange: 1.1, TargetF0: 220, Timbre: 0.2, FormantShape: 0.35, Strength: 1, Gain: 1},
		"natural-child": {Speech: true, PitchRange: 1.15, TargetF0: 280, Timbre: 0.35, FormantShape: 0.45, Strength: 1, Gain: 1},
	}
}
