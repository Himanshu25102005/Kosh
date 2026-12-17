import type { Transaction } from "@/database/schema";
import { calculateAnalytics, getAnalyticsRange } from "@/domain/analytics";

const transaction = (input: Partial<Transaction>) => ({ id: "id", type: "expense", direction: "out", amountPaise: 1000, accountId: "account", categoryId: "food", relatedAccountId: null, transferGroupId: null, date: "2026-08-10", occurredAt: "2026-08-10T10:00:00.000", merchant: "Cafe", note: null, createdAt: "2026-08-10T10:00:00.000", ...input }) as Transaction;

describe("analytics calculations", () => {
  test("uses stable date ranges", () => {
    expect(getAnalyticsRange("previous_month", "2026-08-18")).toMatchObject({ from: "2026-07-01", to: "2026-07-31" });
    expect(getAnalyticsRange("last_3_months", "2026-08-18")).toMatchObject({ from: "2026-06-01", to: "2026-08-18" });
  });

  test("excludes transfers and generates category and savings insights", () => {
    const summary = calculateAnalytics([
      transaction({ type: "income", direction: "in", amountPaise: 100000, categoryId: "salary" }),
      transaction({ amountPaise: 20000, categoryId: "food", merchant: "Cafe" }),
      transaction({ type: "transfer", direction: "out", amountPaise: 50000, categoryId: null }),
      transaction({ type: "balance_adjustment", direction: "in", amountPaise: 999999, categoryId: null })
    ], new Map([["food", "Food"], ["salary", "Salary"]]), "current_month", "2026-08-18");
    expect(summary.incomePaise).toBe(100000);
    expect(summary.expensePaise).toBe(20000);
    expect(summary.savingsPaise).toBe(80000);
    expect(summary.spendingByCategory[0]).toMatchObject({ name: "Food", amountPaise: 20000, share: 1 });
    expect(summary.insights.join(" ")).toContain("Food is 100% of spending");
  });
});
