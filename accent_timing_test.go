package main

import (
	"context"
	"math"
	"testing"
)

func TestAccentAlignsClearPhraseBoundaries(t *testing.T) {
	const rate = 22050
	const frames = 3 * rate
	source, converted := make([]float32, frames), make([]float32, frames)
	put := func(pcm []float32, start, end float64, hz float64) {
		for i := int(start * rate); i < int(end*rate); i++ {
			pcm[i] = float32(0.25 * math.Sin(2*math.Pi*hz*float64(i)/rate))
		}
	}
	put(source, 0.20, 1.10, 200)
	put(source, 1.65, 2.70, 200)
	put(converted, 0.28, 1.28, 300)
	put(converted, 1.77, 2.84, 300)
	aligned, err := alignAccentTiming(context.Background(), source, rate, converted, rate)
	if err != nil || len(aligned) != frames {
		t.Fatalf("length: %d err %v", len(aligned), err)
	}
	for i := int(1.14 * rate); i < 161*rate/100; i++ {
		if aligned[i] != 0 {
			t.Fatal("original pause was not preserved")
		}
	}
	crossings := 0
	for i := int(0.4 * rate); i < 85*rate/100; i++ {
		if aligned[i-1] < 0 && aligned[i] >= 0 {
			crossings++
		}
	}
	if hz := float64(crossings) / 0.45; hz < 285 || hz > 315 {
		t.Fatalf("alignment shifted pitch: %.1f Hz", hz)
	}
}

func TestAccentAlignmentStopsWhenCanceled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := alignAccentTiming(ctx, nil, 22050, nil, 22050); err != context.Canceled {
		t.Fatal(err)
	}
}
