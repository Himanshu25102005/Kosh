import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { BarChart } from "react-native-gifted-charts";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { formatDisplayAmount } from "@/domain/masking";
import { colors, radii, spacing, typography } from "@/theme";

export type CashFlowPoint = {
  month: string;
  incomePaise: number;
  expensePaise: number;
  savingsPaise: number;
};

type CashFlowChartProps = {
  data: CashFlowPoint[];
  emptyMessage?: string;
};

function shortMonth(month: string): string {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString("en-IN", { month: "short" });
}

export function CashFlowChart({
  data,
  emptyMessage = "Cash-flow history will appear once transactions are recorded.",
}: CashFlowChartProps) {
  const { hidden } = useBalanceVisibility();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const hasData = data.some((item) => item.incomePaise > 0 || item.expensePaise > 0);

  const barData = useMemo(() => {
    const items: Array<{
      value: number;
      label?: string;
      frontColor: string;
      spacing?: number;
      onPress?: () => void;
    }> = [];

    data.forEach((point, idx) => {
      items.push({
        value: Math.round(point.incomePaise / 100),
        label: shortMonth(point.month),
        frontColor: colors.income,
        spacing: 4,
        onPress: () => setSelectedIdx(idx),
      });
      items.push({
        value: Math.round(point.expensePaise / 100),
        frontColor: colors.expense,
        spacing: 18,
        onPress: () => setSelectedIdx(idx),
      });
    });
    return items;
  }, [data]);

  const selectedPoint = selectedIdx !== null ? data[selectedIdx] : null;

  return (
    <Card style={styles.card}>
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: colors.income }]} />
          <Text style={styles.legendText}>Income</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: colors.expense }]} />
          <Text style={styles.legendText}>Spending</Text>
        </View>
        {selectedPoint ? (
          <Text style={styles.selectedMeta} numberOfLines={1}>
            {shortMonth(selectedPoint.month)} · Net{" "}
            {formatDisplayAmount(selectedPoint.savingsPaise, hidden, {
              showDecimals: false,
              signed: true,
            })}
          </Text>
        ) : (
          <Text style={styles.hint}>Tap bar to inspect</Text>
        )}
      </View>

      {!hasData ? (
        <EmptyState
          compact
          icon="bar-chart-outline"
          title="No cash flow yet"
          message={emptyMessage}
        />
      ) : (
        <View style={styles.chartWrap}>
          <BarChart
            data={barData}
            barWidth={11}
            initialSpacing={10}
            endSpacing={10}
            noOfSections={3}
            barBorderRadius={4}
            yAxisThickness={0}
            xAxisThickness={1}
            xAxisColor={colors.border}
            rulesColor={colors.border}
            rulesType="dashed"
            yAxisTextStyle={styles.axisText}
            xAxisLabelTextStyle={styles.axisLabel}
            formatYLabel={(val) => {
              if (hidden) return "••";
              const num = Number(val);
              if (num >= 100000) return `${(num / 100000).toFixed(1)}L`;
              if (num >= 1000) return `${Math.round(num / 1000)}k`;
              return `${num}`;
            }}
            hideYAxisText={false}
            height={148}
            isAnimated
          />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.base },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.base,
    marginBottom: spacing.md,
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: radii.pill },
  legendText: { ...typography.caption, color: colors.textMuted },
  selectedMeta: {
    ...typography.caption,
    color: colors.text,
    marginLeft: "auto",
    fontVariant: ["tabular-nums"],
  },
  hint: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 11,
    marginLeft: "auto",
  },
  chartWrap: {
    overflow: "hidden",
    paddingRight: spacing.xs,
  },
  axisText: {
    color: colors.textMuted,
    fontSize: 10,
    fontVariant: ["tabular-nums"],
  },
  axisLabel: {
    color: colors.textMuted,
    fontSize: 10,
    width: 30,
    textAlign: "center",
  },
});

