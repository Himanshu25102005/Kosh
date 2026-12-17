import { todayLocalDateKey } from "@/domain/dates";
import { calculateAnalytics, type AnalyticsFilters, type AnalyticsRangePreset, type AnalyticsSummary } from "@/domain/analytics";
import { listCategories, listTransactions } from "@/repositories/financeRepository";

export async function getAnalyticsSummary(preset: AnalyticsRangePreset, anchorDate = todayLocalDateKey(), filters: AnalyticsFilters = {}): Promise<AnalyticsSummary> {
  const [transactions, categories] = await Promise.all([listTransactions(), listCategories()]);
  return calculateAnalytics(transactions, new Map(categories.map((category) => [category.id, category.name])), preset, anchorDate, filters);
}
