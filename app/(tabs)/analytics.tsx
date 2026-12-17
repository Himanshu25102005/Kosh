import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AmountText } from "@/components/AmountText";
import { AppBottomSheet } from "@/components/AppBottomSheet";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { Card } from "@/components/Card";
import { CashFlowChart } from "@/components/CashFlowChart";
import { CategoryBadge } from "@/components/CategoryBadge";
import { EmptyState } from "@/components/EmptyState";
import { FilterChip } from "@/components/FilterChip";
import { IconButton } from "@/components/IconButton";
import { ProgressBar } from "@/components/ProgressBar";
import { ScreenContainer } from "@/components/ScreenContainer";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SectionHeader } from "@/components/SectionHeader";
import { DashboardSkeleton } from "@/components/Skeleton";
import type { Account, Category } from "@/database/schema";
import { type AnalyticsRangePreset, type AnalyticsSummary } from "@/domain/analytics";
import { todayLocalDateKey } from "@/domain/dates";
import { formatDisplayAmount } from "@/domain/masking";
import { listAccountBalances, type AccountBalance } from "@/repositories/accountsRepository";
import { getAnalyticsSummary } from "@/repositories/analyticsRepository";
import { getBudgetPulse, type BudgetPulse } from "@/repositories/budgetsRepository";
import { listAccounts, listCategories } from "@/repositories/financeRepository";
import { listGoalSummaries, type GoalSummary } from "@/repositories/goalsRepository";
import {
  getMonthlyAllocationSummary,
  getPlanningSummary,
  type MonthlyAllocationSummary,
} from "@/repositories/planningRepository";
import { listExpectedIncomes, listRecurringPayments } from "@/repositories/recurringRepository";
import { buildCashFlowForecast } from "@/domain/forecast";
import { db } from "@/database/client";
import { recurringOccurrences } from "@/database/schema";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";

const presets: Array<{ value: AnalyticsRangePreset; label: string }> = [
  { value: "current_month", label: "This month" },
  { value: "previous_month", label: "Previous" },
  { value: "last_3_months", label: "3 months" },
  { value: "last_6_months", label: "6 months" },
  { value: "year_to_date", label: "YTD" },
];

const changePercent = (current: number, previous: number) =>
  previous === 0
    ? current === 0
      ? "—"
      : "New"
    : `${current - previous >= 0 ? "+" : "−"}${Math.abs(Math.round(((current - previous) / previous) * 100))}%`;

const statusLabel = (status: BudgetPulse["metrics"]["status"]) =>
  status === "over_budget" ? "Over budget" : status === "near_limit" ? "Near limit" : "On track";

const statusColor = (status: BudgetPulse["metrics"]["status"]) =>
  status === "over_budget"
    ? colors.expense
    : status === "near_limit"
      ? colors.warning
      : colors.income;

export default function AnalyticsScreen() {
  const { hidden, toggleHidden } = useBalanceVisibility();

  const [preset, setPreset] = useState<AnalyticsRangePreset>("current_month");
  const [summary, setSummary] = useState<AnalyticsSummary>();
  const [budgetPulse, setBudgetPulse] = useState<BudgetPulse[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [type, setType] = useState<"" | "expense" | "income">("");
  const [salary, setSalary] = useState(0);
  const [allocations, setAllocations] = useState<MonthlyAllocationSummary[]>([]);
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [accountBalances, setAccountBalances] = useState<AccountBalance[]>([]);
  const [forecastSummary, setForecastSummary] = useState<{
    projectedEndPaise: number;
    shortfallDate: string | null;
  } | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(
    async (pull = false) => {
      if (pull) setRefreshing(true);
      else setLoading(true);
      try {
        setError("");
        const [
          nextSummary,
          nextBudget,
          nextAccounts,
          nextCategories,
          profile,
          nextAllocations,
          nextGoals,
          nextBalances,
          rawTxs,
          recPayments,
          expIncomes,
        ] = await Promise.all([
          getAnalyticsSummary(preset, todayLocalDateKey(), {
            accountId: accountId || undefined,
            categoryId: categoryId || undefined,
            type: type || undefined,
          }),
          getBudgetPulse(todayLocalDateKey().slice(0, 7)),
          listAccounts(true),
          listCategories(),
          getPlanningSummary(),
          getMonthlyAllocationSummary(todayLocalDateKey().slice(0, 7)),
          listGoalSummaries(),
          listAccountBalances(),
          import("@/repositories/financeRepository").then((m) => m.listTransactions()),
          listRecurringPayments(true),
          listExpectedIncomes(true),
        ]);
        setSummary(nextSummary);
        setBudgetPulse(nextBudget);
        setAccounts(nextAccounts);
        setCategories(nextCategories);
        setSalary(profile.profile.fixedSalaryPaise);
        setAllocations(nextAllocations);
        setGoals(nextGoals);
        setAccountBalances(nextBalances);
        const occs = db.select().from(recurringOccurrences).all();
        const fc = buildCashFlowForecast({
          today: todayLocalDateKey(),
          horizonDays: 30,
          mode: "estimated",
          scope: { kind: "spendable" },
          accounts: nextBalances,
          transactions: rawTxs,
          recurringPayments: recPayments,
          recurringOccurrences: occs,
          expectedIncomes: expIncomes,
        });
        setForecastSummary({
          projectedEndPaise: fc.projectedEndBalancePaise,
          shortfallDate: fc.shortfallDate,
        });
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Analytics are unavailable here.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [accountId, categoryId, preset, type],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const maxCategory = Math.max(
    1,
    ...(summary?.spendingByCategory.map((item) => item.amountPaise) || []),
  );
  const accountNames = useMemo(
    () => new Map(accounts.map((item) => [item.id, item.name])),
    [accounts],
  );
  const activeGoals = goals.filter((goal) => goal.status === "active");
  const completedAllocations = allocations.filter((item) => item.complete).length;
  const planned = allocations.reduce((sum, item) => sum + item.amountPaise, 0);
  const filterSummary = accountId
    ? accountNames.get(accountId) || "Account"
    : categoryId
      ? categories.find((item) => item.id === categoryId)?.name || "Category"
      : type
        ? type === "expense"
          ? "Expenses"
          : "Income"
        : "All accounts and types";

  function openActivity() {
    router.push("/(tabs)/transactions");
  }

  function resetFilters() {
    setAccountId("");
    setCategoryId("");
    setType("");
  }

  return (
    <ScreenContainer refreshing={refreshing} onRefresh={() => void load(true)}>
      <ScreenHeader
        eyebrow="LEDGER INTELLIGENCE"
        title="Insights"
        subtitle="Evidence from your recorded money."
        right={
          <>
            <IconButton
              icon="chatbubble-ellipses-outline"
              onPress={() => router.push("/ask-lite")}
              accessibilityLabel="Ask Kosh"
            />
            <IconButton
              icon={hidden ? "eye-off-outline" : "eye-outline"}
              onPress={toggleHidden}
              accessibilityLabel={hidden ? "Show balances" : "Hide balances"}
            />
          </>
        }
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.presets}
      >
        {presets.map((item) => (
          <FilterChip
            key={item.value}
            label={item.label}
            active={preset === item.value}
            onPress={() => setPreset(item.value)}
          />
        ))}
      </ScrollView>

      <Pressable
        onPress={() => {
          haptics.light();
          setFilterOpen(true);
        }}
        style={({ pressed }) => [styles.filterButton, pressed && styles.pressed]}
      >
        <View style={styles.filterCopy}>
          <Text style={styles.filterLabel}>ANALYZING</Text>
          <Text style={styles.filterValue} numberOfLines={1}>
            {filterSummary}
          </Text>
        </View>
        <View style={styles.filterActionRow}>
          <Text style={styles.filterAction}>Filter</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.accent} />
        </View>
      </Pressable>

      {loading && !summary ? (
        <DashboardSkeleton />
      ) : error ? (
        <EmptyState
          icon="bar-chart-outline"
          title="Insights need the Android app"
          message="Use a native Android build for live ledger insights."
        />
      ) : summary ? (
        <>
          {/* KPI Grid */}
          <View style={styles.grid}>
            <Card style={styles.metric}>
              <Text style={styles.label}>INCOME</Text>
              <AmountText paise={summary.incomePaise} size="medium" color={colors.income} />
              <Text style={styles.hint}>
                {changePercent(summary.incomePaise, summary.comparison.previousIncomePaise)} vs prior
              </Text>
            </Card>
            <Card style={styles.metric}>
              <Text style={styles.label}>SPENDING</Text>
              <AmountText paise={-summary.expensePaise} size="medium" color={colors.expense} />
              <Text style={styles.hint}>
                {changePercent(summary.expensePaise, summary.comparison.previousExpensePaise)} vs
                prior
              </Text>
            </Card>
            <Card style={styles.metric}>
              <Text style={styles.label}>NET CASH FLOW</Text>
              <AmountText
                paise={summary.savingsPaise}
                size="medium"
                color={summary.savingsPaise >= 0 ? colors.income : colors.expense}
                signed
              />
              <Text style={styles.hint}>{summary.transactionCount} transactions</Text>
            </Card>
            <Card style={styles.metric}>
              <Text style={styles.label}>LARGEST EXPENSE</Text>
              <AmountText paise={-summary.largestExpensePaise} size="medium" color={colors.expense} />
              <Text style={styles.hint} numberOfLines={1}>
                {summary.spendingByCategory[0]?.name || "No category"}
              </Text>
            </Card>
          </View>

          <SectionHeader title="Short-term read" subtitle={summary.range.label} />
          <Card style={styles.listCard}>
            {summary.shortInsights.map((insight, index) => (
              <Pressable
                key={insight}
                onPress={openActivity}
                style={[
                  styles.insightRow,
                  index < summary.shortInsights.length - 1 && styles.rowDivider,
                ]}
              >
                <View style={styles.numberBadge}>
                  <Text style={styles.numberText}>{index + 1}</Text>
                </View>
                <Text style={styles.insightText}>{insight}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </Pressable>
            ))}
          </Card>

          <SectionHeader title="Cash-flow trend" subtitle="Tap bars to inspect month" />
          <CashFlowChart data={summary.monthlyTrend} />

          {forecastSummary ? (
            <>
              <SectionHeader
                title="30-day cash flow forecast"
                action="Details"
                onActionPress={() => router.push("/forecast")}
              />
              <Card style={styles.planCard}>
                <Pressable onPress={() => router.push("/forecast")} style={styles.distRow}>
                  <View>
                    <Text style={styles.label}>PROJECTED SPENDABLE (EST.)</Text>
                    <AmountText
                      paise={forecastSummary.projectedEndPaise}
                      size="medium"
                      color={
                        forecastSummary.shortfallDate
                          ? colors.expense
                          : forecastSummary.projectedEndPaise >= 0
                            ? colors.income
                            : colors.expense
                      }
                    />
                    {forecastSummary.shortfallDate ? (
                      <Text style={styles.warning}>
                        Potential shortfall on {forecastSummary.shortfallDate}
                      </Text>
                    ) : (
                      <Text style={styles.hint}>Tap to adjust assumptions & timeline</Text>
                    )}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </Pressable>
              </Card>
            </>
          ) : null}

          <SectionHeader title="Category movement" subtitle="Compared with prior period" />
          <Card>
            {summary.categoryChanges.length === 0 ? (
              <Text style={styles.empty}>No categorized spending in this range.</Text>
            ) : (
              <View style={styles.stackGap}>
                {summary.categoryChanges.slice(0, 6).map((item) => (
                  <Pressable key={item.name} onPress={openActivity} style={styles.categoryItem}>
                    <View style={styles.categoryTop}>
                      <Text style={styles.categoryName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <View style={styles.rightAlign}>
                        <AmountText paise={-item.amountPaise} size="small" color={colors.expense} />
                        <Text
                          style={[
                            styles.change,
                            {
                              color: hidden
                                ? colors.textMuted
                                : item.changePaise <= 0
                                  ? colors.income
                                  : colors.expense,
                            },
                          ]}
                        >
                          {item.previousAmountPaise === 0
                            ? "New"
                            : formatDisplayAmount(item.changePaise, hidden, {
                                showDecimals: false,
                                signed: true,
                              })}
                        </Text>
                      </View>
                    </View>
                    <ProgressBar
                      ratio={item.amountPaise / maxCategory}
                      color={colors.expense}
                      height={5}
                    />
                  </Pressable>
                ))}
              </View>
            )}
          </Card>

          <SectionHeader
            title="Long-term read"
            subtitle={`${summary.dataMonths} recorded months`}
          />
          <Card style={styles.listCard}>
            {summary.longInsights.map((insight, idx) => (
              <View
                key={insight}
                style={[
                  styles.insightRow,
                  idx < summary.longInsights.length - 1 && styles.rowDivider,
                ]}
              >
                <Ionicons name="sparkles-outline" size={16} color={colors.accent} />
                <Text style={styles.insightText}>{insight}</Text>
              </View>
            ))}
          </Card>

          <SectionHeader title="Account distribution" subtitle="Current balances" />
          <Card style={styles.listCard}>
            {accountBalances.filter((item) => item.archived === 0).length === 0 ? (
              <Text style={styles.empty}>No active accounts to compare.</Text>
            ) : (
              accountBalances
                .filter((item) => item.archived === 0)
                .slice(0, 6)
                .map((account, idx, arr) => (
                  <Pressable
                    key={account.id}
                    onPress={openActivity}
                    style={[styles.distRow, idx < arr.length - 1 && styles.rowDivider]}
                  >
                    <View>
                      <Text style={styles.categoryName}>{account.name}</Text>
                      <Text style={styles.distMeta}>
                        {account.isSavings
                          ? "Savings"
                          : account.isSpending
                            ? "Spending"
                            : "No tag"}
                      </Text>
                    </View>
                    <AmountText
                      paise={account.balancePaise}
                      size="small"
                      color={account.balancePaise >= 0 ? colors.income : colors.expense}
                    />
                  </Pressable>
                ))
            )}
          </Card>

          <SectionHeader
            title="Planning health"
            action="Open planning"
            onActionPress={() => router.push("/profile")}
          />
          <Card style={styles.planCard}>
            <View style={styles.planRow}>
              <View>
                <Text style={styles.label}>FIXED SALARY</Text>
                <AmountText paise={salary} size="small" />
              </View>
              <View>
                <Text style={styles.label}>PLANNED</Text>
                <AmountText
                  paise={planned}
                  size="small"
                  color={planned > salary ? colors.expense : colors.accent}
                />
              </View>
              <View style={styles.rightAlign}>
                <Text style={styles.label}>DONE</Text>
                <Text style={styles.planValue}>
                  {completedAllocations}/{allocations.length}
                </Text>
              </View>
            </View>
            {planned > salary ? (
              <Text style={styles.warning}>
                Over-allocated by{" "}
                {formatDisplayAmount(planned - salary, hidden, { showDecimals: false })}.
              </Text>
            ) : (
              <Text style={styles.good}>Planned allocations are within fixed salary.</Text>
            )}
            <ProgressBar
              ratio={allocations.length ? completedAllocations / allocations.length : 0}
              color={colors.income}
              height={6}
            />
          </Card>

          <SectionHeader
            title="Active goal momentum"
            action="View goals"
            onActionPress={() => router.push("/(tabs)/goals")}
          />
          <Card style={styles.listCard}>
            {activeGoals.length === 0 ? (
              <Text style={styles.empty}>No active goals to analyze.</Text>
            ) : (
              activeGoals.slice(0, 4).map((goal, idx, arr) => (
                <Pressable
                  key={goal.id}
                  onPress={() => router.push(`/goal/${goal.id}`)}
                  style={[styles.goalRow, idx < arr.length - 1 && styles.rowDivider]}
                >
                  <View style={styles.categoryTop}>
                    <Text style={styles.categoryName}>{goal.name}</Text>
                    <Text style={styles.goalPercent}>
                      {(goal.metrics.progressRatio * 100).toFixed(1)}%
                    </Text>
                  </View>
                  <ProgressBar
                    ratio={goal.metrics.progressRatio}
                    color={colors.accent}
                    height={6}
                  />
                  <Text style={styles.goalMeta}>
                    {goal.metrics.requiredMonthlyPaise > 0
                      ? `${formatDisplayAmount(goal.metrics.requiredMonthlyPaise, hidden, { showDecimals: false })} / mo`
                      : "No pace set"}{" "}
                    ·{" "}
                    {formatDisplayAmount(goal.metrics.remainingPaise, hidden, {
                      showDecimals: false,
                    })}{" "}
                    remaining
                  </Text>
                </Pressable>
              ))
            )}
          </Card>

          <SectionHeader
            title="Spending limits"
            action="Manage"
            onActionPress={() => router.push("/budgets")}
          />
          <Card style={styles.listCard}>
            {budgetPulse.length === 0 ? (
              <Text style={styles.empty}>No spending limits configured for this month.</Text>
            ) : (
              budgetPulse.slice(0, 6).map((item, idx, arr) => {
                const color = statusColor(item.metrics.status);
                const statusText =
                  item.metrics.overspentPaise > 0
                    ? `Over by ${formatDisplayAmount(item.metrics.overspentPaise, hidden, { showDecimals: false })}`
                    : item.metrics.remainingPaise === 0
                      ? "Limit reached"
                      : `${formatDisplayAmount(item.metrics.remainingPaise, hidden, { showDecimals: false })} left`;

                return (
                  <Pressable
                    key={item.id}
                    onPress={() => router.push("/budgets")}
                    style={[styles.goalRow, idx < arr.length - 1 && styles.rowDivider]}
                  >
                    <View style={styles.limitTop}>
                      <CategoryBadge
                        type="expense"
                        categoryName={item.categoryId ? item.categoryName : "Overall"}
                        size={30}
                      />
                      <View style={styles.limitCopy}>
                        <Text style={styles.categoryName} numberOfLines={1}>
                          {item.categoryName}
                        </Text>
                        <Text style={[styles.budgetStatus, { color: hidden ? colors.textMuted : color }]}>
                          {statusLabel(item.metrics.status)} · {statusText}
                        </Text>
                      </View>
                      <View style={styles.rightAlign}>
                        <AmountText paise={item.metrics.spentPaise} size="small" color={color} />
                        <Text style={styles.limitMeta}>
                          of {formatDisplayAmount(item.limitPaise, hidden, { showDecimals: false })}
                        </Text>
                      </View>
                    </View>
                    <ProgressBar ratio={item.metrics.usageRatio} color={color} height={5} />
                  </Pressable>
                );
              })
            )}
          </Card>

          <Text style={styles.dataNote}>
            Insights use only recorded ledger data. Results improve as more history is added.
          </Text>
        </>
      ) : null}

      <AppBottomSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Insight filters"
        subtitle="Scope analytics by type, account, or category"
        snapPoints={["58%", "82%"]}
      >
        <Text style={styles.sheetLabel}>Transaction type</Text>
        <View style={styles.filterGrid}>
          {[
            ["", "All"],
            ["expense", "Expenses"],
            ["income", "Income"],
          ].map(([value, label]) => (
            <FilterChip
              key={value}
              label={label}
              active={type === value}
              onPress={() => setType(value as "" | "expense" | "income")}
            />
          ))}
        </View>

        <Text style={styles.sheetLabel}>Account</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.horizontalChips}>
            {[
              ["", "All accounts"],
              ...accounts.filter((item) => item.archived === 0).map((item) => [item.id, item.name]),
            ].map(([value, label]) => (
              <FilterChip
                key={value}
                label={label}
                active={accountId === value}
                onPress={() => setAccountId(value)}
              />
            ))}
          </View>
        </ScrollView>

        <Text style={styles.sheetLabel}>Category</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.horizontalChips}>
            {[["", "All categories"], ...categories.map((item) => [item.id, item.name])].map(
              ([value, label]) => (
                <FilterChip
                  key={value}
                  label={label}
                  active={categoryId === value}
                  onPress={() => setCategoryId(value)}
                />
              ),
            )}
          </View>
        </ScrollView>

        <Pressable
          onPress={() => {
            haptics.selection();
            resetFilters();
            setFilterOpen(false);
          }}
          style={styles.resetButton}
        >
          <Text style={styles.resetText}>Reset filters</Text>
        </Pressable>
      </AppBottomSheet>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  presets: { gap: spacing.sm },
  filterButton: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  pressed: { opacity: 0.78 },
  filterCopy: { flex: 1, minWidth: 0 },
  filterLabel: { ...typography.micro, color: colors.textMuted },
  filterValue: { ...typography.bodyStrong, color: colors.text, marginTop: 2 },
  filterActionRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  filterAction: { ...typography.caption, color: colors.accent, fontWeight: "700" },

  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  metric: { width: "48.6%", gap: spacing.xs },
  label: { ...typography.micro, color: colors.textMuted },
  hint: { ...typography.caption, color: colors.textMuted, fontSize: 11 },

  listCard: { paddingVertical: spacing.xs },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  insightRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  numberBadge: {
    width: 24,
    height: 24,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  numberText: { ...typography.caption, color: colors.accent, fontWeight: "700" },
  insightText: { ...typography.caption, color: colors.text, flex: 1, lineHeight: 18 },

  stackGap: { gap: spacing.md },
  categoryItem: { gap: spacing.xs },
  categoryTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  categoryName: { ...typography.bodyStrong, color: colors.text, flex: 1, marginRight: spacing.sm },
  rightAlign: { alignItems: "flex-end" },
  change: { fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] },

  distRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.md,
  },
  distMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },

  planCard: { gap: spacing.md },
  planRow: { flexDirection: "row", justifyContent: "space-between" },
  planValue: { ...typography.amountMedium, color: colors.text, fontVariant: ["tabular-nums"] },
  warning: { ...typography.caption, color: colors.expense },
  good: { ...typography.caption, color: colors.income },

  goalRow: { paddingVertical: spacing.md, gap: spacing.xs },
  goalPercent: { ...typography.caption, color: colors.accent, fontWeight: "700" },
  goalMeta: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  limitTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  limitCopy: { flex: 1, minWidth: 0 },
  limitMeta: { ...typography.caption, color: colors.textMuted, fontSize: 10 },
  budgetStatus: { ...typography.caption, fontSize: 11, marginTop: 2 },
  dataNote: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 11,
    textAlign: "center",
    paddingVertical: spacing.sm,
  },
  empty: { ...typography.caption, color: colors.textMuted, paddingVertical: spacing.sm },

  sheetLabel: { ...typography.micro, color: colors.textMuted, marginTop: spacing.xs },
  filterGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  horizontalChips: { flexDirection: "row", gap: spacing.sm },
  resetButton: { alignItems: "center", paddingVertical: spacing.md },
  resetText: { ...typography.caption, color: colors.expense, fontWeight: "700" },
});
