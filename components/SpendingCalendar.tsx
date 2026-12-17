import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AmountText } from "@/components/AmountText";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { TransactionRow } from "@/components/TransactionRow";
import type { Transaction } from "@/database/schema";
import {
  aggregateMonthTransactions,
  buildMonthGrid,
  getSpendingIntensity,
} from "@/domain/calendar";
import { todayLocalDateKey } from "@/domain/dates";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";

type SpendingCalendarProps = {
  month: string;
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
  transactions: Transaction[];
  accountNames: Map<string, string>;
  categoryNames: Map<string, string>;
  goalNames: Map<string, string>;
  allocationNames: Map<string, string>;
  onPressTransaction: (item: Transaction) => void;
  onLongPressTransaction: (item: Transaction) => void;
};

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const INTENSITY_BG: Record<0 | 1 | 2 | 3, string> = {
  0: "transparent",
  1: "rgba(255, 59, 48, 0.14)",
  2: "rgba(255, 59, 48, 0.28)",
  3: "rgba(255, 59, 48, 0.48)",
};

function formatSelectedDate(dateKey: string): string {
  return new Date(`${dateKey}T12:00:00`).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function SpendingCalendar({
  month,
  selectedDate,
  onSelectDate,
  transactions,
  accountNames,
  categoryNames,
  goalNames,
  allocationNames,
  onPressTransaction,
  onLongPressTransaction,
}: SpendingCalendarProps) {
  const { hidden } = useBalanceVisibility();
  const today = todayLocalDateKey();

  const cells = useMemo(() => buildMonthGrid(month), [month]);
  const aggregation = useMemo(
    () => aggregateMonthTransactions(month, transactions),
    [month, transactions],
  );

  const selectedDay = aggregation.daysByDate.get(selectedDate);
  const selectedIncome = selectedDay?.incomePaise ?? 0;
  const selectedExpense = selectedDay?.expensePaise ?? 0;
  const selectedTx = selectedDay?.transactions ?? [];

  return (
    <View style={styles.container}>
      <Card style={styles.calendarCard}>
        <View style={styles.weekdayRow}>
          {WEEKDAYS.map((day, idx) => (
            <Text key={`${day}-${idx}`} style={styles.weekday}>
              {day}
            </Text>
          ))}
        </View>

        <View style={styles.grid}>
          {cells.map((cell) => {
            if (!cell.dateKey || !cell.dayNumber) {
              return <View key={cell.key} style={styles.cellSlot} />;
            }

            const dayData = aggregation.daysByDate.get(cell.dateKey);
            const isSelected = cell.dateKey === selectedDate;
            const isToday = cell.dateKey === today;
            const intensity = hidden
              ? 0
              : getSpendingIntensity(
                  dayData?.expensePaise ?? 0,
                  aggregation.maxDailyExpensePaise,
                );
            const hasActivity = Boolean(dayData && dayData.transactions.length > 0);

            return (
              <View key={cell.key} style={styles.cellSlot}>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    onSelectDate(cell.dateKey!);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    hidden
                      ? `Select ${cell.dateKey}`
                      : `Select ${cell.dateKey}, ${dayData?.transactions.length ?? 0} transactions`
                  }
                  style={[
                    styles.dayCell,
                    { backgroundColor: INTENSITY_BG[intensity] },
                    isToday && styles.todayCell,
                    isSelected && styles.selectedCell,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayText,
                      isToday && styles.todayText,
                      isSelected && styles.selectedText,
                    ]}
                  >
                    {cell.dayNumber}
                  </Text>
                  {!hidden && hasActivity ? (
                    <View
                      style={[
                        styles.activityDot,
                        {
                          backgroundColor:
                            (dayData?.expensePaise ?? 0) > 0
                              ? colors.expense
                              : colors.income,
                        },
                      ]}
                    />
                  ) : null}
                </Pressable>
              </View>
            );
          })}
        </View>

        {!hidden ? (
          <View style={styles.legendRow}>
            <Text style={styles.legendLabel}>Less</Text>
            <View style={styles.legendDots}>
              {([0, 1, 2, 3] as const).map((lvl) => (
                <View
                  key={lvl}
                  style={[
                    styles.legendSwatch,
                    {
                      backgroundColor:
                        lvl === 0 ? colors.surfaceElevated : INTENSITY_BG[lvl],
                    },
                  ]}
                />
              ))}
            </View>
            <Text style={styles.legendLabel}>More spent</Text>
          </View>
        ) : null}
      </Card>

      {/* Selected Day Summary */}
      <Card style={styles.daySummaryCard}>
        <Text style={styles.selectedDateTitle}>{formatSelectedDate(selectedDate)}</Text>
        <View style={styles.summaryRow}>
          <View style={styles.summaryMetric}>
            <Text style={styles.metricLabel}>INCOME</Text>
            <AmountText paise={selectedIncome} size="small" color={colors.income} />
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryMetric}>
            <Text style={styles.metricLabel}>EXPENSE</Text>
            <AmountText paise={-selectedExpense} size="small" color={colors.expense} />
          </View>
        </View>
      </Card>

      {/* Selected Day Transactions */}
      {selectedTx.length === 0 ? (
        <EmptyState
          compact
          icon="calendar-outline"
          title="No transactions"
          message="Nothing recorded on this date."
        />
      ) : (
        <View style={styles.txList}>
          {selectedTx.map((item) => (
            <TransactionRow
              key={item.id}
              item={item}
              accountName={accountNames.get(item.accountId)}
              relatedAccountName={accountNames.get(item.relatedAccountId ?? "")}
              categoryName={categoryNames.get(item.categoryId ?? "")}
              goalName={goalNames.get(item.goalId ?? "")}
              allocationName={allocationNames.get(item.allocationId ?? "")}
              onPress={() => onPressTransaction(item)}
              onLongPress={() => onLongPressTransaction(item)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
  calendarCard: { padding: spacing.md, gap: spacing.sm },
  weekdayRow: { flexDirection: "row" },
  weekday: {
    width: "14.2857%",
    textAlign: "center",
    ...typography.micro,
    color: colors.textMuted,
    paddingBottom: spacing.xs,
  },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cellSlot: {
    width: "14.2857%",
    padding: 2,
    aspectRatio: 1,
  },
  dayCell: {
    flex: 1,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "transparent",
  },
  todayCell: {
    borderColor: colors.border,
  },
  selectedCell: {
    borderColor: colors.accent,
  },
  dayText: {
    ...typography.caption,
    color: colors.text,
    fontVariant: ["tabular-nums"],
  },
  todayText: { color: colors.accent, fontWeight: "700" },
  selectedText: { fontWeight: "800" },
  activityDot: {
    width: 4,
    height: 4,
    borderRadius: radii.pill,
    marginTop: 2,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  legendDots: { flexDirection: "row", gap: 4 },
  legendSwatch: {
    width: 10,
    height: 10,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: colors.border,
  },
  legendLabel: { fontSize: 10, color: colors.textMuted },
  daySummaryCard: { gap: spacing.sm },
  selectedDateTitle: { ...typography.bodyStrong, color: colors.text },
  summaryRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  summaryMetric: { flex: 1, gap: 2 },
  summaryDivider: { width: 1, height: 28, backgroundColor: colors.border },
  metricLabel: { ...typography.micro, color: colors.textMuted },
  txList: { gap: spacing.sm },
});

