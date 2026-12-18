import { encodeWav16 } from "./pcm";

export const MAX_SECONDS = 600;
export const MAX_REFERENCE_SECONDS = 25;
export const PREVIEW_SECONDS = 12;
const MAX_FILE_BYTES = 75 * 1024 * 1024;

export function validateDuration(seconds: number, reference: boolean) {
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("音频为空。");
  if (reference && (seconds < 3 || seconds > MAX_REFERENCE_SECONDS)) {
    throw new Error(`参考音频须为 3–${MAX_REFERENCE_SECONDS} 秒。`);
  }
  if (!reference && seconds > MAX_SECONDS) throw new Error("请选择 10 分钟以内的音频。");
}

export function validateFile(file: Pick<File, "size">) {
  if (!file.size) throw new Error("文件为空。");
  if (file.size > MAX_FILE_BYTES) throw new Error("请选择 75 MB 以内的文件。");
}

export function outputFilename(name: string, mode: "child" | "neural" | "neural-accent", preview: boolean) {
  const stem = name.replace(/\.[^.]+$/, "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim().slice(0, 96).replace(/[. ]+$/, "");
  return `${stem || "VoiceMorph"}-${mode === "child" ? "童声" : mode === "neural-accent" ? (preview ? "口音试听" : "口音转换") : preview ? "音色试听" : "音色转换"}.wav`;
}

export function audioBlob(wav: Uint8Array) {
  return new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" });
}

export async function decodeFile(file: File, reference = false, preview = false, signal?: AbortSignal): Promise<Uint8Array> {
  validateFile(file);
  signal?.throwIfAborted();
  let audio: AudioBuffer;
  try {
    const bytes = await file.arrayBuffer();
    signal?.throwIfAborted();
    const context = new OfflineAudioContext(1, 1, 48000);
    audio = await context.decodeAudioData(bytes);
  } catch {
    signal?.throwIfAborted();
    throw new Error("音频无法打开。请换成 WAV 或 MP3。");
  }
  signal?.throwIfAborted();
  validateDuration(audio.duration, reference);
  const frames = preview && !reference
    ? Math.min(audio.length, PREVIEW_SECONDS * audio.sampleRate) : audio.length;
  const mono = new Float32Array(frames);
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    for (let i = 0; i < frames; i++) mono[i] = mono[i]! + samples[i]! / audio.numberOfChannels;
  }
  return encodeWav16(mono, audio.sampleRate);
}
