package main

import (
	"context"
	"log"
	"sync"

	"github.com/egoist/mygo"

	"voice-morph/engine"
)

// FileResult describes the source and rendered audio.
type FileResult struct {
	Seconds float64 `json:"seconds"`
	InHz    int     `json:"inHz"`
	OutHz   int     `json:"outHz"`
	Elapsed float64 `json:"elapsed"`
}

// Morpher exposes offline file processing to the desktop interface.
type Morpher struct {
	mu         sync.Mutex
	cancel     context.CancelFunc
	jobID      string
	canceledID string
}

// resampleTo converts a clip between sample rates with the sinc resampler.
func resampleTo(in []float32, from, to int) []float32 {
	r := engine.NewResampler(float64(to) / float64(from))
	x := make([]float64, len(in))
	for i, v := range in {
		x[i] = float64(v)
	}
	x = append(r.Process(x), r.Flush()...)
	out := make([]float32, len(x))
	for i, v := range x {
		out[i] = float32(v)
	}
	return out
}

func main() {
	mygo.Bind(&Morpher{})
	mygo.App.WhenReady(func() {
		mygo.NewWindow(mygo.WindowOptions{
			Title:           "VoiceMorph",
			Width:           760,
			Height:          740,
			MinWidth:        420,
			MinHeight:       500,
			BackgroundColor: "#f5f8fc",
			StateKey:        "main",
			URL:             "/",
		})
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
