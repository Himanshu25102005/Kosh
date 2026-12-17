import { useCallback, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LineChart } from "react-native-gifted-charts";
import { AmountText } from "@/components/AmountText";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DateTimeField } from "@/components/DateTimeField";
import { EmptyState } from "@/components/EmptyState";
import { FilterChip } from "@/components/FilterChip";
import { FormInput } from "@/components/FormInput";
import { IconButton } from "@/components/IconButton";
import { ScreenContainer } from "@/components/ScreenContainer";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SectionHeader } from "@/components/SectionHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useToast } from "@/components/ToastContext";
import { db } from "@/database/client";
import {
  recurringOccurrences,
  type ExpectedIncome,
  type RecurringOccurrence,
  type RecurringPayment,
  type Transaction,
} from "@/database/schema";
import { todayLocalDateKey } from "@/domain/dates";
import {
  buildCashFlowForecast,
  type ForecastHorizonDays,
  type ForecastMode,
  type ForecastScope,
} from "@/domain/forecast";
import { formatDisplayAmount } from "@/domain/masking";
import { parseRupeesToPaise } from "@/domain/money";
import { billingFrequencyLabel, type BillingFrequency } from "@/domain/recurrence";
import { listAccountBalances, type AccountBalance } from "@/repositories/accountsRepository";
import { listTransactions } from "@/repositories/financeRepository";
import {
  deleteExpectedIncome,
  listExpectedIncomes,
  listRecurringPayments,
  upsertExpectedIncome,
} from "@/repositories/recurringRepository";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";

const FREQUENCIES: BillingFrequency[] = [
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "half_yearly",
  "yearly",
];

export default function ForecastScreen() {
  const insets = useSafeAreaInsets();
  const { hidden, toggleHidden } = useBalanceVisibility();
  const { showToast } = useToast();

  const [horizon, setHorizon] = useState<"7" | "30" | "90">("30");
  const [mode, setMode] = useState<ForecastMode>("estimated");
  const [scopeKey, setScopeKey] = useState<string>("spendable");

  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [recurring, setRecurring] = useState<RecurringPayment[]>([]);
  const [occurrences, setOccurrences] = useState<RecurringOccurrence[]>([]);
  const [incomes, setIncomes] = useState<ExpectedIncome[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // Expected Income Editor
  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [editingIncomeId, setEditingIncomeId] = useState<string | undefined>();
  const [incName, setIncName] = useState("");
  const [incAmount, setIncAmount] = useState("");
  const [incFreq, setIncFreq] = useState<BillingFrequency>("monthly");
  const [incDate, setIncDate] = useState(todayLocalDateKey());
  const [incAccountId, setIncAccountId] = useState<string | null>(null);
  const [incError, setIncError] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [accs, txs, recs, occs, exps] = await Promise.all([
        listAccountBalances(false),
        listTransactions(),
        listRecurringPayments(true),
        Promise.resolve(db.select().from(recurringOccurrences).all()),
        listExpectedIncomes(true),
      ]);
      setAccounts(accs);
      setTransactions(txs);
      setRecurring(recs);
      setOccurrences(occs);
      setIncomes(exps);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const scope: ForecastScope = useMemo(() => {
    if (scopeKey === "spendable") return { kind: "spendable" };
    if (scopeKey === "all_eligible") return { kind: "all_eligible" };
    return { kind: "account", accountId: scopeKey };
  }, [scopeKey]);

  const forecast = useMemo(
    () =>
      buildCashFlowForecast({
        today: todayLocalDateKey(),
        horizonDays: Number(horizon) as ForecastHorizonDays,
        mode,
        scope,
        accounts,
        transactions,
        recurringPayments: recurring,
        recurringOccurrences: occurrences,
        expectedIncomes: incomes,
      }),
    [accounts, horizon, incomes, mode, occurrences, recurring, scope, transactions],
  );

  const chartData = useMemo(
    () =>
      forecast.points.map((pt) => ({
        value: hidden ? 0 : Math.round(pt.balancePaise / 100),
        label: pt.label,
        dataPointText: "",
      })),
    [forecast.points, hidden],
  );

  function openNewIncome() {
    setEditingIncomeId(undefined);
    setIncName("");
    setIncAmount("");
    setIncFreq("monthly");
    setIncDate(todayLocalDateKey());
    setIncAccountId(accounts.find((a) => a.isSpending === 1)?.id ?? accounts[0]?.id ?? null);
    setIncError("");
    setIncomeModalOpen(true);
  }

  function openEditIncome(item: ExpectedIncome) {
    setEditingIncomeId(item.id);
    setIncName(item.name);
    setIncAmount((item.amountPaise / 100).toFixed(2));
    setIncFreq(item.frequency as BillingFrequency);
    setIncDate(item.nextDueDate);
    setIncAccountId(item.accountId);
    setIncError("");
    setIncomeModalOpen(true);
  }

  async function saveIncome() {
    try {
      setIncError("");
      await upsertExpectedIncome({
        id: editingIncomeId,
        name: incName,
        amountPaise: parseRupeesToPaise(incAmount),
        frequency: incFreq,
        nextDueDate: incDate,
        accountId: incAccountId,
      });
      setIncomeModalOpen(false);
      showToast("Expected income saved", "success");
      await load();
    } catch (reason) {
      haptics.error();
      setIncError(reason instanceof Error ? reason.message : "Could not save expected income.");
    }
  }

  async function removeIncome(id: string) {
    await deleteExpectedIncome(id);
    showToast("Expected income removed", "info");
    await load();
  }

  const endColor =
    forecast.projectedEndBalancePaise >= forecast.startingBalancePaise
      ? colors.income
      : forecast.projectedEndBalancePaise < 0
        ? colors.expense
        : colors.text;

  return (
    <>
      <Stack.Screen options={{ title: "Cash flow forecast", headerShown: false }} />
      <ScreenContainer refreshing={refreshing} onRefresh={() => void load()} bottomPadding={56}>
        <ScreenHeader
          eyebrow="DETERMINISTIC PROJECTION"
          title="Forecast"
          subtitle="Estimated balance based on schedules and recent history."
          right={
            <>
              <IconButton
                icon={hidden ? "eye-off-outline" : "eye-outline"}
                onPress={toggleHidden}
                accessibilityLabel={hidden ? "Show balances" : "Hide balances"}
              />
              <IconButton
                icon="arrow-back"
                onPress={() => router.back()}
                accessibilityLabel="Back"
              />
            </>
          }
        />

        <SegmentedControl
          options={[
            { value: "7", label: "7 days" },
            { value: "30", label: "30 days" },
            { value: "90", label: "90 days" },
          ]}
          value={horizon}
          onChange={setHorizon}
        />

        <SegmentedControl
          options={[
            { value: "estimated", label: "Estimated" },
            { value: "scheduled", label: "Scheduled only" },
          ]}
          value={mode}
          onChange={setMode}
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.scopeRow}>
            <FilterChip
              label="Spendable"
              active={scopeKey === "spendable"}
              onPress={() => setScopeKey("spendable")}
            />
            <FilterChip
              label="All eligible"
              active={scopeKey === "all_eligible"}
              onPress={() => setScopeKey("all_eligible")}
            />
            {accounts.map((acc) => (
              <FilterChip
                key={acc.id}
                label={acc.name}
                active={scopeKey === acc.id}
                onPress={() => setScopeKey(acc.id)}
              />
            ))}
          </View>
        </ScrollView>

        {/* Shortfall Warning */}
        {forecast.shortfallDate ? (
          <Card style={styles.warningCard}>
            <View style={styles.warningTop}>
              <Ionicons name="warning-outline" size={18} color={colors.expense} />
              <Text style={styles.warningTitle}>
                Projected shortfall on {forecast.shortfallDate}
              </Text>
            </View>
            <Text style={styles.warningBody}>
              Estimated shortfall:{" "}
              {formatDisplayAmount(forecast.shortfallAmountPaise, hidden, { showDecimals: false })}
              {forecast.shortfallDrivers.length > 0
                ? ` · Drivers: ${forecast.shortfallDrivers.slice(0, 3).join(", ")}`
                : ""}
            </Text>
          </Card>
        ) : null}

        {/* Insufficient History Banner */}
        {mode === "estimated" && !forecast.hasSufficientHistory ? (
          <Card style={styles.infoCard}>
            <Text style={styles.infoText}>
              Insufficient non-recurring history ({forecast.historyTransactionCount} recent expenses).
              Showing scheduled commitments only until more history is recorded.
            </Text>
          </Card>
        ) : null}

        {/* Projection Summary Card */}
        <Card style={styles.heroCard}>
          <View style={styles.heroRow}>
            <View>
              <Text style={styles.metricLabel}>CURRENT</Text>
              <AmountText paise={forecast.startingBalancePaise} size="medium" />
            </View>
            <View style={styles.rightAlign}>
              <Text style={styles.metricLabel}>PROJECTED ({horizon}D EST.)</Text>
              <AmountText paise={forecast.projectedEndBalancePaise} size="medium" color={endColor} />
            </View>
          </View>

          <View style={styles.chartWrap}>
            {hidden ? (
              <EmptyState
                compact
                icon="eye-off-outline"
                title="Forecast chart hidden"
                message="Show balances to view projected balance curve."
              />
            ) : (
              <LineChart
                data={chartData}
                height={145}
                color={forecast.shortfallDate ? colors.expense : colors.income}
                thickness={2}
                strokeDashArray={[6, 4]}
                dataPointsColor={colors.accent}
                dataPointsRadius={3}
                yAxisThickness={0}
                xAxisThickness={1}
                xAxisColor={colors.border}
                rulesColor={colors.border}
                rulesType="dashed"
                noOfSections={3}
                yAxisTextStyle={styles.axisText}
                xAxisLabelTextStyle={styles.axisLabel}
                formatYLabel={(val) => {
                  const num = Number(val);
                  if (Math.abs(num) >= 100000) return `${(num / 100000).toFixed(1)}L`;
                  if (Math.abs(num) >= 1000) return `${Math.round(num / 1000)}k`;
                  return `${num}`;
                }}
                isAnimated
              />
            )}
          </View>

          <View style={styles.breakdownGrid}>
            <View style={styles.breakdownItem}>
              <Text style={styles.metricLabel}>EXPECTED INCOME</Text>
              <AmountText
                paise={forecast.totalExpectedIncomePaise}
                size="small"
                color={colors.income}
              />
            </View>
            <View style={styles.breakdownItem}>
              <Text style={styles.metricLabel}>SCHEDULED BILLS</Text>
              <AmountText
                paise={-forecast.totalScheduledExpensesPaise}
                size="small"
                color={colors.expense}
              />
            </View>
            {mode === "estimated" ? (
              <View style={styles.breakdownItem}>
                <Text style={styles.metricLabel}>EST. DAILY SPEND</Text>
                <AmountText
                  paise={-forecast.totalEstimatedAdditionalSpendingPaise}
                  size="small"
                  color={colors.warning}
                />
              </View>
            ) : null}
            <View style={styles.breakdownItem}>
              <Text style={styles.metricLabel}>LOWEST POINT</Text>
              <AmountText
                paise={forecast.lowestBalancePaise}
                size="small"
                color={forecast.lowestBalancePaise < 0 ? colors.expense : colors.text}
              />
            </View>
          </View>
        </Card>

        {/* Expected Income Schedules */}
        <SectionHeader
          title="Expected income (forecast only)"
          action="Add"
          onActionPress={openNewIncome}
        />
        <Card style={styles.listCard}>
          {incomes.length === 0 ? (
            <Text style={styles.emptyText}>
              No expected income schedules. Add salary or regular deposits for accurate projections.
            </Text>
          ) : (
            incomes.map((inc, idx, arr) => (
              <View key={inc.id} style={[styles.incomeRow, idx < arr.length - 1 && styles.rowDivider]}>
                <View style={styles.incomeCopy}>
                  <Text style={styles.incomeTitle}>{inc.name}</Text>
                  <Text style={styles.incomeMeta}>
                    {billingFrequencyLabel(inc.frequency as BillingFrequency)} · Next {inc.nextDueDate}
                  </Text>
                </View>
                <AmountText paise={inc.amountPaise} size="small" color={colors.income} />
                <IconButton
                  icon="create-outline"
                  size={16}
                  onPress={() => openEditIncome(inc)}
                  accessibilityLabel={`Edit ${inc.name}`}
                />
                <IconButton
                  icon="trash-outline"
                  size={16}
                  color={colors.expense}
                  onPress={() => void removeIncome(inc.id)}
                  accessibilityLabel={`Delete ${inc.name}`}
                />
              </View>
            ))
          )}
        </Card>

        {/* Upcoming Cash Flow Timeline */}
        <SectionHeader title="Expected cash flow timeline" />
        {forecast.timeline.length === 0 ? (
          <EmptyState
            compact
            icon="time-outline"
            title="No scheduled events"
            message="Scheduled recurring bills and expected income in this window will appear here."
          />
        ) : (
          <Card style={styles.listCard}>
            {forecast.timeline.map((ev, idx, arr) => (
              <View key={ev.id} style={[styles.timelineRow, idx < arr.length - 1 && styles.rowDivider]}>
                <View style={styles.incomeCopy}>
                  <Text style={styles.incomeTitle} numberOfLines={1}>
                    {ev.title}
                  </Text>
                  <Text style={styles.incomeMeta}>{ev.date}</Text>
                </View>
                <View style={styles.rightAlign}>
                  <AmountText
                    paise={ev.kind === "income" ? ev.amountPaise : -ev.amountPaise}
                    size="small"
                    color={ev.kind === "income" ? colors.income : colors.expense}
                    signed
                  />
                  <Text style={styles.afterLabel}>
                    Bal:{" "}
                    {formatDisplayAmount(ev.projectedBalanceAfterPaise, hidden, {
                      showDecimals: false,
                    })}
                  </Text>
                </View>
              </View>
            ))}
          </Card>
        )}

        <Text style={styles.footnote}>
          Estimates only. Excludes transfers, balance adjustments, category limits, and avoids
          double-counting recurring expenses.
        </Text>
      </ScreenContainer>

      {/* Expected Income Modal */}
      <Modal
        visible={incomeModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIncomeModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + spacing.base }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingIncomeId ? "Edit expected income" : "Add expected income"}
              </Text>
              <IconButton
                icon="close"
                onPress={() => setIncomeModalOpen(false)}
                accessibilityLabel="Close"
              />
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalContent}
            >
              <FormInput
                label="Name"
                value={incName}
                onChangeText={setIncName}
                placeholder="e.g. Monthly Salary"
              />
              <FormInput
                label="Expected amount (₹)"
                value={incAmount}
                onChangeText={setIncAmount}
                keyboardType="decimal-pad"
                placeholder="0.00"
              />
              <Text style={styles.metricLabel}>FREQUENCY</Text>
              <View style={styles.chips}>
                {FREQUENCIES.map((f) => (
                  <FilterChip
                    key={f}
                    label={billingFrequencyLabel(f)}
                    active={incFreq === f}
                    onPress={() => setIncFreq(f)}
                  />
                ))}
              </View>
              <DateTimeField
                label="Next expected date"
                value={`${incDate}T12:00:00.000`}
                onChange={(val) => setIncDate(val.slice(0, 10))}
                includeTime={false}
              />
              <Text style={styles.metricLabel}>DEPOSIT ACCOUNT (OPTIONAL)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.scopeRow}>
                  {accounts.map((acc) => (
                    <FilterChip
                      key={acc.id}
                      label={acc.name}
                      active={incAccountId === acc.id}
                      onPress={() => setIncAccountId(acc.id)}
                    />
                  ))}
                </View>
              </ScrollView>
              {incError ? <Text style={styles.error}>{incError}</Text> : null}
              <Button label="Save expected income" onPress={() => void saveIncome()} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  scopeRow: { flexDirection: "row", gap: spacing.sm },
  warningCard: {
    borderColor: colors.expense,
    backgroundColor: colors.expenseSoft,
    gap: spacing.xs,
  },
  warningTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  warningTitle: { ...typography.bodyStrong, color: colors.expense },
  warningBody: { ...typography.caption, color: colors.text, lineHeight: 18 },
  infoCard: { borderColor: colors.border, backgroundColor: colors.surfaceElevated },
  infoText: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },

  heroCard: { gap: spacing.md },
  heroRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  rightAlign: { alignItems: "flex-end" },
  metricLabel: { ...typography.micro, color: colors.textMuted, marginBottom: 2 },
  chartWrap: { overflow: "hidden", paddingRight: spacing.xs },
  axisText: { color: colors.textMuted, fontSize: 10, fontVariant: ["tabular-nums"] },
  axisLabel: { color: colors.textMuted, fontSize: 10 },
  breakdownGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  breakdownItem: { width: "46%", gap: 2 },

  listCard: { paddingVertical: spacing.xs },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  emptyText: { ...typography.caption, color: colors.textMuted, paddingVertical: spacing.sm },
  incomeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  incomeCopy: { flex: 1, minWidth: 0 },
  incomeTitle: { ...typography.bodyStrong, color: colors.text },
  incomeMeta: { ...typography.caption, color: colors.textMuted, fontSize: 11, marginTop: 2 },
  timelineRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  afterLabel: { ...typography.caption, color: colors.textMuted, fontSize: 10, marginTop: 2 },
  footnote: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 11,
    textAlign: "center",
    lineHeight: 16,
  },

  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.overlay },
  modalSheet: {
    backgroundColor: colors.surfaceElevated,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    maxHeight: "88%",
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  error: { ...typography.caption, color: colors.expense },
});

