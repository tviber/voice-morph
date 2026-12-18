import { encodeWav16 } from "./pcm";

export const MAX_SECONDS = 600;
export const MAX_REFERENCE_SECONDS = 30;

export function validateDuration(seconds: number, reference: boolean) {
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("音频为空。");
  if (reference && (seconds < 3 || seconds > MAX_REFERENCE_SECONDS)) {
    throw new Error("参考音频需要 3–30 秒。");
  }
  if (!reference && seconds > MAX_SECONDS) throw new Error("音频长度不能超过 10 分钟。");
}

export async function decodeFile(file: File, reference = false): Promise<Uint8Array> {
  if (file.size > 75 * 1024 * 1024) throw new Error("文件不能超过 75 MB。");
  // Decode into mono PCM at a predictable sample rate for both processors.
  const context = new OfflineAudioContext(1, 1, 48000);
  let audio: AudioBuffer;
  try {
    audio = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error("无法读取此音频格式。请尝试 WAV、MP3 或 M4A。");
  }
  validateDuration(audio.duration, reference);
  const mono = new Float32Array(audio.length);
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    for (let i = 0; i < mono.length; i++) mono[i] = mono[i]! + samples[i]! / audio.numberOfChannels;
  }
  return encodeWav16(mono, audio.sampleRate);
}
