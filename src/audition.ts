import type { Params, Preset } from "./mygo";

export const MAX_COMPARE_FRAMES = 30 * 48000;
export type Take = { wav: Uint8Array; level: number; params?: Params };

// These are always our own mono PCM16 WAVs, never an arbitrary file header.
export function take(wav: Uint8Array, params?: Params): Take {
  const pcm = new DataView(wav.buffer, wav.byteOffset + 44, wav.byteLength - 44);
  let energy = 0;
  for (let i = 0; i < pcm.byteLength; i += 2) {
    const v = pcm.getInt16(i, true);
    energy += v * v;
  }
  return { wav, params, level: Math.sqrt(energy / (pcm.byteLength / 2)) };
}

// Attenuate the louder takes to the quietest non-silent one. Leave the
// rendered data untouched for export and for switching matching off.
export function matchLevel(selected: Take, takes: Take[]): Uint8Array {
  const target = Math.min(...takes.map(t => t.level || Infinity));
  if (selected.level <= target) return selected.wav;
  const copy = selected.wav.slice();
  const pcm = new DataView(copy.buffer, 44);
  const gain = target / selected.level;
  for (let i = 0; i < pcm.byteLength; i += 2) {
    pcm.setInt16(i, Math.round(pcm.getInt16(i, true) * gain), true);
  }
  return copy;
}

export function matchingPreset(params: Params, presets: Preset[]) {
  return presets.find(p => (Object.keys(params) as (keyof Params)[]).every(key => {
    const a = params[key], b = p.params[key];
    return a === b || (Array.isArray(a) && Array.isArray(b) &&
      a.length === b.length && a.every((gain, i) => gain === b[i]));
  }));
}
