import { useCallback, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AmountText } from "@/components/AmountText";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DateTimeField } from "@/components/DateTimeField";
import { EmptyState } from "@/components/EmptyState";
import { FilterChip } from "@/components/FilterChip";
import { FormInput } from "@/components/FormInput";
import { IconButton } from "@/components/IconButton";
import { ScreenContainer } from "@/components/ScreenContainer";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useToast } from "@/components/ToastContext";
import type { Category } from "@/database/schema";
import { todayLocalDateKey, todayLocalDateTimeKey, validateLocalDateTime } from "@/domain/dates";
import { parseRupeesToPaise } from "@/domain/money";
import {
  billingFrequencyLabel,
  recurringKindLabel,
  type BillingFrequency,
  type RecurringKind,
} from "@/domain/recurrence";
import { listAccountBalances, type AccountBalance } from "@/repositories/accountsRepository";
import { listCategories } from "@/repositories/financeRepository";
import {
  confirmRecurringPaymentOccurrence,
  deleteRecurringPayment,
  listRecurringPaymentsSummary,
  listUpcomingOccurrences,
  setRecurringPaymentStatus,
  skipRecurringOccurrence,
  upsertRecurringPayment,
  type RecurringPaymentWithHistory,
  type UpcomingOccurrenceItem,
} from "@/repositories/recurringRepository";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";
import { refreshFinanceWidget } from "@/widgets/refreshFinanceWidget";

type ViewTab = "upcoming" | "active" | "paused";

const KINDS: RecurringKind[] = ["subscription", "bill", "rent", "emi", "membership", "other"];
const FREQUENCIES: BillingFrequency[] = [
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "half_yearly",
  "yearly",
];
const REMINDER_OPTIONS = [
  { value: -1, label: "Off" },
  { value: 0, label: "Due day" },
  { value: 1, label: "1d before" },
  { value: 3, label: "3d before" },
  { value: 7, label: "7d before" },
];

function relativeDueLabel(dueDate: string, today: string): string {
  if (dueDate < today) return `Overdue · ${dueDate}`;
  if (dueDate === today) return "Due today";
  const d1 = new Date(`${today}T12:00:00`).getTime();
  const d2 = new Date(`${dueDate}T12:00:00`).getTime();
  const days = Math.round((d2 - d1) / (24 * 60 * 60 * 1000));
  return days === 1 ? "Due tomorrow" : `In ${days} days · ${dueDate}`;
}

export default function RecurringPaymentsScreen() {
  const insets = useSafeAreaInsets();
  const { hidden, toggleHidden } = useBalanceVisibility();
  const { showToast } = useToast();

  const [tab, setTab] = useState<ViewTab>("upcoming");
  const [payments, setPayments] = useState<RecurringPaymentWithHistory[]>([]);
  const [upcoming, setUpcoming] = useState<UpcomingOccurrenceItem[]>([]);
  const [monthlyEstimatePaise, setMonthlyEstimatePaise] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // Create/Edit Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>();
  const [name, setName] = useState("");
  const [amountText, setAmountText] = useState("");
  const [kind, setKind] = useState<RecurringKind>("subscription");
  const [frequency, setFrequency] = useState<BillingFrequency>("monthly");
  const [nextDueDate, setNextDueDate] = useState(todayLocalDateKey());
  const [accountId, setAccountId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [reminderDaysBefore, setReminderDaysBefore] = useState(1);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [notes, setNotes] = useState("");
  const [editorError, setEditorError] = useState("");

  // Confirm Payment Modal
  const [confirmTarget, setConfirmTarget] = useState<UpcomingOccurrenceItem | null>(null);
  const [confirmAmount, setConfirmAmount] = useState("");
  const [confirmAccountId, setConfirmAccountId] = useState("");
  const [confirmOccurredAt, setConfirmOccurredAt] = useState(todayLocalDateTimeKey());
  const [confirmNote, setConfirmNote] = useState("");
  const [confirmError, setConfirmError] = useState("");

  // History & Delete Dialog
  const [historyTarget, setHistoryTarget] = useState<RecurringPaymentWithHistory | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RecurringPaymentWithHistory | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [summary, nextUpcoming, accs, cats] = await Promise.all([
        listRecurringPaymentsSummary(),
        listUpcomingOccurrences(60),
        listAccountBalances(false),
        listCategories("expense", false),
      ]);
      setPayments(summary.payments);
      setMonthlyEstimatePaise(summary.monthlyEstimatePaise);
      setActiveCount(summary.activeCount);
      setUpcoming(nextUpcoming);
      setAccounts(accs);
      setCategories(cats);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const activePayments = useMemo(
    () => payments.filter((p) => p.status === "active"),
    [payments],
  );
  const pausedPayments = useMemo(
    () => payments.filter((p) => p.status !== "active"),
    [payments],
  );

  function openNew() {
    setEditingId(undefined);
    setName("");
    setAmountText("");
    setKind("subscription");
    setFrequency("monthly");
    setNextDueDate(todayLocalDateKey());
    setAccountId(accounts.find((a) => a.isSpending === 1)?.id ?? accounts[0]?.id ?? null);
    setCategoryId(categories[0]?.id ?? null);
    setReminderDaysBefore(1);
    setShowAdvanced(false);
    setStartDate("");
    setEndDate("");
    setNotes("");
    setEditorError("");
    setEditorOpen(true);
  }

  function openEdit(item: RecurringPaymentWithHistory) {
    setEditingId(item.id);
    setName(item.name);
    setAmountText((item.amountPaise / 100).toFixed(2));
    setKind(item.kind as RecurringKind);
    setFrequency(item.frequency as BillingFrequency);
    setNextDueDate(item.nextDueDate);
    setAccountId(item.accountId);
    setCategoryId(item.categoryId);
    setReminderDaysBefore(item.reminderDaysBefore);
    setShowAdvanced(Boolean(item.startDate || item.endDate || item.notes));
    setStartDate(item.startDate ?? "");
    setEndDate(item.endDate ?? "");
    setNotes(item.notes ?? "");
    setEditorError("");
    setEditorOpen(true);
  }

  async function saveEditor() {
    try {
      setEditorError("");
      await upsertRecurringPayment({
        id: editingId,
        name,
        kind,
        amountPaise: parseRupeesToPaise(amountText),
        frequency,
        nextDueDate,
        startDate: startDate.trim() || null,
        endDate: endDate.trim() || null,
        accountId,
        categoryId,
        notes,
        reminderDaysBefore,
      });
      setEditorOpen(false);
      showToast(editingId ? "Recurring payment updated" : "Recurring payment added", "success");
      await load();
    } catch (reason) {
      haptics.error();
      setEditorError(reason instanceof Error ? reason.message : "Could not save payment.");
    }
  }

  function openConfirm(occ: UpcomingOccurrenceItem) {
    haptics.light();
    setConfirmTarget(occ);
    setConfirmAmount((occ.amountPaise / 100).toFixed(2));
    setConfirmAccountId(
      occ.accountId ?? accounts.find((a) => a.isSpending === 1)?.id ?? accounts[0]?.id ?? "",
    );
    setConfirmOccurredAt(todayLocalDateTimeKey());
    setConfirmNote("");
    setConfirmError("");
  }

  async function submitConfirm() {
    if (!confirmTarget) return;
    try {
      setConfirmError("");
      await confirmRecurringPaymentOccurrence({
        recurringId: confirmTarget.recurringId,
        dueDate: confirmTarget.dueDate,
        accountId: confirmAccountId,
        amountPaise: parseRupeesToPaise(confirmAmount),
        occurredAt: validateLocalDateTime(confirmOccurredAt),
        note: confirmNote,
      });
      void refreshFinanceWidget();
      setConfirmTarget(null);
      showToast("Payment recorded to ledger", "success");
      await load();
    } catch (reason) {
      haptics.error();
      setConfirmError(reason instanceof Error ? reason.message : "Could not record payment.");
    }
  }

  async function handleSkip(occ: UpcomingOccurrenceItem) {
    try {
      await skipRecurringOccurrence(occ.recurringId, occ.dueDate);
      showToast("Occurrence skipped", "info");
      await load();
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : "Could not skip.", "error");
    }
  }

  async function handleTogglePause(item: RecurringPaymentWithHistory) {
    const nextStatus = item.status === "active" ? "paused" : "active";
    await setRecurringPaymentStatus(item.id, nextStatus);
    showToast(nextStatus === "paused" ? "Schedule paused" : "Schedule resumed", "info");
    await load();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    await deleteRecurringPayment(target.id);
    showToast("Recurring payment deleted", "info");
    await load();
  }

  const today = todayLocalDateKey();

  return (
    <>
      <Stack.Screen options={{ title: "Recurring payments", headerShown: false }} />
      <ScreenContainer refreshing={refreshing} onRefresh={() => void load()} bottomPadding={56}>
        <ScreenHeader
          eyebrow="COMMITMENTS"
          title="Recurring"
          subtitle="Planned bills, subscriptions, EMIs, and memberships."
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
                onPress={openNew}
                accessibilityLabel="Add recurring payment"
              />
              <IconButton
                icon="arrow-back"
                onPress={() => router.back()}
                accessibilityLabel="Back"
              />
            </>
          }
        />

        <View style={styles.summaryRow}>
          <Card style={styles.summaryCard}>
            <Text style={styles.metricLabel}>EST. MONTHLY</Text>
            <AmountText paise={monthlyEstimatePaise} size="medium" color={colors.expense} />
            <Text style={styles.metricSub}>Normalized estimate</Text>
          </Card>
          <Card style={styles.summaryCard}>
            <Text style={styles.metricLabel}>ACTIVE</Text>
            <Text style={styles.countValue}>{activeCount}</Text>
            <Text style={styles.metricSub}>{upcoming.length} upcoming (60d)</Text>
          </Card>
        </View>

        <SegmentedControl
          options={[
            { value: "upcoming", label: `Upcoming (${upcoming.length})` },
            { value: "active", label: `Active (${activePayments.length})` },
            { value: "paused", label: `Paused (${pausedPayments.length})` },
          ]}
          value={tab}
          onChange={setTab}
        />

        {tab === "upcoming" ? (
          upcoming.length === 0 ? (
            <EmptyState
              compact
              icon="calendar-outline"
              title="No upcoming payments"
              message="Add a subscription, rent, bill, or EMI to track upcoming due dates."
              actionLabel="Add payment"
              onAction={openNew}
            />
          ) : (
            <View style={styles.list}>
              {upcoming.map((occ) => {
                const isOverdue = occ.status === "overdue";
                const isDue = occ.status === "due";
                const badgeColor = isOverdue
                  ? colors.expense
                  : isDue
                    ? colors.warning
                    : colors.textMuted;

                return (
                  <Card key={`${occ.recurringId}-${occ.dueDate}`} style={styles.itemCard}>
                    <View style={styles.itemTop}>
                      <View style={styles.itemCopy}>
                        <Text style={styles.itemTitle} numberOfLines={1}>
                          {occ.name}
                        </Text>
                        <Text style={[styles.dueText, { color: badgeColor }]}>
                          {relativeDueLabel(occ.dueDate, today)}
                        </Text>
                        <Text style={styles.itemMeta} numberOfLines={1}>
                          {recurringKindLabel(occ.kind)} · {billingFrequencyLabel(occ.frequency)}
                          {occ.accountName ? ` · ${occ.accountName}` : ""}
                        </Text>
                      </View>
                      <AmountText paise={occ.amountPaise} size="small" color={colors.text} />
                    </View>

                    <View style={styles.occActions}>
                      <Button
                        label="Mark paid"
                        onPress={() => openConfirm(occ)}
                        style={styles.actionBtn}
                      />
                      <Button
                        label="Skip"
                        variant="secondary"
                        onPress={() => void handleSkip(occ)}
                        style={styles.actionBtn}
                      />
                    </View>
                  </Card>
                );
              })}
            </View>
          )
        ) : (
          (tab === "active" ? activePayments : pausedPayments).length === 0 ? (
            <EmptyState
              compact
              icon="repeat-outline"
              title={tab === "active" ? "No active schedules" : "No paused schedules"}
              message={
                tab === "active"
                  ? "Create a recurring payment to track predictable commitments."
                  : "Paused or archived schedules will appear here."
              }
            />
          ) : (
            <View style={styles.list}>
              {(tab === "active" ? activePayments : pausedPayments).map((item) => (
                <Card key={item.id} style={styles.itemCard}>
                  <View style={styles.itemTop}>
                    <View style={styles.itemCopy}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.itemMeta}>
                        {recurringKindLabel(item.kind as RecurringKind)} ·{" "}
                        {billingFrequencyLabel(item.frequency as BillingFrequency)} · Next{" "}
                        {item.nextDueDate}
                      </Text>
                    </View>
                    <AmountText paise={item.amountPaise} size="small" color={colors.text} />
                  </View>

                  <View style={styles.manageRow}>
                    <Pressable onPress={() => openEdit(item)} style={styles.inlineBtn}>
                      <Text style={styles.inlineBtnText}>Edit</Text>
                    </Pressable>
                    <Pressable onPress={() => setHistoryTarget(item)} style={styles.inlineBtn}>
                      <Text style={styles.inlineBtnText}>History ({item.history.length})</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void handleTogglePause(item)}
                      style={styles.inlineBtn}
                    >
                      <Text style={styles.inlineBtnText}>
                        {item.status === "active" ? "Pause" : "Resume"}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setDeleteTarget(item)}
                      style={styles.inlineBtn}
                    >
                      <Text style={[styles.inlineBtnText, { color: colors.expense }]}>Delete</Text>
                    </Pressable>
                  </View>
                </Card>
              ))}
            </View>
          )
        )}
      </ScreenContainer>

      {/* Create / Edit Modal */}
      <Modal visible={editorOpen} transparent animationType="slide" onRequestClose={() => setEditorOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + spacing.base }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingId ? "Edit recurring payment" : "New recurring payment"}
              </Text>
              <IconButton icon="close" onPress={() => setEditorOpen(false)} accessibilityLabel="Close" />
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalContent}
            >
              <FormInput label="Name" value={name} onChangeText={setName} placeholder="e.g. Netflix, Rent" />
              <FormInput
                label="Amount (₹)"
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="decimal-pad"
                placeholder="0.00"
              />

              <Text style={styles.label}>Type</Text>
              <View style={styles.chips}>
                {KINDS.map((k) => (
                  <FilterChip
                    key={k}
                    label={recurringKindLabel(k)}
                    active={kind === k}
                    onPress={() => setKind(k)}
                  />
                ))}
              </View>

              <Text style={styles.label}>Billing frequency</Text>
              <View style={styles.chips}>
                {FREQUENCIES.map((f) => (
                  <FilterChip
                    key={f}
                    label={billingFrequencyLabel(f)}
                    active={frequency === f}
                    onPress={() => setFrequency(f)}
                  />
                ))}
              </View>

              <DateTimeField
                label="Next due date"
                value={`${nextDueDate}T12:00:00.000`}
                onChange={(val) => setNextDueDate(val.slice(0, 10))}
                includeTime={false}
              />

              <Text style={styles.label}>Account</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chipsRow}>
                  {accounts.map((acc) => (
                    <FilterChip
                      key={acc.id}
                      label={acc.name}
                      active={accountId === acc.id}
                      onPress={() => setAccountId(acc.id)}
                    />
                  ))}
                </View>
              </ScrollView>

              <Text style={styles.label}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chipsRow}>
                  {categories.map((cat) => (
                    <FilterChip
                      key={cat.id}
                      label={cat.name}
                      active={categoryId === cat.id}
                      onPress={() => setCategoryId(cat.id)}
                    />
                  ))}
                </View>
              </ScrollView>

              <Text style={styles.label}>Reminder</Text>
              <View style={styles.chips}>
                {REMINDER_OPTIONS.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    label={opt.label}
                    active={reminderDaysBefore === opt.value}
                    onPress={() => setReminderDaysBefore(opt.value)}
                  />
                ))}
              </View>

              <Pressable
                onPress={() => setShowAdvanced((v) => !v)}
                style={styles.advancedToggle}
              >
                <Text style={styles.advancedText}>
                  {showAdvanced ? "Hide advanced options" : "Advanced options (start/end date, notes)"}
                </Text>
                <Ionicons
                  name={showAdvanced ? "chevron-up" : "chevron-down"}
                  size={16}
                  color={colors.accent}
                />
              </Pressable>

              {showAdvanced ? (
                <View style={styles.advancedBox}>
                  <FormInput
                    label="Start date (optional, YYYY-MM-DD)"
                    value={startDate}
                    onChangeText={setStartDate}
                    placeholder="YYYY-MM-DD"
                  />
                  <FormInput
                    label="End date (optional, YYYY-MM-DD)"
                    value={endDate}
                    onChangeText={setEndDate}
                    placeholder="YYYY-MM-DD"
                  />
                  <FormInput
                    label="Notes (optional)"
                    value={notes}
                    onChangeText={setNotes}
                    placeholder="Billing details or remarks"
                    multiline
                  />
                </View>
              ) : null}

              {editorError ? <Text style={styles.error}>{editorError}</Text> : null}

              <Button
                label={editingId ? "Save changes" : "Create recurring payment"}
                onPress={() => void saveEditor()}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Confirm Occurrence Payment Modal */}
      <Modal
        visible={confirmTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setConfirmTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + spacing.base }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Confirm payment</Text>
                <Text style={styles.metricSub}>
                  {confirmTarget?.name} · Due {confirmTarget?.dueDate}
                </Text>
              </View>
              <IconButton
                icon="close"
                onPress={() => setConfirmTarget(null)}
                accessibilityLabel="Close"
              />
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalContent}
            >
              <FormInput
                label="Actual amount (₹)"
                value={confirmAmount}
                onChangeText={setConfirmAmount}
                keyboardType="decimal-pad"
              />

              <Text style={styles.label}>Paid from account</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chipsRow}>
                  {accounts.map((acc) => (
                    <FilterChip
                      key={acc.id}
                      label={acc.name}
                      active={confirmAccountId === acc.id}
                      onPress={() => setConfirmAccountId(acc.id)}
                    />
                  ))}
                </View>
              </ScrollView>

              <DateTimeField
                label="Payment date and time"
                value={confirmOccurredAt}
                onChange={setConfirmOccurredAt}
              />

              <FormInput
                label="Note (optional)"
                value={confirmNote}
                onChangeText={setConfirmNote}
                placeholder="Optional note"
              />

              {confirmError ? <Text style={styles.error}>{confirmError}</Text> : null}

              <Button label="Record expense" onPress={() => void submitConfirm()} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* History Modal */}
      <Modal
        visible={historyTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setHistoryTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + spacing.base }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>{historyTarget?.name ?? "History"}</Text>
                <Text style={styles.metricSub}>Occurrence history</Text>
              </View>
              <IconButton
                icon="close"
                onPress={() => setHistoryTarget(null)}
                accessibilityLabel="Close"
              />
            </View>
            <ScrollView contentContainerStyle={styles.modalContent}>
              {!historyTarget?.history.length ? (
                <EmptyState
                  compact
                  icon="time-outline"
                  title="No history yet"
                  message="Paid and skipped occurrences will appear here."
                />
              ) : (
                historyTarget.history.map((occ) => (
                  <Card key={occ.id} style={styles.historyRow}>
                    <View style={styles.itemCopy}>
                      <Text style={styles.itemTitle}>{occ.dueDate}</Text>
                      <Text
                        style={[
                          styles.itemMeta,
                          {
                            color:
                              occ.status === "paid" ? colors.income : colors.textMuted,
                          },
                        ]}
                      >
                        {occ.status === "paid" ? "Paid" : "Skipped"}
                      </Text>
                    </View>
                    <AmountText paise={occ.amountPaise} size="small" />
                    {occ.transactionId ? (
                      <IconButton
                        icon="open-outline"
                        size={16}
                        onPress={() => {
                          const txId = occ.transactionId!;
                          setHistoryTarget(null);
                          router.push(`/add-transaction?editId=${encodeURIComponent(txId)}`);
                        }}
                        accessibilityLabel="Open linked transaction"
                      />
                    ) : null}
                  </Card>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <ConfirmDialog
        visible={deleteTarget !== null}
        title={`Delete ${deleteTarget?.name ?? "payment"}?`}
        message="This removes the recurring schedule and its occurrence log. Already-recorded ledger transactions remain intact."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  summaryRow: { flexDirection: "row", gap: spacing.sm },
  summaryCard: { flex: 1, gap: spacing.xs },
  metricLabel: { ...typography.micro, color: colors.textMuted },
  countValue: { ...typography.amountMedium, color: colors.text },
  metricSub: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  list: { gap: spacing.md },
  itemCard: { gap: spacing.md },
  itemTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: spacing.md },
  itemCopy: { flex: 1, minWidth: 0, gap: 2 },
  itemTitle: { ...typography.bodyStrong, color: colors.text },
  dueText: { ...typography.caption, fontSize: 11, fontWeight: "700" },
  itemMeta: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  occActions: { flexDirection: "row", gap: spacing.sm },
  actionBtn: { flex: 1, minHeight: 40, paddingVertical: spacing.sm },
  manageRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  inlineBtn: { paddingVertical: 4 },
  inlineBtnText: { ...typography.caption, color: colors.accent, fontWeight: "700" },

  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: colors.overlay,
  },
  modalSheet: {
    backgroundColor: colors.surfaceElevated,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    maxHeight: "90%",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { ...typography.section, color: colors.text },
  modalContent: { padding: spacing.base, gap: spacing.md },
  label: { ...typography.micro, color: colors.textMuted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chipsRow: { flexDirection: "row", gap: spacing.sm },
  advancedToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.sm,
  },
  advancedText: { ...typography.caption, color: colors.accent, fontWeight: "700" },
  advancedBox: { gap: spacing.md },
  error: { ...typography.caption, color: colors.expense },
  historyRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
});

