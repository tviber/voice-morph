import type { Params } from "./mygo";

// MyGo dispatches calls on separate goroutines. Send only one snapshot at a
// time, replacing any waiting edit with the most recent user action.
export function createParamWriter(
  write: (p: Params) => Promise<void>,
  showError: (failed: boolean) => void,
) {
  let pending: Params | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;

  async function flush() {
    timer = undefined;
    if (busy) return;
    busy = true;
    try {
      while (pending && timer === undefined) {
        const snapshot = pending;
        pending = undefined;
        let failed = false;
        try {
          await write(snapshot);
        } catch {
          failed = true;
        }
        if (!pending) showError(failed);
      }
    } finally {
      busy = false;
    }
  }

  return (params: Params, delayMs = 0) => {
    pending = structuredClone(params);
    clearTimeout(timer);
    if (delayMs) timer = setTimeout(flush, delayMs);
    else void flush();
  };
}
