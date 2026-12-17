import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Stack, router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AmountText } from "@/components/AmountText";
import { AppBottomSheet } from "@/components/AppBottomSheet";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { CategoryBadge } from "@/components/CategoryBadge";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { FilterChip } from "@/components/FilterChip";
import { FormInput } from "@/components/FormInput";
import { IconButton } from "@/components/IconButton";
import { ProgressBar } from "@/components/ProgressBar";
import { ScreenContainer } from "@/components/ScreenContainer";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useToast } from "@/components/ToastContext";
import type { Category } from "@/database/schema";
import { todayLocalDateKey } from "@/domain/dates";
import { formatDisplayAmount } from "@/domain/masking";
import {
  deleteBudget,
  getBudgetPulse,
  parseBudgetAmount,
  upsertBudget,
  type BudgetPulse,
} from "@/repositories/budgetsRepository";
import { listCategories } from "@/repositories/financeRepository";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";

function shiftMonth(month: string, offset: number): string {
  const date = new Date(`${month}-01T12:00:00`);
  date.setMonth(date.getMonth() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string): string {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
  });
}

function statusColor(status: BudgetPulse["metrics"]["status"]): string {
  if (status === "over_budget") return colors.expense;
  if (status === "near_limit") return colors.warning;
  return colors.income;
}

export default function SpendingLimitsScreen() {
  const { hidden, toggleHidden } = useBalanceVisibility();
  const { showToast } = useToast();

  const [month, setMonth] = useState(todayLocalDateKey().slice(0, 7));
  const [items, setItems] = useState<BudgetPulse[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [limitText, setLimitText] = useState("");
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<BudgetPulse | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [nextPulse, nextCategories] = await Promise.all([
        getBudgetPulse(month),
        listCategories("expense", false),
      ]);
      setItems(nextPulse);
      setCategories(nextCategories);
    } finally {
      setRefreshing(false);
    }
  }, [month]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function openNew() {
    setSelectedCategoryId(categories[0]?.id ?? null);
    setLimitText("");
    setError("");
    setSheetOpen(true);
  }

  function openEdit(item: BudgetPulse) {
    setSelectedCategoryId(item.categoryId);
    setLimitText((item.limitPaise / 100).toFixed(0));
    setError("");
    setSheetOpen(true);
  }

  async function saveLimit() {
    try {
      setError("");
      await upsertBudget({
        month,
        categoryId: selectedCategoryId,
        limitPaise: parseBudgetAmount(limitText),
      });
      setSheetOpen(false);
      showToast("Spending limit saved", "success");
      await load();
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not save spending limit.");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteBudget(target.id);
      showToast("Spending limit removed", "info");
      await load();
    } catch {
      showToast("Could not remove spending limit", "error");
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: "Spending limits", headerShown: false }} />
      <ScreenContainer refreshing={refreshing} onRefresh={() => void load()} bottomPadding={56}>
        <ScreenHeader
          eyebrow="BUDGETING"
          title="Spending limits"
          subtitle="Monthly limits apply to recorded expenses for the selected month."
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
                accessibilityLabel="Add spending limit"
              />
              <IconButton
                icon="arrow-back"
                onPress={() => router.back()}
                accessibilityLabel="Back"
              />
            </>
          }
        />

        <View style={styles.monthBar}>
          <Pressable
            onPress={() => {
              haptics.selection();
              setMonth((v) => shiftMonth(v, -1));
            }}
            style={styles.arrowBtn}
            accessibilityLabel="Previous month"
          >
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </Pressable>
          <Text style={styles.monthValue}>{monthLabel(month)}</Text>
          <Pressable
            onPress={() => {
              haptics.selection();
              setMonth((v) => shiftMonth(v, 1));
            }}
            style={styles.arrowBtn}
            accessibilityLabel="Next month"
          >
            <Ionicons name="chevron-forward" size={18} color={colors.text} />
          </Pressable>
        </View>

        {items.length === 0 ? (
          <EmptyState
            icon="speedometer-outline"
            title="No spending limits"
            message="Set monthly limits for expense categories to track your remaining allowance."
            actionLabel="Set a limit"
            onAction={openNew}
          />
        ) : (
          <View style={styles.list}>
            {items.map((item) => {
              const color = statusColor(item.metrics.status);
              const pct = Math.round(item.metrics.usageRatio * 100);
              const statusText =
                item.metrics.overspentPaise > 0
                  ? `Over by ${formatDisplayAmount(item.metrics.overspentPaise, hidden, { showDecimals: false })}`
                  : item.metrics.remainingPaise === 0
                    ? "Limit reached"
                    : `${formatDisplayAmount(item.metrics.remainingPaise, hidden, { showDecimals: false })} left`;

              return (
                <Card key={item.id} style={styles.limitCard}>
                  <View style={styles.cardTop}>
                    <CategoryBadge
                      type="expense"
                      categoryName={item.categoryId ? item.categoryName : "Overall"}
                      size={36}
                    />
                    <View style={styles.cardCopy}>
                      <Text style={styles.catName} numberOfLines={1}>
                        {item.categoryName}
                        {item.categoryArchived ? " (Archived)" : ""}
                      </Text>
                      <Text style={[styles.statusText, { color: hidden ? colors.textMuted : color }]}>
                        {statusText} · {pct}%
                      </Text>
                    </View>
                    <View style={styles.cardActions}>
                      <IconButton
                        icon="create-outline"
                        size={16}
                        onPress={() => openEdit(item)}
                        accessibilityLabel={`Edit ${item.categoryName} limit`}
                      />
                      <IconButton
                        icon="trash-outline"
                        size={16}
                        color={colors.expense}
                        onPress={() => {
                          haptics.medium();
                          setDeleteTarget(item);
                        }}
                        accessibilityLabel={`Delete ${item.categoryName} limit`}
                      />
                    </View>
                  </View>

                  <ProgressBar ratio={item.metrics.usageRatio} color={color} height={6} />

                  <View style={styles.amountsRow}>
                    <View style={styles.amountPair}>
                      <Text style={styles.amountLabel}>Spent </Text>
                      <AmountText paise={item.metrics.spentPaise} size="small" color={color} />
                    </View>
                    <View style={styles.amountPair}>
                      <Text style={styles.amountLabel}>Limit </Text>
                      <AmountText paise={item.limitPaise} size="small" color={colors.textMuted} />
                    </View>
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </ScreenContainer>

      <AppBottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Monthly spending limit"
        subtitle={monthLabel(month)}
        snapPoints={["62%", "85%"]}
      >
        <Text style={styles.sheetLabel}>Category</Text>
        <View style={styles.chips}>
          <FilterChip
            label="Overall"
            active={selectedCategoryId === null}
            onPress={() => setSelectedCategoryId(null)}
          />
          {categories.map((cat) => (
            <FilterChip
              key={cat.id}
              label={cat.name}
              active={selectedCategoryId === cat.id}
              onPress={() => setSelectedCategoryId(cat.id)}
            />
          ))}
        </View>

        <FormInput
          label="Monthly limit (₹)"
          value={limitText}
          onChangeText={setLimitText}
          placeholder="e.g. 5000"
          keyboardType="decimal-pad"
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button label="Save limit" onPress={() => void saveLimit()} />
      </AppBottomSheet>

      <ConfirmDialog
        visible={deleteTarget !== null}
        title="Remove spending limit?"
        message={`Remove the ${deleteTarget?.categoryName ?? ""} limit for ${monthLabel(month)}? Transactions will not be affected.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  monthBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.xs,
  },
  arrowBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  monthValue: { ...typography.bodyStrong, color: colors.text },
  list: { gap: spacing.md },
  limitCard: { gap: spacing.md },
  cardTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  cardCopy: { flex: 1, minWidth: 0 },
  catName: { ...typography.bodyStrong, color: colors.text },
  statusText: { ...typography.caption, fontSize: 11, marginTop: 2 },
  cardActions: { flexDirection: "row", gap: spacing.xs },
  amountsRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  amountPair: { flexDirection: "row", alignItems: "center" },
  amountLabel: { ...typography.caption, color: colors.textMuted },
  sheetLabel: { ...typography.micro, color: colors.textMuted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  error: { ...typography.caption, color: colors.expense },
});

