import {
  formatDisplayAmount,
  getAmountAccessibilityLabel,
  MASKED_AMOUNT,
} from "@/domain/masking";
import {
  BALANCE_HIDDEN_KEY,
  getBalanceHidden,
  setBalanceHidden,
  type KeyValueStore,
} from "@/services/preferences";

function createMemoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: async (key) => map.get(key) ?? null,
    setItem: async (key, value) => {
      map.set(key, value);
    },
  };
}

describe("balance masking", () => {
  it("formats visible amounts in INR with tabular sign conventions", () => {
    expect(formatDisplayAmount(125050, false)).toBe("₹1,250.50");
    expect(formatDisplayAmount(-50000, false)).toBe("−₹500.00");
    expect(formatDisplayAmount(50000, false, { signed: true })).toBe("+₹500.00");
    expect(formatDisplayAmount(125000, false, { showDecimals: false })).toBe("₹1,250");
  });

  it("masks all monetary values consistently when hidden", () => {
    expect(formatDisplayAmount(125050, true)).toBe(MASKED_AMOUNT);
    expect(formatDisplayAmount(-50000, true)).toBe(MASKED_AMOUNT);
    expect(formatDisplayAmount(0, true, { signed: true, showDecimals: false })).toBe(MASKED_AMOUNT);
  });

  it("protects accessibility labels when balances are hidden", () => {
    expect(getAmountAccessibilityLabel(250000, true)).toBe("Hidden balance");
    expect(getAmountAccessibilityLabel(250000, true, "Net worth")).toBe("Net worth: Hidden balance");
    expect(getAmountAccessibilityLabel(250000, false, "Net worth")).toBe("Net worth: ₹2,500.00");
  });
});

describe("persisted balance visibility preference", () => {
  it("defaults to visible when unset and persists toggles", async () => {
    const store = createMemoryStore();
    expect(await getBalanceHidden(store)).toBe(false);

    await setBalanceHidden(true, store);
    expect(await store.getItem(BALANCE_HIDDEN_KEY)).toBe("1");
    expect(await getBalanceHidden(store)).toBe(true);

    await setBalanceHidden(false, store);
    expect(await store.getItem(BALANCE_HIDDEN_KEY)).toBe("0");
    expect(await getBalanceHidden(store)).toBe(false);
  });
});

