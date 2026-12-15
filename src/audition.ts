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

// Whole-clip RMS in signed PCM16 units. Ignore signal near the noise floor;
// a quiet but valid take still shouldn't pull speech down by more than 12 dB.
const MIN_REFERENCE = 32768 * 10 ** (-55 / 20);
const MIN_GAIN = 10 ** (-12 / 20);

export function matchLevel(selected: Take, takes: Take[]): Uint8Array {
  const target = Math.min(...takes.map(t => t.level >= MIN_REFERENCE ? t.level : Infinity));
  if (!(selected.level > target)) return selected.wav;
  const copy = selected.wav.slice();
  const pcm = new DataView(copy.buffer, 44);
  const gain = Math.max(MIN_GAIN, target / selected.level);
  for (let i = 0; i < pcm.byteLength; i += 2) {
    pcm.setInt16(i, Math.round(pcm.getInt16(i, true) * gain), true);
  }
  return copy;
}

function wavBlob(wav: Uint8Array) {
  return new Blob([wav as Uint8Array<ArrayBuffer>], { type: "audio/wav" });
}

// A matched preview depends on all the takes. Replacing B or promoting it
// starts a new set, so repeated switching is cheap and stale levels expire.
export class Comparison {
  private readonly blobs = new Map<Take, { raw: Blob; matched?: Blob }>();

  constructor(readonly original: Take, readonly A: Take, readonly B?: Take) {}

  withB(next: Take) {
    return new Comparison(this.original, this.A, next);
  }

  promoteB() {
    return this.B ? new Comparison(this.original, this.B) : this;
  }

  audio(track: Take, match: boolean) {
    let audio = this.blobs.get(track);
    if (!audio) {
      audio = { raw: wavBlob(track.wav) };
      this.blobs.set(track, audio);
    }
    if (match && !audio.matched) {
      const { original, A, B } = this;
      const wav = matchLevel(track, B ? [original, A, B] : [original, A]);
      audio.matched = wav === track.wav ? audio.raw : wavBlob(wav);
    }
    return { raw: audio.raw, preview: match && audio.matched ? audio.matched : audio.raw };
  }
}

export function matchingPreset(params: Params, presets: Preset[]) {
  return presets.find(p => (Object.keys(params) as (keyof Params)[]).every(key => {
    const a = params[key], b = p.params[key];
    return a === b || (Array.isArray(a) && Array.isArray(b) &&
      a.length === b.length && a.every((gain, i) => gain === b[i]));
  }));
}
