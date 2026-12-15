import { expect, test } from "bun:test";
import { bridge } from "../src/bridge";
import type { Params } from "../src/mygo";
import { createParamWriter } from "../src/param-writer";

function gatedWriter() {
  const writes: (PromiseWithResolvers<void> & { params: Params })[] = [];
  const errors: boolean[] = [];
  const submit = createParamWriter(p => {
    const call = { params: p, ...Promise.withResolvers<void>() };
    writes.push(call);
    return call.promise;
  }, failed => errors.push(failed));
  return { writes, errors, submit };
}

test("a slow preset cannot overwrite a later take; only the last queued snapshot is sent", async () => {
  const { params, presets } = await bridge.getState();
  const { writes, submit } = gatedWriter();
  const preset = presets.find(p => p.id === "studio-narration")!.params;
  submit(preset);
  submit({ ...params, pitch: 0.5 });
  params.eqPre[0] = 3;
  params.eqPost[1] = -2;
  const take = structuredClone(params);
  submit(params);
  params.eqPre[0] = params.eqPost[1] = 0;
  expect(writes.map(w => w.params)).toEqual([preset]);
  writes[0]!.resolve();
  await Promise.resolve();
  expect(writes.map(w => w.params)).toEqual([preset, take]);
  writes[1]!.resolve();
});

test("a rejected stale write does not block the latest; only current failures need a retry", async () => {
  const { params } = await bridge.getState();
  const { writes, errors, submit } = gatedWriter();
  submit(params);
  submit({ ...params, bypass: true });
  writes[0]!.reject(new Error("stale"));
  await Promise.resolve();
  expect(writes[1]!.params.bypass).toBe(true);
  expect(errors).toEqual([]);
  writes[1]!.reject(new Error("not applied"));
  await Promise.resolve();
  expect(errors).toEqual([true]);
  submit(writes[1]!.params);
  writes[2]!.resolve();
  await Promise.resolve();
  expect(errors).toEqual([true, false]);
});

test("preset cancels a debounced edit, and a later edit waits for in-flight IPC", async () => {
  const { params } = await bridge.getState();
  const { writes, submit } = gatedWriter();
  submit({ ...params, pitch: 0.9 }, 5);
  submit(params);
  submit({ ...params, pitch: 0.1 }, 5);
  submit({ ...params, pitch: 0.2 }, 5);
  await Bun.sleep(20);
  expect(writes.map(w => w.params.pitch)).toEqual([0]);
  writes[0]!.resolve();
  await Promise.resolve();
  expect(writes.map(w => w.params.pitch)).toEqual([0, 0.2]);
  writes[1]!.resolve();
});
