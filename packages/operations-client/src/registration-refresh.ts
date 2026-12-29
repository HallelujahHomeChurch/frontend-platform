// Resource owners handle errors and check signal.aborted before publishing results.
// Writes and interactive access checks never enter this queue.
type Read = (signal: AbortSignal) => Promise<void>;
export const registrationRefresh = {
  stableMs: 60_000,
  pendingMs: 10_000,
  monitorMs: 5_000,
  renewBeforeMs: 15_000,
  delay(failures: number, retryAfterMs = 0) {
    return Math.max(retryAfterMs, Math.min(120_000, 5_000 * 2 ** failures));
  },
} as const;

export function createRegistrationRefresh() {
  const pending = new Map<string, {at: number; read: Read}>();
  const active = new Map<string, {controller: AbortController; result: Promise<void>}>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  function arm() {
    clearTimeout(timer);
    let earliest = Infinity;
    for (const [key, job] of pending) {
      if (!active.has(key)) earliest = Math.min(earliest, job.at);
    }
    if (earliest < Infinity) timer = setTimeout(() => {
      const now = Date.now();
      for (const [key, job] of [...pending]) {
        if (pending.get(key) === job && job.at <= now && !active.has(key)) void run(key, job.read);
      }
      arm();
    }, Math.max(0, earliest - Date.now()));
  }

  function run(key: string, read: Read): Promise<void> {
    const current = active.get(key);
    if (current) return current.result;
    pending.delete(key);
    const controller = new AbortController();
    const result = (async () => read(controller.signal))().finally(() => {
      if (active.get(key)?.controller === controller) {
        active.delete(key);
        arm();
      }
    });
    active.set(key, {controller, result});
    arm();
    return result;
  }

  function invalidate(key: string) {
    pending.delete(key);
    const current = active.get(key);
    active.delete(key);
    current?.controller.abort();
    arm();
  }

  return {
    run, invalidate,
    schedule(key: string, delayMs: number, read: Read) {
      pending.set(key, {at: Date.now() + delayMs, read});
      arm();
    },
    clear() {
      pending.clear();
      for (const key of [...active.keys()]) invalidate(key);
      clearTimeout(timer);
    },
  };
}
