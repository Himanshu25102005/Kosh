import { Pressable, StyleSheet, Text, View } from "react-native";
import { AmountText } from "@/components/AmountText";
import { CategoryBadge } from "@/components/CategoryBadge";
import type { Transaction } from "@/database/schema";
import { transactionTypeLabel } from "@/domain/transactions";
import { colors, radii, spacing, typography } from "@/theme";

type TransactionRowProps = {
  item: Transaction;
  accountName?: string;
  relatedAccountName?: string;
  categoryName?: string | null;
  goalName?: string | null;
  allocationName?: string | null;
  onPress?: () => void;
  onLongPress?: () => void;
  compact?: boolean;
  showDivider?: boolean;
};

function amountColorFor(item: Transaction): string {
  if (item.type === "income" || item.type === "refund") return colors.income;
  if (item.type === "transfer") return colors.transfer;
  if (item.type === "balance_adjustment") return colors.warning;
  if (item.type === "goal_contribution") return colors.goal;
  return colors.expense;
}

export function TransactionRow({
  item,
  accountName,
  relatedAccountName,
  categoryName,
  goalName,
  allocationName,
  onPress,
  onLongPress,
  compact = false,
  showDivider = false,
}: TransactionRowProps) {
  const title =
    item.note?.trim() ||
    item.merchant?.trim() ||
    categoryName?.trim() ||
    transactionTypeLabel(item.type);

  const time = item.occurredAt?.slice(11, 16) ?? "";
  const accountText =
    item.type === "transfer" || item.type === "goal_contribution"
      ? `${accountName ?? "Account"} → ${relatedAccountName ?? "Account"}`
      : `${accountName ?? "Account"}${categoryName ? ` · ${categoryName}` : ""}`;

  const displayPaise =
    item.type === "transfer"
      ? item.amountPaise
      : item.direction === "out"
        ? -item.amountPaise
        : item.amountPaise;

  const color = amountColorFor(item);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={320}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${accountText}`}
      style={({ pressed }) => [
        styles.row,
        compact ? styles.compact : styles.cardRow,
        showDivider && styles.divider,
        pressed && styles.pressed,
      ]}
    >
      <CategoryBadge type={item.type} categoryName={categoryName} size={compact ? 36 : 40} />
      <View style={styles.copy}>
        <View style={styles.topLine}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {time ? <Text style={styles.time}>{time}</Text> : null}
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {transactionTypeLabel(item.type)} · {accountText}
        </Text>
        {(goalName || allocationName) && !compact ? (
          <View style={styles.tags}>
            {goalName ? (
              <Text style={styles.tag} numberOfLines={1}>
                Goal: {goalName}
              </Text>
            ) : null}
            {allocationName ? (
              <Text style={styles.tag} numberOfLines={1}>
                Plan: {allocationName}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      <AmountText
        paise={displayPaise}
        size="small"
        color={color}
        signed={item.type === "balance_adjustment"}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  compact: {
    paddingVertical: spacing.md,
  },
  cardRow: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    minHeight: 68,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  pressed: {
    backgroundColor: colors.surfaceElevated,
    opacity: 0.9,
  },
  copy: { flex: 1, minWidth: 0 },
  topLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { ...typography.bodyStrong, color: colors.text, flex: 1 },
  time: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  meta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginTop: spacing.xs },
  tag: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.goal,
    backgroundColor: colors.goalSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.xs,
    overflow: "hidden",
  },
});

