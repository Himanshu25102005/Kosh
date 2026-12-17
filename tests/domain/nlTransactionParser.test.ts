import type { Account, Category } from "@/database/schema";
import {
  parseIndianAmountToPaise,
  parseNaturalLanguageTransaction,
  parseRelativeDateTime,
} from "@/domain/nlTransactionParser";

const accounts: Account[] = [
  {
    id: "acc_main",
    name: "Main Account",
    type: "bank",
    isSavings: 0,
    isSpending: 1,
    systemAccount: 0,
    sortOrder: 0,
    openingBalancePaise: 0,
    archived: 0,
    createdAt: "2026-01-01",
  },
  {
    id: "acc_save",
    name: "Savings",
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
    id: "acc_arch",
    name: "Old Wallet",
    type: "cash",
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
  { id: "cat_util", name: "Utilities", kind: "expense", icon: null, archived: 0, createdAt: "2026-01-01" },
  { id: "cat_shop", name: "Shopping", kind: "expense", icon: null, archived: 0, createdAt: "2026-01-01" },
  { id: "cat_ent", name: "Entertainment", kind: "expense", icon: null, archived: 0, createdAt: "2026-01-01" },
  { id: "cat_sal", name: "Salary", kind: "income", icon: null, archived: 0, createdAt: "2026-01-01" },
];

describe("natural language transaction parser", () => {
  const refDate = new Date(2026, 2, 16, 15, 30, 0); // Mon Mar 16, 2026

  it("parses Indian currency notation, commas, decimals, and k/l shorthand", () => {
    expect(parseIndianAmountToPaise("Spent ₹1,250.50")).toEqual({ paise: 125050 });
    expect(parseIndianAmountToPaise("Spent 2.5k on shopping")).toEqual({ paise: 250000 });
    expect(parseIndianAmountToPaise("Received 1k")).toEqual({ paise: 100000 });
    expect(parseIndianAmountToPaise("Spent -500").error).toBeDefined();
    expect(parseIndianAmountToPaise("Spent 0").error).toBeDefined();
  });

  it("parses relative dates and time-of-day expressions", () => {
    expect(parseRelativeDateTime("Spent 350 on food yesterday", refDate).slice(0, 10)).toBe(
      "2026-03-15",
    );
    expect(parseRelativeDateTime("Bought coffee for 150 this morning", refDate)).toContain(
      "2026-03-16T09:00:00",
    );
    // Mar 16, 2026 is Monday -> last Friday is Mar 13, 2026
    expect(parseRelativeDateTime("Spent 2.5k on shopping last Friday", refDate).slice(0, 10)).toBe(
      "2026-03-13",
    );
  });

  it("extracts expense, income, and transfer fields accurately", () => {
    const exp = parseNaturalLanguageTransaction(
      "Paid ₹1200 for electricity from Main Account",
      accounts,
      categories,
      refDate,
    );
    expect(exp).toMatchObject({
      type: "expense",
      amountPaise: 120000,
      accountId: "acc_main",
      categoryId: "cat_util",
    });

    const inc = parseNaturalLanguageTransaction(
      "Received 25000 salary today",
      accounts,
      categories,
      refDate,
    );
    expect(inc).toMatchObject({
      type: "income",
      amountPaise: 2500000,
      categoryId: "cat_sal",
    });

    const tr = parseNaturalLanguageTransaction(
      "Transferred 5000 from Main Account to Savings",
      accounts,
      categories,
      refDate,
    );
    expect(tr).toMatchObject({
      type: "transfer",
      amountPaise: 500000,
      accountId: "acc_main",
      destinationAccountId: "acc_save",
    });
  });

  it("reports missing fields and ignores archived accounts", () => {
    const missing = parseNaturalLanguageTransaction(
      "Bought coffee from Old Wallet",
      accounts,
      categories,
      refDate,
    );
    expect(missing.accountId).toBe("");
    expect(missing.missingFields).toContain("amount");
    expect(missing.missingFields).toContain("account");
    expect(missing.categoryId).toBe("cat_food");
  });

  it("detects ambiguous accounts when multiple match", () => {
    const twoBanks: Account[] = [
      { ...accounts[0], id: "acc_hdfc", name: "HDFC Bank" },
      { ...accounts[0], id: "acc_icici", name: "ICICI Bank" },
    ];
    const parsed = parseNaturalLanguageTransaction(
      "Spent 500 on food from Bank",
      twoBanks,
      categories,
      refDate,
    );
    expect(parsed.accountId).toBe("");
    expect(parsed.ambiguousAccounts).toHaveLength(2);
    expect(parsed.warnings[0]).toContain("Multiple accounts");
  });
});

