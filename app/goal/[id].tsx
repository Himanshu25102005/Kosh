import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AmountText } from "@/components/AmountText";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { IconButton } from "@/components/IconButton";
import { ProgressBar } from "@/components/ProgressBar";
import { ScreenContainer } from "@/components/ScreenContainer";
import { SectionHeader } from "@/components/SectionHeader";
import { useToast } from "@/components/ToastContext";
import { listAccountBalances } from "@/repositories/accountsRepository";
import { deleteTransaction, getTransaction } from "@/repositories/financeRepository";
import { completeGoal, getGoalSummary, reopenGoal, type GoalSummary } from "@/repositories/goalsRepository";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";
import { refreshFinanceWidget } from "@/widgets/refreshFinanceWidget";

export default function GoalDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { showToast } = useToast();

  const [goal, setGoal] = useState<GoalSummary>();
  const [sourceNames, setSourceNames] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [confirmReopenOpen, setConfirmReopenOpen] = useState(false);
  const [deleteTxId, setDeleteTxId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      if (!id) return;
      const nextGoal = await getGoalSummary(id);
      setGoal(nextGoal);
      if (nextGoal) {
        const [accounts, entries] = await Promise.all([
          listAccountBalances(true),
          Promise.all(
            nextGoal.contributions.map(async (item) => [
              item.id,
              item.transactionId ? (await getTransaction(item.transactionId))?.accountId ?? "" : "",
            ] as const),
          ),
        ]);
        const names = new Map(accounts.map((account) => [account.id, account.name]));
        setSourceNames(
          Object.fromEntries(entries.map(([key, accountId]) => [key, names.get(accountId) ?? "Account"])),
        );
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Goal storage is unavailable here.");
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function handleComplete() {
    if (!goal) return;
    setConfirmCompleteOpen(false);
    try {
      await completeGoal(goal.id);
      showToast("Goal marked as completed", "success");
      await load();
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : "Could not complete this goal.", "error");
    }
  }

  async function handleReopen() {
    if (!goal) return;
    setConfirmReopenOpen(false);
    try {
      await reopenGoal(goal.id);
      showToast("Goal reopened", "info");
      await load();
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : "Could not reopen this goal.", "error");
    }
  }

  async function handleDeleteFunding() {
    if (!deleteTxId) return;
    const txId = deleteTxId;
    setDeleteTxId(null);
    try {
      await deleteTransaction(txId);
      void refreshFinanceWidget();
      showToast("Funding entry deleted", "info");
      await load();
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : "Could not delete funding.", "error");
    }
  }

  if (error && !goal) {
    return (
      <ScreenContainer scroll={false}>
        <EmptyState
          icon="flag-outline"
          title="Goal details need Android"
          message="Use a native Android build for goal tracking."
        />
      </ScreenContainer>
    );
  }

  if (!goal) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const { metrics } = goal;
  const isCompleted = goal.status === "completed";

  return (
    <>
      <Stack.Screen options={{ title: goal.name, headerShown: false }} />
      <ScreenContainer bottomPadding={48}>
        <View style={styles.topBar}>
          <IconButton
            icon="arrow-back"
            onPress={() => router.back()}
            accessibilityLabel="Back to goals"
          />
          <Button
            label="Edit goal"
            variant="secondary"
            onPress={() => router.push(`/edit-goal?id=${goal.id}`)}
            style={styles.editBtn}
          />
        </View>

        <View style={styles.titleRow}>
          <View style={[styles.iconBox, isCompleted && styles.iconBoxDone]}>
            <Ionicons
              name={isCompleted ? "checkmark-outline" : "flag-outline"}
              size={22}
              color={isCompleted ? colors.income : colors.accent}
            />
          </View>
          <View style={styles.titleCopy}>
            <Text style={styles.title}>{goal.name}</Text>
            <Text style={[styles.deadline, metrics.isOverdue && styles.overdue]}>
              {metrics.isOverdue
                ? `Overdue · ${goal.deadline}`
                : goal.deadline
                  ? `Deadline · ${goal.deadline}`
                  : "No deadline"}
            </Text>
          </View>
        </View>

        <View style={styles.statusRow}>
          <View
            style={[
              styles.statusBadge,
              isCompleted
                ? styles.completedBadge
                : metrics.isOverdue
                  ? styles.overdueBadge
                  : styles.activeBadge,
            ]}
          >
            <Text
              style={[
                styles.statusText,
                {
                  color: isCompleted
                    ? colors.accent
                    : metrics.isOverdue
                      ? colors.expense
                      : colors.income,
                },
              ]}
            >
              {isCompleted ? "Completed" : metrics.isOverdue ? "Behind pace" : "Active"}
            </Text>
          </View>
          <Text style={styles.statusMeta}>
            {goal.contributions.length} funding {goal.contributions.length === 1 ? "entry" : "entries"}
          </Text>
        </View>

        {goal.notes ? (
          <Card>
            <Text style={styles.label}>NOTES</Text>
            <Text style={styles.notesText}>{goal.notes}</Text>
          </Card>
        ) : null}

        <Card style={styles.heroCard}>
          <Text style={styles.label}>PROGRESS</Text>
          <Text style={styles.percent}>{(metrics.progressRatio * 100).toFixed(2)}%</Text>
          <ProgressBar
            ratio={metrics.progressRatio}
            color={isCompleted ? colors.income : colors.accent}
            height={8}
            style={styles.progress}
          />
          <View style={styles.split}>
            <View>
              <Text style={styles.muted}>SAVED</Text>
              <AmountText paise={metrics.contributedPaise} size="medium" color={colors.income} />
            </View>
            <View style={styles.rightAlign}>
              <Text style={styles.muted}>REMAINING</Text>
              <AmountText
                paise={metrics.remainingPaise}
                size="medium"
                color={metrics.remainingPaise > 0 ? colors.text : colors.income}
              />
            </View>
          </View>
        </Card>

        <View style={styles.stats}>
          <Card style={styles.stat}>
            <Text style={styles.muted}>TARGET</Text>
            <AmountText paise={goal.targetAmountPaise} size="small" />
          </Card>
          <Card style={styles.stat}>
            <Text style={styles.muted}>MONTHLY PACE</Text>
            {goal.monthlyPacePaise ? (
              <AmountText paise={goal.monthlyPacePaise} size="small" color={colors.accent} />
            ) : goal.deadline ? (
              <AmountText paise={metrics.requiredMonthlyPaise} size="small" color={colors.accent} />
            ) : (
              <Text style={styles.paceOff}>Off</Text>
            )}
          </Card>
        </View>

        {!isCompleted ? (
          <Button
            label="Fund this goal"
            onPress={() => router.push(`/add-transaction?goalId=${goal.id}`)}
            icon={<Ionicons name="add" size={18} color={colors.white} />}
          />
        ) : null}

        <Button
          label={isCompleted ? "Reopen goal" : "Complete goal"}
          variant="secondary"
          onPress={() => (isCompleted ? setConfirmReopenOpen(true) : setConfirmCompleteOpen(true))}
          icon={
            <Ionicons
              name={isCompleted ? "refresh-outline" : "checkmark-done-outline"}
              size={18}
              color={colors.text}
            />
          }
        />

        <Text style={styles.helper}>
          {isCompleted
            ? "Completed goals are excluded from current savings and net-worth calculations. Reopen to restore."
            : "Funding reserves money from your account toward this goal without counting as an expense."}
        </Text>

        <SectionHeader title="Funding history" />
        {goal.contributions.length === 0 ? (
          <EmptyState
            compact
            icon="wallet-outline"
            title="No funding yet"
            message="Tap Fund this goal above to record your first contribution."
          />
        ) : (
          <View style={styles.historyList}>
            {goal.contributions.map((item) => (
              <Card key={item.id} style={styles.historyCard}>
                <View style={styles.historyCopy}>
                  <Text style={styles.historyDate}>
                    {item.occurredAt?.replace("T", " ").slice(0, 16) ?? item.date}
                  </Text>
                  <Text style={styles.historySource} numberOfLines={1}>
                    {sourceNames[item.id] ?? "Account"}
                    {item.note ? ` · ${item.note}` : ""}
                  </Text>
                  <AmountText paise={item.amountPaise} size="small" color={colors.income} />
                </View>

                <View style={styles.historyActions}>
                  <IconButton
                    icon="create-outline"
                    size={16}
                    onPress={() => {
                      if (item.transactionId) {
                        router.push(
                          `/add-transaction?editId=${encodeURIComponent(item.transactionId)}`,
                        );
                      } else {
                        showToast("This older entry has no linked transaction.", "info");
                      }
                    }}
                    accessibilityLabel="Edit funding entry"
                  />
                  <IconButton
                    icon="trash-outline"
                    size={16}
                    color={colors.expense}
                    onPress={() => {
                      if (item.transactionId) {
                        haptics.medium();
                        setDeleteTxId(item.transactionId);
                      } else {
                        showToast("This older entry has no linked transaction.", "info");
                      }
                    }}
                    accessibilityLabel="Delete funding entry"
                  />
                </View>
              </Card>
            ))}
          </View>
        )}
      </ScreenContainer>

      <ConfirmDialog
        visible={confirmCompleteOpen}
        title="Complete goal?"
        message="The goal reservation will be released. No money will be moved and no transaction will be created."
        confirmLabel="Complete goal"
        onCancel={() => setConfirmCompleteOpen(false)}
        onConfirm={() => void handleComplete()}
      />

      <ConfirmDialog
        visible={confirmReopenOpen}
        title="Reopen goal?"
        message="The goal will become active again and resume tracking in your savings."
        confirmLabel="Reopen"
        onCancel={() => setConfirmReopenOpen(false)}
        onConfirm={() => void handleReopen()}
      />

      <ConfirmDialog
        visible={deleteTxId !== null}
        title="Delete funding?"
        message="This removes the funding transaction and updates goal progress."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTxId(null)}
        onConfirm={() => void handleDeleteFunding()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  editBtn: { minHeight: 40, paddingVertical: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBoxDone: { backgroundColor: colors.incomeSoft },
  titleCopy: { flex: 1, minWidth: 0 },
  title: { ...typography.title, color: colors.text },
  deadline: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  overdue: { color: colors.expense },
  statusRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  statusBadge: { borderRadius: radii.xs, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  activeBadge: { backgroundColor: colors.incomeSoft },
  completedBadge: { backgroundColor: colors.accentSoft },
  overdueBadge: { backgroundColor: colors.expenseSoft },
  statusText: { ...typography.caption, fontSize: 11, fontWeight: "700" },
  statusMeta: { ...typography.caption, color: colors.textMuted },
  label: { ...typography.micro, color: colors.textMuted, marginBottom: spacing.xs },
  notesText: { ...typography.body, color: colors.text, lineHeight: 20 },
  heroCard: { gap: spacing.xs },
  percent: { ...typography.amountHero, color: colors.text },
  progress: { marginTop: spacing.sm },
  split: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.base },
  rightAlign: { alignItems: "flex-end" },
  muted: { ...typography.micro, color: colors.textMuted, marginBottom: 4 },
  stats: { flexDirection: "row", gap: spacing.sm },
  stat: { flex: 1, gap: spacing.xs },
  paceOff: { ...typography.bodyStrong, color: colors.textMuted },
  helper: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
  historyList: { gap: spacing.sm },
  historyCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  historyCopy: { flex: 1, minWidth: 0, gap: 2 },
  historyDate: { ...typography.bodyStrong, color: colors.text },
  historySource: { ...typography.caption, color: colors.textMuted },
  historyActions: { flexDirection: "row", gap: spacing.sm, marginLeft: spacing.sm },
});
