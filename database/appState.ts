export type AppStateExecutor = {
  getFirstAsync: <T>(sql: string, ...params: string[]) => Promise<T | null>;
  runAsync: (sql: string, ...params: string[]) => Promise<unknown>;
};

export async function getAppStateValue(
  exec: AppStateExecutor,
  key: string,
): Promise<string | null> {
  const row = await exec.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_state WHERE key = ?",
    key,
  );
  return row?.value ?? null;
}

/**
 * Inserts a default app_state entry only if the key does not already exist.
 * Never overwrites an existing preference or migration marker.
 */
export async function ensureAppStateDefault(
  exec: AppStateExecutor,
  key: string,
  defaultValue: string,
): Promise<void> {
  await exec.runAsync(
    "INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING",
    key,
    defaultValue,
  );
}

/**
 * Intentionally writes or updates an app_state preference atomically.
 */
export async function setAppStateValue(
  exec: AppStateExecutor,
  key: string,
  value: string,
): Promise<void> {
  await exec.runAsync(
    "INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    key,
    value,
  );
}

/**
 * Wraps an async database initializer in a single-flight lock so concurrent
 * callers share one execution and repeated calls after completion are no-ops.
 */
export function createSingleFlightInitializer(runner: () => Promise<void>): {
  initialize: () => Promise<void>;
  resetForTests: () => void;
} {
  let initialized = false;
  let inFlight: Promise<void> | null = null;

  return {
    initialize: () => {
      if (initialized) return Promise.resolve();
      if (!inFlight) {
        inFlight = runner()
          .then(() => {
            initialized = true;
          })
          .catch((error) => {
            inFlight = null;
            throw error;
          });
      }
      return inFlight;
    },
    resetForTests: () => {
      initialized = false;
      inFlight = null;
    },
  };
}
