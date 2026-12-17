import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AmountText } from "@/components/AmountText";
import { AppBottomSheet } from "@/components/AppBottomSheet";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DateTimeField } from "@/components/DateTimeField";
import { FilterChip } from "@/components/FilterChip";
import { FormInput } from "@/components/FormInput";
import { IconButton } from "@/components/IconButton";
import { ScreenContainer } from "@/components/ScreenContainer";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useToast } from "@/components/ToastContext";
import type { Category } from "@/database/schema";
import { todayLocalDateTimeKey, validateLocalDateTime } from "@/domain/dates";
import { formatDisplayAmount } from "@/domain/masking";
import { parseRupeesToPaise } from "@/domain/money";
import type { Direction, TransactionType } from "@/domain/transactions";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { listAccountBalances, type AccountBalance } from "@/repositories/accountsRepository";
import {
  addTransaction,
  addTransfer,
  getTransaction,
  listCategories,
  updateTransaction,
} from "@/repositories/financeRepository";
import {
  addGoalFunding,
  getGoalSummary,
  listGoalSummaries,
  type GoalSummary,
} from "@/repositories/goalsRepository";
import {
  getMonthlyAllocationSummary,
  type MonthlyAllocationSummary,
} from "@/repositories/planningRepository";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";
import { refreshFinanceWidget } from "@/widgets/refreshFinanceWidget";

type EntryType = Extract<
  TransactionType,
  "expense" | "income" | "transfer" | "balance_adjustment" | "goal_contribution"
>;
type Picker = "account" | "destination" | "category" | "goal" | "allocation" | null;

const VALID_INITIAL_TYPES = new Set<EntryType>([
  "expense",
  "income",
  "transfer",
  "balance_adjustment",
  "goal_contribution",
]);

export default function AddTransactionScreen() {
  const {
    editId: rawEditId,
    goalId: rawGoalId,
    allocationId: rawAllocationId,
    type: rawInitialType,
    amount: rawInitialAmount,
    accountId: rawInitialAccountId,
    destinationAccountId: rawInitialDestId,
    categoryId: rawInitialCategoryId,
    note: rawInitialNote,
  } = useLocalSearchParams<{
    editId?: string;
    goalId?: string;
    allocationId?: string;
    type?: string;
    amount?: string;
    accountId?: string;
    destinationAccountId?: string;
    categoryId?: string;
    note?: string;
  }>();

  const editId = Array.isArray(rawEditId) ? rawEditId[0] : rawEditId;
  const goalId = Array.isArray(rawGoalId) ? rawGoalId[0] : rawGoalId;
  const linkedAllocationId = Array.isArray(rawAllocationId) ? rawAllocationId[0] : rawAllocationId;
  const initialTypeParam = Array.isArray(rawInitialType) ? rawInitialType[0] : rawInitialType;
  const initialAmountParam = Array.isArray(rawInitialAmount) ? rawInitialAmount[0] : rawInitialAmount;
  const initialAccountParam = Array.isArray(rawInitialAccountId) ? rawInitialAccountId[0] : rawInitialAccountId;
  const initialDestParam = Array.isArray(rawInitialDestId) ? rawInitialDestId[0] : rawInitialDestId;
  const initialCategoryParam = Array.isArray(rawInitialCategoryId) ? rawInitialCategoryId[0] : rawInitialCategoryId;
  const initialNoteParam = Array.isArray(rawInitialNote) ? rawInitialNote[0] : rawInitialNote;

  const editing = Boolean(editId);
  const goalMode = Boolean(goalId);
  const resolvedInitialType: EntryType = goalMode
    ? "goal_contribution"
    : initialTypeParam && VALID_INITIAL_TYPES.has(initialTypeParam as EntryType)
      ? (initialTypeParam as EntryType)
      : "expense";

  const { hidden } = useBalanceVisibility();
  const { showToast } = useToast();

  const [type, setType] = useState<EntryType>(resolvedInitialType);
  const [amount, setAmount] = useState(initialAmountParam ?? "");
  const [merchant, setMerchant] = useState("");
  const [note, setNote] = useState(initialNoteParam ?? "");
  const [goalList, setGoalList] = useState<GoalSummary[]>([]);
  const [selectedGoalId, setSelectedGoalId] = useState(goalId ?? "");
  const [goalName, setGoalName] = useState("");
  const [allocationList, setAllocationList] = useState<MonthlyAllocationSummary[]>([]);
  const [allocationId, setAllocationId] = useState("");
  const [adjustmentDirection, setAdjustmentDirection] = useState<Direction>("in");
  const [occurredAt, setOccurredAt] = useState(todayLocalDateTimeKey());
  const [accountList, setAccountList] = useState<AccountBalance[]>([]);
  const [categoryList, setCategoryList] = useState<Category[]>([]);
  const [accountId, setAccountId] = useState("");
  const [destinationAccountId, setDestinationAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [picker, setPicker] = useState<Picker>(null);
  const [pickerQuery, setPickerQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const loadedAccounts = await listAccountBalances(Boolean(editId));
        setAccountList(loadedAccounts);
        setAccountId(
          initialAccountParam && loadedAccounts.some((a) => a.id === initialAccountParam)
            ? initialAccountParam
            : loadedAccounts[0]?.id ?? "",
        );
        setDestinationAccountId(
          initialDestParam && loadedAccounts.some((a) => a.id === initialDestParam)
            ? initialDestParam
            : loadedAccounts[1]?.id ?? loadedAccounts[0]?.id ?? "",
        );

        const [allocationRows, activeGoals] = await Promise.all([
          getMonthlyAllocationSummary(new Date().toISOString().slice(0, 7)),
          listGoalSummaries(),
        ]);
        const activeGoalIds = new Set(activeGoals.map((goal) => goal.id));
        setAllocationList(
          allocationRows.filter((item) => !item.goalId || activeGoalIds.has(item.goalId)),
        );
        setGoalList(activeGoals);

        if (linkedAllocationId && !editId) setAllocationId(linkedAllocationId);
        if (goalMode && goalId) {
          const goal = await getGoalSummary(goalId);
          if (!goal) throw new Error("Goal not found.");
          setGoalName(goal.name);
          setSelectedGoalId(goal.id);
          setType("goal_contribution");
          return;
        }
        if (!editId) {
          if (resolvedInitialType === "expense" || resolvedInitialType === "income") {
            const loadedCats = await listCategories(resolvedInitialType);
            setCategoryList(loadedCats);
            if (initialCategoryParam && loadedCats.some((c) => c.id === initialCategoryParam)) {
              setCategoryId(initialCategoryParam);
            }
          }
          return;
        }

        const existing = await getTransaction(editId);
        if (!existing) throw new Error("Transaction not found.");
        const existingType: EntryType =
          existing.type === "income"
            ? "income"
            : existing.type === "transfer"
              ? "transfer"
              : existing.type === "balance_adjustment"
                ? "balance_adjustment"
                : existing.type === "goal_contribution"
                  ? "goal_contribution"
                  : "expense";
        setType(existingType);
        setAdjustmentDirection(existing.direction as Direction);
        setAmount((existing.amountPaise / 100).toFixed(2));
        setMerchant(existing.merchant ?? "");
        setNote(existing.note ?? "");
        setAllocationId(existing.allocationId ?? "");
        setOccurredAt(existing.occurredAt ?? `${existing.date}T12:00:00.000`);
        setAccountId(
          existing.direction === "out" || existingType !== "transfer"
            ? existing.accountId
            : existing.relatedAccountId ?? existing.accountId,
        );
        setDestinationAccountId(
          existing.direction === "out" ? existing.relatedAccountId ?? "" : existing.accountId,
        );
        if (existingType === "goal_contribution" && existing.goalId) {
          const goal = await getGoalSummary(existing.goalId);
          setSelectedGoalId(existing.goalId);
          setGoalName(goal?.name ?? "Goal");
        }
        if (existingType === "expense" || existingType === "income") {
          setCategoryList(await listCategories(existingType, true));
          setCategoryId(existing.categoryId ?? "");
        }
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not open the transaction.");
      }
    })();
  }, [editId, goalId, goalMode, linkedAllocationId, resolvedInitialType]);

  function selectType(nextType: EntryType) {
    setType(nextType);
    if (nextType === "expense" || nextType === "income") {
      void listCategories(nextType)
        .then(setCategoryList)
        .catch(() => setCategoryList([]));
    }
    if (nextType === "goal_contribution") {
      void listGoalSummaries()
        .then(setGoalList)
        .catch(() => setGoalList([]));
    }
  }

  async function save() {
    try {
      setError("");
      const amountPaise = parseRupeesToPaise(amount);
      const validOccurredAt = validateLocalDateTime(occurredAt);
      const fundingGoalId = goalId ?? selectedGoalId;
      if (type === "goal_contribution" && !fundingGoalId) throw new Error("Choose a goal.");

      const input = {
        type,
        amountPaise,
        accountId,
        relatedAccountId:
          type === "transfer"
            ? destinationAccountId
            : type === "goal_contribution"
              ? "account_goals"
              : undefined,
        goalId: type === "goal_contribution" ? fundingGoalId : undefined,
        allocationId: allocationId || null,
        categoryId:
          type === "transfer" || type === "balance_adjustment" || type === "goal_contribution"
            ? null
            : categoryId || null,
        date: validOccurredAt.slice(0, 10),
        occurredAt: validOccurredAt,
        merchant:
          type === "transfer" || type === "balance_adjustment" || type === "goal_contribution"
            ? undefined
            : merchant,
        note,
        direction: type === "balance_adjustment" ? adjustmentDirection : undefined,
      };

      if (editId) await updateTransaction(editId, input);
      else if (type === "goal_contribution")
        await addGoalFunding({
          goalId: fundingGoalId!,
          sourceAccountId: accountId,
          amountPaise,
          date: input.date,
          occurredAt: validOccurredAt,
          note,
          allocationId: allocationId || null,
        });
      else if (type === "transfer")
        await addTransfer(
          accountId,
          destinationAccountId,
          amountPaise,
          input.date,
          note.trim() || undefined,
          validOccurredAt,
          allocationId || null,
        );
      else await addTransaction(input);

      void refreshFinanceWidget();
      showToast(editing ? "Transaction updated" : "Transaction saved", "success");
      router.back();
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not save transaction.");
    }
  }

  function openPicker(nextPicker: Exclude<Picker, null>) {
    haptics.selection();
    setPickerQuery("");
    setPicker(nextPicker);
    if (nextPicker === "goal" && goalList.length === 0) {
      void listGoalSummaries()
        .then(setGoalList)
        .catch(() => setGoalList([]));
    }
  }

  function selectPickerValue(value: string) {
    haptics.selection();
    if (picker === "account") setAccountId(value);
    else if (picker === "destination") setDestinationAccountId(value);
    else if (picker === "category") setCategoryId(value);
    else if (picker === "goal") {
      setSelectedGoalId(value);
      setGoalName(goalList.find((item) => item.id === value)?.name ?? "Goal");
    } else if (picker === "allocation") setAllocationId(value);
    setPicker(null);
  }

  const selectedAccount = accountList.find((item) => item.id === accountId);
  const selectedDestination = accountList.find((item) => item.id === destinationAccountId);
  const accountDisplay = (item?: AccountBalance) =>
    item
      ? `${item.name} · ${formatDisplayAmount(item.availableBalancePaise, hidden)} avail`
      : "Choose an account";

  const selectedAccountName = accountDisplay(selectedAccount);
  const selectedDestinationName = selectedDestination
    ? accountDisplay(selectedDestination)
    : "Choose destination";
  const selectedCategoryName =
    categoryList.find((item) => item.id === categoryId)?.name ?? "Choose a category";
  const selectedGoalName =
    goalList.find((item) => item.id === selectedGoalId)?.name ?? goalName ?? "Choose a goal";
  const selectedAllocationName =
    allocationList.find((item) => item.id === allocationId)?.name ?? "No allocation link";

  const pickerOptions = useMemo(() => {
    const source: Array<{ id: string; name: string }> =
      picker === "category"
        ? categoryList
        : picker === "goal"
          ? goalList
          : picker === "allocation"
            ? allocationList
            : accountList.map((item) => ({
                id: item.id,
                name: `${item.name} · ${formatDisplayAmount(item.availableBalancePaise, hidden)} avail`,
              }));
    const search = pickerQuery.trim().toLocaleLowerCase();
    return source.filter((item) => item.name.toLocaleLowerCase().includes(search));
  }, [accountList, allocationList, categoryList, goalList, hidden, picker, pickerQuery]);

  const typeOptions: EntryType[] =
    goalMode || (editing && type === "goal_contribution")
      ? ["goal_contribution"]
      : editing && type === "balance_adjustment"
        ? ["balance_adjustment"]
        : ["expense", "income", "transfer", "balance_adjustment", "goal_contribution"];

  const previewPaise = Math.round((Number(amount) || 0) * 100);

  return (
    <>
      <Stack.Screen
        options={{
          presentation: "modal",
          title: editing ? "Edit transaction" : goalMode ? "Fund goal" : "Add transaction",
          headerShown: false,
        }}
      />
      <ScreenContainer keyboardAvoiding bottomPadding={56}>
        <ScreenHeader
          eyebrow={goalMode ? "GOAL FUNDING" : editing ? "EDIT LEDGER ENTRY" : "NEW LEDGER ENTRY"}
          title={goalMode ? `Fund ${goalName}` : editing ? "Edit transaction" : "Add transaction"}
          subtitle={
            goalMode
              ? "Reserves money from your account toward this goal."
              : "कOSH: preserves your exact date and time."
          }
          right={
            <IconButton
              icon="close"
              onPress={() => router.back()}
              accessibilityLabel="Cancel"
            />
          }
        />

        {goalMode ? (
          <Card style={styles.goalBanner}>
            <Text style={styles.goalBannerText}>Goal contribution · not counted as an expense</Text>
          </Card>
        ) : (
          <View style={styles.fieldGap}>
            <Text style={styles.label}>Type</Text>
            <View style={styles.typeRow}>
              {typeOptions.map((item) => (
                <FilterChip
                  key={item}
                  label={
                    item === "balance_adjustment"
                      ? "Adjustment"
                      : item === "goal_contribution"
                        ? "Goal"
                        : item[0].toUpperCase() + item.slice(1)
                  }
                  active={type === item}
                  onPress={() => selectType(item)}
                />
              ))}
            </View>
          </View>
        )}

        <FormInput
          label="Amount (₹)"
          value={amount}
          onChangeText={setAmount}
          placeholder="0.00"
          keyboardType="decimal-pad"
          style={styles.amountInput}
        />

        {type === "balance_adjustment" ? (
          <View style={styles.fieldGap}>
            <Text style={styles.label}>Adjustment direction</Text>
            <SegmentedControl
              options={[
                { value: "in", label: "Increase" },
                { value: "out", label: "Decrease" },
              ]}
              value={adjustmentDirection}
              onChange={setAdjustmentDirection}
            />
          </View>
        ) : null}

        <DateTimeField label="Date and time" value={occurredAt} onChange={setOccurredAt} />

        <View style={styles.fieldGap}>
          <Text style={styles.label}>{type === "transfer" ? "From account" : "Account"}</Text>
          <Pressable
            onPress={() => openPicker("account")}
            style={({ pressed }) => [styles.selection, pressed && styles.pressed]}
          >
            <Text style={styles.selectionLabel} numberOfLines={1}>
              {selectedAccountName}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        </View>

        {allocationList.length > 0 ? (
          <View style={styles.fieldGap}>
            <Text style={styles.label}>Monthly allocation (optional)</Text>
            <Pressable
              onPress={() => openPicker("allocation")}
              style={({ pressed }) => [styles.selection, pressed && styles.pressed]}
            >
              <Text style={styles.selectionLabel} numberOfLines={1}>
                {selectedAllocationName}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}

        {type === "transfer" ? (
          <>
            <View style={styles.fieldGap}>
              <Text style={styles.label}>To account</Text>
              <Pressable
                onPress={() => openPicker("destination")}
                style={({ pressed }) => [styles.selection, pressed && styles.pressed]}
              >
                <Text style={styles.selectionLabel} numberOfLines={1}>
                  {selectedDestinationName}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
            </View>
            <FormInput
              label="Transfer note (optional)"
              value={note}
              onChangeText={setNote}
              placeholder="e.g. Move to savings"
            />
          </>
        ) : type === "goal_contribution" ? (
          <>
            <View style={styles.fieldGap}>
              <Text style={styles.label}>Goal</Text>
              <Pressable
                onPress={() => openPicker("goal")}
                style={({ pressed }) => [styles.selection, pressed && styles.pressed]}
              >
                <Text style={styles.selectionLabel} numberOfLines={1}>
                  {selectedGoalName}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
            </View>
            <FormInput
              label="Note (optional)"
              value={note}
              onChangeText={setNote}
              placeholder="Why are you funding this goal?"
              multiline
            />
          </>
        ) : type === "balance_adjustment" ? (
          <FormInput
            label="Note (optional)"
            value={note}
            onChangeText={setNote}
            placeholder="Why was the balance adjusted?"
            multiline
          />
        ) : (
          <>
            <View style={styles.fieldGap}>
              <Text style={styles.label}>Category</Text>
              <Pressable
                onPress={() => openPicker("category")}
                style={({ pressed }) => [styles.selection, pressed && styles.pressed]}
              >
                <Text style={styles.selectionLabel} numberOfLines={1}>
                  {selectedCategoryName}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
            </View>
            <FormInput
              label="Merchant (optional)"
              value={merchant}
              onChangeText={setMerchant}
              placeholder="e.g. Local market"
            />
            <FormInput
              label="Note (optional)"
              value={note}
              onChangeText={setNote}
              placeholder="Add context for this transaction"
              multiline
            />
          </>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Card elevated style={styles.review}>
          <Text style={styles.reviewTitle}>REVIEW</Text>
          <View style={styles.reviewRow}>
            <Text style={styles.reviewLabel}>
              {type === "balance_adjustment"
                ? "Balance adjustment"
                : type === "goal_contribution"
                  ? "Goal funding"
                  : type[0].toUpperCase() + type.slice(1)}
            </Text>
            <AmountText paise={previewPaise} size="medium" />
          </View>
          <Text style={styles.reviewMeta} numberOfLines={2}>
            {selectedAccount?.name ?? "Account"}
            {type === "transfer"
              ? ` → ${selectedDestination?.name ?? "Destination"}`
              : type === "goal_contribution"
                ? ` → ${selectedGoalName}`
                : type === "balance_adjustment"
                  ? ` · ${adjustmentDirection === "in" ? "Increase" : "Decrease"}`
                  : ` · ${selectedCategoryName}`}
          </Text>
          <Text style={styles.reviewMeta}>{occurredAt.replace("T", " ").slice(0, 16)}</Text>
        </Card>

        <Button
          label={editing ? "Save changes" : goalMode ? "Fund goal" : "Save transaction"}
          onPress={() => void save()}
        />
      </ScreenContainer>

      <AppBottomSheet
        visible={picker !== null}
        onClose={() => setPicker(null)}
        title={
          picker === "category"
            ? "Choose category"
            : picker === "destination"
              ? "Choose destination account"
              : picker === "goal"
                ? "Choose goal"
                : picker === "allocation"
                  ? "Link monthly allocation"
                  : "Choose account"
        }
        snapPoints={["62%", "85%"]}
      >
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            value={pickerQuery}
            onChangeText={setPickerQuery}
            placeholder="Search..."
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
          />
        </View>
        <View style={styles.pickerList}>
          {pickerOptions.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => selectPickerValue(item.id)}
              style={({ pressed }) => [styles.pickerOption, pressed && styles.pressed]}
            >
              <Text style={styles.pickerOptionText}>{item.name}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </Pressable>
          ))}
        </View>
      </AppBottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  goalBanner: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  goalBannerText: { ...typography.caption, color: colors.accent, fontWeight: "700" },
  fieldGap: { gap: spacing.xs },
  label: { ...typography.caption, color: colors.text, fontWeight: "700" },
  typeRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  amountInput: { fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  selection: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    minHeight: 50,
  },
  selectionLabel: { ...typography.body, color: colors.text, flex: 1, marginRight: spacing.sm },
  pressed: { opacity: 0.78 },
  error: { ...typography.caption, color: colors.expense },
  review: { gap: spacing.xs },
  reviewTitle: { ...typography.micro, color: colors.textMuted },
  reviewRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  reviewLabel: { ...typography.bodyStrong, color: colors.text },
  reviewMeta: { ...typography.caption, color: colors.textMuted },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: spacing.sm },
  pickerList: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    overflow: "hidden",
  },
  pickerOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  pickerOptionText: { ...typography.bodyStrong, color: colors.text, flex: 1, marginRight: spacing.sm },
});
