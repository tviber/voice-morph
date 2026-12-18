package main

import (
	"context"
	"math"

	"voice-morph/engine"
)

type speechSpan struct{ start, end int }

// Detect only clear pauses. Matching is conservative so a swallowed syllable
// or a noisy clip does not cause all later phrases to be paired incorrectly.
func speechSpans(pcm []float32, rate int) []speechSpan {
	window := max(1, rate/100)
	rms := make([]float64, (len(pcm)+window-1)/window)
	var peak float64
	for i := range rms {
		a, b := i*window, min((i+1)*window, len(pcm))
		var sum float64
		for _, v := range pcm[a:b] {
			sum += float64(v) * float64(v)
		}
		rms[i] = math.Sqrt(sum / float64(b-a))
		peak = max(peak, rms[i])
	}
	gate := min(0.025, max(0.001, peak*0.06))
	const quietWindows = 22
	var spans []speechSpan
	start, last := -1, -1
	for i, energy := range rms {
		if energy < gate {
			continue
		}
		if start >= 0 && i-last > quietWindows {
			spans = append(spans, speechSpan{start * window, (last + 1) * window})
			start = -1
		}
		if start < 0 {
			start = i
		}
		last = i
	}
	if start >= 0 {
		spans = append(spans, speechSpan{start * window, min(len(pcm), (last+1)*window)})
	}
	return spans
}

func alignAccentTiming(ctx context.Context, source []float32, sourceRate int, output []float32, rate int) ([]float32, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	toOutput := func(n int) int { return int(math.Round(float64(n) * float64(rate) / float64(sourceRate))) }
	want := max(1, toOutput(len(source)))
	sourceSpans, outputSpans := speechSpans(source, sourceRate), speechSpans(output, rate)
	matches := len(sourceSpans) > 0 && len(sourceSpans) == len(outputSpans)
	for i := range sourceSpans {
		if !matches {
			break
		}
		a, b := sourceSpans[i], outputSpans[i]
		desired := toOutput(a.end) - toOutput(a.start)
		ratio := float64(b.end-b.start) / float64(desired)
		diff := math.Abs(float64(a.start)/float64(len(source)) - float64(b.start)/float64(len(output)))
		if desired < rate/7 || ratio < 0.78 || ratio > 1.28 || diff > 0.08 {
			matches = false
		}
	}
	if !matches {
		return alignAccentSpan(ctx, output, want, rate)
	}
	result := make([]float32, want)
	for i, a := range sourceSpans {
		b := outputSpans[i]
		start, end := toOutput(a.start), toOutput(a.end)
		aligned, err := alignAccentSpan(ctx, output[b.start:b.end], end-start, rate)
		if err != nil {
			return nil, err
		}
		n := min(rate/200, len(aligned)/2)
		for j := 0; j < n; j++ {
			gain := float32(j) / float32(n)
			aligned[j] *= gain
			aligned[len(aligned)-1-j] *= gain
		}
		copy(result[start:end], aligned)
	}
	return result, ctx.Err()
}

func alignAccentSpan(ctx context.Context, input []float32, frames, rate int) ([]float32, error) {
	if math.Abs(float64(len(input)-frames)) <= float64(rate)/100 {
		out := make([]float32, frames)
		copy(out, input)
		return out, ctx.Err()
	}
	out := make([]float32, frames)
	frame := max(4, 4*(rate/100))
	w := engine.NewWSOLA(float64(len(input))/float64(frames), frame, frame/4, rate/250, rate)
	offset := 0
	write := func(values []float64) {
		for _, sample := range values {
			if offset >= len(out) {
				break
			}
			out[offset] = float32(sample)
			offset++
		}
	}
	var buf [4096]float64
	for start := 0; start < len(input); start += len(buf) {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		n := min(len(buf), len(input)-start)
		for i, sample := range input[start : start+n] {
			buf[i] = float64(sample)
		}
		write(w.Process(buf[:n]))
	}
	write(w.Flush())
	return out, ctx.Err()
}
