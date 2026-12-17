import type { Account, Category } from "@/database/schema";
import {
  recordQuickEntryDefault,
  resolveOrderedCategories,
  resolveSmartAccounts,
  validateQuickEntry,
  type QuickEntryDefaults,
} from "@/domain/quickEntry";
import {
  getActivityViewMode,
  getQuickEntryDefaults,
  setActivityViewMode,
  setQuickEntryDefaults,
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

const accounts: Account[] = [
  {
    id: "acc_cash",
    name: "Cash",
    type: "cash",
    isSavings: 0,
    isSpending: 1,
    systemAccount: 0,
    sortOrder: 0,
    openingBalancePaise: 0,
    archived: 0,
    createdAt: "2026-01-01",
  },
  {
    id: "acc_bank",
    name: "HDFC",
    type: "bank",
    isSavings: 1,
    isSpending: 0,
    systemAccount: 0,
    sortOrder: 1,
    openingBalancePaise: 0,
    archived: 0,
    createdAt: "2026-01-01",
  },
  {
    id: "acc_archived",
    name: "Old Card",
    type: "card",
    isSavings: 0,
    isSpending: 1,
    systemAccount: 0,
    sortOrder: 2,
    openingBalancePaise: 0,
    archived: 1,
    createdAt: "2026-01-01",
  },
];

const categories: Category[] = [
  { id: "cat_food", name: "Food", kind: "expense", icon: null, archived: 0, createdAt: "2026-01-01" },
  { id: "cat_cab", name: "Transport", kind: "expense", icon: null, archived: 0, createdAt: "2026-01-01" },
  { id: "cat_old", name: "Legacy", kind: "expense", icon: null, archived: 1, createdAt: "2026-01-01" },
  { id: "cat_sal", name: "Salary", kind: "income", icon: null, archived: 0, createdAt: "2026-01-01" },
];

describe("quick entry validation and smart defaults", () => {
  it("converts rupee input to integer paise and validates expense, income, and transfer", () => {
    const exp = validateQuickEntry(
      { type: "expense", amountText: "125.50", accountId: "acc_cash", categoryId: "cat_food", note: " Lunch " },
      accounts,
      categories,
    );
    expect(exp).toEqual({
      type: "expense",
      amountPaise: 12550,
      accountId: "acc_cash",
      categoryId: "cat_food",
      note: "Lunch",
    });

    const inc = validateQuickEntry(
      { type: "income", amountText: "50000", accountId: "acc_bank", categoryId: "cat_sal" },
      accounts,
      categories,
    );
    expect(inc).toMatchObject({ type: "income", amountPaise: 5000000, accountId: "acc_bank", categoryId: "cat_sal" });

    const tr = validateQuickEntry(
      { type: "transfer", amountText: "1000", accountId: "acc_cash", destinationAccountId: "acc_bank" },
      accounts,
      categories,
    );
    expect(tr).toMatchObject({
      type: "transfer",
      amountPaise: 100000,
      accountId: "acc_cash",
      destinationAccountId: "acc_bank",
      categoryId: null,
    });
  });

  it("rejects zero/invalid amounts, archived accounts/categories, and same-account transfers", () => {
    expect(() =>
      validateQuickEntry({ type: "expense", amountText: "0", accountId: "acc_cash" }, accounts, categories),
    ).toThrow();

    expect(() =>
      validateQuickEntry({ type: "expense", amountText: "100", accountId: "acc_archived" }, accounts, categories),
    ).toThrow("Choose an active account.");

    expect(() =>
      validateQuickEntry(
        { type: "expense", amountText: "100", accountId: "acc_cash", categoryId: "cat_old" },
        accounts,
        categories,
      ),
    ).toThrow("Choose an active category.");

    expect(() =>
      validateQuickEntry(
        { type: "transfer", amountText: "100", accountId: "acc_cash", destinationAccountId: "acc_cash" },
        accounts,
        categories,
      ),
    ).toThrow("Choose two different accounts for a transfer.");
  });

  it("ignores stale/archived defaults and never picks identical source and destination", () => {
    const staleDefaults: QuickEntryDefaults = {
      lastAccountByType: { expense: "acc_archived", transfer: "acc_cash" },
      recentCategoriesByType: { expense: ["cat_old", "cat_cab"] },
    };

    expect(resolveSmartAccounts("expense", accounts, staleDefaults)).toEqual({
      accountId: "acc_cash",
      destinationAccountId: "",
    });

    const transferAcc = resolveSmartAccounts("transfer", accounts, staleDefaults);
    expect(transferAcc.accountId).toBe("acc_cash");
    expect(transferAcc.destinationAccountId).toBe("acc_bank");
    expect(transferAcc.accountId).not.toBe(transferAcc.destinationAccountId);

    const ordered = resolveOrderedCategories("expense", categories, staleDefaults);
    expect(ordered.defaultCategoryId).toBe("cat_cab");
    expect(ordered.categories.map((c) => c.id)).toEqual(["cat_cab", "cat_food"]);
  });

  it("persists smart defaults and activity view preference", async () => {
    const store = createMemoryStore();
    const initial = await getQuickEntryDefaults(store);
    const updated = recordQuickEntryDefault(initial, {
      type: "expense",
      accountId: "acc_cash",
      categoryId: "cat_food",
    });
    await setQuickEntryDefaults(updated, store);
    expect(await getQuickEntryDefaults(store)).toEqual(updated);

    expect(await getActivityViewMode(store)).toBe("list");
    await setActivityViewMode("calendar", store);
    expect(await getActivityViewMode(store)).toBe("calendar");
  });
});

