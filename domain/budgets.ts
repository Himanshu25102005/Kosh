import type { Budget, Category, Transaction } from "@/database/schema";

export type BudgetStatus = "healthy" | "near_limit" | "over_budget";

export type BudgetMetrics = {
  spentPaise: number;
  remainingPaise: number;
  overspentPaise: number;
  usageRatio: number;
  status: BudgetStatus;
};

export type BudgetPulseItem = Budget & {
  categoryName: string;
  categoryArchived: boolean;
  metrics: BudgetMetrics;
};

export function calculateBudgetMetrics(limitPaise: number, spentPaise: number): BudgetMetrics {
  if (!Number.isInteger(limitPaise) || limitPaise <= 0) {
    throw new Error("Budget limit must be a positive whole-paise amount.");
  }
  if (!Number.isInteger(spentPaise) || spentPaise < 0) {
    throw new Error("Budget spending cannot be negative.");
  }
  const usageRatio = spentPaise / limitPaise;
  const status: BudgetStatus =
    usageRatio >= 1 ? "over_budget" : usageRatio >= 0.8 ? "near_limit" : "healthy";
  return {
    spentPaise,
    remainingPaise: limitPaise - spentPaise,
    overspentPaise: Math.max(0, spentPaise - limitPaise),
    usageRatio,
    status,
  };
}

export function computeBudgetPulse(
  month: string,
  budgetRows: Budget[],
  transactionRows: Transaction[],
  categoryRows: Category[],
): BudgetPulseItem[] {
  const categoryMap = new Map(categoryRows.map((item) => [item.id, item]));
  const monthlyExpenses = transactionRows.filter(
    (item) => item.type === "expense" && item.date.slice(0, 7) === month,
  );

  return budgetRows
    .filter((budget) => budget.month === month)
    .map((budget) => {
      const spentPaise =
        budget.categoryId === null
          ? monthlyExpenses.reduce((sum, item) => sum + item.amountPaise, 0)
          : monthlyExpenses
              .filter((item) => item.categoryId === budget.categoryId)
              .reduce((sum, item) => sum + item.amountPaise, 0);
      const cat = budget.categoryId ? categoryMap.get(budget.categoryId) : undefined;
      return {
        ...budget,
        categoryName: budget.categoryId ? cat?.name ?? "Uncategorized" : "Overall",
        categoryArchived: Boolean(cat && cat.archived === 1),
        metrics: calculateBudgetMetrics(budget.limitPaise, spentPaise),
      };
    })
    .sort((a, b) =>
      a.categoryId === null
        ? -1
        : b.categoryId === null
          ? 1
          : a.categoryName.localeCompare(b.categoryName),
    );
}
