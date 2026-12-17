import type { QuickEntryDefaults } from "@/domain/quickEntry";

export const BALANCE_HIDDEN_KEY = "lite_balance_hidden_v1";
export const QUICK_ENTRY_DEFAULTS_KEY = "lite_quick_entry_defaults_v1";
export const ACTIVITY_VIEW_KEY = "lite_activity_view_v1";

export type ActivityViewMode = "list" | "calendar";

export type KeyValueStore = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

let memoryFallback = new Map<string, string>();

async function resolveDefaultStore(): Promise<KeyValueStore> {
  try {
    if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
      return {
        getItem: async (key) => window.localStorage.getItem(key),
        setItem: async (key, value) => {
          window.localStorage.setItem(key, value);
        },
      };
    }
    const mod = await import("expo-sqlite/kv-store");
    const store = mod.default;
    if (store && typeof store.getItem === "function" && typeof store.setItem === "function") {
      return store;
    }
  } catch {
    // Fall back to in-memory store in non-runtime test environments.
  }
  return {
    getItem: async (key) => memoryFallback.get(key) ?? null,
    setItem: async (key, value) => {
      memoryFallback.set(key, value);
    },
  };
}

export async function getBalanceHidden(store?: KeyValueStore): Promise<boolean> {
  try {
    const activeStore = store ?? (await resolveDefaultStore());
    const raw = await activeStore.getItem(BALANCE_HIDDEN_KEY);
    return raw === "1" || raw === "true";
  } catch {
    return false;
  }
}

export async function setBalanceHidden(hidden: boolean, store?: KeyValueStore): Promise<void> {
  try {
    const activeStore = store ?? (await resolveDefaultStore());
    await activeStore.setItem(BALANCE_HIDDEN_KEY, hidden ? "1" : "0");
  } catch {
    // Ignore persistence errors on unsupported environments.
  }
}

export async function getQuickEntryDefaults(store?: KeyValueStore): Promise<QuickEntryDefaults> {
  try {
    const activeStore = store ?? (await resolveDefaultStore());
    const raw = await activeStore.getItem(QUICK_ENTRY_DEFAULTS_KEY);
    if (!raw) return { lastAccountByType: {}, recentCategoriesByType: {} };
    const parsed = JSON.parse(raw) as Partial<QuickEntryDefaults>;
    return {
      lastAccountByType: parsed.lastAccountByType ?? {},
      recentCategoriesByType: parsed.recentCategoriesByType ?? {},
    };
  } catch {
    return { lastAccountByType: {}, recentCategoriesByType: {} };
  }
}

export async function setQuickEntryDefaults(
  defaults: QuickEntryDefaults,
  store?: KeyValueStore,
): Promise<void> {
  try {
    const activeStore = store ?? (await resolveDefaultStore());
    await activeStore.setItem(QUICK_ENTRY_DEFAULTS_KEY, JSON.stringify(defaults));
  } catch {
    // Ignore persistence errors on unsupported environments.
  }
}

export async function getActivityViewMode(store?: KeyValueStore): Promise<ActivityViewMode> {
  try {
    const activeStore = store ?? (await resolveDefaultStore());
    const raw = await activeStore.getItem(ACTIVITY_VIEW_KEY);
    return raw === "calendar" ? "calendar" : "list";
  } catch {
    return "list";
  }
}

export async function setActivityViewMode(
  mode: ActivityViewMode,
  store?: KeyValueStore,
): Promise<void> {
  try {
    const activeStore = store ?? (await resolveDefaultStore());
    await activeStore.setItem(ACTIVITY_VIEW_KEY, mode);
  } catch {
    // Ignore persistence errors on unsupported environments.
  }
}
