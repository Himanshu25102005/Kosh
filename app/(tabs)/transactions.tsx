import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AppBottomSheet } from "@/components/AppBottomSheet";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { Fab } from "@/components/Fab";
import { FilterChip } from "@/components/FilterChip";
import { IconButton } from "@/components/IconButton";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { SpendingCalendar } from "@/components/SpendingCalendar";
import { useToast } from "@/components/ToastContext";
import { TransactionRow } from "@/components/TransactionRow";
import type { Account, Category, Transaction } from "@/database/schema";
import { todayLocalDateKey } from "@/domain/dates";
import { transactionTypeLabel, type TransactionType } from "@/domain/transactions";
import {
  deleteTransaction,
  listAccounts,
  listCategories,
  listTransactions,
} from "@/repositories/financeRepository";
import { listGoalSummaries, type GoalSummary } from "@/repositories/goalsRepository";
import {
  getMonthlyAllocationSummary,
  type MonthlyAllocationSummary,
} from "@/repositories/planningRepository";
import { haptics } from "@/services/haptics";
import {
  getActivityViewMode,
  setActivityViewMode,
  type ActivityViewMode,
} from "@/services/preferences";
import { colors, radii, spacing, typography } from "@/theme";
import { refreshFinanceWidget } from "@/widgets/refreshFinanceWidget";

type TypeFilter = "all" | TransactionType;
type GroupFilter = "all" | "spending" | "savings" | "untagged";

const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const shiftMonth = (month: string, offset: number) => {
  const d = new Date(`${month}-01T12:00:00`);
  d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const monthLabel = (month: string) =>
  new Date(`${month}-01T12:00:00`).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
  });

const dateLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const transferKey = (item: Transaction) =>
  item.transferGroupId ??
  `${item.date}:${item.amountPaise}:${[item.accountId, item.relatedAccountId ?? ""].sort().join(":")}`;

export default function TransactionsScreen() {
  const insets = useSafeAreaInsets();
  const { hidden, toggleHidden } = useBalanceVisibility();
  const { showToast } = useToast();

  const [items, setItems] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [allocations, setAllocations] = useState<MonthlyAllocationSummary[]>([]);

  const [type, setType] = useState<TypeFilter>("all");
  const [group, setGroup] = useState<GroupFilter>("all");
  const [accountId, setAccountId] = useState("all");
  const [categoryId, setCategoryId] = useState("all");
  const [goalId, setGoalId] = useState("all");
  const [allocationId, setAllocationId] = useState("all");
  const [month, setMonth] = useState(currentMonth());
  const [allMonths, setAllMonths] = useState(false);
  const [viewMode, setViewMode] = useState<ActivityViewMode>("list");
  const [selectedDate, setSelectedDate] = useState(todayLocalDateKey());
  const [query, setQuery] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);

  useEffect(() => {
    void getActivityViewMode().then(setViewMode);
  }, []);

  function handleViewModeChange(nextMode: ActivityViewMode) {
    setViewMode(nextMode);
    if (nextMode === "calendar") {
      setAllMonths(false);
      if (selectedDate.slice(0, 7) !== month) {
        setSelectedDate(`${month}-01`);
      }
    }
    void setActivityViewMode(nextMode);
  }

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [nextItems, nextAccounts, nextCategories, nextGoals, nextAllocations] =
        await Promise.all([
          listTransactions(),
          listAccounts(true),
          listCategories(undefined, true),
          listGoalSummaries(true),
          getMonthlyAllocationSummary(month),
        ]);
      setItems(nextItems);
      setAccounts(nextAccounts);
      setCategories(nextCategories);
      setGoals(nextGoals);
      setAllocations(nextAllocations);
    } finally {
      setRefreshing(false);
    }
  }, [month]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const accountNames = useMemo(
    () => new Map(accounts.map((item) => [item.id, item.name])),
    [accounts],
  );
  const categoryNames = useMemo(
    () => new Map(categories.map((item) => [item.id, item.name])),
    [categories],
  );
  const goalNames = useMemo(
    () => new Map(goals.map((item) => [item.id, item.name])),
    [goals],
  );
  const allocationNames = useMemo(
    () => new Map(allocations.map((item) => [item.id, item.name])),
    [allocations],
  );

  const activeCategories = useMemo(
    () => categories.filter((item) => item.archived === 0),
    [categories],
  );

  const filterCategories =
    type === "expense"
      ? activeCategories.filter((item) => item.kind === "expense")
      : type === "income"
        ? activeCategories.filter((item) => item.kind === "income")
        : type === "transfer" || type === "balance_adjustment" || type === "goal_contribution"
          ? []
          : activeCategories;

  const categoryEnabled = !["transfer", "balance_adjustment", "goal_contribution"].includes(type);

  const accountMatches = useCallback(
    (item: Transaction) => {
      const first = accounts.find((account) => account.id === item.accountId);
      const related = accounts.find((account) => account.id === item.relatedAccountId);
      const matchGroup = (account?: Account) =>
        !account ||
        group === "all" ||
        (group === "spending" && account.isSpending === 1) ||
        (group === "savings" && account.isSavings === 1) ||
        (group === "untagged" && account.isSpending === 0 && account.isSavings === 0);

      return (
        (accountId === "all" ||
          item.accountId === accountId ||
          item.relatedAccountId === accountId) &&
        matchGroup(first) &&
        ((item.type !== "transfer" && item.type !== "goal_contribution") || matchGroup(related))
      );
    },
    [accountId, accounts, group],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    const seen = new Set<string>();
    return items
      .filter((item) => {
        const searchable =
          `${item.merchant ?? ""} ${item.note ?? ""} ${item.date} ${item.type} ${accountNames.get(item.accountId) ?? ""} ${accountNames.get(item.relatedAccountId ?? "") ?? ""} ${categoryNames.get(item.categoryId ?? "") ?? ""} ${goalNames.get(item.goalId ?? "") ?? ""} ${allocationNames.get(item.allocationId ?? "") ?? ""}`.toLocaleLowerCase();
        return (
          (type === "all" || item.type === type) &&
          (allMonths || item.date.slice(0, 7) === month) &&
          (categoryId === "all" || item.categoryId === categoryId) &&
          (goalId === "all" || item.goalId === goalId) &&
          (allocationId === "all" || item.allocationId === allocationId) &&
          accountMatches(item) &&
          (!q || searchable.includes(q))
        );
      })
      .filter((item) => {
        if (item.type !== "transfer" && item.type !== "goal_contribution") return true;
        const key = transferKey(item);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, [
    accountMatches,
    accountNames,
    allocationId,
    allocationNames,
    allMonths,
    categoryId,
    categoryNames,
    goalId,
    goalNames,
    items,
    month,
    query,
    type,
  ]);

  const sections = useMemo(() => {
    const groups = new Map<string, Transaction[]>();
    visible.forEach((item) => groups.set(item.date, [...(groups.get(item.date) ?? []), item]));
    return [...groups.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([title, data]) => ({
        title,
        data: data.sort((a, b) => (b.occurredAt ?? "").localeCompare(a.occurredAt ?? "")),
      }));
  }, [visible]);

  const hasActiveFilters =
    type !== "all" ||
    group !== "all" ||
    accountId !== "all" ||
    categoryId !== "all" ||
    goalId !== "all" ||
    allocationId !== "all" ||
    query.trim().length > 0;

  const filterSummary = `${type === "all" ? "All types" : transactionTypeLabel(type)} · ${
    accountId !== "all"
      ? accountNames.get(accountId)
      : group !== "all"
        ? `${group[0].toUpperCase()}${group.slice(1)}`
        : "All accounts"
  }${categoryEnabled && categoryId !== "all" ? ` · ${categoryNames.get(categoryId) ?? "Category"}` : ""}`;

  function resetFilters() {
    setType("all");
    setGroup("all");
    setAccountId("all");
    setCategoryId("all");
    setGoalId("all");
    setAllocationId("all");
  }

  function selectType(value: TypeFilter) {
    setType(value);
    if (!["expense", "income"].includes(value)) setCategoryId("all");
  }

  async function performDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteTransaction(target.id);
      void refreshFinanceWidget();
      showToast("Transaction deleted", "info");
      await load();
    } catch {
      showToast("Could not delete transaction", "error");
    }
  }

  const header = (
    <View style={styles.headerBlock}>
      <ScreenHeader
        eyebrow="LOCAL LEDGER"
        title="Activity"
        subtitle={`${visible.length} matching transaction${visible.length === 1 ? "" : "s"}`}
        right={
          <IconButton
            icon={hidden ? "eye-off-outline" : "eye-outline"}
            onPress={toggleHidden}
            accessibilityLabel={hidden ? "Show balances" : "Hide balances"}
          />
        }
      />

      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search notes, accounts, categories..."
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
          returnKeyType="search"
        />
        {query ? (
          <Pressable onPress={() => setQuery("")} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <SegmentedControl
        options={[
          { value: "list", label: "List" },
          { value: "calendar", label: "Calendar" },
        ]}
        value={viewMode}
        onChange={handleViewModeChange}
      />

      <View style={styles.controls}>
        <View style={styles.monthCard}>
          <Pressable
            onPress={() => {
              haptics.selection();
              setAllMonths(false);
              const nextMonth = shiftMonth(month, -1);
              setMonth(nextMonth);
              if (selectedDate.slice(0, 7) !== nextMonth) setSelectedDate(`${nextMonth}-01`);
            }}
            style={styles.arrow}
            accessibilityLabel="Previous month"
          >
            <Ionicons name="chevron-back" size={16} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={() => {
              if (viewMode === "calendar") return;
              haptics.selection();
              setAllMonths((v) => !v);
            }}
            style={styles.monthCenter}
          >
            <Text style={styles.monthLabel}>
              {viewMode === "calendar" || !allMonths ? monthLabel(month) : "All months"}
            </Text>
            {viewMode === "list" ? (
              <Text style={styles.monthHint}>{allMonths ? "Tap for monthly" : "Tap for all"}</Text>
            ) : null}
          </Pressable>
          <Pressable
            onPress={() => {
              haptics.selection();
              setAllMonths(false);
              const nextMonth = shiftMonth(month, 1);
              setMonth(nextMonth);
              if (selectedDate.slice(0, 7) !== nextMonth) setSelectedDate(`${nextMonth}-01`);
            }}
            style={styles.arrow}
            accessibilityLabel="Next month"
          >
            <Ionicons name="chevron-forward" size={16} color={colors.text} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => {
            haptics.light();
            setFilterOpen(true);
          }}
          style={({ pressed }) => [
            styles.filterButton,
            hasActiveFilters && styles.filterButtonActive,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name="options-outline"
            size={16}
            color={hasActiveFilters ? colors.accent : colors.text}
          />
          <Text style={styles.filterButtonText} numberOfLines={1}>
            Filters
          </Text>
        </Pressable>
      </View>

      {hasActiveFilters ? (
        <View style={styles.activeFilterRow}>
          <Text style={styles.activeFilterText} numberOfLines={1}>
            {filterSummary}
            {query ? ` · “${query}”` : ""}
          </Text>
          <Pressable
            onPress={() => {
              haptics.selection();
              resetFilters();
              setQuery("");
            }}
            hitSlop={8}
          >
            <Text style={styles.clearFilters}>Clear</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.screen}>
      {viewMode === "calendar" ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load()}
              tintColor={colors.accent}
              colors={[colors.accent]}
              progressBackgroundColor={colors.surfaceElevated}
            />
          }
          contentContainerStyle={[
            styles.list,
            { paddingTop: Math.max(insets.top, 12) + spacing.sm, paddingBottom: 112 + insets.bottom },
          ]}
        >
          {header}
          <SpendingCalendar
            month={month}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            transactions={visible}
            accountNames={accountNames}
            categoryNames={categoryNames}
            goalNames={goalNames}
            allocationNames={allocationNames}
            onPressTransaction={(item) =>
              router.push(`/add-transaction?editId=${encodeURIComponent(item.id)}`)
            }
            onLongPressTransaction={(item) => {
              haptics.medium();
              setDeleteTarget(item);
            }}
          />
        </ScrollView>
      ) : (
        <SectionList
          showsVerticalScrollIndicator={false}
          sections={sections}
          keyExtractor={(item) => item.id}
          renderSectionHeader={({ section }) => (
            <View style={styles.dateHeaderWrap}>
              <Text style={styles.dateHeader}>{dateLabel(section.title)}</Text>
              <Text style={styles.dateCount}>{section.data.length}</Text>
            </View>
          )}
          renderItem={({ item }) => (
            <View style={styles.rowWrap}>
              <TransactionRow
                item={item}
                accountName={accountNames.get(item.accountId)}
                relatedAccountName={accountNames.get(item.relatedAccountId ?? "")}
                categoryName={categoryNames.get(item.categoryId ?? "")}
                goalName={goalNames.get(item.goalId ?? "")}
                allocationName={allocationNames.get(item.allocationId ?? "")}
                onPress={() =>
                  router.push(`/add-transaction?editId=${encodeURIComponent(item.id)}`)
                }
                onLongPress={() => {
                  haptics.medium();
                  setDeleteTarget(item);
                }}
              />
            </View>
          )}
          ListHeaderComponent={header}
          ListEmptyComponent={
            <EmptyState
              icon="receipt-outline"
              title="No matching activity"
              message="Try another month, search term, or filter."
              actionLabel={hasActiveFilters ? "Reset filters" : "Add transaction"}
              onAction={() => {
                if (hasActiveFilters) {
                  resetFilters();
                  setQuery("");
                } else {
                  router.push("/add-transaction");
                }
              }}
            />
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load()}
              tintColor={colors.accent}
              colors={[colors.accent]}
              progressBackgroundColor={colors.surfaceElevated}
            />
          }
          contentContainerStyle={[
            styles.list,
            { paddingTop: Math.max(insets.top, 12) + spacing.sm, paddingBottom: 112 + insets.bottom },
          ]}
          stickySectionHeadersEnabled={false}
        />
      )}

      <Fab
        onPress={() => router.push("/add-transaction")}
        accessibilityLabel="Add transaction"
      />

      <AppBottomSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Filter activity"
        subtitle="Combine filters to narrow the ledger"
        snapPoints={["70%", "90%"]}
      >
        <Text style={styles.filterLabel}>Transaction type</Text>
        <View style={styles.filterGrid}>
          {(
            [
              "all",
              "expense",
              "income",
              "transfer",
              "balance_adjustment",
              "goal_contribution",
            ] as TypeFilter[]
          ).map((value) => (
            <FilterChip
              key={value}
              label={value === "all" ? "All types" : transactionTypeLabel(value)}
              active={type === value}
              onPress={() => selectType(value)}
            />
          ))}
        </View>

        <Text style={styles.filterLabel}>Account group</Text>
        <View style={styles.filterGrid}>
          {(["all", "spending", "savings", "untagged"] as GroupFilter[]).map((value) => (
            <FilterChip
              key={value}
              label={
                value === "all"
                  ? "All accounts"
                  : `${value[0].toUpperCase()}${value.slice(1)}`
              }
              active={group === value && accountId === "all"}
              onPress={() => {
                setGroup(value);
                setAccountId("all");
              }}
            />
          ))}
        </View>

        <Text style={styles.filterLabel}>Individual account</Text>
        <View style={styles.optionList}>
          {accounts
            .filter((item) => item.archived === 0)
            .map((account) => (
              <Pressable
                key={account.id}
                onPress={() => {
                  haptics.selection();
                  setAccountId(account.id);
                  setGroup("all");
                }}
                style={[styles.option, accountId === account.id && styles.optionActive]}
              >
                <Text style={styles.optionName}>{account.name}</Text>
                <Text style={styles.optionMeta}>
                  {account.isSavings ? "Savings" : account.isSpending ? "Spending" : "No tag"}
                </Text>
              </Pressable>
            ))}
        </View>

        {categoryEnabled ? (
          <>
            <Text style={styles.filterLabel}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.horizontalChips}>
                {[
                  ["all", "All categories"],
                  ...filterCategories.map((item) => [item.id, item.name]),
                ].map(([id, label]) => (
                  <FilterChip
                    key={id}
                    label={label}
                    active={categoryId === id}
                    onPress={() => setCategoryId(id)}
                  />
                ))}
              </View>
            </ScrollView>
          </>
        ) : (
          <Text style={styles.noCategory}>This transaction type does not use categories.</Text>
        )}

        <Text style={styles.filterLabel}>Linked goal</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.horizontalChips}>
            {[
              ["all", "All goals"],
              ...goals.filter((item) => item.status !== "archived").map((item) => [item.id, item.name]),
            ].map(([id, label]) => (
              <FilterChip
                key={id}
                label={label}
                active={goalId === id}
                onPress={() => setGoalId(id)}
              />
            ))}
          </View>
        </ScrollView>

        <Text style={styles.filterLabel}>Linked allocation</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.horizontalChips}>
            {[["all", "All allocations"], ...allocations.map((item) => [item.id, item.name])].map(
              ([id, label]) => (
                <FilterChip
                  key={id}
                  label={label}
                  active={allocationId === id}
                  onPress={() => setAllocationId(id)}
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
          <Text style={styles.resetText}>Reset all filters</Text>
        </Pressable>
      </AppBottomSheet>

      <ConfirmDialog
        visible={deleteTarget !== null}
        title="Delete transaction?"
        message={
          deleteTarget?.transferGroupId
            ? "Both sides of this paired transfer entry will be deleted."
            : "This transaction will be permanently removed from your ledger."
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void performDelete()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: spacing.base },
  headerBlock: { gap: spacing.md, marginBottom: spacing.sm },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: 46,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: spacing.sm },
  controls: { flexDirection: "row", gap: spacing.sm },
  monthCard: {
    flex: 1.4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.xs,
    minHeight: 44,
  },
  arrow: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  monthCenter: { flex: 1, alignItems: "center" },
  monthLabel: { ...typography.caption, color: colors.text, fontWeight: "700" },
  monthHint: { fontSize: 10, color: colors.textMuted },
  filterButton: {
    flex: 0.8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  filterButtonActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  filterButtonText: { ...typography.caption, color: colors.text, fontWeight: "700" },
  pressed: { opacity: 0.78 },
  activeFilterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  activeFilterText: { ...typography.caption, color: colors.textMuted, flex: 1 },
  clearFilters: { ...typography.caption, color: colors.expense, fontWeight: "700" },
  dateHeaderWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.base,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  dateHeader: { ...typography.micro, color: colors.textMuted },
  dateCount: { ...typography.micro, color: colors.textMuted },
  rowWrap: { marginBottom: spacing.sm },
  filterLabel: { ...typography.micro, color: colors.textMuted, marginTop: spacing.xs },
  filterGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  horizontalChips: { flexDirection: "row", gap: spacing.sm },
  optionList: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  optionActive: { backgroundColor: colors.accentSoft },
  optionName: { ...typography.bodyStrong, color: colors.text },
  optionMeta: { ...typography.caption, color: colors.textMuted },
  noCategory: { ...typography.caption, color: colors.textMuted },
  resetButton: { alignItems: "center", paddingVertical: spacing.md },
  resetText: { ...typography.caption, color: colors.expense, fontWeight: "700" },
});
