import type { Transaction } from "@/database/schema";

export type AnalyticsRangePreset = "current_month" | "previous_month" | "last_3_months" | "last_6_months" | "year_to_date";
export type DateRange = { from: string; to: string; label: string };
export type AnalyticsSummary = {
  range: DateRange;
  incomePaise: number;
  expensePaise: number;
  savingsPaise: number;
  savingsRate: number;
  spendingByCategory: Array<{ name: string; amountPaise: number; share: number }>;
  monthlyTrend: Array<{ month: string; incomePaise: number; expensePaise: number; savingsPaise: number }>;
  topMerchants: Array<{ name: string; amountPaise: number }>;
  transactionCount: number;
  dataMonths: number;
  largestExpensePaise: number;
  comparison: { incomeChangePaise: number; expenseChangePaise: number; savingsChangePaise: number; previousIncomePaise: number; previousExpensePaise: number };
  categoryChanges: Array<{ name: string; amountPaise: number; previousAmountPaise: number; changePaise: number }>;
  shortInsights: string[];
  longInsights: string[];
  insights: string[];
};
export type AnalyticsFilters = { accountId?: string; categoryId?: string; type?: "expense" | "income" };

function monthKey(date: string): string { return date.slice(0, 7); }
function shiftMonth(month: string, offset: number): string { const date = new Date(`${month}-01T12:00:00`); date.setMonth(date.getMonth() + offset); return date.toISOString().slice(0, 7); }
function lastDay(month: string): string { const date = new Date(`${month}-01T12:00:00`); date.setMonth(date.getMonth() + 1, 0); return date.toISOString().slice(0, 10); }

export function getAnalyticsRange(preset: AnalyticsRangePreset, anchorDate: string): DateRange {
  const month = monthKey(anchorDate);
  if (preset === "previous_month") { const previous = shiftMonth(month, -1); return { from: `${previous}-01`, to: lastDay(previous), label: "Previous month" }; }
  if (preset === "last_3_months") { const from = shiftMonth(month, -2); return { from: `${from}-01`, to: anchorDate, label: "Last 3 months" }; }
  if (preset === "last_6_months") { const from = shiftMonth(month, -5); return { from: `${from}-01`, to: anchorDate, label: "Last 6 months" }; }
  if (preset === "year_to_date") return { from: `${anchorDate.slice(0, 4)}-01-01`, to: anchorDate, label: "Year to date" };
  return { from: `${month}-01`, to: anchorDate, label: "Current month" };
}

export function calculateAnalytics(transactions: Transaction[], categoryNames: Map<string, string>, preset: AnalyticsRangePreset, anchorDate: string, filters: AnalyticsFilters = {}): AnalyticsSummary {
  const range = getAnalyticsRange(preset, anchorDate);
  const relevant = transactions.filter((item) => item.date >= range.from && item.date <= range.to && item.type !== "transfer" && item.type !== "balance_adjustment" && (!filters.accountId || item.accountId === filters.accountId) && (!filters.categoryId || item.categoryId === filters.categoryId) && (!filters.type || (filters.type === "expense" ? item.type === "expense" : item.type === "income" || item.type === "refund")));
  const incomePaise = relevant.filter((item) => item.type === "income" || item.type === "refund").reduce((sum, item) => sum + item.amountPaise, 0);
  const expensePaise = relevant.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amountPaise, 0);
  const spending = new Map<string, number>(); const merchants = new Map<string, number>();
  for (const item of relevant.filter((candidate) => candidate.type === "expense")) { const category = item.categoryId ? categoryNames.get(item.categoryId) ?? "Uncategorized" : "Uncategorized"; spending.set(category, (spending.get(category) ?? 0) + item.amountPaise); const merchant = item.merchant?.trim(); if (merchant) merchants.set(merchant, (merchants.get(merchant) ?? 0) + item.amountPaise); }
  const spendingByCategory = [...spending.entries()].sort((a, b) => b[1] - a[1]).map(([name, amountPaise]) => ({ name, amountPaise, share: expensePaise > 0 ? amountPaise / expensePaise : 0 }));
  const firstMonth = monthKey(range.from); const lastMonth = monthKey(range.to); const monthCount = Math.max(1, (Number(lastMonth.slice(0, 4)) - Number(firstMonth.slice(0, 4))) * 12 + Number(lastMonth.slice(5)) - Number(firstMonth.slice(5)) + 1);
  const monthlyTrend = Array.from({ length: monthCount }, (_, index) => shiftMonth(firstMonth, index)).map((month) => { const items = relevant.filter((item) => monthKey(item.date) === month); const income = items.filter((item) => item.type === "income" || item.type === "refund").reduce((sum, item) => sum + item.amountPaise, 0); const expense = items.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amountPaise, 0); return { month, incomePaise: income, expensePaise: expense, savingsPaise: income - expense }; });
  const topMerchants = [...merchants.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, amountPaise]) => ({ name, amountPaise }));
  const savingsPaise = incomePaise - expensePaise; const savingsRate = incomePaise > 0 ? savingsPaise / incomePaise : 0;
  const previousRange = getPreviousComparisonRange(preset, anchorDate, range); const previous = transactions.filter((item) => item.date >= previousRange.from && item.date <= previousRange.to && item.type !== "transfer" && item.type !== "balance_adjustment" && (!filters.accountId || item.accountId === filters.accountId) && (!filters.categoryId || item.categoryId === filters.categoryId) && (!filters.type || (filters.type === "expense" ? item.type === "expense" : item.type === "income" || item.type === "refund")));
  const previousIncomePaise = previous.filter((item) => item.type === "income" || item.type === "refund").reduce((sum, item) => sum + item.amountPaise, 0); const previousExpensePaise = previous.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amountPaise, 0); const previousSavingsPaise = previousIncomePaise - previousExpensePaise;
  const previousCategory = new Map<string, number>(); previous.filter((item) => item.type === "expense").forEach((item) => { const name = item.categoryId ? categoryNames.get(item.categoryId) ?? "Uncategorized" : "Uncategorized"; previousCategory.set(name, (previousCategory.get(name) ?? 0) + item.amountPaise); });
  const categoryChanges = spendingByCategory.map((item) => ({ name: item.name, amountPaise: item.amountPaise, previousAmountPaise: previousCategory.get(item.name) ?? 0, changePaise: item.amountPaise - (previousCategory.get(item.name) ?? 0) })).sort((a, b) => Math.abs(b.changePaise) - Math.abs(a.changePaise));
  const largestExpensePaise = Math.max(0, ...relevant.filter((item) => item.type === "expense").map((item) => item.amountPaise)); const shortInsights: string[] = []; const longInsights: string[] = []; const money = (paise: number) => `₹${Math.abs(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`; const change = (paise: number) => `${paise >= 0 ? "up" : "down"} ${money(paise)}`;
  if (!relevant.length) shortInsights.push("No transactions were recorded in this range. Add activity to unlock useful comparisons."); else { if (expensePaise === 0) shortInsights.push("No spending was recorded in this range."); if (spendingByCategory[0]) shortInsights.push(`${spendingByCategory[0].name} is ${Math.round(spendingByCategory[0].share * 100)}% of spending in this range.`); if (largestExpensePaise > 0) shortInsights.push(`Your largest expense was ${money(largestExpensePaise)}.`); if (previousExpensePaise > 0 && Math.abs(expensePaise - previousExpensePaise) > previousExpensePaise * 0.1) shortInsights.push(`Spending is ${change(expensePaise - previousExpensePaise)} versus the comparison period.`); if (topMerchants[0]) shortInsights.push(`${topMerchants[0].name} is your largest named merchant at ${money(topMerchants[0].amountPaise)}.`); }
  const dataMonths = monthlyTrend.filter((item) => item.incomePaise > 0 || item.expensePaise > 0).length;
  if (dataMonths < 3) longInsights.push("More history is needed for reliable long-term patterns. Keep recording transactions for at least three months."); else { const avgExpense = Math.round(monthlyTrend.reduce((sum, item) => sum + item.expensePaise, 0) / monthlyTrend.length); const first = monthlyTrend[0]; const last = monthlyTrend[monthlyTrend.length - 1]; if (last.expensePaise > avgExpense * 1.2) longInsights.push(`The latest month is ${money(last.expensePaise - avgExpense)} above your average monthly spending.`); else if (last.expensePaise < avgExpense * 0.8) longInsights.push(`The latest month is ${money(avgExpense - last.expensePaise)} below your average monthly spending.`); else longInsights.push(`Average monthly spending is ${money(avgExpense)} across ${dataMonths} recorded months.`); const growing = categoryChanges.find((item) => item.changePaise > 0); if (growing) longInsights.push(`${growing.name} has the largest recent increase at ${money(growing.changePaise)}.`); if (last.savingsPaise > first.savingsPaise) longInsights.push("Recent monthly cash flow is stronger than at the start of this range."); }
  const insights = [...shortInsights, ...longInsights];
  return { range, incomePaise, expensePaise, savingsPaise, savingsRate, spendingByCategory, monthlyTrend, topMerchants, transactionCount: relevant.length, dataMonths, largestExpensePaise: Math.max(0, ...relevant.filter((item) => item.type === "expense").map((item) => item.amountPaise)), comparison: { incomeChangePaise: incomePaise - previousIncomePaise, expenseChangePaise: expensePaise - previousExpensePaise, savingsChangePaise: savingsPaise - previousSavingsPaise, previousIncomePaise, previousExpensePaise }, categoryChanges, shortInsights, longInsights, insights };
}

function getPreviousComparisonRange(preset: AnalyticsRangePreset, anchorDate: string, range: DateRange): DateRange {
  const fromMonth = monthKey(range.from); const toMonth = monthKey(range.to); const span = Math.max(1, (Number(toMonth.slice(0, 4)) - Number(fromMonth.slice(0, 4))) * 12 + Number(toMonth.slice(5)) - Number(fromMonth.slice(5)) + 1); const previousTo = shiftMonth(fromMonth, -1); const previousFrom = shiftMonth(previousTo, -(span - 1)); return { from: `${previousFrom}-01`, to: lastDay(previousTo), label: "Comparison period" };
}
