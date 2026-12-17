import { useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { Stack, router } from "expo-router";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DateTimeField } from "@/components/DateTimeField";
import { FormInput } from "@/components/FormInput";
import { IconButton } from "@/components/IconButton";
import { ScreenContainer } from "@/components/ScreenContainer";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useToast } from "@/components/ToastContext";
import { todayLocalDateTimeKey, validateLocalDateTime } from "@/domain/dates";
import { createGoal, parseGoalAmount } from "@/repositories/goalsRepository";
import { haptics } from "@/services/haptics";
import { colors, spacing, typography } from "@/theme";

export default function AddGoalScreen() {
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [hasDeadline, setHasDeadline] = useState(true);
  const [deadlineAt, setDeadlineAt] = useState(todayLocalDateTimeKey());
  const [monthlyPace, setMonthlyPace] = useState("");
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState<"0" | "1">("0");
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function persist() {
    setConfirmOpen(false);
    try {
      setError("");
      const validDeadlineAt = hasDeadline ? validateLocalDateTime(deadlineAt) : undefined;
      const parsedPace = monthlyPace.trim() ? parseGoalAmount(monthlyPace) : undefined;
      const goalId = await createGoal({
        name,
        targetAmountPaise: parseGoalAmount(target),
        deadline: validDeadlineAt?.slice(0, 10),
        deadlineAt: validDeadlineAt,
        monthlyPacePaise: parsedPace,
        notes,
        priority: Number(priority),
      });
      showToast("Goal created", "success");
      router.replace(`/goal/${goalId}`);
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not create goal.");
    }
  }

  function save() {
    if (!hasDeadline || !monthlyPace.trim()) {
      setConfirmOpen(true);
      return;
    }
    void persist();
  }

  const confirmMessage =
    !hasDeadline && !monthlyPace.trim()
      ? "This goal has no deadline and no monthly pace."
      : !hasDeadline
        ? "This goal has no deadline. Monthly pace will be manually tracked."
        : "No monthly pace is set. कOSH: will calculate it from the deadline.";

  return (
    <>
      <Stack.Screen options={{ presentation: "modal", title: "New goal", headerShown: false }} />
      <ScreenContainer keyboardAvoiding bottomPadding={48}>
        <ScreenHeader
          eyebrow="NEW GOAL"
          title="Create goal"
          subtitle="Progress is derived from transaction-linked funding."
          right={
            <IconButton
              icon="close"
              onPress={() => router.back()}
              accessibilityLabel="Cancel"
            />
          }
        />

        <FormInput
          label="Goal name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Emergency Fund"
          autoFocus
        />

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

        <Button label="Create goal" onPress={save} style={styles.saveBtn} />
      </ScreenContainer>

      <ConfirmDialog
        visible={confirmOpen}
        title="Confirm goal plan"
        message={confirmMessage}
        confirmLabel="Continue"
        cancelLabel="Review"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void persist()}
      />
    </>
  );
}

const styles = StyleSheet.create({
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
  saveBtn: { marginTop: spacing.sm },
});
