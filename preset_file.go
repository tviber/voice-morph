package main

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/egoist/mygo"

	"voice-morph/engine"
)

const (
	maxClipSeconds      = 600
	minReferenceSeconds = 3
	maxReferenceSeconds = 25 // Both Seed-VC entry points limit the reference.
	accentMode          = "neural-accent"
	seedSampleRate      = 22050
	maxSeedOutputBytes  = 64 * 1024 * 1024
)

// NeuralAvailable reports whether a local Seed-VC installation is configured.
// It does not load models or verify Python dependencies.
func (m *Morpher) NeuralAvailable() bool {
	_, _, err := seedConfig(false)
	return err == nil
}

// NeuralAccentAvailable reports whether the local Seed-VC v2 runner is configured.
func (m *Morpher) NeuralAccentAvailable() bool {
	_, _, err := seedConfig(true)
	return err == nil
}

// ProcessPresetFile renders a fixed voice or runs local neural conversion.
func (m *Morpher) ProcessPresetFile(ctx context.Context, jobID, source, reference, mode string, chunks *mygo.Channel[[]byte]) (FileResult, error) {
	m.mu.Lock()
	if jobID == "" {
		m.mu.Unlock()
		return FileResult{}, errors.New("任务标识无效")
	}
	if m.canceledID == jobID {
		m.canceledID = ""
		m.mu.Unlock()
		return FileResult{}, context.Canceled
	}
	if m.cancel != nil {
		m.mu.Unlock()
		return FileResult{}, errors.New("已有处理任务正在运行")
	}
	jobCtx, cancel := context.WithCancel(ctx)
	m.cancel = cancel
	m.jobID = jobID
	m.mu.Unlock()
	defer func() {
		cancel()
		m.mu.Lock()
		m.cancel = nil
		m.jobID = ""
		m.mu.Unlock()
	}()
	return processPresetFile(jobCtx, source, reference, mode, chunks.Send)
}

// CancelProcessing requests cancellation of the current file job.
func (m *Morpher) CancelProcessing(jobID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if jobID == "" {
		return
	}
	if m.cancel != nil && m.jobID == jobID {
		m.cancel()
	} else {
		m.canceledID = jobID
	}
}

func decodeClip(encoded string) ([]float32, int, error) {
	// Bound the encoded payload before allocating decoded bytes.
	if len(encoded) > 100*1024*1024 {
		return nil, 0, errors.New("音频文件过大")
	}
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, 0, errors.New("音频编码无效")
	}
	pcm, sr, err := engine.DecodeWAV(raw)
	if err != nil || len(pcm) == 0 {
		return nil, 0, errors.New("音频 WAV 无效或为空")
	}
	if sr < 8000 || sr > 192000 {
		return nil, 0, errors.New("不支持此音频采样率")
	}
	for _, v := range pcm {
		if math.IsNaN(float64(v)) || math.IsInf(float64(v), 0) {
			return nil, 0, errors.New("音频包含无效采样")
		}
	}
	if float64(len(pcm))/float64(sr) > maxClipSeconds {
		return nil, 0, errors.New("音频长度不能超过 10 分钟")
	}
	return pcm, sr, nil
}

func processPresetFile(ctx context.Context, source, reference, mode string, send func([]byte) error) (FileResult, error) {
	if err := ctx.Err(); err != nil {
		return FileResult{}, err
	}
	if mode != "child" && mode != "neural" && mode != accentMode {
		return FileResult{}, errors.New("未知处理方式")
	}
	pcm, sr, err := decodeClip(source)
	if err != nil {
		return FileResult{}, err
	}
	if err := ctx.Err(); err != nil {
		return FileResult{}, err
	}
	start := time.Now()
	seconds := float64(len(pcm)) / float64(sr)
	var output []float32
	outRate := engine.SampleRate
	if mode == "child" {
		if sr != engine.SampleRate {
			pcm = resampleTo(pcm, sr, engine.SampleRate)
			if err := ctx.Err(); err != nil {
				return FileResult{}, err
			}
		}
		e := engine.New()
		e.SetParams(engine.Presets[0].Params)
		output = e.Render(pcm)
	} else {
		ref, refRate, err := decodeClip(reference)
		if err != nil {
			return FileResult{}, fmt.Errorf("参考音频无效：%w", err)
		}
		refSeconds := float64(len(ref)) / float64(refRate)
		if refSeconds < minReferenceSeconds || refSeconds > maxReferenceSeconds {
			return FileResult{}, fmt.Errorf("参考音频需要 %d–%d 秒", minReferenceSeconds, maxReferenceSeconds)
		}
		output, outRate, err = convertSeed(ctx, pcm, sr, ref, refRate, mode == accentMode)
		if err != nil {
			return FileResult{}, err
		}
	}
	if err := ctx.Err(); err != nil {
		return FileResult{}, err
	}
	encoded := engine.EncodeWAV(output, outRate)
	const chunkSize = 48 * 1024
	for i := 0; i < len(encoded); i += chunkSize {
		if err := ctx.Err(); err != nil {
			return FileResult{}, err
		}
		if err := send(encoded[i:min(i+chunkSize, len(encoded))]); err != nil {
			return FileResult{}, err
		}
	}
	return FileResult{Seconds: seconds, InHz: sr, OutHz: outRate, Elapsed: float64(time.Since(start)) / 1e6}, nil
}

// Seed-VC remains an external installation with its own Python environment
// and model cache. Paths are provided by the operator when launching the app.
func seedScript(accent bool) string {
	if accent {
		return "inference_v2.py"
	}
	return "inference.py"
}

func seedConfig(accent bool) (dir, python string, err error) {
	dir = os.Getenv("VOICEMORPH_SEED_VC_DIR")
	python = os.Getenv("VOICEMORPH_SEED_VC_PYTHON")
	if dir == "" || python == "" {
		return "", "", errors.New("请先配置本机 Seed-VC，见 docs/neural-setup.md")
	}
	dir, err = filepath.Abs(dir)
	if err != nil {
		return "", "", err
	}
	python, err = filepath.Abs(python)
	if err != nil {
		return "", "", err
	}
	for _, path := range []string{filepath.Join(dir, seedScript(accent)), python} {
		info, statErr := os.Stat(path)
		if statErr != nil || !info.Mode().IsRegular() {
			return "", "", errors.New("Seed-VC 路径无效，见 docs/neural-setup.md")
		}
	}
	return dir, python, nil
}

func convertSeed(ctx context.Context, source []float32, sourceRate int, ref []float32, refRate int, accent bool) ([]float32, int, error) {
	if err := ctx.Err(); err != nil {
		return nil, 0, err
	}
	dir, python, err := seedConfig(accent)
	if err != nil {
		if accent {
			return nil, 0, errors.New("请先配置本机 Seed-VC v2，见 docs/neural-setup.md")
		}
		return nil, 0, err
	}
	temp, err := os.MkdirTemp("", "voicemorph-seed-")
	if err != nil {
		return nil, 0, err
	}
	defer os.RemoveAll(temp)
	sourcePath := filepath.Join(temp, "source.wav")
	refPath := filepath.Join(temp, "reference.wav")
	outDir := filepath.Join(temp, "output")
	for _, clip := range []struct {
		path string
		pcm  []float32
		rate int
	}{{sourcePath, source, sourceRate}, {refPath, ref, refRate}} {
		if err := ctx.Err(); err != nil {
			return nil, 0, err
		}
		wav := engine.EncodeWAV(clip.pcm, clip.rate)
		if err := ctx.Err(); err != nil {
			return nil, 0, err
		}
		if err := os.WriteFile(clip.path, wav, 0600); err != nil {
			return nil, 0, err
		}
	}
	if err := ctx.Err(); err != nil {
		return nil, 0, err
	}
	args := []string{seedScript(accent), "--source", sourcePath, "--target", refPath, "--output", outDir,
		"--diffusion-steps", "30", "--length-adjust", "1.0"}
	if accent {
		args = append(args, "--convert-style", "true", "--intelligibility-cfg-rate", "0.7", "--similarity-cfg-rate", "0.7")
	} else {
		args = append(args, "--inference-cfg-rate", "0.7", "--f0-condition", "False", "--fp16", "False")
	}
	cmd := exec.CommandContext(ctx, python, args...)
	cmd.Dir = dir
	// Require a prewarmed Hugging Face cache; these library settings are not
	// a network sandbox for the externally installed Python code.
	cmd.Env = append(cmd.Environ(), "HF_HUB_OFFLINE=1", "TRANSFORMERS_OFFLINE=1")
	logPath := filepath.Join(temp, "inference.log")
	logFile, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0600)
	if err != nil {
		return nil, 0, err
	}
	cmd.Stdout, cmd.Stderr = logFile, logFile
	runErr := cmd.Run()
	_ = logFile.Close()
	if runErr != nil {
		if ctx.Err() != nil {
			return nil, 0, ctx.Err()
		}
		var logBytes []byte
		if f, openErr := os.Open(logPath); openErr == nil {
			if info, statErr := f.Stat(); statErr == nil && info.Size() > 1600 {
				_, _ = f.Seek(-1600, io.SeekEnd)
			}
			logBytes, _ = io.ReadAll(io.LimitReader(f, 1600))
			_ = f.Close()
		}
		detail := strings.TrimSpace(strings.ToValidUTF8(string(logBytes), ""))
		detail = strings.ReplaceAll(detail, temp, "[临时目录]")
		return nil, 0, fmt.Errorf("Seed-VC 运行失败，请检查 Python 环境，并在应用外预先下载所需模型。%s", detail)
	}
	if err := ctx.Err(); err != nil {
		return nil, 0, err
	}
	files, err := filepath.Glob(filepath.Join(outDir, "vc_*.wav"))
	if err != nil || len(files) != 1 {
		return nil, 0, errors.New("Seed-VC 未生成唯一的输出文件")
	}
	expectedSeconds := float64(len(source)) / float64(sourceRate)
	pcm, rate, err := readSeedOutput(ctx, files[0], expectedSeconds, accent)
	if err != nil || !accent {
		return pcm, rate, err
	}
	pcm, err = alignAccentTiming(ctx, source, sourceRate, pcm, rate)
	return pcm, rate, err
}

func readSeedOutput(ctx context.Context, path string, expectedSeconds float64, accent bool) ([]float32, int, error) {
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() {
		return nil, 0, errors.New("Seed-VC 输出不是普通音频文件")
	}
	if info.Size() > maxSeedOutputBytes {
		return nil, 0, errors.New("Seed-VC 输出文件过大")
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, 0, err
	}
	defer f.Close()
	if info, err = f.Stat(); err != nil || !info.Mode().IsRegular() {
		return nil, 0, errors.New("Seed-VC 输出不是普通音频文件")
	}
	if err := ctx.Err(); err != nil {
		return nil, 0, err
	}
	raw, err := io.ReadAll(io.LimitReader(f, maxSeedOutputBytes+1))
	if err != nil {
		return nil, 0, err
	}
	if len(raw) > maxSeedOutputBytes {
		return nil, 0, errors.New("Seed-VC 输出文件过大")
	}
	if err := ctx.Err(); err != nil {
		return nil, 0, err
	}
	pcm, sr, err := engine.DecodeWAV(raw)
	if err != nil || len(pcm) == 0 || sr != seedSampleRate {
		return nil, 0, errors.New("Seed-VC 输出音频无效")
	}
	// Keep length-adjust at 1.0. Allow some framing/padding difference while
	// rejecting unexpectedly short or unrelated output from a bad runner.
	outputSeconds := float64(len(pcm)) / float64(sr)
	drift := math.Abs(outputSeconds - expectedSeconds)
	if (!accent && drift > max(2, expectedSeconds*0.05)) ||
		(accent && (outputSeconds < expectedSeconds*0.8 || outputSeconds > expectedSeconds*1.2)) {
		return nil, 0, errors.New("Seed-VC 输出音频无效：时长与源音频不符")
	}
	for _, v := range pcm {
		if math.IsNaN(float64(v)) || math.IsInf(float64(v), 0) {
			return nil, 0, errors.New("Seed-VC 输出包含无效采样")
		}
	}
	if err := ctx.Err(); err != nil {
		return nil, 0, err
	}
	return pcm, sr, nil
}
