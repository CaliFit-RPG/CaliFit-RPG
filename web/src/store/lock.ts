/** Serializes write and sync runs. Uses Web Locks when the browser has them. */

export type LockFn = <T>(name: string, task: (signal?: AbortSignal) => Promise<T>) => Promise<T>;

export const WRITE_LOCK = "califit-write";
export const SYNC_LOCK = "califit-sync";
const LOCK_TIMEOUT_MS = 15_000;
const WRITE_ACQUIRE_TIMEOUT_MS = 8_000;
const WRITE_TASK_TIMEOUT_MS = 15_000;
const SYNC_TASK_TIMEOUT_MS = 120_000;
const ABORT_DRAIN_MS = 25;

function runWithAbortableTimeout<T>(
  task: (signal?: AbortSignal) => Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  const controller = typeof AbortController === "function" ? new AbortController() : undefined;
  let taskPromise: Promise<T>;
  try {
    taskPromise = Promise.resolve(task(controller?.signal));
  } catch (err) {
    return Promise.reject(err instanceof Error ? err : new Error(String(err)));
  }
  if (ms <= 0 || !Number.isFinite(ms)) {
    return taskPromise;
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      const err = new Error(message);
      controller?.abort(err);
      let drained = false;
      const finishReject = () => {
        if (drained) {
          return;
        }
        drained = true;
        clearTimeout(drainTimer);
        reject(err);
      };
      const drainTimer = setTimeout(finishReject, ABORT_DRAIN_MS);
      void taskPromise.then(finishReject, finishReject);
    }, ms);
    taskPromise.then(
      (value) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

type LockWaiter = {
  resolve: () => void;
  cancelled: boolean;
};

type LockQueue = {
  active: boolean;
  waiters: LockWaiter[];
};

export function createMutex(locks?: LockManager, timeoutMs = LOCK_TIMEOUT_MS): LockFn {
  const queues = new Map<string, LockQueue>();
  return async function run<T>(name: string, task: (signal?: AbortSignal) => Promise<T>): Promise<T> {
    const acquireMs =
      timeoutMs <= 0 ? 0 : name === SYNC_LOCK ? timeoutMs : Math.min(timeoutMs, WRITE_ACQUIRE_TIMEOUT_MS);
    const taskMs =
      timeoutMs <= 0
        ? 0
        : timeoutMs !== LOCK_TIMEOUT_MS
          ? timeoutMs
          : name === SYNC_LOCK
            ? SYNC_TASK_TIMEOUT_MS
            : WRITE_TASK_TIMEOUT_MS;
    if (locks) {
      const supportsOptions = typeof locks.query === "function" || locks.request.length >= 3;
      if (typeof AbortController === "function" && acquireMs > 0 && supportsOptions) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), acquireMs);
        try {
          return await locks.request(name, { signal: controller.signal }, () => {
            clearTimeout(timer);
            return runWithAbortableTimeout(task, taskMs, `lock_task_timeout:${name}`);
          });
        } finally {
          clearTimeout(timer);
        }
      }
      return locks.request(name, () => runWithAbortableTimeout(task, taskMs, `lock_task_timeout:${name}`));
    }
    let queue = queues.get(name);
    if (!queue) {
      queue = { active: false, waiters: [] };
      queues.set(name, queue);
    }
    if (queue.active) {
      await new Promise<void>((resolve, reject) => {
        const waiter: LockWaiter = {
          cancelled: false,
          resolve: () => {
            if (timer !== null) {
              clearTimeout(timer);
            }
            resolve();
          },
        };
        const timer =
          acquireMs > 0 && Number.isFinite(acquireMs)
            ? setTimeout(() => {
                waiter.cancelled = true;
                const idx = queue.waiters.indexOf(waiter);
                if (idx >= 0) {
                  queue.waiters.splice(idx, 1);
                }
                reject(new Error(`lock_acquire_timeout:${name}`));
              }, acquireMs)
            : null;
        queue.waiters.push(waiter);
      });
    } else {
      queue.active = true;
    }

    let released = false;
    const release = () => {
      if (released) {
        return;
      }
      released = true;
      while (queue.waiters.length > 0) {
        const next = queue.waiters.shift()!;
        if (!next.cancelled) {
          next.resolve();
          return;
        }
      }
      queue.active = false;
      queues.delete(name);
    };

    try {
      return await runWithAbortableTimeout(task, taskMs, `lock_task_timeout:${name}`);
    } finally {
      release();
    }
  };
}

export function browserMutex(): LockFn {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  return createMutex(locks);
}

/** Liest aktuell gehaltene Web-Lock-Namen für die Fehlerdiagnose (max. timeoutMs). */
export async function queryHeldLockNames(timeoutMs = 200): Promise<string[]> {
  if (typeof navigator === "undefined") {
    return [];
  }
  const locks = navigator.locks;
  if (!locks || typeof locks.query !== "function") {
    return [];
  }
  try {
    const state = await runWithAbortableTimeout(() => locks.query(), timeoutMs, "lock_query_timeout");
    const held = Array.isArray(state?.held) ? state.held : [];
    const names = new Set<string>();
    for (const entry of held) {
      if (entry && typeof entry.name === "string" && entry.name.length > 0) {
        names.add(entry.name);
        if (names.size >= 4) {
          break;
        }
      }
    }
    return [...names];
  } catch {
    return [];
  }
}
