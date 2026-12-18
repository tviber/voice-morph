import { decodeFile } from "./audio-file";
import { inApp, processAudio, type Mode } from "./bridge";
import { Morpher } from "./mygo";

const el = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const sourceInput = el<HTMLInputElement>("#source");
const referenceInput = el<HTMLInputElement>("#reference");
const process = el<HTMLButtonElement>("#process");
const status = el("#status");
const cancel = el<HTMLButtonElement>("#cancel");
const player = el<HTMLAudioElement>("#player");
const download = el<HTMLAnchorElement>("#download");
const result = el("#result");
const zone = el("#source-zone");
const modes = [...document.querySelectorAll<HTMLInputElement>('input[name="mode"]')];
let source: File | undefined;
let reference: File | undefined;
let busy = false;
let resultUrl: string | undefined;
let neuralAvailable = false;
let activeJob: string | undefined;
let canceled = false;

function mode(): Mode {
  return modes.find(input => input.checked)?.value === "neural" ? "neural" : "child";
}

function message(text: string, error = false) {
  status.textContent = text;
  status.classList.toggle("error", error);
}

function clearResult() {
  player.pause();
  player.removeAttribute("src");
  download.removeAttribute("href");
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = undefined;
  result.hidden = true;
}

function refresh() {
  const neural = mode() === "neural";
  el("#reference-wrap").hidden = !neural;
  el("#source-name").textContent = source?.name ?? "选择音频文件";
  el("#reference-name").textContent = reference?.name ?? "选择一段清晰的参考音频（3–30 秒）";
  process.disabled = busy || !source || (neural && (!reference || !neuralAvailable)) || !inApp;
  process.hidden = busy;
  cancel.hidden = !busy;
  sourceInput.disabled = referenceInput.disabled = busy;
  modes.forEach(input => input.disabled = busy);
  el("#neural-note").textContent = neuralAvailable
    ? "请使用本人或已获授权的声音。首次运行可能需要下载模型。"
    : "需要配置本机 Seed-VC，见 docs/neural-setup.md。";
}

function choose(file?: File) {
  if (!file || busy) return;
  source = file;
  clearResult();
  message("");
  refresh();
}

sourceInput.onchange = () => {
  choose(sourceInput.files?.[0]);
  sourceInput.value = "";
};
referenceInput.onchange = () => {
  reference = referenceInput.files?.[0];
  referenceInput.value = "";
  clearResult();
  message("");
  refresh();
};
modes.forEach(input => input.addEventListener("change", () => {
  clearResult();
  message("");
  refresh();
}));
zone.ondragover = event => {
  event.preventDefault();
  if (!busy) zone.classList.add("drag");
};
zone.ondragleave = () => zone.classList.remove("drag");
zone.ondrop = event => {
  event.preventDefault();
  zone.classList.remove("drag");
  choose(event.dataTransfer?.files[0]);
};

process.onclick = async () => {
  if (!source || busy || (mode() === "neural" && (!reference || !neuralAvailable))) return;
  const selectedMode = mode();
  const jobID = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  activeJob = jobID;
  canceled = false;
  busy = true;
  clearResult();
  message(selectedMode === "neural" ? "正在运行神经转换，首次运行可能较慢…" : "正在处理音频…");
  refresh();
  try {
    const wav = await decodeFile(source);
    const target = selectedMode === "neural" ? await decodeFile(reference!, true) : undefined;
    if (canceled) return;
    const blob = await processAudio(jobID, wav, target, selectedMode);
    if (canceled) return;
    resultUrl = URL.createObjectURL(blob);
    player.src = download.href = resultUrl;
    download.download = `voicemorph-${selectedMode}.wav`;
    result.hidden = false;
    message("处理完成。");
  } catch (error) {
    if (!canceled) message(error instanceof Error ? error.message : "处理失败，请重试。", true);
  } finally {
    if (canceled) message("处理已取消。");
    activeJob = undefined;
    busy = false;
    cancel.disabled = false;
    refresh();
  }
};

cancel.onclick = async () => {
  if (!activeJob) return;
  canceled = true;
  cancel.disabled = true;
  message("正在取消处理…");
  try {
    await Morpher.cancelProcessing(activeJob);
  } catch {
    canceled = false;
    cancel.disabled = false;
    message("无法取消，请等待处理完成。", true);
  }
};

window.addEventListener("pagehide", clearResult);
refresh();
if (inApp) {
  void Morpher.neuralAvailable().then(available => {
    neuralAvailable = available;
    refresh();
  }).catch(() => refresh());
} else {
  message("当前为网页预览，请在桌面应用中处理音频。");
}
