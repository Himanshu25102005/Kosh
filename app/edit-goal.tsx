import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Switch, Text, View } from "react-native";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { AmountText } from "@/components/AmountText";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DateTimeField } from "@/components/DateTimeField";
import { FormInput } from "@/components/FormInput";
import { IconButton } from "@/components/IconButton";
import { ScreenContainer } from "@/components/ScreenContainer";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SectionHeader } from "@/components/SectionHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useToast } from "@/components/ToastContext";
import { todayLocalDateTimeKey, validateLocalDateTime } from "@/domain/dates";
import { deleteTransaction } from "@/repositories/financeRepository";
import {
  getGoalSummary,
  parseGoalAmount,
  updateGoal,
  type GoalSummary,
} from "@/repositories/goalsRepository";
import { haptics } from "@/services/haptics";
import { colors, spacing, typography } from "@/theme";
import { refreshFinanceWidget } from "@/widgets/refreshFinanceWidget";

export default function EditGoalScreen() {
  const { id: rawId } = useLocalSearchParams<{ id?: string }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const { showToast } = useToast();

  const [goal, setGoal] = useState<GoalSummary>();
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [hasDeadline, setHasDeadline] = useState(true);
  const [deadlineAt, setDeadlineAt] = useState(todayLocalDateTimeKey());
  const [monthlyPace, setMonthlyPace] = useState("");
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState<"0" | "1">("0");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmPlanOpen, setConfirmPlanOpen] = useState(false);
  const [deleteTxId, setDeleteTxId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      if (!id) throw new Error("Goal not found.");
      const nextGoal = await getGoalSummary(id);
      if (!nextGoal) throw new Error("Goal not found.");
      setGoal(nextGoal);
      setName(nextGoal.name);
      setTarget((nextGoal.targetAmountPaise / 100).toFixed(2));
      setHasDeadline(Boolean(nextGoal.deadline));
      setDeadlineAt(nextGoal.deadlineAt ?? `${nextGoal.deadline}T23:59:59.000`);
      setMonthlyPace(nextGoal.monthlyPacePaise ? (nextGoal.monthlyPacePaise / 100).toFixed(2) : "");
      setNotes(nextGoal.notes ?? "");
      setPriority(nextGoal.priority === 1 ? "1" : "0");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open this goal.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function persist() {
    setConfirmPlanOpen(false);
    try {
      if (!id) throw new Error("Goal not found.");
      setError("");
      const validDeadlineAt = hasDeadline ? validateLocalDateTime(deadlineAt) : undefined;
      const parsedPace = monthlyPace.trim() ? parseGoalAmount(monthlyPace) : undefined;
      await updateGoal(id, {
        name,
        targetAmountPaise: parseGoalAmount(target),
        deadline: validDeadlineAt?.slice(0, 10),
        deadlineAt: validDeadlineAt,
        monthlyPacePaise: parsedPace,
        notes,
        priority: Number(priority),
      });
      showToast("Goal changes saved", "success");
      router.replace(`/goal/${id}`);
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not save this goal.");
    }
  }

  function save() {
    if (!hasDeadline || !monthlyPace.trim()) {
      setConfirmPlanOpen(true);
      return;
    }
    void persist();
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
      showToast(
        reason instanceof Error ? reason.message : "Could not delete funding.",
        "error",
      );
    }
  }

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const confirmMessage =
    !hasDeadline && !monthlyPace.trim()
      ? "This goal has no deadline and no monthly pace."
      : !hasDeadline
        ? "This goal has no deadline. Monthly pace will be manually tracked."
        : "No monthly pace is set. कOSH: will calculate it from the deadline.";

  return (
    <>
      <Stack.Screen options={{ presentation: "modal", title: "Edit goal", headerShown: false }} />
      <ScreenContainer keyboardAvoiding bottomPadding={56}>
        <ScreenHeader
          eyebrow="EDIT GOAL"
          title="Edit goal"
          subtitle="Update details and manage funding history."
          right={
            <IconButton
              icon="close"
              onPress={() => router.back()}
              accessibilityLabel="Cancel"
            />
          }
        />

        <FormInput label="Goal name" value={name} onChangeText={setName} placeholder="Goal name" />
        <FormInput
          label="Target amount (₹)"
          value={target}
          onChangeText={setTarget}
          placeholder="0.00"
          keyboardType="decimal-pad"
        />

        <Card style={styles.switchCard}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchTitle}>Deadline</Text>
            <Text style={styles.switchHint}>
              {hasDeadline ? "Target date and time enabled" : "Open-ended goal"}
            </Text>
          </View>
          <Switch
            value={hasDeadline}
            onValueChange={(v) => {
              haptics.selection();
              setHasDeadline(v);
            }}
            trackColor={{ false: colors.border, true: colors.accentSoft }}
            thumbColor={hasDeadline ? colors.accent : colors.textMuted}
          />
        </Card>

        {hasDeadline ? (
          <DateTimeField
            label="Deadline date and time"
            value={deadlineAt}
            onChange={setDeadlineAt}
          />
        ) : null}

        <FormInput
          label="Monthly pace (optional)"
          value={monthlyPace}
          onChangeText={setMonthlyPace}
          placeholder="Leave blank for automatic"
          keyboardType="decimal-pad"
          hint={
            hasDeadline && !monthlyPace
              ? "Blank means calculate pace from the deadline."
              : "Set a fixed monthly amount, or leave blank."
          }
        />

        <FormInput
          label="Notes (optional)"
          value={notes}
          onChangeText={setNotes}
          placeholder="What is this goal for?"
          multiline
        />

        <View style={styles.fieldGap}>
          <Text style={styles.label}>Priority</Text>
          <SegmentedControl
            options={[
              { value: "0", label: "Normal" },
              { value: "1", label: "High priority" },
            ]}
            value={priority}
            onChange={setPriority}
          />
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button label="Save goal changes" onPress={save} />

        <SectionHeader title="Funding history" />
        {!goal?.contributions.length ? (
          <Text style={styles.empty}>No funding history yet.</Text>
        ) : (
          <View style={styles.historyList}>
            {goal.contributions.map((item) => (
              <Card key={item.id} style={styles.historyCard}>
                <View style={styles.historyCopy}>
                  <Text style={styles.historyDate}>
                    {item.occurredAt?.replace("T", " ").slice(0, 16) ?? item.date}
                  </Text>
                  {item.note ? <Text style={styles.historyNote}>{item.note}</Text> : null}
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
        visible={confirmPlanOpen}
        title="Confirm goal plan"
        message={confirmMessage}
        confirmLabel="Continue"
        cancelLabel="Review"
        onCancel={() => setConfirmPlanOpen(false)}
        onConfirm={() => void persist()}
      />

      <ConfirmDialog
        visible={deleteTxId !== null}
        title="Delete funding?"
        message="This removes the funding from the goal and reverses both sides of the linked transfer."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTxId(null)}
        onConfirm={() => void handleDeleteFunding()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  switchCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  switchCopy: { flex: 1 },
  switchTitle: { ...typography.bodyStrong, color: colors.text },
  switchHint: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  fieldGap: { gap: spacing.xs },
  label: { ...typography.caption, color: colors.text, fontWeight: "700" },
  error: { ...typography.caption, color: colors.expense },
  empty: { ...typography.caption, color: colors.textMuted },
  historyList: { gap: spacing.sm },
  historyCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  historyCopy: { flex: 1, minWidth: 0, gap: 2 },
  historyDate: { ...typography.bodyStrong, color: colors.text },
  historyNote: { ...typography.caption, color: colors.textMuted },
  historyActions: { flexDirection: "row", gap: spacing.sm, marginLeft: spacing.sm },
});
