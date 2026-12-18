import { audioBlob, decodeFile, MAX_REFERENCE_SECONDS, outputFilename, PREVIEW_SECONDS, validateFile } from "./audio-file";
import { inApp, processAudio, type Mode } from "./bridge";
import { Morpher } from "./mygo";

const el = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const sourceInput = el<HTMLInputElement>("#source");
const referenceInput = el<HTMLInputElement>("#reference");
const accentInput = el<HTMLInputElement>("#accent");
const process = el<HTMLButtonElement>("#process");
const preview = el<HTMLButtonElement>("#preview");
const status = el("#status");
const cancel = el<HTMLButtonElement>("#cancel");
const player = el<HTMLAudioElement>("#player");
const download = el<HTMLAnchorElement>("#download");
const result = el("#result");
const zone = el("#source-zone");
const audition = { source: el<HTMLButtonElement>("#listen-source"), output: el<HTMLButtonElement>("#listen-output") };
const modes = [...document.querySelectorAll<HTMLInputElement>('input[name="mode"]')];
type Job = { id: string; control: AbortController; bridgeStarted: boolean };
type Track = keyof typeof audition;
let source: File | undefined;
let reference: File | undefined;
let job: Job | undefined;
let urls: Record<Track, string> | undefined;
let track: Track = "output";
let pending: { time: number; resume: boolean } | undefined;
let trackEpoch = 0;
let neuralConfigured = false;
let accentConfigured = false;
let probing = inApp;

function mode(): Mode {
  if (modes.find(input => input.checked)?.value !== "neural") return "child";
  return accentInput.checked ? "neural-accent" : "neural";
}

function configured(selected: Mode) {
  return selected === "child" || (selected === "neural-accent" ? accentConfigured : neuralConfigured);
}

function message(text: string, error = false) {
  status.textContent = text;
  status.classList.toggle("error", error);
}

function resetPlayback() {
  trackEpoch++;
  pending = undefined;
  player.onloadedmetadata = null;
  player.pause();
  player.removeAttribute("src");
  player.load();
}

function clearResult() {
  resetPlayback();
  download.removeAttribute("href");
  if (urls) Object.values(urls).forEach(url => URL.revokeObjectURL(url));
  urls = undefined;
  result.hidden = true;
}

function listen(next: Track, initial = false) {
  if (!urls || (!initial && track === next)) return;
  const url = urls[next];
  const position = initial ? { time: 0, resume: false }
    : pending ?? { time: Number.isFinite(player.currentTime) ? player.currentTime : 0, resume: !player.paused && !player.ended };
  const epoch = ++trackEpoch;
  pending = position;
  track = next;
  for (const name of ["source", "output"] as const) audition[name].setAttribute("aria-pressed", String(name === track));
  player.pause();
  player.onloadedmetadata = () => {
    if (epoch !== trackEpoch || player.currentSrc !== url) return;
    pending = undefined;
    const duration = Number.isFinite(player.duration) ? player.duration : position.time;
    player.currentTime = Math.min(position.time, duration);
    if (position.resume && position.time < duration) void player.play().catch(() => {});
  };
  player.src = url;
  player.load();
}

function refresh() {
  const selected = mode();
  const neural = selected !== "child";
  const ready = inApp && !!source && configured(selected) && (!neural || !!reference);
  el("#reference-wrap").hidden = !neural;
  el("#source-name").textContent = source?.name ?? "打开音频";
  el("#source-hint").textContent = source ? "点击或拖入文件更换" : "选择或拖入音频 · 最长 10 分钟";
  el("#reference-name").textContent = reference?.name ?? `选择 3–${MAX_REFERENCE_SECONDS} 秒参考音频`;
  process.disabled = preview.disabled = !!job || !ready;
  process.textContent = neural ? "处理整段" : "开始处理";
  preview.textContent = `试听前 ${PREVIEW_SECONDS} 秒`;
  process.hidden = !!job;
  preview.hidden = !!job || !neural;
  cancel.hidden = !job;
  cancel.disabled = !!job?.control.signal.aborted;
  sourceInput.disabled = referenceInput.disabled = !!job;
  modes.forEach(input => input.disabled = !!job);
  accentInput.disabled = !!job || !inApp || probing || !accentConfigured;
  el("#accent-note").hidden = !inApp || probing || accentConfigured;
  el("#neural-note").textContent = !inApp ? "请在桌面应用中使用。"
    : probing ? "正在检查 Seed-VC…"
    : configured(selected) ? "请选择本人或已获授权的声音。"
    : "未找到 Seed-VC。请配置后重启 VoiceMorph。";
}

function choose(file: File | undefined, isReference = false) {
  if (!file || job) return;
  try { validateFile(file); }
  catch (error) { message(error instanceof Error ? error.message : "无法打开文件。", true); return; }
  if (isReference) reference = file;
  else source = file;
  clearResult();
  message("");
  refresh();
}

sourceInput.onchange = () => {
  choose(sourceInput.files?.[0]);
  sourceInput.value = "";
};
referenceInput.onchange = () => {
  choose(referenceInput.files?.[0], true);
  referenceInput.value = "";
};
[...modes, accentInput].forEach(input => input.addEventListener("change", () => {
  clearResult();
  message("");
  refresh();
}));
zone.ondragover = event => {
  event.preventDefault();
  if (!job) zone.classList.add("drag");
};
zone.ondragleave = () => zone.classList.remove("drag");
zone.ondrop = event => {
  event.preventDefault();
  zone.classList.remove("drag");
  choose(event.dataTransfer?.files[0]);
};

async function render(sample: boolean) {
  const selected = source;
  const selectedMode = mode();
  const selectedReference = reference;
  if (!inApp || !selected || job || (!configured(selectedMode) || (selectedMode !== "child" && !selectedReference))) return;
  const current: Job = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, control: new AbortController(), bridgeStarted: false };
  job = current;
  const signal = current.control.signal;
  clearResult();
  message("正在读取音频…");
  refresh();
  try {
    const wav = await decodeFile(selected, false, sample, signal);
    const target = selectedMode !== "child" && selectedReference
      ? await decodeFile(selectedReference, true, false, signal) : undefined;
    signal.throwIfAborted();
    message(selectedMode === "child" ? "正在生成童声…"
      : selectedMode === "neural-accent" ? (sample ? "正在生成口音试听…" : "正在转换整段口音…")
        : sample ? "正在转换试听片段…" : "正在转换整段音频…");
    current.bridgeStarted = true;
    const { blob, metadata } = await processAudio(current.id, wav, target, selectedMode);
    signal.throwIfAborted();
    urls = { source: URL.createObjectURL(sample ? audioBlob(wav) : selected), output: URL.createObjectURL(blob) };
    download.href = urls.output;
    download.download = outputFilename(selected.name, selectedMode, sample);
    download.textContent = sample ? "下载试听 WAV" : "下载 WAV";
    el("#result-title").textContent = selectedMode === "neural-accent" ? (sample ? "口音试听" : "口音转换") : sample ? "试听片段" : "处理结果";
    el("#result-info").textContent = `${sample ? "源片段" : "原音"} ${metadata.seconds.toFixed(1)} 秒 · 输出 ${metadata.outHz / 1000} kHz 单声道 WAV`;
    result.hidden = false;
    listen("output", true);
    message("");
  } catch (error) {
    if (!signal.aborted) message(error instanceof Error ? error.message : "处理失败，请重试。", true);
  } finally {
    if (signal.aborted) message("已取消。");
    job = undefined;
    refresh();
  }
}

process.onclick = () => void render(false);
preview.onclick = () => void render(true);
cancel.onclick = () => {
  const current = job;
  if (!current || current.control.signal.aborted) return;
  current.control.abort();
  message("正在取消…");
  refresh();
  if (current.bridgeStarted) {
    void Morpher.cancelProcessing(current.id).catch(() => {
      if (job === current) message("正在结束当前处理，不会保存这次结果。");
    });
  }
};
audition.source.onclick = () => listen("source");
audition.output.onclick = () => listen("output");

window.addEventListener("pagehide", clearResult);
refresh();
if (inApp) {
  void Promise.allSettled([Morpher.neuralAvailable(), Morpher.neuralAccentAvailable()]).then(([voice, accent]) => {
    neuralConfigured = voice.status === "fulfilled" && voice.value;
    accentConfigured = accent.status === "fulfilled" && accent.value;
    probing = false;
    refresh();
  });
} else {
  message("请在 VoiceMorph 桌面应用中处理音频。");
}
