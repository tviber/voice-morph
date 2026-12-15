import { expect, test } from "bun:test";
import { Comparison, matchLevel, matchingPreset, take } from "../src/audition";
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

test("a nonzero noise floor is neither a reference nor boosted", () => {
  const noise = clip(0.0001), speech = clip(0.5), quieter = clip(0.25);
  expect(noise.level).toBeGreaterThan(0);
  expect(matchLevel(speech, [speech, noise])).toBe(speech.wav);
  expect(matchLevel(noise, [speech, noise])).toBe(noise.wav);
  const matched = matchLevel(speech, [noise, speech, quieter]);
  expect(Math.abs(take(matched).level - quieter.level)).toBeLessThan(1);
});

test("even a valid quiet reference cannot reduce speech by more than 12 dB", () => {
  const quiet = clip(0.005), speech = clip(0.5);
  const matched = matchLevel(speech, [speech, quiet]);
  expect(20 * Math.log10(take(matched).level / speech.level)).toBeCloseTo(-12, 2);
  expect(matchLevel(quiet, [speech, quiet])).toBe(quiet.wav);
});

test("promoting B replaces A, frees B and invalidates previews but not exported PCM", async () => {
  const original = clip(0.8), a = clip(0.25), b = clip(0.5);
  const { params } = await bridge.getState();
  const candidate = { ...b, params };
  const pair = new Comparison(original, a).withB(candidate);
  const { raw, preview } = pair.audio(candidate, true);
  expect(preview).not.toBe(raw);
  expect(pair.audio(candidate, false).preview).toBe(raw);
  expect(pair.audio(candidate, true).preview).toBe(preview);
  const promoted = pair.promoteB();
  expect(promoted.A).toBe(candidate);
  expect(promoted.B).toBeUndefined();
  const audio = promoted.audio(promoted.A, true);
  expect(audio.preview).toBe(audio.raw); // quiet A no longer sets the reference
  expect(new Uint8Array(await audio.raw.arrayBuffer())).toEqual(b.wav);
  const next = promoted.withB(clip(0.4));
  expect(next.original).toBe(original);
  expect(next.A.params).toBe(params);
  expect(next.B).toBeDefined();
  expect(next.audio(next.A, true).preview).not.toBe(next.audio(next.A, true).raw);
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
