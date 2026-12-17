import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/components/Button";
import { FilterChip } from "@/components/FilterChip";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useToast } from "@/components/ToastContext";
import type { Account, Category } from "@/database/schema";
import { todayLocalDateTimeKey } from "@/domain/dates";
import {
  recordQuickEntryDefault,
  resolveOrderedCategories,
  resolveSmartAccounts,
  validateQuickEntry,
  type QuickEntryDefaults,
  type QuickEntryType,
} from "@/domain/quickEntry";
import { parseNaturalLanguageTransaction } from "@/domain/nlTransactionParser";
import {
  addTransaction,
  addTransfer,
  listAccounts,
  listCategories,
} from "@/repositories/financeRepository";
import { haptics } from "@/services/haptics";
import { getQuickEntryDefaults, setQuickEntryDefaults } from "@/services/preferences";
import { colors, radii, spacing, typography } from "@/theme";
import { refreshFinanceWidget } from "@/widgets/refreshFinanceWidget";

type QuickEntrySheetProps = {
  visible: boolean;
  initialType: QuickEntryType;
  onClose: () => void;
  onSaved: () => void;
};

export function QuickEntrySheet({
  visible,
  initialType,
  onClose,
  onSaved,
}: QuickEntrySheetProps) {
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();

  const [type, setType] = useState<QuickEntryType>(initialType);
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [destinationAccountId, setDestinationAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [note, setNote] = useState("");
  const [occurredAt, setOccurredAt] = useState(todayLocalDateTimeKey());
  const [nlMode, setNlMode] = useState(false);
  const [nlInput, setNlInput] = useState("");
  const [nlWarnings, setNlWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [defaults, setDefaults] = useState<QuickEntryDefaults>({
    lastAccountByType: {},
    recentCategoriesByType: {},
  });

  const submittingRef = useRef(false);

  useEffect(() => {
    if (!visible) return;
    setType(initialType);
    setAmount("");
    setNote("");
    setOccurredAt(todayLocalDateTimeKey());
    setNlMode(false);
    setNlInput("");
    setNlWarnings([]);
    setError("");

    let active = true;
    void Promise.all([listAccounts(false), listCategories(undefined, false), getQuickEntryDefaults()])
      .then(([loadedAccounts, loadedCategories, loadedDefaults]) => {
        if (!active) return;
        setAccounts(loadedAccounts);
        setCategories(loadedCategories);
        setDefaults(loadedDefaults);

        const resolvedAcc = resolveSmartAccounts(initialType, loadedAccounts, loadedDefaults);
        setAccountId(resolvedAcc.accountId);
        setDestinationAccountId(resolvedAcc.destinationAccountId);

        const resolvedCat = resolveOrderedCategories(
          initialType,
          loadedCategories,
          loadedDefaults,
        );
        setCategoryId(resolvedCat.defaultCategoryId);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [initialType, visible]);

  function handleTypeChange(nextType: QuickEntryType) {
    setType(nextType);
    setError("");
    const resolvedAcc = resolveSmartAccounts(nextType, accounts, defaults);
    setAccountId(resolvedAcc.accountId);
    setDestinationAccountId(resolvedAcc.destinationAccountId);

    const resolvedCat = resolveOrderedCategories(nextType, categories, defaults);
    setCategoryId(resolvedCat.defaultCategoryId);
  }

  const orderedCategories = useMemo(
    () => resolveOrderedCategories(type, categories, defaults).categories,
    [categories, defaults, type],
  );

  const destinationAccounts = useMemo(
    () => accounts.filter((a) => a.id !== accountId),
    [accountId, accounts],
  );

  function handleParseNaturalLanguage() {
    if (!nlInput.trim()) return;
    haptics.light();
    setError("");
    const parsed = parseNaturalLanguageTransaction(nlInput, accounts, categories);
    setType(parsed.type);
    if (parsed.amountText) setAmount(parsed.amountText);
    if (parsed.accountId) setAccountId(parsed.accountId);
    else {
      const resolvedAcc = resolveSmartAccounts(parsed.type, accounts, defaults);
      setAccountId(resolvedAcc.accountId);
    }
    if (parsed.type === "transfer") {
      if (parsed.destinationAccountId) {
        setDestinationAccountId(parsed.destinationAccountId);
      } else {
        const resolvedAcc = resolveSmartAccounts("transfer", accounts, defaults);
        setDestinationAccountId(resolvedAcc.destinationAccountId);
      }
      setCategoryId("");
    } else if (parsed.categoryId) {
      setCategoryId(parsed.categoryId);
    } else {
      const resolvedCat = resolveOrderedCategories(parsed.type, categories, defaults);
      setCategoryId(resolvedCat.defaultCategoryId);
    }
    setOccurredAt(parsed.occurredAt);
    setNote(parsed.note);

    const nextWarnings = [...parsed.warnings];
    if (parsed.missingFields.includes("amount")) {
      nextWarnings.push("Amount not detected — enter it below.");
    }
    setNlWarnings(nextWarnings);
  }

  async function handleSave() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError("");

    try {
      const validated = validateQuickEntry(
        {
          type,
          amountText: amount,
          accountId,
          destinationAccountId,
          categoryId,
          note,
        },
        accounts,
        categories,
      );

      const activeOccurredAt = occurredAt || todayLocalDateTimeKey();
      const date = activeOccurredAt.slice(0, 10);

      if (validated.type === "transfer") {
        await addTransfer(
          validated.accountId,
          validated.destinationAccountId!,
          validated.amountPaise,
          date,
          validated.note || undefined,
          activeOccurredAt,
        );
      } else {
        await addTransaction({
          type: validated.type,
          amountPaise: validated.amountPaise,
          accountId: validated.accountId,
          categoryId: validated.categoryId,
          date,
          occurredAt: activeOccurredAt,
          note: validated.note || undefined,
        });
      }

      const nextDefaults = recordQuickEntryDefault(defaults, {
        type: validated.type,
        accountId: validated.accountId,
        categoryId: validated.categoryId,
      });
      await setQuickEntryDefaults(nextDefaults);

      void refreshFinanceWidget();
      showToast(
        validated.type === "transfer"
          ? "Transfer recorded"
          : validated.type === "income"
            ? "Income recorded"
            : "Expense recorded",
        "success",
      );
      onClose();
      onSaved();
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not save transaction.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  function handleMoreDetails() {
    haptics.light();
    const params = new URLSearchParams();
    params.set("type", type);
    if (amount.trim()) params.set("amount", amount.trim());
    if (accountId) params.set("accountId", accountId);
    if (type === "transfer" && destinationAccountId) {
      params.set("destinationAccountId", destinationAccountId);
    }
    if (type !== "transfer" && categoryId) {
      params.set("categoryId", categoryId);
    }
    if (note.trim()) params.set("note", note.trim());

    onClose();
    router.push(`/add-transaction?${params.toString()}`);
  }

  const hasUnsaved = amount.trim().length > 0 || note.trim().length > 0;

  function requestClose() {
    if (hasUnsaved) {
      Alert.alert("Discard unsaved changes?", "Your current entry has not been saved.", [
        { text: "Keep editing", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: onClose },
      ]);
      return;
    }
    onClose();
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={requestClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <Pressable style={styles.backdropDismiss} onPress={requestClose} />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) + spacing.base },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Quick entry</Text>
              <Text style={styles.subtitle}>
                {occurredAt.slice(0, 10) === todayLocalDateTimeKey().slice(0, 10)
                  ? "Now · Today"
                  : occurredAt.replace("T", " ").slice(0, 16)}
              </Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setNlMode((v) => !v);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Smart text entry"
                style={({ pressed }) => [
                  styles.closeBtn,
                  nlMode && styles.nlActiveBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name={nlMode ? "sparkles" : "sparkles-outline"}
                  size={18}
                  color={nlMode ? colors.accent : colors.text}
                />
              </Pressable>
              <Pressable
                onPress={requestClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close quick entry"
                style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </Pressable>
            </View>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.sheetContent}
          >
            {nlMode ? (
              <View style={styles.nlBox}>
                <View style={styles.nlRow}>
                  <TextInput
                    value={nlInput}
                    onChangeText={setNlInput}
                    placeholder="e.g. Spent 350 on food yesterday"
                    placeholderTextColor={colors.textMuted}
                    style={styles.nlInput}
                    returnKeyType="done"
                    onSubmitEditing={handleParseNaturalLanguage}
                  />
                  <Pressable
                    onPress={handleParseNaturalLanguage}
                    style={({ pressed }) => [styles.parseBtn, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Parse transaction text"
                  >
                    <Text style={styles.parseBtnText}>Parse</Text>
                  </Pressable>
                </View>
                {nlWarnings.map((w) => (
                  <Text key={w} style={styles.nlWarning}>
                    {w}
                  </Text>
                ))}
              </View>
            ) : null}
            <SegmentedControl
              options={[
                { value: "expense", label: "Expense" },
                { value: "income", label: "Income" },
                { value: "transfer", label: "Transfer" },
              ]}
              value={type}
              onChange={handleTypeChange}
            />

            <View style={styles.amountBox}>
              <Text style={styles.currency}>₹</Text>
              <TextInput
                value={amount}
                onChangeText={setAmount}
                placeholder="0.00"
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
                style={styles.amountInput}
              />
            </View>

            <View style={styles.section}>
              <Text style={styles.label}>{type === "transfer" ? "From account" : "Account"}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chipRow}>
                  {accounts.map((acc) => (
                    <FilterChip
                      key={acc.id}
                      label={acc.name}
                      active={accountId === acc.id}
                      onPress={() => {
                        setAccountId(acc.id);
                        if (type === "transfer" && destinationAccountId === acc.id) {
                          const nextOther = accounts.find((a) => a.id !== acc.id);
                          setDestinationAccountId(nextOther?.id ?? "");
                        }
                      }}
                    />
                  ))}
                </View>
              </ScrollView>
            </View>

            {type === "transfer" ? (
              <View style={styles.section}>
                <Text style={styles.label}>To account</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.chipRow}>
                    {destinationAccounts.map((acc) => (
                      <FilterChip
                        key={acc.id}
                        label={acc.name}
                        active={destinationAccountId === acc.id}
                        onPress={() => setDestinationAccountId(acc.id)}
                      />
                    ))}
                  </View>
                </ScrollView>
              </View>
            ) : orderedCategories.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.label}>Category</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.chipRow}>
                    {orderedCategories.map((cat) => (
                      <FilterChip
                        key={cat.id}
                        label={cat.name}
                        active={categoryId === cat.id}
                        onPress={() => setCategoryId(cat.id)}
                      />
                    ))}
                  </View>
                </ScrollView>
              </View>
            ) : null}

            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={
                type === "transfer"
                  ? "Transfer note (optional)"
                  : "Note or description (optional)"
              }
              placeholderTextColor={colors.textMuted}
              style={styles.noteInput}
            />

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.actions}>
              <Button
                label={submitting ? "Saving…" : "Save"}
                onPress={() => void handleSave()}
                disabled={submitting}
                style={styles.saveBtn}
              />
              <Pressable
                onPress={handleMoreDetails}
                style={({ pressed }) => [styles.moreBtn, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="More details"
              >
                <Ionicons name="options-outline" size={16} color={colors.text} />
                <Text style={styles.moreText}>More details</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: colors.overlay,
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    backgroundColor: colors.surfaceElevated,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    maxHeight: "88%",
  },
  handle: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { ...typography.section, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  nlActiveBtn: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  nlBox: {
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  nlRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  nlInput: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  parseBtn: {
    backgroundColor: colors.accent,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  parseBtnText: { ...typography.caption, color: colors.white, fontWeight: "700" },
  nlWarning: { ...typography.caption, color: colors.warning, fontSize: 11 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetContent: {
    padding: spacing.base,
    gap: spacing.md,
  },
  amountBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    minHeight: 62,
    gap: spacing.sm,
  },
  currency: {
    ...typography.title,
    color: colors.textMuted,
  },
  amountInput: {
    flex: 1,
    fontSize: 28,
    fontWeight: "800",
    color: colors.text,
    fontVariant: ["tabular-nums"],
    paddingVertical: spacing.sm,
  },
  section: { gap: spacing.xs },
  label: { ...typography.micro, color: colors.textMuted },
  chipRow: { flexDirection: "row", gap: spacing.sm },
  noteInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: 14,
    minHeight: 46,
  },
  error: { ...typography.caption, color: colors.expense },
  actions: { gap: spacing.sm, marginTop: spacing.xs },
  saveBtn: { width: "100%" },
  moreBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 42,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  moreText: { ...typography.caption, color: colors.text },
  pressed: { opacity: 0.78 },
});

