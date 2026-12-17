import type {
  Category,
  ExpectedIncome,
  RecurringOccurrence,
  RecurringPayment,
  Transaction,
} from "@/database/schema";
import { computeBudgetPulse } from "@/domain/budgets";
import { buildCashFlowForecast } from "@/domain/forecast";
import { formatDisplayAmount } from "@/domain/masking";
import {
  addDaysToDateKey,
  estimateMonthlyCommitmentsPaise,
  generatePendingOccurrences,
} from "@/domain/recurrence";
import type { AccountBalance } from "@/repositories/accountsRepository";
import type { BudgetPulse } from "@/repositories/budgetsRepository";
import type { GoalSummary } from "@/repositories/goalsRepository";

export type FinancialDataset = {
  today: string;
  accounts: AccountBalance[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Array<{ id: string; month: string; categoryId: string | null; limitPaise: number; createdAt: string }>;
  goals: GoalSummary[];
  recurringPayments: RecurringPayment[];
  recurringOccurrences: RecurringOccurrence[];
  expectedIncomes: ExpectedIncome[];
};

export type AssistantMetricItem = {
  label: string;
  paise: number;
  tone?: "neutral" | "income" | "expense" | "warning";
};

export type AssistantQueryResult = {
  intent: string;
  scopeLabel: string;
  isEstimate: boolean;
  metrics: AssistantMetricItem[];
  renderMessage: (hidden: boolean) => string;
};

function monthKeyFromDate(dateKey: string): string {
  return dateKey.slice(0, 7);
}

function shiftMonthKey(month: string, offset: number): string {
  const d = new Date(`${month}-01T12:00:00`);
  d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonthName(month: string): string {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

function amt(paise: number, hidden: boolean, signed = false): string {
  return formatDisplayAmount(paise, hidden, { showDecimals: false, signed });
}

export function querySpendingSummary(
  data: FinancialDataset,
  monthOffset = 0,
  categoryQuery?: string,
): AssistantQueryResult {
  const targetMonth = shiftMonthKey(monthKeyFromDate(data.today), monthOffset);
  const monthLabel = formatMonthName(targetMonth);

  const matchedCat = categoryQuery
    ? data.categories.find((c) =>
        c.name.toLowerCase().includes(categoryQuery.trim().toLowerCase()),
      )
    : undefined;

  const expenses = data.transactions.filter(
    (tx) =>
      tx.type === "expense" &&
      tx.date.slice(0, 7) === targetMonth &&
      (!matchedCat || tx.categoryId === matchedCat.id),
  );

  const totalPaise = expenses.reduce((sum, tx) => sum + tx.amountPaise, 0);

  if (categoryQuery && !matchedCat) {
    return {
      intent: "spending_summary",
      scopeLabel: `${monthLabel} · All accounts`,
      isEstimate: false,
      metrics: [],
      renderMessage: () =>
        `I couldn't find an expense category matching "${categoryQuery}".`,
    };
  }

  return {
    intent: "spending_summary",
    scopeLabel: `${monthLabel}${matchedCat ? ` · ${matchedCat.name}` : " · All accounts"}`,
    isEstimate: false,
    metrics: [{ label: "Total spent", paise: totalPaise, tone: "expense" }],
    renderMessage: (hidden) =>
      `Recorded ${matchedCat ? `${matchedCat.name} ` : ""}spending in ${monthLabel} is ${amt(totalPaise, hidden)} across ${expenses.length} expense${expenses.length === 1 ? "" : "s"} (transfers and balance adjustments excluded).`,
  };
}

export function queryMonthlyComparison(data: FinancialDataset): AssistantQueryResult {
  const currentMonth = monthKeyFromDate(data.today);
  const previousMonth = shiftMonthKey(currentMonth, -1);

  const curSpent = data.transactions
    .filter((tx) => tx.type === "expense" && tx.date.slice(0, 7) === currentMonth)
    .reduce((sum, tx) => sum + tx.amountPaise, 0);
  const prevSpent = data.transactions
    .filter((tx) => tx.type === "expense" && tx.date.slice(0, 7) === previousMonth)
    .reduce((sum, tx) => sum + tx.amountPaise, 0);

  const diff = curSpent - prevSpent;
  const pct = prevSpent > 0 ? Math.round((Math.abs(diff) / prevSpent) * 100) : null;

  return {
    intent: "monthly_comparison",
    scopeLabel: `${formatMonthName(previousMonth)} vs ${formatMonthName(currentMonth)}`,
    isEstimate: false,
    metrics: [
      { label: formatMonthName(currentMonth), paise: curSpent, tone: "expense" },
      { label: formatMonthName(previousMonth), paise: prevSpent, tone: "neutral" },
      { label: "Difference", paise: diff, tone: diff <= 0 ? "income" : "expense" },
    ],
    renderMessage: (hidden) => {
      const dir = diff === 0 ? "the same as" : diff > 0 ? "higher than" : "lower than";
      const pctText = pct !== null ? ` (${pct}%)` : "";
      return `This month you've spent ${amt(curSpent, hidden)}, compared to ${amt(prevSpent, hidden)} last month — ${amt(Math.abs(diff), hidden)}${pctText} ${dir} last month.`;
    },
  };
}

export function queryTopCategories(data: FinancialDataset, monthOffset = 0): AssistantQueryResult {
  const targetMonth = shiftMonthKey(monthKeyFromDate(data.today), monthOffset);
  const monthLabel = formatMonthName(targetMonth);
  const catNames = new Map(data.categories.map((c) => [c.id, c.name]));

  const totals = new Map<string, number>();
  for (const tx of data.transactions) {
    if (tx.type !== "expense" || tx.date.slice(0, 7) !== targetMonth) continue;
    const label = tx.categoryId ? catNames.get(tx.categoryId) ?? "Uncategorized" : "Uncategorized";
    totals.set(label, (totals.get(label) ?? 0) + tx.amountPaise);
  }

  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  if (sorted.length === 0) {
    return {
      intent: "top_categories",
      scopeLabel: monthLabel,
      isEstimate: false,
      metrics: [],
      renderMessage: () => `No categorized expenses are recorded for ${monthLabel}.`,
    };
  }

  const top = sorted[0];
  return {
    intent: "top_categories",
    scopeLabel: `${monthLabel} · Top categories`,
    isEstimate: false,
    metrics: sorted.slice(0, 3).map(([label, paise]) => ({ label, paise, tone: "expense" })),
    renderMessage: (hidden) =>
      `Your highest spending category in ${monthLabel} is ${top[0]} at ${amt(top[1], hidden)}.`,
  };
}

export function queryLargestExpenses(data: FinancialDataset, monthOffset = 0): AssistantQueryResult {
  const targetMonth = shiftMonthKey(monthKeyFromDate(data.today), monthOffset);
  const monthLabel = formatMonthName(targetMonth);
  const catNames = new Map(data.categories.map((c) => [c.id, c.name]));

  const sorted = data.transactions
    .filter((tx) => tx.type === "expense" && tx.date.slice(0, 7) === targetMonth)
    .sort((a, b) => b.amountPaise - a.amountPaise)
    .slice(0, 3);

  if (sorted.length === 0) {
    return {
      intent: "largest_expenses",
      scopeLabel: monthLabel,
      isEstimate: false,
      metrics: [],
      renderMessage: () => `No expenses are recorded for ${monthLabel}.`,
    };
  }

  return {
    intent: "largest_expenses",
    scopeLabel: `${monthLabel} · Largest expenses`,
    isEstimate: false,
    metrics: sorted.map((tx) => ({
      label: tx.note?.trim() || tx.merchant?.trim() || (tx.categoryId ? catNames.get(tx.categoryId) ?? "Expense" : "Expense"),
      paise: tx.amountPaise,
      tone: "expense",
    })),
    renderMessage: (hidden) => {
      const top = sorted[0];
      const name = top.note?.trim() || top.merchant?.trim() || "Expense";
      return `Your largest expense in ${monthLabel} is ${name} (${amt(top.amountPaise, hidden)}) on ${top.date}.`;
    },
  };
}

export function querySpendableAndBalances(data: FinancialDataset): AssistantQueryResult {
  const active = data.accounts.filter((a) => a.archived === 0 && a.systemAccount === 0);
  const spendable = active
    .filter((a) => a.isSpending === 1)
    .reduce((sum, a) => sum + a.availableBalancePaise, 0);
  const netWorth = active.reduce((sum, a) => sum + a.balancePaise, 0);

  return {
    intent: "spendable_balance",
    scopeLabel: "Current active accounts",
    isEstimate: false,
    metrics: [
      { label: "Spendable", paise: spendable, tone: spendable >= 0 ? "income" : "expense" },
      { label: "Net worth", paise: netWorth, tone: "neutral" },
    ],
    renderMessage: (hidden) =>
      `You currently have ${amt(spendable, hidden)} available to spend across active spending accounts (after active goal reservations). Total net worth is ${amt(netWorth, hidden)}.`,
  };
}

export function queryMonthlySavings(data: FinancialDataset): AssistantQueryResult {
  const currentMonth = monthKeyFromDate(data.today);
  const monthTxs = data.transactions.filter((tx) => tx.date.slice(0, 7) === currentMonth);
  const income = monthTxs
    .filter((tx) => tx.type === "income" || tx.type === "refund")
    .reduce((sum, tx) => sum + tx.amountPaise, 0);
  const expense = monthTxs
    .filter((tx) => tx.type === "expense")
    .reduce((sum, tx) => sum + tx.amountPaise, 0);
  const net = income - expense;

  return {
    intent: "monthly_savings",
    scopeLabel: formatMonthName(currentMonth),
    isEstimate: false,
    metrics: [
      { label: "Income", paise: income, tone: "income" },
      { label: "Spending", paise: expense, tone: "expense" },
      { label: "Net saved", paise: net, tone: net >= 0 ? "income" : "expense" },
    ],
    renderMessage: (hidden) =>
      `In ${formatMonthName(currentMonth)}, your recorded income is ${amt(income, hidden)} and spending is ${amt(expense, hidden)}, for a net monthly savings of ${amt(net, hidden, true)}.`,
  };
}

export function queryRecurringCommitments(data: FinancialDataset): AssistantQueryResult {
  const active = data.recurringPayments.filter((p) => p.status === "active");
  const monthlyEstimate = estimateMonthlyCommitmentsPaise(active);

  return {
    intent: "recurring_commitments",
    scopeLabel: `${active.length} active schedules`,
    isEstimate: true,
    metrics: [{ label: "Est. monthly total", paise: monthlyEstimate, tone: "expense" }],
    renderMessage: (hidden) =>
      active.length === 0
        ? "You have no active recurring payments or subscriptions."
        : `Your ${active.length} active recurring payment${active.length === 1 ? "" : "s"} average an estimated ${amt(monthlyEstimate, hidden)} per month.`,
  };
}

export function queryUpcomingPayments(data: FinancialDataset, daysAhead = 7): AssistantQueryResult {
  const horizonEnd = addDaysToDateKey(data.today, daysAhead);
  const upcoming = data.recurringPayments
    .filter((p) => p.status === "active")
    .flatMap((p) =>
      generatePendingOccurrences(p, data.recurringOccurrences, data.today, horizonEnd, 10).map(
        (occ) => ({ ...occ, name: p.name }),
      ),
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const total = upcoming.reduce((sum, o) => sum + o.amountPaise, 0);

  return {
    intent: "upcoming_payments",
    scopeLabel: `Next ${daysAhead} days`,
    isEstimate: false,
    metrics: upcoming.slice(0, 3).map((o) => ({
      label: `${o.name} (${o.dueDate})`,
      paise: o.amountPaise,
      tone: o.status === "overdue" ? "expense" : "warning",
    })),
    renderMessage: (hidden) =>
      upcoming.length === 0
        ? `You have no recurring payments due in the next ${daysAhead} days.`
        : `You have ${upcoming.length} payment${upcoming.length === 1 ? "" : "s"} due within ${daysAhead} days totaling ${amt(total, hidden)}.`,
  };
}

export function querySpendingLimits(data: FinancialDataset): AssistantQueryResult {
  const currentMonth = monthKeyFromDate(data.today);
  const pulse: BudgetPulse[] = computeBudgetPulse(
    currentMonth,
    data.budgets,
    data.transactions,
    data.categories,
  );

  if (pulse.length === 0) {
    return {
      intent: "spending_limits",
      scopeLabel: formatMonthName(currentMonth),
      isEstimate: false,
      metrics: [],
      renderMessage: () => `No spending limits are configured for ${formatMonthName(currentMonth)}.`,
    };
  }

  const exceeded = pulse.filter((b) => b.metrics.status === "over_budget");
  const near = pulse.filter((b) => b.metrics.status === "near_limit");

  return {
    intent: "spending_limits",
    scopeLabel: formatMonthName(currentMonth),
    isEstimate: false,
    metrics: pulse.slice(0, 3).map((b) => ({
      label: `${b.categoryName} (${Math.round(b.metrics.usageRatio * 100)}%)`,
      paise: b.metrics.spentPaise,
      tone:
        b.metrics.status === "over_budget"
          ? "expense"
          : b.metrics.status === "near_limit"
            ? "warning"
            : "income",
    })),
    renderMessage: () => {
      if (exceeded.length > 0) {
        return `You have reached or exceeded ${exceeded.length} limit${exceeded.length === 1 ? "" : "s"} (${exceeded.map((e) => e.categoryName).join(", ")}).`;
      }
      if (near.length > 0) {
        return `No limits exceeded yet, though ${near.map((n) => n.categoryName).join(", ")} ${near.length === 1 ? "is" : "are"} above 80%.`;
      }
      return `All ${pulse.length} spending limit${pulse.length === 1 ? "" : "s"} are currently on track.`;
    },
  };
}

export function querySavingsGoals(data: FinancialDataset): AssistantQueryResult {
  const active = data.goals.filter((g) => g.metrics.effectiveStatus !== "completed");
  const totalSaved = active.reduce((sum, g) => sum + g.metrics.contributedPaise, 0);
  const totalTarget = active.reduce((sum, g) => sum + g.targetAmountPaise, 0);

  return {
    intent: "savings_goals",
    scopeLabel: `${active.length} active goals`,
    isEstimate: false,
    metrics: [
      { label: "Saved toward active", paise: totalSaved, tone: "income" },
      { label: "Combined target", paise: totalTarget, tone: "neutral" },
    ],
    renderMessage: (hidden) =>
      active.length === 0
        ? "You have no active savings goals."
        : `You have saved ${amt(totalSaved, hidden)} toward ${active.length} active goal${active.length === 1 ? "" : "s"} (combined target ${amt(totalTarget, hidden)}).`,
  };
}

export function queryCashFlowForecast(
  data: FinancialDataset,
  horizonDays: 7 | 30 | 90 = 30,
): AssistantQueryResult {
  const fc = buildCashFlowForecast({
    today: data.today,
    horizonDays,
    mode: "estimated",
    scope: { kind: "spendable" },
    accounts: data.accounts,
    transactions: data.transactions,
    recurringPayments: data.recurringPayments,
    recurringOccurrences: data.recurringOccurrences,
    expectedIncomes: data.expectedIncomes,
  });

  return {
    intent: "cash_flow_forecast",
    scopeLabel: `Next ${horizonDays} days · Spendable`,
    isEstimate: true,
    metrics: [
      { label: "Current spendable", paise: fc.startingBalancePaise, tone: "neutral" },
      {
        label: `Projected (${horizonDays}d)`,
        paise: fc.projectedEndBalancePaise,
        tone: fc.projectedEndBalancePaise >= 0 ? "income" : "expense",
      },
    ],
    renderMessage: (hidden) => {
      const shortfallNote = fc.shortfallDate
        ? ` Warning: projected shortfall of ${amt(fc.shortfallAmountPaise, hidden)} on ${fc.shortfallDate}.`
        : "";
      return `Estimated spendable balance in ${horizonDays} days is ${amt(fc.projectedEndBalancePaise, hidden)} (based on current ${amt(fc.startingBalancePaise, hidden)}, scheduled commitments, and ${fc.hasSufficientHistory ? "recent spending history" : "scheduled items only"}).${shortfallNote}`;
    },
  };
}

export function queryAffordability(
  data: FinancialDataset,
  purchasePaise: number,
): AssistantQueryResult {
  const fc = buildCashFlowForecast({
    today: data.today,
    horizonDays: 30,
    mode: "estimated",
    scope: { kind: "spendable" },
    accounts: data.accounts,
    transactions: data.transactions,
    recurringPayments: data.recurringPayments,
    recurringOccurrences: data.recurringOccurrences,
    expectedIncomes: data.expectedIncomes,
  });

  const afterPurchaseCurrent = fc.startingBalancePaise - purchasePaise;
  const afterPurchaseLowest = fc.lowestBalancePaise - purchasePaise;
  const comfortable = afterPurchaseCurrent >= 0 && afterPurchaseLowest >= 0;

  return {
    intent: "affordability_check",
    scopeLabel: "Conditional 30-day spendable estimate",
    isEstimate: true,
    metrics: [
      { label: "Purchase", paise: purchasePaise, tone: "expense" },
      { label: "Current spendable", paise: fc.startingBalancePaise, tone: "neutral" },
      {
        label: "Lowest 30d buffer after",
        paise: afterPurchaseLowest,
        tone: afterPurchaseLowest >= 0 ? "income" : "expense",
      },
    ],
    renderMessage: (hidden) =>
      comfortable
        ? `Based on your current spendable balance (${amt(fc.startingBalancePaise, hidden)}) and 30-day scheduled commitments, a ${amt(purchasePaise, hidden)} purchase leaves an estimated lowest buffer of ${amt(afterPurchaseLowest, hidden)}. This is an estimate, not financial advice.`
        : `Based on your current spendable balance (${amt(fc.startingBalancePaise, hidden)}) and 30-day commitments, a ${amt(purchasePaise, hidden)} purchase would leave an estimated lowest balance of ${amt(afterPurchaseLowest, hidden)}. Consider waiting or adjusting plans. This is an estimate, not financial advice.`,
  };
}

