import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Stack, router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AmountText } from "@/components/AmountText";
import { AppBottomSheet } from "@/components/AppBottomSheet";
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
import { todayLocalDateTimeKey, validateLocalDateTime } from "@/domain/dates";
import { parseRupeesToPaise } from "@/domain/money";
import {
  adjustAccountBalance,
  getAccountBalance,
  listAccountBalances,
  type AccountBalance,
} from "@/repositories/accountsRepository";
import {
  archiveAccount,
  archiveCategory,
  createAccount,
  createCategory,
  listCategories,
  reorderAccounts,
  updateAccount,
  updateCategory,
} from "@/repositories/financeRepository";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";
import { refreshFinanceWidget } from "@/widgets/refreshFinanceWidget";

type Mode = "accounts" | "categories";
type SheetMode = "none" | "account_actions" | "account_form" | "balance_form" | "category_actions" | "category_form";

export default function ManageScreen() {
  const { hidden, toggleHidden } = useBalanceVisibility();
  const { showToast } = useToast();

  const [mode, setMode] = useState<Mode>("accounts");
  const [sheetMode, setSheetMode] = useState<SheetMode>("none");
  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<AccountBalance>();
  const [selectedCategory, setSelectedCategory] = useState<Category>();

  const [name, setName] = useState("");
  const [type, setType] = useState("bank");
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [icon, setIcon] = useState("");
  const [isSavings, setIsSavings] = useState(false);
  const [isSpending, setIsSpending] = useState(false);

  const [targetBalance, setTargetBalance] = useState("");
  const [adjustmentAt, setAdjustmentAt] = useState(todayLocalDateTimeKey());
  const [adjustmentNote, setAdjustmentNote] = useState("");
  const [reorderMode, setReorderMode] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setError("");
      const [nextAccounts, nextCategories] = await Promise.all([
        listAccountBalances(true),
        listCategories(undefined, true),
      ]);
      setAccounts(nextAccounts);
      setCategories(
        [...nextCategories].sort((a, b) => a.archived - b.archived || a.name.localeCompare(b.name)),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load Manage.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const visibleAccounts = useMemo(
    () =>
      accounts.filter((item) =>
        item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      ),
    [accounts, query],
  );
  const visibleCategories = useMemo(
    () =>
      categories.filter((item) =>
        item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      ),
    [categories, query],
  );

  const activeAccounts = visibleAccounts.filter((item) => !item.archived);
  const archivedAccounts = visibleAccounts.filter((item) => item.archived);
  const activeCategories = visibleCategories.filter((item) => !item.archived);
  const archivedCategories = visibleCategories.filter((item) => item.archived);
  const totalBalance = activeAccounts.reduce((sum, item) => sum + item.balancePaise, 0);

  function closeSheet() {
    setSheetMode("none");
    setError("");
  }

  function switchMode(value: Mode) {
    closeSheet();
    setSelectedAccount(undefined);
    setSelectedCategory(undefined);
    setReorderMode(false);
    setMode(value);
    setQuery("");
  }

  function startAdd() {
    setSelectedAccount(undefined);
    setSelectedCategory(undefined);
    setName("");
    setType("bank");
    setKind("expense");
    setIcon("");
    setIsSavings(false);
    setIsSpending(false);
    setError("");
    setSheetMode(mode === "accounts" ? "account_form" : "category_form");
  }

  function openAccountActions(item: AccountBalance) {
    if (reorderMode || item.archived) return;
    haptics.selection();
    setSelectedAccount(item);
    setSelectedCategory(undefined);
    setError("");
    setSheetMode("account_actions");
  }

  function openCategoryActions(item: Category) {
    if (item.archived) return;
    haptics.selection();
    setSelectedCategory(item);
    setSelectedAccount(undefined);
    setError("");
    setSheetMode("category_actions");
  }

  function editAccount() {
    if (!selectedAccount) return;
    setName(selectedAccount.name);
    setType(selectedAccount.type);
    setIsSavings(selectedAccount.isSavings === 1);
    setIsSpending(selectedAccount.isSpending === 1);
    setError("");
    setSheetMode("account_form");
  }

  function editCategory() {
    if (!selectedCategory) return;
    setName(selectedCategory.name);
    setKind(selectedCategory.kind as "expense" | "income");
    setIcon(selectedCategory.icon ?? "");
    setError("");
    setSheetMode("category_form");
  }

  function startAdjustment() {
    if (!selectedAccount) return;
    setTargetBalance((selectedAccount.balancePaise / 100).toFixed(2));
    setAdjustmentAt(todayLocalDateTimeKey());
    setAdjustmentNote("");
    setError("");
    setSheetMode("balance_form");
  }

  async function saveEditor() {
    try {
      setError("");
      if (sheetMode === "account_form") {
        if (selectedAccount) {
          await updateAccount(selectedAccount.id, { name, type, isSavings, isSpending });
          showToast("Account updated", "success");
        } else {
          await createAccount({ name, type, isSavings, isSpending });
          showToast("Account created", "success");
        }
      } else if (sheetMode === "category_form") {
        if (selectedCategory) {
          await updateCategory(selectedCategory.id, { name, kind, icon });
          showToast("Category updated", "success");
        } else {
          await createCategory({ name, kind, icon });
          showToast("Category created", "success");
        }
      }
      closeSheet();
      await load();
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not save changes.");
    }
  }

  async function saveBalance() {
    try {
      if (!selectedAccount) throw new Error("Choose an account first.");
      await adjustAccountBalance({
        accountId: selectedAccount.id,
        targetBalancePaise: parseRupeesToPaise(targetBalance),
        occurredAt: validateLocalDateTime(adjustmentAt),
        note: adjustmentNote,
      });
      void refreshFinanceWidget();
      setSelectedAccount(await getAccountBalance(selectedAccount.id));
      closeSheet();
      showToast("Balance adjustment recorded", "success");
      await load();
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not adjust balance.");
    }
  }

  async function moveAccount(accountId: string, offset: number) {
    const current = accounts.filter((item) => !item.archived);
    const index = current.findIndex((item) => item.id === accountId);
    const nextIndex = index + offset;
    if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return;
    const next = [...current];
    const [moved] = next.splice(index, 1);
    next.splice(nextIndex, 0, moved);
    try {
      haptics.selection();
      await reorderAccounts(next.map((item) => item.id));
      await load();
    } catch (reason) {
      showToast(
        reason instanceof Error ? reason.message : "Could not reorder accounts.",
        "error",
      );
    }
  }

  async function confirmArchive() {
    const selected = mode === "accounts" ? selectedAccount : selectedCategory;
    setArchiveConfirmOpen(false);
    if (!selected) return;
    try {
      if (mode === "accounts") await archiveAccount(selected.id);
      else await archiveCategory(selected.id);
      closeSheet();
      showToast(`${mode === "accounts" ? "Account" : "Category"} archived`, "info");
      await load();
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : "Could not archive.", "error");
    }
  }

  const list = mode === "accounts" ? activeAccounts : activeCategories;
  const archived = mode === "accounts" ? archivedAccounts : archivedCategories;

  return (
    <>
      <Stack.Screen options={{ title: "Manage", headerShown: false }} />
      <ScreenContainer keyboardAvoiding>
        <ScreenHeader
          eyebrow="CONTROL CENTER"
          title="Manage"
          subtitle="Accounts, categories, and balances."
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
                onPress={startAdd}
                accessibilityLabel={mode === "accounts" ? "Add account" : "Add category"}
              />
            </>
          }
        />

        <SegmentedControl
          options={[
            { value: "accounts", label: "Accounts" },
            { value: "categories", label: "Categories" },
          ]}
          value={mode}
          onChange={switchMode}
        />

        <Card style={styles.summary}>
          <View>
            <Text style={styles.summaryLabel}>
              {mode === "accounts" ? "ACTIVE ACCOUNTS" : "ACTIVE CATEGORIES"}
            </Text>
            <Text style={styles.summaryValue}>
              {mode === "accounts" ? activeAccounts.length : activeCategories.length}
            </Text>
          </View>
          {mode === "accounts" ? (
            <View style={styles.rightAlign}>
              <Text style={styles.summaryLabel}>TOTAL BALANCE</Text>
              <AmountText
                paise={totalBalance}
                size="medium"
                color={totalBalance >= 0 ? colors.income : colors.expense}
              />
            </View>
          ) : (
            <View style={styles.rightAlign}>
              <Text style={styles.summaryLabel}>ARCHIVED</Text>
              <Text style={styles.summaryValue}>{archivedCategories.length}</Text>
            </View>
          )}
        </Card>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={mode === "accounts" ? "Search accounts..." : "Search categories..."}
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
          />
          {query ? (
            <Pressable onPress={() => setQuery("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.listHeader}>
          <View>
            <Text style={styles.sectionTitle}>
              {mode === "accounts" ? "Your accounts" : "Your categories"}
            </Text>
            <Text style={styles.listHint}>
              {reorderMode ? "Use arrows to reorder accounts." : "Tap an item for actions."}
            </Text>
          </View>
          {mode === "accounts" ? (
            <FilterChip
              label={reorderMode ? "Done" : "Arrange"}
              active={reorderMode}
              onPress={() => setReorderMode((v) => !v)}
            />
          ) : null}
        </View>

        {list.length === 0 ? (
          <EmptyState
            compact
            icon={mode === "accounts" ? "wallet-outline" : "pricetags-outline"}
            title={`No ${mode}`}
            message={`No active ${mode} match this search.`}
          />
        ) : (
          <View style={styles.list}>
            {list.map((item, index) =>
              mode === "accounts" ? (
                <View key={item.id} style={styles.row}>
                  <Pressable
                    onPress={() => openAccountActions(item as AccountBalance)}
                    style={({ pressed }) => [styles.item, pressed && styles.pressed]}
                  >
                    <View
                      style={[
                        styles.itemIcon,
                        {
                          backgroundColor: (item as AccountBalance).isSavings
                            ? colors.incomeSoft
                            : (item as AccountBalance).isSpending
                              ? colors.accentSoft
                              : colors.surfaceElevated,
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          (item as AccountBalance).isSavings
                            ? "shield-checkmark-outline"
                            : (item as AccountBalance).isSpending
                              ? "card-outline"
                              : "wallet-outline"
                        }
                        size={18}
                        color={
                          (item as AccountBalance).isSavings
                            ? colors.income
                            : (item as AccountBalance).isSpending
                              ? colors.accent
                              : colors.textMuted
                        }
                      />
                    </View>
                    <View style={styles.itemCopy}>
                      <Text style={styles.itemName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.meta}>
                        {(item as AccountBalance).isSavings
                          ? "Savings"
                          : (item as AccountBalance).isSpending
                            ? "Spending"
                            : "No tag"}{" "}
                        · {(item as AccountBalance).type}
                      </Text>
                    </View>
                    <AmountText
                      paise={(item as AccountBalance).balancePaise}
                      size="small"
                      color={
                        (item as AccountBalance).balancePaise >= 0 ? colors.income : colors.expense
                      }
                    />
                  </Pressable>
                  {reorderMode ? (
                    <View style={styles.order}>
                      <Pressable
                        disabled={index === 0}
                        onPress={() => void moveAccount(item.id, -1)}
                        style={[styles.orderBtn, index === 0 && styles.orderDisabled]}
                      >
                        <Ionicons name="chevron-up" size={16} color={colors.text} />
                      </Pressable>
                      <Pressable
                        disabled={index === list.length - 1}
                        onPress={() => void moveAccount(item.id, 1)}
                        style={[styles.orderBtn, index === list.length - 1 && styles.orderDisabled]}
                      >
                        <Ionicons name="chevron-down" size={16} color={colors.text} />
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ) : (
                <Pressable
                  key={item.id}
                  onPress={() => openCategoryActions(item as Category)}
                  style={({ pressed }) => [styles.item, pressed && styles.pressed]}
                >
                  <View
                    style={[
                      styles.itemIcon,
                      {
                        backgroundColor:
                          (item as Category).kind === "income"
                            ? colors.incomeSoft
                            : colors.expenseSoft,
                      },
                    ]}
                  >
                    <Ionicons
                      name={
                        (item as Category).kind === "income"
                          ? "arrow-down-outline"
                          : "pricetag-outline"
                      }
                      size={18}
                      color={
                        (item as Category).kind === "income" ? colors.income : colors.expense
                      }
                    />
                  </View>
                  <View style={styles.itemCopy}>
                    <Text style={styles.itemName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.meta}>{(item as Category).kind}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </Pressable>
              ),
            )}
          </View>
        )}

        {archived.length > 0 ? (
          <View style={styles.archivedSection}>
            <Text style={styles.archivedTitle}>Archived {mode}</Text>
            {archived.map((item) => (
              <View key={item.id} style={styles.archivedRow}>
                <Text style={styles.archivedName}>{item.name}</Text>
                <Text style={styles.archivedText}>Archived</Text>
              </View>
            ))}
          </View>
        ) : null}

        <Pressable
          onPress={() => {
            haptics.selection();
            router.push("/recurring");
          }}
          style={({ pressed }) => [styles.shortcutCard, pressed && styles.pressed]}
        >
          <View style={styles.shortcutLeft}>
            <View style={styles.shortcutIcon}>
              <Ionicons name="repeat-outline" size={18} color={colors.accent} />
            </View>
            <View>
              <Text style={styles.sectionTitle}>Recurring payments</Text>
              <Text style={styles.listHint}>Subscriptions, rent, bills, EMIs & reminders</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            haptics.selection();
            router.push("/budgets");
          }}
          style={({ pressed }) => [styles.shortcutCard, pressed && styles.pressed]}
        >
          <View style={styles.shortcutLeft}>
            <View style={styles.shortcutIcon}>
              <Ionicons name="speedometer-outline" size={18} color={colors.accent} />
            </View>
            <View>
              <Text style={styles.sectionTitle}>Spending limits</Text>
              <Text style={styles.listHint}>Monthly category budgets and remaining allowance</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            haptics.selection();
            router.push("/profile");
          }}
          style={({ pressed }) => [styles.shortcutCard, pressed && styles.pressed]}
        >
          <View style={styles.shortcutLeft}>
            <View style={styles.shortcutIcon}>
              <Ionicons name="person-outline" size={18} color={colors.accent} />
            </View>
            <View>
              <Text style={styles.sectionTitle}>Profile & Planning</Text>
              <Text style={styles.listHint}>Salary, monthly allocations, and backups</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            haptics.selection();
            router.push("/profile-settings");
          }}
          style={({ pressed }) => [styles.shortcutCard, pressed && styles.pressed]}
        >
          <View style={styles.shortcutLeft}>
            <View style={styles.shortcutIcon}>
              <Ionicons name="cloud-download-outline" size={18} color={colors.accent} />
            </View>
            <View>
              <Text style={styles.sectionTitle}>Data center & Settings</Text>
              <Text style={styles.listHint}>Backups, import/export, and privacy</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      </ScreenContainer>

      {/* Account Actions Sheet */}
      <AppBottomSheet
        visible={sheetMode === "account_actions"}
        onClose={closeSheet}
        title={selectedAccount?.name ?? "Account"}
        subtitle={`${selectedAccount?.isSavings ? "Savings" : selectedAccount?.isSpending ? "Spending" : "No tag"} · ${selectedAccount?.type ?? ""}`}
        snapPoints={["48%"]}
      >
        {selectedAccount ? (
          <>
            <Card elevated style={styles.balancePreview}>
              <View style={styles.balanceRow}>
                <Text style={styles.meta}>Total balance</Text>
                <AmountText
                  paise={selectedAccount.balancePaise}
                  size="small"
                  color={selectedAccount.balancePaise >= 0 ? colors.income : colors.expense}
                />
              </View>
              <View style={styles.balanceRow}>
                <Text style={styles.meta}>Reserved for goals</Text>
                <AmountText
                  paise={selectedAccount.reservedGoalPaise}
                  size="small"
                  color={colors.textMuted}
                />
              </View>
              <View style={styles.balanceRow}>
                <Text style={styles.meta}>Available to spend</Text>
                <AmountText
                  paise={selectedAccount.availableBalancePaise}
                  size="small"
                  color={selectedAccount.availableBalancePaise >= 0 ? colors.income : colors.expense}
                />
              </View>
            </Card>

            <Button label="Edit account" variant="secondary" onPress={editAccount} />
            <Button label="Adjust balance" variant="secondary" onPress={startAdjustment} />
            <Button
              label="Archive account"
              variant="danger"
              onPress={() => setArchiveConfirmOpen(true)}
            />
          </>
        ) : null}
      </AppBottomSheet>

      {/* Category Actions Sheet */}
      <AppBottomSheet
        visible={sheetMode === "category_actions"}
        onClose={closeSheet}
        title={selectedCategory?.name ?? "Category"}
        subtitle={selectedCategory?.kind ?? ""}
        snapPoints={["36%"]}
      >
        <Button label="Edit category" variant="secondary" onPress={editCategory} />
        <Button
          label="Archive category"
          variant="danger"
          onPress={() => setArchiveConfirmOpen(true)}
        />
      </AppBottomSheet>

      {/* Account / Category Form Sheet */}
      <AppBottomSheet
        visible={sheetMode === "account_form" || sheetMode === "category_form"}
        onClose={closeSheet}
        title={
          sheetMode === "account_form"
            ? selectedAccount
              ? "Edit account"
              : "New account"
            : selectedCategory
              ? "Edit category"
              : "New category"
        }
        snapPoints={["62%", "85%"]}
      >
        <FormInput
          label={sheetMode === "account_form" ? "Account name" : "Category name"}
          value={name}
          onChangeText={setName}
          placeholder={sheetMode === "account_form" ? "e.g. HDFC Savings" : "e.g. Groceries"}
        />

        {sheetMode === "account_form" ? (
          <>
            <FormInput
              label="Account type"
              value={type}
              onChangeText={setType}
              placeholder="bank, cash, card..."
            />
            <Text style={styles.fieldLabel}>Account tag</Text>
            <View style={styles.chips}>
              <FilterChip
                label="Savings"
                active={isSavings}
                onPress={() => {
                  setIsSavings(true);
                  setIsSpending(false);
                }}
              />
              <FilterChip
                label="Spending"
                active={isSpending}
                onPress={() => {
                  setIsSavings(false);
                  setIsSpending(true);
                }}
              />
              <FilterChip
                label="No tag"
                active={!isSavings && !isSpending}
                onPress={() => {
                  setIsSavings(false);
                  setIsSpending(false);
                }}
              />
            </View>
          </>
        ) : (
          <>
            <Text style={styles.fieldLabel}>Category type</Text>
            <SegmentedControl
              options={[
                { value: "expense", label: "Expense" },
                { value: "income", label: "Income" },
              ]}
              value={kind}
              onChange={setKind}
            />
          </>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button
          label={selectedAccount || selectedCategory ? "Save changes" : "Create"}
          onPress={() => void saveEditor()}
        />
      </AppBottomSheet>

      {/* Balance Adjustment Sheet */}
      <AppBottomSheet
        visible={sheetMode === "balance_form"}
        onClose={closeSheet}
        title="Adjust balance"
        subtitle={selectedAccount?.name}
        snapPoints={["68%", "88%"]}
      >
        <Card elevated style={styles.balancePreview}>
          <View style={styles.balanceRow}>
            <Text style={styles.meta}>Current balance</Text>
            <AmountText
              paise={selectedAccount?.balancePaise ?? 0}
              size="medium"
              color={(selectedAccount?.balancePaise ?? 0) >= 0 ? colors.income : colors.expense}
            />
          </View>
        </Card>

        <FormInput
          label="New balance shown by your bank (₹)"
          value={targetBalance}
          onChangeText={setTargetBalance}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />

        <DateTimeField
          label="Adjustment date and time"
          value={adjustmentAt}
          onChange={setAdjustmentAt}
        />

        <FormInput
          label="Note (optional)"
          value={adjustmentNote}
          onChangeText={setAdjustmentNote}
          placeholder="Why was the balance adjusted?"
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label="Record balance adjustment" onPress={() => void saveBalance()} />
      </AppBottomSheet>

      <ConfirmDialog
        visible={archiveConfirmOpen}
        title={`Archive ${mode === "accounts" ? "account" : "category"}?`}
        message="Previous transactions stay intact, but this item cannot be used for new transactions."
        confirmLabel="Archive"
        destructive
        onCancel={() => setArchiveConfirmOpen(false)}
        onConfirm={() => void confirmArchive()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  summaryLabel: { ...typography.micro, color: colors.textMuted, marginBottom: spacing.xs },
  summaryValue: { ...typography.amountMedium, color: colors.text },
  rightAlign: { alignItems: "flex-end" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: 46,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: spacing.sm },
  listHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { ...typography.section, color: colors.text },
  listHint: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  list: { gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  item: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    minHeight: 66,
  },
  pressed: { backgroundColor: colors.surfaceElevated },
  itemIcon: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
  itemCopy: { flex: 1, minWidth: 0 },
  itemName: { ...typography.bodyStrong, color: colors.text },
  meta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  order: { gap: 4 },
  orderBtn: {
    width: 34,
    height: 30,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  orderDisabled: { opacity: 0.35 },
  archivedSection: { gap: spacing.xs, marginTop: spacing.xs },
  archivedTitle: { ...typography.micro, color: colors.textMuted, marginBottom: spacing.xs },
  archivedRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  archivedName: { ...typography.caption, color: colors.textMuted },
  archivedText: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  shortcutCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.base,
  },
  shortcutLeft: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  shortcutIcon: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  balancePreview: { gap: spacing.sm },
  balanceRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  fieldLabel: { ...typography.caption, color: colors.text, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  error: { ...typography.caption, color: colors.expense },
});
