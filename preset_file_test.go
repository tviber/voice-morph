package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"voice-morph/engine"
)

// The test executable doubles as a stand-in for the external Python process.
func TestMain(m *testing.M) {
	if os.Getenv("VOICEMORPH_TEST_SEED") == "1" && len(os.Args) > 1 && os.Args[1] == "inference.py" {
		if os.Getenv("VOICEMORPH_TEST_SEED_FAIL") == "1" {
			_, _ = os.Stderr.WriteString("missing test dependency")
			os.Exit(1)
		}
		args := map[string]string{}
		for i := 2; i+1 < len(os.Args); i += 2 {
			args[os.Args[i]] = os.Args[i+1]
		}
		if args["--f0-condition"] != "False" || args["--diffusion-steps"] != "30" {
			os.Exit(2)
		}
		data, err := os.ReadFile(args["--source"])
		if err != nil || os.MkdirAll(args["--output"], 0700) != nil ||
			os.WriteFile(filepath.Join(args["--output"], "vc_source_reference.wav"), data, 0600) != nil {
			os.Exit(3)
		}
		os.Exit(0)
	}
	os.Exit(m.Run())
}

func clip(seconds int) string {
	return base64.StdEncoding.EncodeToString(engine.EncodeWAV(make([]float32, seconds*8000), 8000))
}

func TestNeuralFileIntegration(t *testing.T) {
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
	t.Setenv("VOICEMORPH_TEST_SEED", "1")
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
	if err != nil || sr != 8000 || len(pcm) != 16000 || meta.Seconds != 2 || meta.OutHz != 8000 {
		t.Fatalf("unexpected result: %v, %d, %d, %+v", err, sr, len(pcm), meta)
	}
	t.Setenv("VOICEMORPH_TEST_SEED_FAIL", "1")
	_, err = processPresetFile(context.Background(), clip(1), clip(3), "neural", func([]byte) error { return nil })
	if err == nil || !strings.Contains(err.Error(), "missing test dependency") {
		t.Fatalf("expected diagnostic, got %v", err)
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
	if _, err := processPresetFile(ctx, clip(1), "", "child", send); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected canceled, got %v", err)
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
