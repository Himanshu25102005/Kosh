import type { Transaction } from "@/database/schema";
import {
  aggregateMonthTransactions,
  buildMonthGrid,
  getDaysInMonth,
  getSpendingIntensity,
} from "@/domain/calendar";

function tx(overrides: Partial<Transaction>): Transaction {
  return {
    id: "tx-1",
    type: "expense",
    direction: "out",
    amountPaise: 10000,
    accountId: "acc_1",
    categoryId: "cat_1",
    relatedAccountId: null,
    goalId: null,
    allocationId: null,
    transferGroupId: null,
    date: "2026-03-10",
    occurredAt: "2026-03-10T10:00:00.000",
    merchant: null,
    note: null,
    createdAt: "2026-03-10T10:00:00.000",
    ...overrides,
  };
}

describe("spending calendar", () => {
  it("handles leap years, month boundaries, and grid padding", () => {
    expect(getDaysInMonth(2024, 2)).toBe(29);
    expect(getDaysInMonth(2026, 2)).toBe(28);
    expect(getDaysInMonth(2026, 12)).toBe(31);

    const feb2024 = buildMonthGrid("2024-02");
    expect(feb2024.filter((c) => c.dayNumber !== null)).toHaveLength(29);
    expect(feb2024.length % 7).toBe(0);
  });

  it("aggregates daily income and expenses while excluding transfers and balance adjustments", () => {
    const rows: Transaction[] = [
      tx({ id: "1", type: "expense", direction: "out", amountPaise: 25000, date: "2026-03-10" }),
      tx({ id: "2", type: "income", direction: "in", amountPaise: 100000, date: "2026-03-10" }),
      tx({
        id: "3a",
        type: "transfer",
        direction: "out",
        amountPaise: 50000,
        transferGroupId: "tr-1",
        accountId: "acc_1",
        relatedAccountId: "acc_2",
        date: "2026-03-10",
      }),
      tx({
        id: "3b",
        type: "transfer",
        direction: "in",
        amountPaise: 50000,
        transferGroupId: "tr-1",
        accountId: "acc_2",
        relatedAccountId: "acc_1",
        date: "2026-03-10",
      }),
      tx({ id: "4", type: "balance_adjustment", direction: "in", amountPaise: 30000, date: "2026-03-11" }),
      tx({ id: "5", type: "expense", direction: "out", amountPaise: 80000, date: "2026-02-28" }),
    ];

    const summary = aggregateMonthTransactions("2026-03", rows);
    expect(summary.totalExpensePaise).toBe(25000);
    expect(summary.totalIncomePaise).toBe(100000);
    expect(summary.maxDailyExpensePaise).toBe(25000);

    const mar10 = summary.daysByDate.get("2026-03-10");
    expect(mar10?.expensePaise).toBe(25000);
    expect(mar10?.incomePaise).toBe(100000);
    // Paired transfer deduplicated to 1 row + 1 expense + 1 income = 3 rows
    expect(mar10?.transactions).toHaveLength(3);
  });

  it("handles empty months and calculates spending intensity tiers", () => {
    const empty = aggregateMonthTransactions("2026-04", []);
    expect(empty.totalExpensePaise).toBe(0);
    expect(empty.totalIncomePaise).toBe(0);
    expect(empty.daysByDate.size).toBe(0);

    expect(getSpendingIntensity(0, 10000)).toBe(0);
    expect(getSpendingIntensity(2000, 10000)).toBe(1);
    expect(getSpendingIntensity(4000, 10000)).toBe(2);
    expect(getSpendingIntensity(9000, 10000)).toBe(3);
  });
});

