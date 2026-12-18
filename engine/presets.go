package engine

// Preset is a fixed, named DSP voice. Neural conversion is handled separately.
type Preset struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	NameZh string `json:"nameZh"`
	Hint   string `json:"hint"`
	Params Params `json:"params"`
}

// Presets contains the voices exposed by the application.
var Presets = []Preset{
	{ID: "child", Name: "Children", NameZh: "童声", Hint: "高音高共振峰",
		Params: Params{Pitch: 0.8, Timbre: 0.4, Strength: 1, Gain: 1, PitchRange: 1}},
}
