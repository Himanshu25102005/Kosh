import type { Budget, Category, Transaction } from "@/database/schema";
import { calculateBudgetMetrics, computeBudgetPulse } from "@/domain/budgets";

describe("budget metrics and spending limits", () => {
  it("marks a budget healthy below eighty percent", () => {
    expect(calculateBudgetMetrics(20000, 10000)).toEqual({
      spentPaise: 10000,
      remainingPaise: 10000,
      overspentPaise: 0,
      usageRatio: 0.5,
      status: "healthy",
    });
  });

  it("marks a budget near its limit at eighty percent", () => {
    expect(calculateBudgetMetrics(10000, 8000).status).toBe("near_limit");
  });

  it("marks exact limit reached (100%) as over_budget with zero remaining", () => {
    expect(calculateBudgetMetrics(10000, 10000)).toEqual({
      spentPaise: 10000,
      remainingPaise: 0,
      overspentPaise: 0,
      usageRatio: 1,
      status: "over_budget",
    });
  });

  it("keeps the negative remainder and overspent amount when spending is over budget", () => {
    expect(calculateBudgetMetrics(10000, 12000)).toMatchObject({
      remainingPaise: -2000,
      overspentPaise: 2000,
      status: "over_budget",
    });
  });

  it("rejects zero or negative limits", () => {
    expect(() => calculateBudgetMetrics(0, 100)).toThrow();
    expect(() => calculateBudgetMetrics(-500, 0)).toThrow();
  });

  it("filters by category and month, excludes transfers, and preserves archived category names", () => {
    const budgets: Budget[] = [
      { id: "b1", month: "2026-03", categoryId: "cat_food", limitPaise: 50000, createdAt: "2026-03-01" },
      { id: "b2", month: "2026-03", categoryId: "cat_arch", limitPaise: 20000, createdAt: "2026-03-01" },
      { id: "b3", month: "2026-02", categoryId: "cat_food", limitPaise: 30000, createdAt: "2026-02-01" },
    ];
    const categories: Category[] = [
      { id: "cat_food", name: "Food", kind: "expense", icon: null, archived: 0, createdAt: "2026-01-01" },
      { id: "cat_arch", name: "Old Hobby", kind: "expense", icon: null, archived: 1, createdAt: "2026-01-01" },
    ];
    const transactions: Transaction[] = [
      {
        id: "t1",
        type: "expense",
        direction: "out",
        amountPaise: 45000,
        accountId: "acc1",
        categoryId: "cat_food",
        relatedAccountId: null,
        goalId: null,
        allocationId: null,
        transferGroupId: null,
        date: "2026-03-05",
        occurredAt: "2026-03-05T12:00:00.000",
        merchant: null,
        note: null,
        createdAt: "2026-03-05T12:00:00.000",
      },
      {
        id: "t2",
        type: "transfer",
        direction: "out",
        amountPaise: 100000,
        accountId: "acc1",
        categoryId: "cat_food",
        relatedAccountId: "acc2",
        goalId: null,
        allocationId: null,
        transferGroupId: "tr1",
        date: "2026-03-06",
        occurredAt: "2026-03-06T12:00:00.000",
        merchant: null,
        note: null,
        createdAt: "2026-03-06T12:00:00.000",
      },
      {
        id: "t3",
        type: "expense",
        direction: "out",
        amountPaise: 25000,
        accountId: "acc1",
        categoryId: "cat_arch",
        relatedAccountId: null,
        goalId: null,
        allocationId: null,
        transferGroupId: null,
        date: "2026-03-08",
        occurredAt: "2026-03-08T12:00:00.000",
        merchant: null,
        note: null,
        createdAt: "2026-03-08T12:00:00.000",
      },
      {
        id: "t4",
        type: "expense",
        direction: "out",
        amountPaise: 99000,
        accountId: "acc1",
        categoryId: "cat_food",
        relatedAccountId: null,
        goalId: null,
        allocationId: null,
        transferGroupId: null,
        date: "2026-02-20",
        occurredAt: "2026-02-20T12:00:00.000",
        merchant: null,
        note: null,
        createdAt: "2026-02-20T12:00:00.000",
      },
    ];

    const marchPulse = computeBudgetPulse("2026-03", budgets, transactions, categories);
    expect(marchPulse).toHaveLength(2);
    expect(marchPulse[0]).toMatchObject({
      categoryName: "Food",
      categoryArchived: false,
      metrics: { spentPaise: 45000, remainingPaise: 5000, status: "near_limit" },
    });
    expect(marchPulse[1]).toMatchObject({
      categoryName: "Old Hobby",
      categoryArchived: true,
      metrics: { spentPaise: 25000, remainingPaise: -5000, overspentPaise: 5000, status: "over_budget" },
    });
  });
});
