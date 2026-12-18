package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"voice-morph/engine"
)

const fakeSeedHz = 22050

// The test executable stands in for external Python. Exercise real child
// execution and temporary WAVs without Python, model files, or network access.
func TestMain(m *testing.M) {
	if mode := os.Getenv("VOICEMORPH_TEST_SEED"); mode != "" && len(os.Args) > 1 && (os.Args[1] == seedScript(false) || os.Args[1] == seedScript(true)) {
		os.Exit(fakeSeedMain(mode))
	}
	os.Exit(m.Run())
}

func fakeSeedMain(mode string) int {
	args := map[string]string{}
	for i := 2; i+1 < len(os.Args); i += 2 {
		args[os.Args[i]] = os.Args[i+1]
	}
	accent := os.Args[1] == seedScript(true)
	valid := args["--f0-condition"] == "False" && args["--convert-style"] == ""
	if accent {
		valid = args["--convert-style"] == "true" && args["--intelligibility-cfg-rate"] == "0.7" &&
			args["--similarity-cfg-rate"] == "0.7" && args["--f0-condition"] == ""
	}
	if !valid || args["--diffusion-steps"] != "30" || args["--length-adjust"] != "1.0" ||
		os.Getenv("HF_HUB_OFFLINE") != "1" || os.Getenv("TRANSFORMERS_OFFLINE") != "1" {
		_, _ = os.Stderr.WriteString("unexpected Seed arguments or online environment")
		return 2
	}
	if mode == "reported-error" {
		_, _ = os.Stderr.WriteString("missing test dependency")
		return 1
	}
	if mode == "wait" {
		if os.WriteFile(os.Getenv("VOICEMORPH_TEST_SEED_STARTED"), nil, 0600) != nil {
			return 3
		}
		time.Sleep(time.Minute)
		return 4
	}
	source, err := os.ReadFile(args["--source"])
	if err != nil {
		return 5
	}
	pcm, sr, err := engine.DecodeWAV(source)
	if err != nil || sr <= 0 || len(pcm) == 0 {
		return 6
	}
	outDir := args["--output"]
	if err = os.MkdirAll(outDir, 0700); err != nil {
		return 7
	}
	if mode == "no-output" {
		return 0
	}
	prefix := "vc_"
	if accent {
		prefix = "vc_v2_"
	}
	out := filepath.Join(outDir, prefix+"source_reference.wav")
	rate, frames := fakeSeedHz, len(pcm)*fakeSeedHz/sr
	switch mode {
	case "wrong-rate":
		rate = 48000
	case "wrong-duration":
		frames *= 8
	case "accent-small-drift":
		if !accent {
			return 12
		}
		frames = frames * 11 / 10
	case "directory":
		if os.Mkdir(out, 0700) != nil {
			return 8
		}
		return 0
	case "oversized":
		f, err := os.OpenFile(out, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return 8
		}
		// Sparse length only: no memory allocation or large fixture in Git.
		err = f.Truncate(64*1024*1024 + 1)
		if errClose := f.Close(); err != nil || errClose != nil {
			return 9
		}
		return 0
	}
	wav := engine.EncodeWAV(make([]float32, frames), rate)
	switch mode {
	case "malformed":
		wav = []byte("not a WAV")
	case "non-finite":
		// IEEE float PCM with the same rate, duration, and one invalid sample.
		format := append([]byte(nil), wav[:44]...)
		binary.LittleEndian.PutUint32(format[4:], uint32(36+frames*4))
		binary.LittleEndian.PutUint16(format[20:], 3)
		binary.LittleEndian.PutUint32(format[28:], uint32(rate*4))
		binary.LittleEndian.PutUint16(format[32:], 4)
		binary.LittleEndian.PutUint16(format[34:], 32)
		binary.LittleEndian.PutUint32(format[40:], uint32(frames*4))
		wav = append(format, make([]byte, frames*4)...)
		binary.LittleEndian.PutUint32(wav[44:], math.Float32bits(float32(math.NaN())))
	case "multiple":
		if os.WriteFile(filepath.Join(outDir, "vc_second.wav"), wav, 0600) != nil {
			return 10
		}
	}
	if err = os.WriteFile(out, wav, 0600); err != nil {
		return 11
	}
	return 0
}

func clipFrames(frames int) string {
	return base64.StdEncoding.EncodeToString(engine.EncodeWAV(make([]float32, frames), 8000))
}

func clip(seconds int) string {
	return clipFrames(seconds * 8000)
}

func fakeSeed(t *testing.T, mode string) {
	t.Helper()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "inference.py"), nil, 0600); err != nil {
		t.Fatal(err)
	}
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("VOICEMORPH_SEED_VC_DIR", dir)
	t.Setenv("VOICEMORPH_SEED_VC_PYTHON", exe)
	t.Setenv("VOICEMORPH_TEST_SEED", mode)
	// Confirm that inherited online preferences are overridden for this child.
	t.Setenv("HF_HUB_OFFLINE", "0")
	t.Setenv("TRANSFORMERS_OFFLINE", "0")
}

func TestNeuralFileIntegration(t *testing.T) {
	fakeSeed(t, "ok")
	if !(&Morpher{}).NeuralAvailable() {
		t.Fatal("configured installation unavailable")
	}
	var got bytes.Buffer
	meta, err := processPresetFile(context.Background(), clip(2), clip(3), "neural", func(b []byte) error {
		_, err := got.Write(b)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	pcm, sr, err := engine.DecodeWAV(got.Bytes())
	if err != nil || sr != fakeSeedHz || len(pcm) != 2*fakeSeedHz || meta.Seconds != 2 || meta.OutHz != fakeSeedHz {
		t.Fatalf("unexpected result: %v, %d, %d, %+v", err, sr, len(pcm), meta)
	}
	t.Setenv("VOICEMORPH_TEST_SEED", "reported-error")
	_, err = processPresetFile(context.Background(), clip(1), clip(3), "neural", func([]byte) error { return nil })
	if err == nil || !strings.Contains(err.Error(), "missing test dependency") {
		t.Fatalf("expected diagnostic, got %v", err)
	}
}

func TestSeedReferenceBoundaries(t *testing.T) {
	fakeSeed(t, "ok")
	for _, tc := range []struct {
		name   string
		frames int
		valid  bool
	}{
		{"one frame short", 3*8000 - 1, false},
		{"minimum", 3 * 8000, true},
		{"maximum", 25 * 8000, true},
		{"one frame long", 25*8000 + 1, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			chunks := 0
			_, err := processPresetFile(context.Background(), clip(1), clipFrames(tc.frames), "neural", func([]byte) error {
				chunks++
				return nil
			})
			if tc.valid && (err != nil || chunks == 0) {
				t.Fatalf("expected accepted reference with output, got %d chunks and %v", chunks, err)
			}
			if !tc.valid && (err == nil || chunks != 0 || !strings.Contains(err.Error(), "25")) {
				t.Fatalf("expected reference range error and no output, got %d chunks and %v", chunks, err)
			}
		})
	}
}

func TestSeedRejectsInvalidOutput(t *testing.T) {
	fakeSeed(t, "ok")
	for _, mode := range []string{"no-output", "multiple", "directory", "malformed", "non-finite", "wrong-rate", "wrong-duration", "oversized"} {
		t.Run(mode, func(t *testing.T) {
			t.Setenv("VOICEMORPH_TEST_SEED", mode)
			chunks := 0
			_, err := processPresetFile(context.Background(), clip(1), clip(3), "neural", func([]byte) error {
				chunks++
				return nil
			})
			if err == nil || chunks != 0 {
				t.Fatalf("expected rejection before sending output, got %d chunks and %v", chunks, err)
			}
			if mode == "oversized" && !strings.Contains(err.Error(), "输出文件过大") {
				t.Fatalf("expected size guard, got %v", err)
			}
		})
	}
}

func TestSeedCancelsRunningProcess(t *testing.T) {
	fakeSeed(t, "wait")
	marker := filepath.Join(t.TempDir(), "started")
	t.Setenv("VOICEMORPH_TEST_SEED_STARTED", marker)
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	done := make(chan error, 1)
	go func() {
		_, err := processPresetFile(ctx, clip(1), clip(3), "neural", func([]byte) error {
			return errors.New("canceled inference must not send output")
		})
		done <- err
	}()
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()
	for {
		if _, err := os.Stat(marker); err == nil {
			break
		}
		select {
		case err := <-done:
			t.Fatalf("processing stopped before the fake runner started: %v", err)
		case <-ctx.Done():
			t.Fatalf("fake runner did not start: %v", ctx.Err())
		case <-ticker.C:
		}
	}
	cancel()
	select {
	case err := <-done:
		if !errors.Is(err, context.Canceled) {
			t.Fatalf("expected cancellation, got %v", err)
		}
	case <-time.After(4 * time.Second):
		t.Fatal("fake runner outlived cancellation")
	}
}

func TestPresetValidationAndCancellation(t *testing.T) {
	send := func([]byte) error { return nil }
	for _, tc := range []struct{ source, reference, mode string }{
		{"bad", "", "child"},
		{clip(1), "", "unknown"},
		{clip(1), clip(2), "neural"},
	} {
		if _, err := processPresetFile(context.Background(), tc.source, tc.reference, tc.mode, send); err == nil {
			t.Fatal("invalid request accepted")
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := processPresetFile(ctx, "invalid source", "", "child", send); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation before decoding, got %v", err)
	}
	m := &Morpher{}
	m.CancelProcessing("early")
	if _, err := m.ProcessPresetFile(context.Background(), "early", "", "", "child", nil); !errors.Is(err, context.Canceled) {
		t.Fatalf("early cancellation not respected: %v", err)
	}
}

func TestChildAndSendFailure(t *testing.T) {
	var got bytes.Buffer
	meta, err := processPresetFile(context.Background(), clip(1), "", "child", func(b []byte) error {
		_, err := got.Write(b)
		return err
	})
	if err != nil || meta.OutHz != engine.SampleRate {
		t.Fatalf("child render: %+v, %v", meta, err)
	}
	pcm, _, err := engine.DecodeWAV(got.Bytes())
	if err != nil || len(pcm) == 0 {
		t.Fatalf("invalid child WAV: %v", err)
	}
	want := errors.New("send failed")
	_, err = processPresetFile(context.Background(), clip(1), "", "child", func([]byte) error { return want })
	if !errors.Is(err, want) {
		t.Fatalf("expected send error, got %v", err)
	}
}

func TestSeedAccentModeUsesV2AndAlignsOutput(t *testing.T) {
	fakeSeed(t, "accent-small-drift")
	m := &Morpher{}
	if !m.NeuralAvailable() || m.NeuralAccentAvailable() {
		t.Fatal("the v1 runner must not enable v2")
	}
	_, err := processPresetFile(context.Background(), clip(2), clip(3), accentMode, func([]byte) error {
		t.Error("missing v2 should not stream output")
		return nil
	})
	if err == nil || !strings.Contains(err.Error(), "v2") {
		t.Fatalf("expected explicit v2 setup error, got %v", err)
	}
	dir := os.Getenv("VOICEMORPH_SEED_VC_DIR")
	if err := os.WriteFile(filepath.Join(dir, seedScript(true)), nil, 0600); err != nil {
		t.Fatal(err)
	}
	if !m.NeuralAccentAvailable() {
		t.Fatal("v2 runner missing from probe")
	}
	var got bytes.Buffer
	meta, err := processPresetFile(context.Background(), clip(2), clip(3), accentMode, func(b []byte) error {
		_, err := got.Write(b)
		return err
	})
	pcm, sr, decodeErr := engine.DecodeWAV(got.Bytes())
	if err != nil || decodeErr != nil || sr != fakeSeedHz || len(pcm) != 2*fakeSeedHz || meta.OutHz != fakeSeedHz {
		t.Fatalf("v2 did not match source timing: %v %v, %d, %d, %+v", err, decodeErr, sr, len(pcm), meta)
	}
	t.Setenv("VOICEMORPH_TEST_SEED", "wrong-duration")
	got.Reset()
	if _, err := processPresetFile(context.Background(), clip(2), clip(3), accentMode, func(b []byte) error {
		_, err := got.Write(b)
		return err
	}); err == nil || got.Len() != 0 {
		t.Fatal("large v2 timing drift must not stream audio")
	}
}
