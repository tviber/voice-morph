import { Channel } from "mygo-runtime";
import { bridge, inApp } from "./bridge";
import { Comparison, MAX_COMPARE_FRAMES, matchingPreset, take } from "./audition";
import { b64Encode, b64ToBytes, encodeWav16 } from "./pcm";
import type { Messages } from "./locales";
import type { Params, Preset } from "./mygo";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
type Slot = "original" | "A" | "B";

async function decode(file: File) {
  const raw = await file.arrayBuffer();
  const ac = new OfflineAudioContext(1, 1, 48000);
  const buf = await ac.decodeAudioData(raw);
  if (buf.numberOfChannels === 1) return buf.getChannelData(0);
  const off = new OfflineAudioContext(1, buf.length, 48000);
  const node = off.createBufferSource();
  node.buffer = buf;
  node.connect(off.destination);
  node.start();
  return (await off.startRendering()).getChannelData(0);
}

async function render(wav: Uint8Array, params: Params, text: () => Messages) {
  const parts: ArrayBuffer[] = [];
  const chunks = new Channel<string>(chunk => parts.push(b64ToBytes(chunk).buffer as ArrayBuffer));
  await bridge.processFile(b64Encode(wav), params, chunks);
  const blob = new Blob(parts, { type: "audio/wav" });
  // Both encoders produce the same header and exactly the input frame count.
  if (blob.size !== wav.byteLength || blob.size <= 44) throw new Error(text().fileEmpty());
  return blob;
}

export function bindFiles(ui: {
  text(): Messages;
  params(): Params;
  presets: Preset[];
  apply(params: Params): void;
}) {
  const zone = $("#dropzone");
  const input = $<HTMLInputElement>("#file-input");
  const result = $("#file-result");
  const player = $<HTMLAudioElement>("#result-player");
  const download = $<HTMLAnchorElement>("#download");
  const renderB = $<HTMLButtonElement>("#render-b");
  const promoteB = $<HTMLButtonElement>("#promote-b");
  const apply = $<HTMLButtonElement>("#apply-take");
  const match = $<HTMLInputElement>("#match");
  const buttons = { original: $("#original"), A: $("#take-a"), B: $<HTMLButtonElement>("#take-b") };
  const status = $("#file-status");
  const name = $("#file-name");
  let comparison: Comparison | undefined;
  let selected: Slot = "A";
  let pending: { discarded: boolean } | undefined;
  let monitoring = false;
  let error = "";

  function refresh() {
    const t = ui.text();
    status.textContent = pending?.discarded ? t.finishing()
      : pending ? t.processing() : error ? t.fileError(error)
      : monitoring ? t.stopToRender() : !result.hidden && !comparison ? t.longFile() : "";
    status.hidden = !status.textContent;
    zone.setAttribute("aria-disabled", String(!!pending || monitoring));
    renderB.disabled = !!pending || monitoring;
    promoteB.disabled = !!pending || !comparison?.B;
    $("#compare").hidden = $("#take-details").hidden = $("#take-actions").hidden = !comparison;
    apply.hidden = !comparison || selected === "original";
    if (!comparison) return;
    renderB.textContent = comparison.B ? t.replaceB() : t.renderB();
    buttons.B.disabled = !comparison.B;
    for (const [slot, button] of Object.entries(buttons)) {
      button.classList.toggle("on", slot === selected);
      button.setAttribute("aria-pressed", String(slot === selected));
    }
    const p = comparison[selected]?.params;
    const preset = p && matchingPreset(p, ui.presets);
    const title = preset ? (document.documentElement.lang === "en" ? preset.name : preset.nameZh) : t.customVoice();
    $("#take-name").textContent = p ? selected + " · " + (p.bypass ? t.bypassing() : title) : t.original();
    apply.textContent = t.applyTake(selected);
  }

  function release() {
    player.pause();
    if (player.src) URL.revokeObjectURL(player.src);
    if (download.href) URL.revokeObjectURL(download.href);
    player.removeAttribute("src");
    download.removeAttribute("href");
  }

  function playSource(raw: Blob, preview: Blob, keepPosition: boolean) {
    const position = keepPosition && !player.ended ? player.currentTime : 0;
    const resume = keepPosition && !player.paused;
    release();
    download.href = URL.createObjectURL(raw);
    download.download = comparison ? "voicemorph-" + selected + ".wav" : "voicemorph.wav";
    player.src = URL.createObjectURL(preview);
    player.currentTime = position;
    if (resume) void player.play().catch(() => {}); // a rapid second switch cancels play()
    refresh();
  }

  function select(slot: Slot, keepPosition = true) {
    const track = comparison?.[slot];
    if (!track || !comparison) return;
    selected = slot;
    const { raw, preview } = comparison.audio(track, match.checked);
    playSource(raw, preview, keepPosition);
  }

  async function process(file?: File) {
    if (monitoring || pending || (!file && !comparison)) return;
    // Capture before decoding: changing sliders or presets while a file is
    // loading must affect neither this render nor its saved EQ arrays.
    const params = structuredClone(ui.params());
    error = "";
    const job = { discarded: false };
    pending = job;
    $<HTMLButtonElement>("#monitor").disabled = true;
    refresh();
    try {
      if (!inApp) throw new Error(ui.text().fileDesktopOnly());
      const wav = file ? encodeWav16(await decode(file), 48000) : comparison!.original.wav;
      if (job.discarded) return;
      const output = await render(wav, params, ui.text);
      if (job.discarded) return;
      const short = wav.byteLength <= 44 + MAX_COMPARE_FRAMES * 2;
      const rendered = short ? take(new Uint8Array(await output.arrayBuffer()), params) : undefined;
      if (job.discarded) return;
      if (file) {
        comparison = rendered && new Comparison(take(wav), rendered);
        name.textContent = file.name;
        name.hidden = result.hidden = false;
        if (comparison) select("A", false);
        else playSource(output, output, false);
      } else if (rendered && comparison) {
        comparison = comparison.withB(rendered);
        select("B");
      }
    } catch (err) {
      if (!job.discarded) error = (err as Error).message;
    } finally {
      pending = undefined;
      $<HTMLButtonElement>("#monitor").disabled = false;
      refresh();
    }
  }

  function clear() {
    if (pending) pending.discarded = true;
    comparison = undefined;
    release();
    player.load();
    result.hidden = name.hidden = true;
    name.textContent = error = "";
    refresh();
  }

  zone.onclick = () => { if (!pending && !monitoring) input.click(); };
  zone.onkeydown = e => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); zone.click(); }
  };
  zone.ondragover = e => { e.preventDefault(); if (!pending && !monitoring) zone.classList.add("drag"); };
  zone.ondragleave = () => zone.classList.remove("drag");
  zone.ondrop = e => {
    e.preventDefault();
    zone.classList.remove("drag");
    const file = e.dataTransfer?.files[0];
    if (file) void process(file);
  };
  input.onchange = () => {
    const file = input.files?.[0];
    input.value = "";
    if (file) void process(file);
  };
  renderB.onclick = () => void process();
  promoteB.onclick = () => {
    if (pending || !comparison?.B) return;
    comparison = comparison.promoteB();
    select("A");
  };
  buttons.original.onclick = () => select("original");
  buttons.A.onclick = () => select("A");
  buttons.B.onclick = () => select("B");
  match.onchange = () => select(selected);
  apply.onclick = () => {
    const p = comparison?.[selected]?.params;
    if (p) ui.apply(p);
  };
  $("#clear-file").onclick = clear;
  window.addEventListener("pagehide", clear);

  return {
    refresh,
    monitoring(active: boolean) {
      monitoring = active;
      if (active) player.pause();
      refresh();
    },
  };
}
