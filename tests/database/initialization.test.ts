import {
  createSingleFlightInitializer,
  ensureAppStateDefault,
  getAppStateValue,
  setAppStateValue,
  type AppStateExecutor,
} from "@/database/appState";

function createInMemoryAppStateDb(): AppStateExecutor & { snapshot: () => Map<string, string> } {
  const table = new Map<string, string>();
  return {
    getFirstAsync: async <T>(sql: string, ...params: unknown[]): Promise<T | null> => {
      if (sql.includes("FROM app_state WHERE key = ?")) {
        const key = String(params[0]);
        const value = table.get(key);
        return value !== undefined ? ({ value } as T) : null;
      }
      return null;
    },
    runAsync: async (sql: string, ...params: unknown[]): Promise<void> => {
      const key = String(params[0]);
      const value = String(params[1]);
      if (sql.includes("ON CONFLICT(key) DO NOTHING")) {
        if (!table.has(key)) table.set(key, value);
        return;
      }
      if (sql.includes("ON CONFLICT(key) DO UPDATE")) {
        table.set(key, value);
        return;
      }
      if (table.has(key)) {
        throw new Error("UNIQUE constraint failed: app_state.key");
      }
      table.set(key, value);
    },
    snapshot: () => new Map(table),
  };
}

describe("database single-flight initialization", () => {
  it("deduplicates concurrent initialization calls", async () => {
    let runCount = 0;
    const init = createSingleFlightInitializer(async () => {
      runCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 15));
    });

    await Promise.all([
      init.initialize(),
      init.initialize(),
      init.initialize(),
      init.initialize(),
    ]);

    expect(runCount).toBe(1);
  });

  it("is idempotent across repeated sequential calls", async () => {
    let runCount = 0;
    const init = createSingleFlightInitializer(async () => {
      runCount += 1;
    });

    await init.initialize();
    await init.initialize();
    await init.initialize();

    expect(runCount).toBe(1);
  });

  it("allows retry if initialization fails once", async () => {
    let attempts = 0;
    const init = createSingleFlightInitializer(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("Transient SQLite lock");
    });

    await expect(init.initialize()).rejects.toThrow("Transient SQLite lock");
    await expect(init.initialize()).resolves.toBeUndefined();
    expect(attempts).toBe(2);
  });
});

describe("app_state atomic conflict handling", () => {
  it("never throws UNIQUE constraint failed or overwrites existing values on default init", async () => {
    const db = createInMemoryAppStateDb();
    await setAppStateValue(db, "clean_start_2026_08_22", "complete");
    await setAppStateValue(db, "user_pref", "custom_value");

    await Promise.all([
      ensureAppStateDefault(db, "clean_start_2026_08_22", "other"),
      ensureAppStateDefault(db, "clean_start_2026_08_22", "other2"),
      ensureAppStateDefault(db, "user_pref", "default_value"),
      ensureAppStateDefault(db, "goal_reservations_v1", "complete"),
      ensureAppStateDefault(db, "goal_reservations_v1", "complete"),
    ]);

    expect(await getAppStateValue(db, "clean_start_2026_08_22")).toBe("complete");
    expect(await getAppStateValue(db, "user_pref")).toBe("custom_value");
    expect(await getAppStateValue(db, "goal_reservations_v1")).toBe("complete");
  });

  it("updates existing preferences intentionally and persists across restarts", async () => {
    const db = createInMemoryAppStateDb();
    await setAppStateValue(db, "balance_hidden", "0");
    expect(await getAppStateValue(db, "balance_hidden")).toBe("0");

    await setAppStateValue(db, "balance_hidden", "1");
    expect(await getAppStateValue(db, "balance_hidden")).toBe("1");

    // Simulate restart by reading from the same persisted store
    expect(db.snapshot().get("balance_hidden")).toBe("1");
  });
});

