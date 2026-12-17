import type { Transaction } from "@/database/schema";

export type CalendarCell = {
  key: string;
  dateKey: string | null;
  dayNumber: number | null;
};

export type DayAggregation = {
  dateKey: string;
  incomePaise: number;
  expensePaise: number;
  transactions: Transaction[];
};

export type MonthCalendarAggregation = {
  month: string;
  daysByDate: Map<string, DayAggregation>;
  maxDailyExpensePaise: number;
  totalIncomePaise: number;
  totalExpensePaise: number;
};

export function getDaysInMonth(year: number, monthOneBased: number): number {
  return new Date(year, monthOneBased, 0).getDate();
}

export function buildMonthGrid(month: string): CalendarCell[] {
  const [yearStr, monthStr] = month.split("-");
  const year = Number(yearStr);
  const monthNum = Number(monthStr);
  if (!year || !monthNum || monthNum < 1 || monthNum > 12) {
    return [];
  }

  const firstWeekday = new Date(year, monthNum - 1, 1).getDay(); // 0 = Sun
  const totalDays = getDaysInMonth(year, monthNum);
  const cells: CalendarCell[] = [];

  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({ key: `pad-start-${i}`, dateKey: null, dayNumber: null });
  }

  for (let day = 1; day <= totalDays; day += 1) {
    const dayStr = String(day).padStart(2, "0");
    const dateKey = `${yearStr}-${monthStr}-${dayStr}`;
    cells.push({ key: dateKey, dateKey, dayNumber: day });
  }

  while (cells.length % 7 !== 0) {
    cells.push({ key: `pad-end-${cells.length}`, dateKey: null, dayNumber: null });
  }

  return cells;
}

export function getSpendingIntensity(expensePaise: number, maxExpensePaise: number): 0 | 1 | 2 | 3 {
  if (expensePaise <= 0 || maxExpensePaise <= 0) return 0;
  const ratio = expensePaise / maxExpensePaise;
  if (ratio >= 0.66) return 3;
  if (ratio >= 0.3) return 2;
  return 1;
}

export function aggregateMonthTransactions(
  month: string,
  transactions: Transaction[],
): MonthCalendarAggregation {
  const daysByDate = new Map<string, DayAggregation>();
  const seenTransfers = new Set<string>();

  for (const item of transactions) {
    if (item.date.slice(0, 7) !== month) continue;

    if (item.type === "transfer" || item.type === "goal_contribution") {
      const transferKey =
        item.transferGroupId ??
        `${item.date}:${item.amountPaise}:${[item.accountId, item.relatedAccountId ?? ""].sort().join(":")}`;
      if (seenTransfers.has(transferKey)) continue;
      seenTransfers.add(transferKey);
    }

    const existing = daysByDate.get(item.date) ?? {
      dateKey: item.date,
      incomePaise: 0,
      expensePaise: 0,
      transactions: [],
    };

    if (item.type === "expense") {
      existing.expensePaise += item.amountPaise;
    } else if (item.type === "income" || item.type === "refund") {
      existing.incomePaise += item.amountPaise;
    }

    existing.transactions.push(item);
    daysByDate.set(item.date, existing);
  }

  let maxDailyExpensePaise = 0;
  let totalIncomePaise = 0;
  let totalExpensePaise = 0;

  for (const day of daysByDate.values()) {
    day.transactions.sort((a, b) => (b.occurredAt ?? "").localeCompare(a.occurredAt ?? ""));
    if (day.expensePaise > maxDailyExpensePaise) maxDailyExpensePaise = day.expensePaise;
    totalIncomePaise += day.incomePaise;
    totalExpensePaise += day.expensePaise;
  }

  return {
    month,
    daysByDate,
    maxDailyExpensePaise,
    totalIncomePaise,
    totalExpensePaise,
  };
}

