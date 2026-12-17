import type {
  ExpectedIncome,
  RecurringOccurrence,
  RecurringPayment,
  Transaction,
} from "@/database/schema";
import {
  addDaysToDateKey,
  advanceDueDate,
  generatePendingOccurrences,
  type BillingFrequency,
} from "@/domain/recurrence";
import type { AccountBalance } from "@/repositories/accountsRepository";

export type ForecastHorizonDays = 7 | 30 | 90;
export type ForecastMode = "scheduled" | "estimated";
export type ForecastScope =
  | { kind: "spendable" }
  | { kind: "all_eligible" }
  | { kind: "account"; accountId: string };

export type ForecastEvent = {
  id: string;
  date: string;
  title: string;
  kind: "income" | "expense";
  amountPaise: number;
  projectedBalanceAfterPaise: number;
};

export type ForecastChartPoint = {
  date: string;
  label: string;
  balancePaise: number;
};

export type CashFlowForecastResult = {
  horizonDays: ForecastHorizonDays;
  mode: ForecastMode;
  startingBalancePaise: number;
  projectedEndBalancePaise: number;
  totalExpectedIncomePaise: number;
  totalScheduledExpensesPaise: number;
  totalEstimatedAdditionalSpendingPaise: number;
  dailyEstimatedSpendPaise: number;
  hasSufficientHistory: boolean;
  historyTransactionCount: number;
  lowestBalancePaise: number;
  lowestBalanceDate: string;
  shortfallDate: string | null;
  shortfallAmountPaise: number;
  shortfallDrivers: string[];
  points: ForecastChartPoint[];
  timeline: ForecastEvent[];
};

function generateExpectedIncomeDates(
  income: ExpectedIncome,
  today: string,
  horizonEnd: string,
  maxCount = 40,
): Array<{ date: string; amountPaise: number; name: string; id: string }> {
  if (income.status !== "active") return [];
  const effectiveEnd =
    income.endDate && income.endDate < horizonEnd ? income.endDate : horizonEnd;
  const results: Array<{ date: string; amountPaise: number; name: string; id: string }> = [];
  let cursor = income.nextDueDate;
  let guard = 0;

  while (cursor <= effectiveEnd && guard < maxCount) {
    guard += 1;
    if (cursor >= today) {
      results.push({
        id: `${income.id}-${cursor}`,
        date: cursor,
        amountPaise: income.amountPaise,
        name: income.name,
      });
    }
    const next = advanceDueDate(
      cursor,
      income.frequency as BillingFrequency,
      income.billingDay,
    );
    if (next <= cursor) break;
    cursor = next;
  }
  return results;
}

export function estimateHistoricalDailyNonRecurringSpend(
  transactions: Transaction[],
  _recurringPayments: RecurringPayment[],
  recurringOccurrences: RecurringOccurrence[],
  today: string,
  lookbackDays = 30,
  accountId?: string,
): { dailySpendPaise: number; hasSufficientHistory: boolean; eligibleCount: number } {
  const windowStart = addDaysToDateKey(today, -lookbackDays);
  const linkedTxIds = new Set(
    recurringOccurrences
      .map((o) => o.transactionId)
      .filter((id): id is string => Boolean(id)),
  );

  const eligible = transactions.filter((tx) => {
    if (tx.type !== "expense") return false;
    if (tx.date < windowStart || tx.date > today) return false;
    if (accountId && tx.accountId !== accountId) return false;
    if (linkedTxIds.has(tx.id)) return false;
    return true;
  });

  const distinctDays = new Set(eligible.map((tx) => tx.date)).size;
  const hasSufficientHistory = eligible.length >= 3 && distinctDays >= 3;
  if (!hasSufficientHistory) {
    return { dailySpendPaise: 0, hasSufficientHistory: false, eligibleCount: eligible.length };
  }

  const totalPaise = eligible.reduce((sum, tx) => sum + tx.amountPaise, 0);
  return {
    dailySpendPaise: Math.round(totalPaise / lookbackDays),
    hasSufficientHistory: true,
    eligibleCount: eligible.length,
  };
}

export function buildCashFlowForecast(input: {
  today: string;
  horizonDays: ForecastHorizonDays;
  mode: ForecastMode;
  scope: ForecastScope;
  accounts: AccountBalance[];
  transactions: Transaction[];
  recurringPayments: RecurringPayment[];
  recurringOccurrences: RecurringOccurrence[];
  expectedIncomes: ExpectedIncome[];
  lookbackDays?: number;
}): CashFlowForecastResult {
  const {
    today,
    horizonDays,
    mode,
    scope,
    accounts,
    transactions,
    recurringPayments,
    recurringOccurrences,
    expectedIncomes,
    lookbackDays = 30,
  } = input;

  const activeAccounts = accounts.filter((a) => a.archived === 0 && a.systemAccount === 0);
  const scopedAccounts =
    scope.kind === "account"
      ? activeAccounts.filter((a) => a.id === scope.accountId)
      : scope.kind === "spendable"
        ? activeAccounts.filter((a) => a.isSpending === 1)
        : activeAccounts;

  const startingBalancePaise = scopedAccounts.reduce(
    (sum, a) => sum + (scope.kind === "spendable" ? a.availableBalancePaise : a.balancePaise),
    0,
  );

  const scopedAccountIds = new Set(scopedAccounts.map((a) => a.id));
  const matchesAccount = (accId: string | null) => {
    if (scope.kind === "account") return accId === scope.accountId;
    if (scope.kind === "spendable") return accId === null || scopedAccountIds.has(accId);
    return true;
  };

  const horizonEnd = addDaysToDateKey(today, horizonDays);

  // Scheduled recurring expenses
  const scheduledExpenses: Array<{ id: string; date: string; title: string; amountPaise: number }> = [];
  for (const payment of recurringPayments) {
    if (payment.status !== "active" || !matchesAccount(payment.accountId)) continue;
    const occs = generatePendingOccurrences(
      payment,
      recurringOccurrences,
      today,
      horizonEnd,
      30,
    );
    for (const occ of occs) {
      // Overdue items are projected as immediate outflow on `today`
      const effectiveDate = occ.dueDate < today ? today : occ.dueDate;
      scheduledExpenses.push({
        id: `rec-${occ.recurringId}-${occ.dueDate}`,
        date: effectiveDate,
        title: occ.dueDate < today ? `${payment.name} (overdue)` : payment.name,
        amountPaise: occ.amountPaise,
      });
    }
  }

  // Scheduled expected incomes
  const scheduledIncomes: Array<{ id: string; date: string; title: string; amountPaise: number }> = [];
  for (const inc of expectedIncomes) {
    if (inc.status !== "active" || !matchesAccount(inc.accountId)) continue;
    const occs = generateExpectedIncomeDates(inc, today, horizonEnd, 30);
    for (const occ of occs) {
      scheduledIncomes.push({
        id: occ.id,
        date: occ.date,
        title: occ.name,
        amountPaise: occ.amountPaise,
      });
    }
  }

  const history = estimateHistoricalDailyNonRecurringSpend(
    transactions,
    recurringPayments,
    recurringOccurrences,
    today,
    lookbackDays,
    scope.kind === "account" ? scope.accountId : undefined,
  );

  const dailyEstimatedSpendPaise =
    mode === "estimated" && history.hasSufficientHistory ? history.dailySpendPaise : 0;

  // Day-by-day simulation from today (day 0) through horizonDays
  const rawEventsByDate = new Map<
    string,
    Array<{ id: string; title: string; kind: "income" | "expense"; amountPaise: number }>
  >();

  for (const inc of scheduledIncomes) {
    const list = rawEventsByDate.get(inc.date) ?? [];
    list.push({ id: inc.id, title: inc.title, kind: "income", amountPaise: inc.amountPaise });
    rawEventsByDate.set(inc.date, list);
  }
  for (const exp of scheduledExpenses) {
    const list = rawEventsByDate.get(exp.date) ?? [];
    list.push({ id: exp.id, title: exp.title, kind: "expense", amountPaise: exp.amountPaise });
    rawEventsByDate.set(exp.date, list);
  }

  let runningBalance = startingBalancePaise;
  let totalExpectedIncomePaise = 0;
  let totalScheduledExpensesPaise = 0;
  let totalEstimatedAdditionalSpendingPaise = 0;
  let lowestBalancePaise = startingBalancePaise;
  let lowestBalanceDate = today;
  let shortfallDate: string | null = null;
  let shortfallAmountPaise = 0;
  const shortfallDriversSet = new Set<string>();

  const timeline: ForecastEvent[] = [];
  const points: ForecastChartPoint[] = [];
  const sampleEvery = horizonDays <= 7 ? 1 : horizonDays <= 30 ? 5 : 15;

  for (let dayOffset = 0; dayOffset <= horizonDays; dayOffset += 1) {
    const currentDate = addDaysToDateKey(today, dayOffset);
    const dayEvents = rawEventsByDate.get(currentDate) ?? [];

    // Apply incomes before expenses on the same day
    const sortedEvents = [...dayEvents].sort((a, b) =>
      a.kind === b.kind ? 0 : a.kind === "income" ? -1 : 1,
    );

    for (const ev of sortedEvents) {
      if (ev.kind === "income") {
        runningBalance += ev.amountPaise;
        totalExpectedIncomePaise += ev.amountPaise;
      } else {
        runningBalance -= ev.amountPaise;
        totalScheduledExpensesPaise += ev.amountPaise;
        if (runningBalance < 0) {
          shortfallDriversSet.add(ev.title);
        }
      }
      timeline.push({
        id: ev.id,
        date: currentDate,
        title: ev.title,
        kind: ev.kind,
        amountPaise: ev.amountPaise,
        projectedBalanceAfterPaise: runningBalance,
      });
    }

    if (dayOffset > 0 && dailyEstimatedSpendPaise > 0) {
      runningBalance -= dailyEstimatedSpendPaise;
      totalEstimatedAdditionalSpendingPaise += dailyEstimatedSpendPaise;
    }

    if (runningBalance < lowestBalancePaise) {
      lowestBalancePaise = runningBalance;
      lowestBalanceDate = currentDate;
    }

    if (shortfallDate === null && runningBalance < 0) {
      shortfallDate = currentDate;
      shortfallAmountPaise = Math.abs(runningBalance);
    }

    if (dayOffset === 0 || dayOffset === horizonDays || dayOffset % sampleEvery === 0) {
      points.push({
        date: currentDate,
        label: currentDate.slice(5),
        balancePaise: runningBalance,
      });
    }
  }

  return {
    horizonDays,
    mode,
    startingBalancePaise,
    projectedEndBalancePaise: runningBalance,
    totalExpectedIncomePaise,
    totalScheduledExpensesPaise,
    totalEstimatedAdditionalSpendingPaise,
    dailyEstimatedSpendPaise,
    hasSufficientHistory: history.hasSufficientHistory,
    historyTransactionCount: history.eligibleCount,
    lowestBalancePaise,
    lowestBalanceDate,
    shortfallDate,
    shortfallAmountPaise,
    shortfallDrivers: [...shortfallDriversSet],
    points,
    timeline,
  };
}

