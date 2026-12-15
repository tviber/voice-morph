import { expect, test } from "bun:test";
import { matchLevel, matchingPreset, take } from "../src/audition";
import { encodeWav16 } from "../src/pcm";
import { bridge } from "../src/bridge";

function clip(amplitude: number) {
  const samples = new Float32Array([0, amplitude, -amplitude, 0, amplitude / 2]);
  return take(encodeWav16(samples, 48000));
}

test("RMS matching only attenuates playback and never rewrites exported PCM", () => {
  const original = clip(0.8), a = clip(0.25), b = clip(0.65);
  const unchanged = original.wav.slice();
  const tracks = [original, a, b];
  for (const track of tracks) {
    const matched = matchLevel(track, tracks);
    expect(Math.abs(take(matched).level - a.level)).toBeLessThan(1);
    expect(matched.slice(0, 44)).toEqual(track.wav.slice(0, 44));
  }
  expect(original.wav).toEqual(unchanged);
  expect(matchLevel(a, tracks)).toBe(a.wav);
});

test("silence does not mute other takes or trigger division by zero", () => {
  const silent = clip(0), speech = clip(0.3);
  expect(matchLevel(silent, [silent])).toBe(silent.wav);
  expect(matchLevel(silent, [silent, speech])).toBe(silent.wav);
  expect(matchLevel(speech, [silent, speech])).toBe(speech.wav);
});

test("applying snapshots recognizes exact presets, including both EQ stages", async () => {
  const { presets } = await bridge.getState();
  const p = presets.find(p => p.id === "warm-lecture")!;
  const snapshot = structuredClone(p.params);
  expect(matchingPreset(snapshot, presets)).toBe(p);
  snapshot.eqPre[3] = 2;
  expect(matchingPreset(snapshot, presets)).toBeUndefined();
  snapshot.eqPre[3] = 0;
  snapshot.eqPost[3] = -2;
  expect(matchingPreset(snapshot, presets)).toBeUndefined();
});
