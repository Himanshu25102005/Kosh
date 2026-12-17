import { useCallback, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Stack, router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AmountText } from "@/components/AmountText";
import { AppBottomSheet } from "@/components/AppBottomSheet";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { FilterChip } from "@/components/FilterChip";
import { FormInput } from "@/components/FormInput";
import { IconButton } from "@/components/IconButton";
import { ProgressBar } from "@/components/ProgressBar";
import { ScreenContainer } from "@/components/ScreenContainer";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SectionHeader } from "@/components/SectionHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useToast } from "@/components/ToastContext";
import { formatDisplayAmount } from "@/domain/masking";
import { parseRupeesToPaise } from "@/domain/money";
import { listGoalSummaries, type GoalSummary } from "@/repositories/goalsRepository";
import {
  createAllocation,
  deleteAllocation,
  getMonthlyAllocationSummary,
  getPlanningSummary,
  updateAllocation,
  updatePlanningProfile,
  type AllocationSummary,
  type MonthlyAllocationSummary,
  type PlanningSummary,
} from "@/repositories/planningRepository";
import { scheduleDailyTransactionReminders } from "@/services/dailyTransactionReminders";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";

function monthKey(offset = 0) {
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(month: string, offset: number) {
  const date = new Date(`${month}-01T12:00:00`);
  date.setMonth(date.getMonth() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string) {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
  });
}

export default function ProfileScreen() {
  const { hidden } = useBalanceVisibility();
  const { showToast } = useToast();

  const [summary, setSummary] = useState<PlanningSummary>();
  const [monthly, setMonthly] = useState<MonthlyAllocationSummary[]>([]);
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [month, setMonth] = useState(monthKey());
  const [name, setName] = useState("Saish");
  const [salary, setSalary] = useState("");
  const [avatarUri, setAvatarUri] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [allocationName, setAllocationName] = useState("");
  const [basis, setBasis] = useState<"percentage" | "fixed">("percentage");
  const [allocationValue, setAllocationValue] = useState("");
  const [allocationNotes, setAllocationNotes] = useState("");
  const [goalId, setGoalId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AllocationSummary | null>(null);

  const load = useCallback(async () => {
    try {
      setError("");
      const [next, nextMonthly, nextGoals] = await Promise.all([
        getPlanningSummary(),
        getMonthlyAllocationSummary(month),
        listGoalSummaries(),
      ]);
      setSummary(next);
      setMonthly(nextMonthly);
      setGoals(nextGoals);
      setName(next.profile.name);
      setSalary((next.profile.fixedSalaryPaise / 100).toFixed(2));
      setAvatarUri(next.profile.avatarUri ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load planning profile.");
    }
  }, [month]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function saveProfile() {
    try {
      setError("");
      await updatePlanningProfile({
        name,
        fixedSalaryPaise: parseRupeesToPaise(salary || "0"),
        avatarUri,
      });
      await scheduleDailyTransactionReminders(name);
      showToast("Profile saved", "success");
      await load();
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not save profile.");
    }
  }

  async function chooseAvatar() {
    try {
      setError("");
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw new Error("Allow photo access to choose a profile picture.");
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]?.uri) {
        setAvatarUri(result.assets[0].uri);
        showToast("Picture selected. Save profile to keep it.", "info");
      }
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not choose a profile picture.");
    }
  }

  function openNewAllocation() {
    setEditingId(undefined);
    setAllocationName("");
    setBasis("percentage");
    setAllocationValue("");
    setAllocationNotes("");
    setGoalId(null);
    setError("");
    setEditorOpen(true);
  }

  function openEditAllocation(item: AllocationSummary) {
    setEditingId(item.id);
    setAllocationName(item.name);
    setBasis(item.basis as "percentage" | "fixed");
    setAllocationValue(
      item.basis === "percentage"
        ? ((item.percentageBps ?? 0) / 100).toString()
        : ((item.fixedAmountPaise ?? 0) / 100).toFixed(2),
    );
    setAllocationNotes(item.notes ?? "");
    setGoalId(item.goalId);
    setError("");
    setEditorOpen(true);
  }

  async function saveAllocation() {
    try {
      setError("");
      if (editingId) {
        await updateAllocation(editingId, {
          name: allocationName,
          basis,
          value: allocationValue,
          goalId,
          notes: allocationNotes,
        });
        showToast("Allocation updated", "success");
      } else {
        await createAllocation({
          name: allocationName,
          basis,
          value: allocationValue,
          goalId,
          notes: allocationNotes,
        });
        showToast("Allocation created", "success");
      }
      setEditorOpen(false);
      await load();
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not save allocation.");
    }
  }

  async function confirmDeleteAllocation() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteAllocation(target.id);
      showToast("Allocation deleted", "info");
      await load();
    } catch (reason) {
      showToast(
        reason instanceof Error ? reason.message : "Could not delete allocation.",
        "error",
      );
    }
  }

  if (!summary) {
    return (
      <View style={styles.loading}>
        {error ? (
          <Text style={styles.error}>{error}</Text>
        ) : (
          <ActivityIndicator color={colors.accent} />
        )}
      </View>
    );
  }

  const completed = monthly.filter((item) => item.complete).length;
  const planned = monthly.reduce((sum, item) => sum + item.amountPaise, 0);
  const done = monthly.reduce((sum, item) => sum + item.completedPaise, 0);
  const over = summary.plan.overAllocated;

  return (
    <>
      <Stack.Screen options={{ title: "Profile", headerShown: false }} />
      <ScreenContainer keyboardAvoiding bottomPadding={56}>
        <ScreenHeader
          eyebrow="PLANNING PROFILE"
          title="Profile"
          subtitle="Salary and allocations are planning values only."
          right={
            <IconButton
              icon="arrow-back"
              onPress={() => router.back()}
              accessibilityLabel="Back"
            />
          }
        />

        <Card style={styles.profileCard}>
          <View style={styles.profileTop}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Text style={styles.avatarText}>{(name || "S").slice(0, 1).toUpperCase()}</Text>
              </View>
            )}
            <View style={styles.profileCopy}>
              <Text style={styles.profileName}>{name || "Saish"}</Text>
              <Text style={styles.profileHint}>Fixed monthly salary</Text>
              <AmountText
                paise={parseRupeesToPaise(salary || "0")}
                size="medium"
                color={colors.accent}
              />
            </View>
          </View>

          <View style={styles.avatarActions}>
            <Button
              label={avatarUri ? "Change picture" : "Add picture"}
              variant="secondary"
              onPress={() => void chooseAvatar()}
              style={styles.avatarBtn}
            />
            {avatarUri ? (
              <Button
                label="Remove"
                variant="danger"
                onPress={() => {
                  setAvatarUri(null);
                  showToast("Picture removed. Save profile to confirm.", "info");
                }}
              />
            ) : null}
          </View>

          <FormInput
            label="Your name"
            value={name}
            onChangeText={setName}
            placeholder="Saish"
          />

          <FormInput
            label="Fixed monthly salary / income (₹)"
            value={salary}
            onChangeText={setSalary}
            keyboardType="decimal-pad"
            placeholder="0.00"
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Button label="Save profile" onPress={() => void saveProfile()} />
        </Card>

        <View style={styles.heading}>
          <View>
            <Text style={styles.sectionTitle}>Planning summary</Text>
            <Text style={styles.sectionHint}>{monthLabel(month)}</Text>
          </View>
          <View style={styles.monthControls}>
            <IconButton
              icon="chevron-back"
              size={16}
              onPress={() => setMonth((v) => shiftMonth(v, -1))}
              accessibilityLabel="Previous month"
            />
            <IconButton
              icon="chevron-forward"
              size={16}
              onPress={() => setMonth((v) => shiftMonth(v, 1))}
              accessibilityLabel="Next month"
            />
          </View>
        </View>

        <Card style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View>
              <Text style={styles.metricLabel}>FIXED SALARY</Text>
              <AmountText paise={summary.profile.fixedSalaryPaise} size="small" />
            </View>
            <View>
              <Text style={styles.metricLabel}>PLANNED</Text>
              <AmountText
                paise={planned}
                size="small"
                color={over ? colors.expense : colors.accent}
              />
            </View>
            <View style={styles.rightAlign}>
              <Text style={styles.metricLabel}>DONE</Text>
              <Text style={styles.summaryValue}>
                {completed}/{monthly.length}
              </Text>
            </View>
          </View>

          {over ? (
            <Text style={styles.warning}>
              Over-allocated by {formatDisplayAmount(summary.plan.deficitPaise, hidden)}.
            </Text>
          ) : (
            <Text style={styles.good}>
              {formatDisplayAmount(
                Math.max(0, summary.profile.fixedSalaryPaise - planned),
                hidden,
              )}{" "}
              remains unallocated.
            </Text>
          )}

          <ProgressBar
            ratio={planned ? done / planned : 0}
            color={colors.income}
            height={6}
          />
          <Text style={styles.progressHint}>
            {formatDisplayAmount(done, hidden)} completed through transactions
          </Text>
        </Card>

        <SectionHeader
          title="Monthly allocations"
          subtitle={`${monthly.length} active`}
          action="Add"
          onActionPress={openNewAllocation}
        />

        {monthly.length === 0 ? (
          <EmptyState
            compact
            icon="pie-chart-outline"
            title="No allocations yet"
            message="Create percentage or fixed monthly commitments."
            actionLabel="Create allocation"
            onAction={openNewAllocation}
          />
        ) : (
          <View style={styles.allocationList}>
            {monthly.map((item) => (
              <Card key={item.id} style={styles.allocation}>
                <View style={styles.allocationTop}>
                  <View style={styles.allocationCopy}>
                    <Text style={styles.allocationName}>{item.name}</Text>
                    <Text style={styles.allocationMeta}>
                      {item.basis === "percentage"
                        ? `${((item.percentageBps ?? 0) / 100).toFixed(2)}% of fixed salary`
                        : "Fixed amount"}
                      {item.goalId ? " · Goal linked" : ""}
                    </Text>
                  </View>
                  <Text style={[styles.allocationStatus, item.complete && styles.complete]}>
                    {item.complete
                      ? "Done"
                      : `${formatDisplayAmount(item.remainingPaise, hidden, { showDecimals: false })} left`}
                  </Text>
                </View>

                <View style={styles.allocationAmounts}>
                  <AmountText paise={item.completedPaise} size="small" color={colors.income} />
                  <Text style={styles.of}>of</Text>
                  <AmountText paise={item.amountPaise} size="small" color={colors.textMuted} />
                </View>

                <ProgressBar
                  ratio={item.completedPaise / Math.max(1, item.amountPaise)}
                  color={colors.income}
                  height={6}
                />

                <View style={styles.itemActions}>
                  <Button
                    label="Add transaction"
                    variant="secondary"
                    onPress={() =>
                      router.push(`/add-transaction?allocationId=${encodeURIComponent(item.id)}`)
                    }
                    style={styles.txBtn}
                  />
                  <IconButton
                    icon="create-outline"
                    size={16}
                    onPress={() => openEditAllocation(item)}
                    accessibilityLabel="Edit allocation"
                  />
                  <IconButton
                    icon="trash-outline"
                    size={16}
                    color={colors.expense}
                    onPress={() => setDeleteTarget(item)}
                    accessibilityLabel="Delete allocation"
                  />
                </View>
              </Card>
            ))}
          </View>
        )}

        <Pressable
          onPress={() => {
            haptics.selection();
            router.push("/profile-settings");
          }}
          style={({ pressed }) => [styles.dataCenterCard, pressed && styles.pressed]}
        >
          <View>
            <Text style={styles.sectionTitle}>Data center & Settings</Text>
            <Text style={styles.sectionHint}>Import, export, local backups, and privacy</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>

        <Text style={styles.footerNote}>
          Percentage allocations use fixed salary as their basis. Allocations never create
          transactions automatically.
        </Text>
      </ScreenContainer>

      <AppBottomSheet
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? "Edit allocation" : "Add allocation"}
        subtitle="Planning commitment only — no transaction created"
        hasUnsavedChanges={Boolean(allocationName.trim() || allocationValue.trim())}
        snapPoints={["70%", "90%"]}
      >
        <FormInput
          label="Allocation name"
          value={allocationName}
          onChangeText={setAllocationName}
          placeholder="e.g. Emergency Fund"
        />

        <Text style={styles.fieldLabel}>Allocation basis</Text>
        <SegmentedControl
          options={[
            { value: "percentage", label: "Percentage" },
            { value: "fixed", label: "Fixed amount" },
          ]}
          value={basis}
          onChange={setBasis}
        />

        <FormInput
          label={basis === "percentage" ? "Percentage (%)" : "Fixed amount (₹)"}
          value={allocationValue}
          onChangeText={setAllocationValue}
          keyboardType="decimal-pad"
          placeholder={basis === "percentage" ? "e.g. 10" : "e.g. 2000"}
          hint={
            basis === "percentage"
              ? "Calculated against your fixed salary."
              : "This amount is planned directly."
          }
        />

        <Text style={styles.fieldLabel}>Goal link (optional)</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.goalChips}>
            <FilterChip
              label="No goal"
              active={goalId === null}
              onPress={() => setGoalId(null)}
            />
            {goals.map((goal) => (
              <FilterChip
                key={goal.id}
                label={goal.name}
                active={goalId === goal.id}
                onPress={() => setGoalId(goal.id)}
              />
            ))}
          </View>
        </ScrollView>

        <FormInput
          label="Notes (optional)"
          value={allocationNotes}
          onChangeText={setAllocationNotes}
          placeholder="What is this allocation for?"
          multiline
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button
          label={editingId ? "Save allocation" : "Create allocation"}
          onPress={() => void saveAllocation()}
        />
      </AppBottomSheet>

      <ConfirmDialog
        visible={deleteTarget !== null}
        title={`Delete ${deleteTarget?.name ?? "allocation"}?`}
        message="This removes future planning only. Existing transactions remain preserved."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteAllocation()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  profileCard: { gap: spacing.md },
  profileTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  avatar: { width: 64, height: 64, borderRadius: radii.pill },
  avatarPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { ...typography.title, color: colors.accent },
  profileCopy: { flex: 1, gap: 2 },
  profileName: { ...typography.section, color: colors.text },
  profileHint: { ...typography.caption, color: colors.textMuted },
  avatarActions: { flexDirection: "row", gap: spacing.sm },
  avatarBtn: { flex: 1 },
  error: { ...typography.caption, color: colors.expense },
  heading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.xs,
  },
  sectionTitle: { ...typography.section, color: colors.text },
  sectionHint: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  monthControls: { flexDirection: "row", gap: spacing.sm },
  summaryCard: { gap: spacing.md },
  summaryRow: { flexDirection: "row", justifyContent: "space-between" },
  metricLabel: { ...typography.micro, color: colors.textMuted, marginBottom: 4 },
  summaryValue: { ...typography.amountMedium, color: colors.text },
  rightAlign: { alignItems: "flex-end" },
  warning: { ...typography.caption, color: colors.expense },
  good: { ...typography.caption, color: colors.income },
  progressHint: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  allocationList: { gap: spacing.md },
  allocation: { gap: spacing.sm },
  allocationTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  allocationCopy: { flex: 1, minWidth: 0 },
  allocationName: { ...typography.bodyStrong, color: colors.text },
  allocationMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  allocationStatus: { ...typography.caption, color: colors.textMuted, fontWeight: "700" },
  complete: { color: colors.income },
  allocationAmounts: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  of: { ...typography.caption, color: colors.textMuted },
  itemActions: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.xs },
  txBtn: { flex: 1, minHeight: 40, paddingVertical: spacing.sm },
  dataCenterCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.base,
  },
  pressed: { backgroundColor: colors.surfaceElevated },
  footerNote: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 11,
    textAlign: "center",
    paddingHorizontal: spacing.sm,
  },
  fieldLabel: { ...typography.caption, color: colors.text, fontWeight: "700" },
  goalChips: { flexDirection: "row", gap: spacing.sm },
});
