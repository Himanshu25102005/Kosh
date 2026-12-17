import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AmountText } from "@/components/AmountText";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { FilterChip } from "@/components/FilterChip";
import { IconButton } from "@/components/IconButton";
import { ProgressBar } from "@/components/ProgressBar";
import { ScreenContainer } from "@/components/ScreenContainer";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { DashboardSkeleton } from "@/components/Skeleton";
import { useToast } from "@/components/ToastContext";
import { deleteGoal, listGoalSummaries, type GoalSummary } from "@/repositories/goalsRepository";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";

type SortMode = "priority" | "progress" | "deadline" | "recent";
type StatusTab = "active" | "completed";

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const sortLabel = (value: SortMode) =>
  value === "priority"
    ? "Priority"
    : value === "progress"
      ? "Progress"
      : value === "deadline"
        ? "Deadline"
        : "Recent";

export default function GoalsScreen() {
  const { hidden, toggleHidden } = useBalanceVisibility();
  const { showToast } = useToast();

  const [items, setItems] = useState<GoalSummary[]>([]);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("priority");
  const [tab, setTab] = useState<StatusTab>("active");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<GoalSummary | null>(null);

  const load = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    else setLoading(true);
    try {
      setError("");
      setItems(await listGoalSummaries(true));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Goal storage is unavailable here.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const active = useMemo(
    () => items.filter((goal) => goal.metrics.effectiveStatus !== "completed"),
    [items],
  );
  const completed = useMemo(
    () => items.filter((goal) => goal.metrics.effectiveStatus === "completed"),
    [items],
  );

  const totalActiveSavedPaise = useMemo(
    () => active.reduce((sum, goal) => sum + goal.metrics.contributedPaise, 0),
    [active],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    const source = tab === "completed" ? completed : active;
    return [...source]
      .filter((goal) => `${goal.name} ${goal.notes ?? ""}`.toLocaleLowerCase().includes(q))
      .sort((a, b) =>
        sort === "progress"
          ? b.metrics.progressRatio - a.metrics.progressRatio
          : sort === "deadline"
            ? (a.deadline || "9999").localeCompare(b.deadline || "9999")
            : sort === "recent"
              ? b.createdAt.localeCompare(a.createdAt)
              : b.priority - a.priority || b.metrics.progressRatio - a.metrics.progressRatio,
      );
  }, [active, completed, query, sort, tab]);

  async function confirmDeleteGoal() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteGoal(target.id);
      showToast(`Deleted "${target.name}"`, "info");
      await load();
    } catch (reason) {
      showToast(
        reason instanceof Error ? reason.message : "Could not delete goal.",
        "error",
      );
    }
  }

  function renderGoal(goal: GoalSummary) {
    const isCompleted = goal.metrics.effectiveStatus === "completed";
    const isOverdue = goal.metrics.isOverdue;

    return (
      <Card key={goal.id} style={styles.goalCard}>
        <Pressable
          onPress={() => {
            haptics.selection();
            router.push(`/goal/${goal.id}`);
          }}
          onLongPress={() => {
            haptics.medium();
            setDeleteTarget(goal);
          }}
          delayLongPress={320}
          style={({ pressed }) => [pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Open goal ${goal.name}`}
        >
          <View style={styles.goalTop}>
            <View style={[styles.goalIcon, isCompleted && styles.goalIconDone]}>
              <Ionicons
                name={isCompleted ? "checkmark-outline" : "flag-outline"}
                size={18}
                color={isCompleted ? colors.income : colors.accent}
              />
            </View>

            <View style={styles.goalCopy}>
              <View style={styles.nameLine}>
                <Text style={styles.goalName} numberOfLines={1}>
                  {goal.name}
                </Text>
                {goal.priority === 1 ? (
                  <View style={styles.priorityBadge}>
                    <Text style={styles.priorityText}>Priority</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.goalDeadline, isOverdue && styles.overdue]} numberOfLines={1}>
                {isCompleted
                  ? "Completed"
                  : isOverdue
                    ? `Overdue · ${goal.deadline}`
                    : goal.deadline
                      ? `Due ${goal.deadline}`
                      : "No deadline"}
              </Text>
            </View>

            <Text style={[styles.goalPercent, isCompleted && { color: colors.income }]}>
              {percent(goal.metrics.progressRatio)}
            </Text>
          </View>

          <ProgressBar
            ratio={goal.metrics.progressRatio}
            color={isCompleted ? colors.income : colors.accent}
            height={7}
            style={styles.progress}
          />

          <View style={styles.amountRow}>
            <View style={styles.savedInline}>
              <AmountText paise={goal.metrics.contributedPaise} size="small" color={colors.income} />
              <Text style={styles.of}>of</Text>
              <AmountText paise={goal.targetAmountPaise} size="small" color={colors.textMuted} />
            </View>

            {isCompleted ? (
              <Text style={styles.remaining}>Target reached</Text>
            ) : goal.metrics.remainingPaise > 0 ? (
              <View style={styles.remainingRow}>
                <AmountText
                  paise={goal.metrics.remainingPaise}
                  size="small"
                  color={colors.textMuted}
                />
                <Text style={styles.remaining}> left</Text>
              </View>
            ) : (
              <Text style={styles.remaining}>Target reached</Text>
            )}
          </View>

          <View style={styles.bottomLine}>
            {isCompleted ? (
              <Text style={styles.monthly}>Completed goal</Text>
            ) : goal.metrics.requiredMonthlyPaise > 0 ? (
              <View style={styles.paceInline}>
                <AmountText
                  paise={goal.metrics.requiredMonthlyPaise}
                  size="small"
                  color={colors.textMuted}
                />
                <Text style={styles.monthly}> / mo</Text>
              </View>
            ) : (
              <Text style={styles.monthly}>No monthly pace</Text>
            )}

            <View style={styles.openRow}>
              <Text style={styles.open}>Details</Text>
              <Ionicons name="chevron-forward" size={14} color={colors.accent} />
            </View>
          </View>
        </Pressable>
      </Card>
    );
  }

  if (error) {
    return (
      <ScreenContainer scroll={false}>
        <EmptyState
          icon="flag-outline"
          title="Goals need the Android app"
          message="Use a native Android build to create and track savings goals."
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer refreshing={refreshing} onRefresh={() => void load(true)}>
      <ScreenHeader
        eyebrow="SAVINGS SYSTEM"
        title="Goals"
        subtitle={`${active.length} active · ${completed.length} completed`}
        right={
          <>
            <IconButton
              icon={hidden ? "eye-off-outline" : "eye-outline"}
              onPress={toggleHidden}
              accessibilityLabel={hidden ? "Show balances" : "Hide balances"}
            />
            <IconButton
              icon="add"
              variant="accent"
              onPress={() => router.push("/add-goal")}
              accessibilityLabel="Create goal"
            />
          </>
        }
      />

      <View style={styles.summaryRow}>
        <Card style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>ACTIVE GOALS</Text>
          <Text style={styles.summaryValue}>{active.length}</Text>
        </Card>
        <Card style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>SAVED TOWARD ACTIVE</Text>
          <AmountText paise={totalActiveSavedPaise} size="medium" color={colors.income} />
        </Card>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search goals or notes..."
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
        />
        {query ? (
          <Pressable onPress={() => setQuery("")} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <SegmentedControl
        options={[
          { value: "active", label: `Active (${active.length})` },
          { value: "completed", label: `Completed (${completed.length})` },
        ]}
        value={tab}
        onChange={setTab}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.sortScroll}
      >
        {(["priority", "progress", "deadline", "recent"] as SortMode[]).map((value) => (
          <FilterChip
            key={value}
            label={sortLabel(value)}
            active={sort === value}
            onPress={() => setSort(value)}
          />
        ))}
      </ScrollView>

      {loading && items.length === 0 ? (
        <DashboardSkeleton />
      ) : visible.length === 0 ? (
        <EmptyState
          icon="flag-outline"
          title={
            tab === "completed"
              ? "No completed goals"
              : query
                ? "No matching goals"
                : "Start with one target"
          }
          message={
            query
              ? "Try another search term."
              : "Create a goal and track contributions against it."
          }
          actionLabel={tab === "active" && !query ? "Create a goal" : undefined}
          onAction={tab === "active" && !query ? () => router.push("/add-goal") : undefined}
        />
      ) : (
        <View style={styles.list}>{visible.map(renderGoal)}</View>
      )}

      <ConfirmDialog
        visible={deleteTarget !== null}
        title={`Delete ${deleteTarget?.name ?? "goal"}?`}
        message="The goal will leave this list, while its linked funding transactions and history remain preserved."
        confirmLabel="Delete goal"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteGoal()}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  summaryRow: { flexDirection: "row", gap: spacing.sm },
  summaryCard: { flex: 1, gap: spacing.xs },
  summaryLabel: { ...typography.micro, color: colors.textMuted },
  summaryValue: { ...typography.amountMedium, color: colors.text, fontVariant: ["tabular-nums"] },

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
  sortScroll: { gap: spacing.sm },

  list: { gap: spacing.md },
  goalCard: { padding: spacing.base },
  pressed: { opacity: 0.8 },
  goalTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  goalIcon: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  goalIconDone: { backgroundColor: colors.incomeSoft },
  goalCopy: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  goalName: { ...typography.cardTitle, color: colors.text, flexShrink: 1 },
  priorityBadge: {
    backgroundColor: colors.warningSoft,
    borderRadius: radii.xs,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  priorityText: { fontSize: 10, fontWeight: "700", color: colors.warning },
  goalDeadline: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  overdue: { color: colors.expense },
  goalPercent: {
    ...typography.amountSmall,
    color: colors.accent,
    fontVariant: ["tabular-nums"],
  },
  progress: { marginTop: spacing.md },
  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  savedInline: { flexDirection: "row", alignItems: "center", gap: 4 },
  of: { ...typography.caption, color: colors.textMuted },
  remainingRow: { flexDirection: "row", alignItems: "center" },
  remaining: { ...typography.caption, color: colors.textMuted },
  bottomLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  paceInline: { flexDirection: "row", alignItems: "center" },
  monthly: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  openRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  open: { ...typography.caption, color: colors.accent, fontWeight: "700" },
});
