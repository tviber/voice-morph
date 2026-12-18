import { Channel, isMyGo } from "mygo-runtime";
import { Morpher } from "./mygo";
import { b64Encode, b64ToBytes } from "./pcm";

export type Mode = "child" | "neural" | "neural-accent";
export const inApp = isMyGo();

export async function processAudio(jobID: string, source: Uint8Array, reference: Uint8Array | undefined, mode: Mode) {
  if (!inApp) throw new Error("请在 VoiceMorph 桌面应用中处理音频。");
  const parts: ArrayBuffer[] = [];
  const chunks = new Channel<string>(chunk => parts.push(b64ToBytes(chunk).buffer as ArrayBuffer));
  const metadata = await Morpher.processPresetFile(jobID, b64Encode(source), reference ? b64Encode(reference) : "", mode, chunks);
  const blob = new Blob(parts, { type: "audio/wav" });
  if (blob.size <= 44) throw new Error("处理结果为空。");
  return { blob, metadata };
}
