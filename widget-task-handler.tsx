import React from "react";
import type { WidgetTaskHandler } from "react-native-android-widget";
import { FinanceSummaryWidget, type FinanceSummaryWidgetData } from "@/widgets/financeSummaryWidget";

function rupees(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

function monthLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber - 1, 1);
  return date.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
}

export async function loadWidgetData(): Promise<FinanceSummaryWidgetData> {
  const [{ todayLocalDateKey }, { getDashboardSummary }, { listAccountBalances }, { getBalanceHidden }, { MASKED_AMOUNT }] = await Promise.all([
    import("@/domain/dates"),
    import("@/repositories/financeRepository"),
    import("@/repositories/accountsRepository"),
    import("@/services/preferences"),
    import("@/domain/masking"),
  ]);
  const month = todayLocalDateKey().slice(0, 7);
  const [summary, accountBalances, hidden] = await Promise.all([
    getDashboardSummary(month),
    listAccountBalances(),
    getBalanceHidden(),
  ]);
  return {
    monthLabel: monthLabel(month),
    spendingRupees: hidden ? MASKED_AMOUNT : rupees(summary.expensePaise),
    spendableRupees: hidden ? MASKED_AMOUNT : rupees(summary.spendableBalancePaise),
    spendingAccounts: accountBalances
      .filter((account) => account.archived === 0 && account.isSpending === 1)
      .map((account) => ({
        name: account.name,
        balanceRupees: hidden ? MASKED_AMOUNT : rupees(account.availableBalancePaise),
      })),
  };
}

export const widgetTaskHandler: WidgetTaskHandler = async ({ widgetAction, widgetInfo, renderWidget }) => {
  if (widgetAction === "WIDGET_DELETED") return;
  const fallbackData: FinanceSummaryWidgetData = { monthLabel: "Open कOSH:", spendingRupees: "Unavailable", spendableRupees: "Refresh app", spendingAccounts: [] };
  renderWidget(<FinanceSummaryWidget data={fallbackData} width={widgetInfo.width} height={widgetInfo.height} />);
  try {
    const data = await loadWidgetData();
    renderWidget(<FinanceSummaryWidget data={data} width={widgetInfo.width} height={widgetInfo.height} />);
  } catch {
    // The visible fallback has already been rendered. Keep it on screen if the local database is unavailable.
  }
};
