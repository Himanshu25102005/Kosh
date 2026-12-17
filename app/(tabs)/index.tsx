import { useCallback, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AmountText } from "@/components/AmountText";
import { AppBottomSheet } from "@/components/AppBottomSheet";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { Card } from "@/components/Card";
import { CashFlowChart } from "@/components/CashFlowChart";
import { EmptyState } from "@/components/EmptyState";
import { FilterChip } from "@/components/FilterChip";
import { IconButton } from "@/components/IconButton";
import { KoshBrand } from "@/components/KoshBrand";
import { ProgressBar } from "@/components/ProgressBar";
import { QuickEntrySheet } from "@/components/QuickEntrySheet";
import { ScreenContainer } from "@/components/ScreenContainer";
import type { QuickEntryType } from "@/domain/quickEntry";
import { SectionHeader } from "@/components/SectionHeader";
import { DashboardSkeleton } from "@/components/Skeleton";
import { TransactionRow } from "@/components/TransactionRow";
import { getBudgetPulse, type BudgetPulse } from "@/repositories/budgetsRepository";
import { listUpcomingOccurrences, type UpcomingOccurrenceItem } from "@/repositories/recurringRepository";
import { listAccountBalances, type AccountBalance } from "@/repositories/accountsRepository";
import {
  getDashboardSummary,
  listAccounts,
  listCategories,
  type DashboardFilter,
  type DashboardSummary,
} from "@/repositories/financeRepository";
import { listGoalSummaries, type GoalSummary } from "@/repositories/goalsRepository";
import {
  getMonthlyAllocationSummary,
  getPlanningSummary,
  type MonthlyAllocationSummary,
} from "@/repositories/planningRepository";
import type { Account, Category } from "@/database/schema";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";

const emptySummary = (month: string): DashboardSummary => ({
  month,
  netWorthPaise: 0,
  cashPaise: 0,
  incomePaise: 0,
  expensePaise: 0,
  savingsPaise: 0,
  savingsBalancePaise: 0,
  spendableBalancePaise: 0,
  goalSavedPaise: 0,
  savingsRate: 0,
  spendingByCategory: [],
  recentTransactions: [],
  trend: [],
});

type Group = NonNullable<DashboardFilter["accountGroup"]>;

function currentMonthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string) {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
  });
}

function shiftMonth(month: string, offset: number) {
  const date = new Date(`${month}-01T12:00:00`);
  date.setMonth(date.getMonth() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function greetingForHour(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export default function DashboardScreen() {
  const { hidden, toggleHidden } = useBalanceVisibility();
  const [month, setMonth] = useState(currentMonthKey);
  const [summary, setSummary] = useState<DashboardSummary>(() => emptySummary(currentMonthKey()));
  const [displayName, setDisplayName] = useState("Saish");
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [allocations, setAllocations] = useState<MonthlyAllocationSummary[]>([]);
  const [budgets, setBudgets] = useState<BudgetPulse[]>([]);
  const [upcomingPayments, setUpcomingPayments] = useState<UpcomingOccurrenceItem[]>([]);
  const [accountBalances, setAccountBalances] = useState<AccountBalance[]>([]);
  const [allAccounts, setAllAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [filter, setFilter] = useState<DashboardFilter>({ accountGroup: "all" });
  const [filterOpen, setFilterOpen] = useState(false);
  const [spendableOpen, setSpendableOpen] = useState(false);
  const [quickEntryType, setQuickEntryType] = useState<QuickEntryType | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (pull = false) => {
      if (pull) setRefreshing(true);
      else setLoading(true);
      try {
        const [
          nextSummary,
          profile,
          nextAllocations,
          nextBudgets,
          nextUpcoming,
          nextAccounts,
          nextGoals,
          rawAccounts,
          rawCategories,
        ] = await Promise.all([
          getDashboardSummary(month, filter),
          getPlanningSummary(),
          getMonthlyAllocationSummary(month),
          getBudgetPulse(month),
          listUpcomingOccurrences(14),
          listAccountBalances(),
          listGoalSummaries(),
          listAccounts(true),
          listCategories(undefined, true),
        ]);
        setSummary(nextSummary);
        setDisplayName(profile.profile.name || "Saish");
        setAvatarUri(profile.profile.avatarUri ?? null);
        setAllocations(nextAllocations);
        setBudgets(nextBudgets);
        setUpcomingPayments(nextUpcoming);
        setAccountBalances(nextAccounts);
        setGoals(nextGoals);
        setAllAccounts(rawAccounts);
        setCategories(rawCategories);
      } catch {
        setSummary(emptySummary(month));
        setAllocations([]);
        setAccountBalances([]);
        setGoals([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [filter, month],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const accountNameMap = useMemo(
    () => new Map(allAccounts.map((item) => [item.id, item.name])),
    [allAccounts],
  );
  const categoryNameMap = useMemo(
    () => new Map(categories.map((item) => [item.id, item.name])),
    [categories],
  );

  const visibleAccounts = useMemo(
    () =>
      accountBalances
        .filter((item) => !item.archived)
        .filter((item) => !filter.accountId || item.id === filter.accountId)
        .filter((item) =>
          filter.accountGroup === "spending"
            ? item.isSpending === 1
            : filter.accountGroup === "savings"
              ? item.isSavings === 1
              : filter.accountGroup === "untagged"
                ? item.isSpending === 0 && item.isSavings === 0
                : true,
        ),
    [accountBalances, filter],
  );

  const spendingAccounts = useMemo(
    () => accountBalances.filter((a) => !a.archived && a.isSpending === 1),
    [accountBalances],
  );

  const filterTitle = filter.accountId
    ? visibleAccounts[0]?.name ?? "Account"
    : filter.accountGroup === "all"
      ? "All accounts"
      : `${filter.accountGroup?.[0].toUpperCase()}${filter.accountGroup?.slice(1)}`;

  const completedAllocations = allocations.filter((item) => item.complete).length;
  const maxCategory = Math.max(1, ...summary.spendingByCategory.map((item) => item.amountPaise));
  const plannedTotalPaise = allocations.reduce((sum, item) => sum + item.amountPaise, 0);
  const completedTotalPaise = allocations.reduce((sum, item) => sum + item.completedPaise, 0);
  const priorityBudgets = useMemo(
    () =>
      [...budgets]
        .sort((a, b) => b.metrics.usageRatio - a.metrics.usageRatio)
        .slice(0, 3),
    [budgets],
  );

  function setAccountFilter(value: string) {
    setFilter(value === "all" ? { accountGroup: "all" } : { accountId: value });
    setFilterOpen(false);
  }

  function setGroupFilter(value: Group) {
    setFilter({ accountGroup: value });
    setFilterOpen(false);
  }

  return (
    <ScreenContainer refreshing={refreshing} onRefresh={() => void load(true)}>
      {/* Compact Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            onPress={() => {
              haptics.selection();
              router.push("/profile");
            }}
            style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
          >
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
            ) : (
              <Text style={styles.avatarText}>{displayName.slice(0, 1).toUpperCase()}</Text>
            )}
          </Pressable>
          <View style={styles.greetingWrap}>
            <Text style={styles.greeting} numberOfLines={1}>
              {greetingForHour()}, {displayName}
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <KoshBrand variant="wordmark" size="sm" />
          <IconButton
            icon={hidden ? "eye-off-outline" : "eye-outline"}
            onPress={toggleHidden}
            accessibilityLabel={hidden ? "Show balances" : "Hide balances"}
          />
        </View>
      </View>

      {/* Month Selector & Scope Filter Row */}
      <View style={styles.controlsRow}>
        <View style={styles.monthPill}>
          <Pressable
            onPress={() => {
              haptics.selection();
              setMonth((v) => shiftMonth(v, -1));
            }}
            hitSlop={6}
            style={styles.monthArrowBtn}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
          >
            <Ionicons name="chevron-back" size={16} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={() => {
              haptics.selection();
              setMonth(currentMonthKey());
            }}
            style={styles.monthCenter}
            accessibilityRole="button"
            accessibilityLabel="Reset to current month"
          >
            <Text style={styles.monthText}>{monthLabel(month)}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              haptics.selection();
              setMonth((v) => shiftMonth(v, 1));
            }}
            hitSlop={6}
            style={styles.monthArrowBtn}
            accessibilityRole="button"
            accessibilityLabel="Next month"
          >
            <Ionicons name="chevron-forward" size={16} color={colors.text} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => {
            haptics.selection();
            setFilterOpen(true);
          }}
          style={({ pressed }) => [styles.scopePill, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Filter accounts"
        >
          <Ionicons name="funnel-outline" size={14} color={colors.accent} />
          <Text style={styles.scopeText} numberOfLines={1}>
            {filterTitle}
          </Text>
        </Pressable>
      </View>

      {loading && summary.recentTransactions.length === 0 ? (
        <DashboardSkeleton />
      ) : (
        <>
          {/* Primary Financial Overview */}
          <Card style={styles.heroCard}>
            <View style={styles.heroTop}>
              <Text style={styles.heroLabel}>NET WORTH</Text>
              <Pressable
                onPress={() => {
                  haptics.light();
                  setSpendableOpen(true);
                }}
                style={styles.breakdownTrigger}
                accessibilityRole="button"
                accessibilityLabel="View spendable breakdown"
              >
                <Text style={styles.breakdownText}>Spendable breakdown</Text>
                <Ionicons name="chevron-forward" size={12} color={colors.textMuted} />
              </Pressable>
            </View>

            <AmountText
              paise={summary.netWorthPaise}
              size="hero"
              color={colors.text}
              accessibilityPrefix="Net worth"
            />

            <View style={styles.heroMetrics}>
              <Pressable
                onPress={() => {
                  haptics.light();
                  setSpendableOpen(true);
                }}
                style={styles.heroMetricItem}
              >
                <Text style={styles.metricLabel}>SPENDABLE</Text>
                <AmountText
                  paise={summary.spendableBalancePaise}
                  size="small"
                  color={summary.spendableBalancePaise >= 0 ? colors.income : colors.expense}
                />
              </Pressable>

              <View style={styles.verticalDivider} />

              <View style={styles.heroMetricItem}>
                <Text style={styles.metricLabel}>SAVINGS</Text>
                <AmountText
                  paise={summary.savingsBalancePaise}
                  size="small"
                  color={colors.text}
                />
              </View>

              {summary.goalSavedPaise > 0 ? (
                <>
                  <View style={styles.verticalDivider} />
                  <View style={styles.heroMetricItem}>
                    <Text style={styles.metricLabel}>GOALS</Text>
                    <AmountText
                      paise={summary.goalSavedPaise}
                      size="small"
                      color={colors.goal}
                    />
                  </View>
                </>
              ) : null}
            </View>
          </Card>

          {/* Quick Actions */}
          <View style={styles.quickRow}>
            <Pressable
              onPress={() => {
                haptics.light();
                setQuickEntryType("expense");
              }}
              style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Add expense"
            >
              <View style={[styles.quickIcon, { backgroundColor: colors.expenseSoft }]}>
                <Ionicons name="arrow-up-outline" size={18} color={colors.expense} />
              </View>
              <Text style={styles.quickLabel}>Expense</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.light();
                setQuickEntryType("income");
              }}
              style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Add income"
            >
              <View style={[styles.quickIcon, { backgroundColor: colors.incomeSoft }]}>
                <Ionicons name="arrow-down-outline" size={18} color={colors.income} />
              </View>
              <Text style={styles.quickLabel}>Income</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.light();
                setQuickEntryType("transfer");
              }}
              style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Transfer money"
            >
              <View style={[styles.quickIcon, { backgroundColor: colors.transferSoft }]}>
                <Ionicons name="swap-horizontal-outline" size={18} color={colors.transfer} />
              </View>
              <Text style={styles.quickLabel}>Transfer</Text>
            </Pressable>
          </View>

          {/* Monthly Overview */}
          <View style={styles.row}>
            <Card style={styles.halfCard}>
              <Text style={styles.metricLabel}>MONTHLY INCOME</Text>
              <AmountText
                paise={summary.incomePaise}
                size="medium"
                color={colors.income}
                accessibilityPrefix="Monthly income"
              />
              <Text style={styles.metricSub}>{monthLabel(month)}</Text>
            </Card>
            <Card style={styles.halfCard}>
              <Text style={styles.metricLabel}>MONTHLY SPENDING</Text>
              <AmountText
                paise={-summary.expensePaise}
                size="medium"
                color={colors.expense}
                accessibilityPrefix="Monthly spending"
              />
              <Text style={styles.metricSub}>
                {summary.incomePaise > 0
                  ? `${Math.round(summary.savingsRate * 100)}% saved`
                  : monthLabel(month)}
              </Text>
            </Card>
          </View>

          {/* Monthly Allocations Summary (if any exist) */}
          {allocations.length > 0 ? (
            <Card style={styles.allocationCard}>
              <View style={styles.allocationTop}>
                <View>
                  <Text style={styles.metricLabel}>MONTHLY ALLOCATIONS</Text>
                  <Text style={styles.allocationMeta}>
                    {completedAllocations} of {allocations.length} completed
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    router.push("/profile");
                  }}
                  hitSlop={8}
                >
                  <Text style={styles.linkText}>Manage</Text>
                </Pressable>
              </View>
              <ProgressBar
                ratio={plannedTotalPaise > 0 ? completedTotalPaise / plannedTotalPaise : 0}
                color={colors.income}
                height={6}
                style={styles.allocationBar}
              />
            </Card>
          ) : null}

          {/* Recent Activity (prioritized above deep sections) */}
          <SectionHeader
            title="Recent activity"
            action="View all"
            onActionPress={() => {
              haptics.selection();
              router.push("/(tabs)/transactions");
            }}
          />
          <Card style={styles.listCard}>
            {summary.recentTransactions.length === 0 ? (
              <EmptyState
                compact
                icon="receipt-outline"
                title="No activity yet"
                message="Record an expense, income, or transfer to see it here."
              />
            ) : (
              summary.recentTransactions.map((item, idx) => (
                <TransactionRow
                  key={item.id}
                  item={item}
                  compact
                  showDivider={idx < summary.recentTransactions.length - 1}
                  accountName={accountNameMap.get(item.accountId)}
                  relatedAccountName={accountNameMap.get(item.relatedAccountId ?? "")}
                  categoryName={categoryNameMap.get(item.categoryId ?? "")}
                  onPress={() =>
                    router.push(`/add-transaction?editId=${encodeURIComponent(item.id)}`)
                  }
                />
              ))
            )}
          </Card>

          {/* Cash Flow Visualization */}
          <SectionHeader
            title="Cash flow"
            action="Insights"
            onActionPress={() => {
              haptics.selection();
              router.push("/(tabs)/analytics");
            }}
          />
          <CashFlowChart data={summary.trend} />

          {/* Compact Upcoming Payments (only when relevant) */}
          {upcomingPayments.length > 0 ? (
            <>
              <SectionHeader
                title="Upcoming payments"
                action="View all"
                onActionPress={() => {
                  haptics.selection();
                  router.push("/recurring");
                }}
              />
              <Card style={styles.listCard}>
                {upcomingPayments.slice(0, 3).map((item, idx, arr) => {
                  const isOverdue = item.status === "overdue";
                  const isDue = item.status === "due";
                  return (
                    <Pressable
                      key={`${item.recurringId}-${item.dueDate}`}
                      onPress={() => router.push("/recurring")}
                      style={[
                        styles.upcomingRow,
                        idx < arr.length - 1 && styles.rowDivider,
                      ]}
                    >
                      <View
                        style={[
                          styles.statusDot,
                          {
                            backgroundColor: isOverdue
                              ? colors.expense
                              : isDue
                                ? colors.warning
                                : colors.textMuted,
                          },
                        ]}
                      />
                      <View style={styles.upcomingCopy}>
                        <Text style={styles.categoryName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text
                          style={[
                            styles.upcomingDue,
                            isOverdue && { color: colors.expense },
                            isDue && { color: colors.warning },
                          ]}
                        >
                          {isOverdue
                            ? `Overdue · ${item.dueDate}`
                            : isDue
                              ? "Due today"
                              : item.dueDate}
                        </Text>
                      </View>
                      <AmountText paise={item.amountPaise} size="small" color={colors.text} />
                    </Pressable>
                  );
                })}
              </Card>
            </>
          ) : null}

          {/* Spending by Category */}
          <SectionHeader
            title="Top categories"
            action="See all"
            onActionPress={() => {
              haptics.selection();
              router.push("/(tabs)/analytics");
            }}
          />
          <Card>
            {summary.spendingByCategory.length === 0 ? (
              <Text style={styles.emptyInline}>
                No expenses recorded for {monthLabel(month)}.
              </Text>
            ) : (
              <View style={styles.stackGap}>
                {summary.spendingByCategory.slice(0, 5).map((cat) => (
                  <Pressable
                    key={cat.categoryId ?? cat.name}
                    onPress={() => router.push("/(tabs)/transactions")}
                    style={styles.categoryItem}
                  >
                    <View style={styles.categoryTop}>
                      <Text style={styles.categoryName} numberOfLines={1}>
                        {cat.name}
                      </Text>
                      <AmountText paise={-cat.amountPaise} size="small" color={colors.expense} />
                    </View>
                    <ProgressBar
                      ratio={cat.amountPaise / maxCategory}
                      color={colors.expense}
                      height={5}
                    />
                  </Pressable>
                ))}
              </View>
            )}
          </Card>

          {/* Compact Spending Limits Summary (only when configured) */}
          {priorityBudgets.length > 0 ? (
            <>
              <SectionHeader
                title="Spending limits"
                action="View all"
                onActionPress={() => {
                  haptics.selection();
                  router.push("/budgets");
                }}
              />
              <Card>
                <View style={styles.stackGap}>
                  {priorityBudgets.map((limit) => {
                    const barColor =
                      limit.metrics.status === "over_budget"
                        ? colors.expense
                        : limit.metrics.status === "near_limit"
                          ? colors.warning
                          : colors.income;
                    return (
                      <Pressable
                        key={limit.id}
                        onPress={() => router.push("/budgets")}
                        style={styles.categoryItem}
                      >
                        <View style={styles.categoryTop}>
                          <Text style={styles.categoryName} numberOfLines={1}>
                            {limit.categoryName}
                          </Text>
                          <Text style={[styles.limitPct, { color: barColor }]}>
                            {Math.round(limit.metrics.usageRatio * 100)}%
                          </Text>
                        </View>
                        <ProgressBar
                          ratio={limit.metrics.usageRatio}
                          color={barColor}
                          height={5}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              </Card>
            </>
          ) : null}

          {/* Active Goals */}
          {goals.length > 0 ? (
            <>
              <SectionHeader
                title="Active goals"
                action="See all"
                onActionPress={() => {
                  haptics.selection();
                  router.push("/(tabs)/goals");
                }}
              />
              <Card style={styles.listCard}>
                {goals.slice(0, 3).map((goal, idx) => (
                  <Pressable
                    key={goal.id}
                    onPress={() => router.push(`/goal/${goal.id}`)}
                    style={[
                      styles.goalRow,
                      idx < Math.min(goals.length, 3) - 1 && styles.rowDivider,
                    ]}
                  >
                    <View style={styles.goalTop}>
                      <Text style={styles.goalName} numberOfLines={1}>
                        {goal.name}
                      </Text>
                      <Text style={styles.goalPct}>
                        {(goal.metrics.progressRatio * 100).toFixed(0)}%
                      </Text>
                    </View>
                    <ProgressBar ratio={goal.metrics.progressRatio} color={colors.accent} height={6} />
                    <View style={styles.goalMeta}>
                      <AmountText
                        paise={goal.metrics.contributedPaise}
                        size="small"
                        color={colors.income}
                      />
                      <Text style={styles.goalOf}>of</Text>
                      <AmountText
                        paise={goal.targetAmountPaise}
                        size="small"
                        color={colors.textMuted}
                      />
                    </View>
                  </Pressable>
                ))}
              </Card>
            </>
          ) : null}
        </>
      )}

      {/* Account Scope Filter Sheet */}
      <AppBottomSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Home view"
        subtitle="Filter dashboard metrics by account or group"
        snapPoints={["58%", "82%"]}
      >
        <Text style={styles.sheetLabel}>Account group</Text>
        <View style={styles.chipGrid}>
          {(
            [
              ["all", "All accounts"],
              ["spending", "Spending"],
              ["savings", "Savings"],
              ["untagged", "No tag"],
            ] as Array<[Group, string]>
          ).map(([value, label]) => (
            <FilterChip
              key={value}
              label={label}
              active={!filter.accountId && filter.accountGroup === value}
              onPress={() => setGroupFilter(value)}
            />
          ))}
        </View>

        <Text style={styles.sheetLabel}>Individual account</Text>
        <View style={styles.sheetList}>
          {accountBalances
            .filter((item) => !item.archived)
            .map((account) => (
              <Pressable
                key={account.id}
                onPress={() => setAccountFilter(account.id)}
                style={[
                  styles.sheetOption,
                  filter.accountId === account.id && styles.sheetOptionActive,
                ]}
              >
                <Text style={styles.sheetOptionName}>{account.name}</Text>
                <AmountText
                  paise={account.balancePaise}
                  size="small"
                  color={account.balancePaise >= 0 ? colors.income : colors.expense}
                />
              </Pressable>
            ))}
        </View>

        <Pressable
          onPress={() => {
            setFilter({ accountGroup: "all" });
            setFilterOpen(false);
          }}
          style={styles.clearBtn}
        >
          <Text style={styles.clearText}>Reset to all accounts</Text>
        </Pressable>
      </AppBottomSheet>

      {/* Spendable Breakdown Sheet */}
      <AppBottomSheet
        visible={spendableOpen}
        onClose={() => setSpendableOpen(false)}
        title="Spendable by account"
        subtitle="Available balance across active spending accounts"
        snapPoints={["50%", "75%"]}
      >
        {spendingAccounts.length === 0 ? (
          <Text style={styles.emptyInline}>No active spending accounts.</Text>
        ) : (
          spendingAccounts.map((account) => (
            <View key={account.id} style={styles.sheetOption}>
              <View style={styles.spendCopy}>
                <Text style={styles.sheetOptionName}>{account.name}</Text>
                {account.reservedGoalPaise > 0 ? (
                  <View style={styles.reservedRow}>
                    <Text style={styles.reservedLabel}>Reserved for goals · </Text>
                    <AmountText
                      paise={account.reservedGoalPaise}
                      size="small"
                      color={colors.textMuted}
                    />
                  </View>
                ) : null}
              </View>
              <AmountText
                paise={account.availableBalancePaise}
                size="small"
                color={account.availableBalancePaise >= 0 ? colors.income : colors.expense}
              />
            </View>
          ))
        )}
      </AppBottomSheet>

      <QuickEntrySheet
        visible={quickEntryType !== null}
        initialType={quickEntryType ?? "expense"}
        onClose={() => setQuickEntryType(null)}
        onSaved={() => void load()}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  headerLeft: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md, minWidth: 0 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarImage: { width: 38, height: 38, borderRadius: radii.pill },
  avatarText: { ...typography.bodyStrong, color: colors.accent },
  greetingWrap: { flex: 1, minWidth: 0 },
  greeting: { ...typography.section, color: colors.text },
  pressed: { opacity: 0.78 },

  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  monthPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    height: 40,
    paddingHorizontal: spacing.xs,
  },
  monthArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  monthCenter: { flex: 1, alignItems: "center", justifyContent: "center" },
  monthText: { ...typography.caption, color: colors.text, fontWeight: "700" },
  scopePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    height: 40,
    paddingHorizontal: spacing.md,
    maxWidth: 150,
  },
  scopeText: { ...typography.caption, color: colors.text },

  heroCard: { padding: spacing.base, gap: spacing.xs },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroLabel: { ...typography.micro, color: colors.textMuted },
  breakdownTrigger: { flexDirection: "row", alignItems: "center", gap: 2 },
  breakdownText: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  heroMetrics: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  heroMetricItem: { flex: 1, gap: 2 },
  verticalDivider: { width: 1, height: 28, backgroundColor: colors.border },
  metricLabel: { ...typography.micro, color: colors.textMuted },

  quickRow: { flexDirection: "row", gap: spacing.sm },
  quickBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    minHeight: 48,
    paddingHorizontal: spacing.sm,
  },
  quickIcon: {
    width: 28,
    height: 28,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  quickLabel: { ...typography.caption, color: colors.text, fontWeight: "700" },

  row: { flexDirection: "row", gap: spacing.sm },
  halfCard: { flex: 1, gap: spacing.xs },
  metricSub: { ...typography.caption, color: colors.textMuted, fontSize: 11 },

  allocationCard: { gap: spacing.sm },
  allocationTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  allocationMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  linkText: { ...typography.caption, color: colors.accent, fontWeight: "700" },
  allocationBar: { marginTop: spacing.xs },

  listCard: { paddingVertical: spacing.xs },
  stackGap: { gap: spacing.md },
  categoryItem: { gap: spacing.xs },
  categoryTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  categoryName: { ...typography.bodyStrong, color: colors.text, flex: 1, marginRight: spacing.sm },
  limitPct: { ...typography.caption, fontWeight: "700", fontVariant: ["tabular-nums"] },
  upcomingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  statusDot: { width: 8, height: 8, borderRadius: radii.pill },
  upcomingCopy: { flex: 1, minWidth: 0 },
  upcomingDue: { ...typography.caption, color: colors.textMuted, fontSize: 11, marginTop: 2 },

  goalRow: { paddingVertical: spacing.md, gap: spacing.sm },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  goalTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  goalName: { ...typography.bodyStrong, color: colors.text, flex: 1, marginRight: spacing.sm },
  goalPct: { ...typography.caption, color: colors.accent, fontWeight: "700", fontVariant: ["tabular-nums"] },
  goalMeta: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  goalOf: { ...typography.caption, color: colors.textMuted },

  emptyInline: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },

  sheetLabel: { ...typography.micro, color: colors.textMuted, marginTop: spacing.xs },
  chipGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  sheetList: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    overflow: "hidden",
  },
  sheetOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sheetOptionActive: { backgroundColor: colors.accentSoft },
  sheetOptionName: { ...typography.bodyStrong, color: colors.text },
  spendCopy: { flex: 1, minWidth: 0 },
  reservedRow: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  reservedLabel: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  clearBtn: { alignItems: "center", paddingVertical: spacing.md },
  clearText: { ...typography.caption, color: colors.expense, fontWeight: "700" },
});
