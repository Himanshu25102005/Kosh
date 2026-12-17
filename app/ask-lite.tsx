import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Stack, router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AmountText } from "@/components/AmountText";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { Card } from "@/components/Card";
import { IconButton } from "@/components/IconButton";
import { KoshBrand } from "@/components/KoshBrand";
import { db } from "@/database/client";
import { budgets, recurringOccurrences } from "@/database/schema";
import {
  answerQuestionOffline,
  executeApprovedQuery,
  SUGGESTED_QUESTIONS,
} from "@/domain/askLiteOffline";
import { todayLocalDateKey } from "@/domain/dates";
import { maskSensitiveAmountsInText } from "@/domain/masking";
import type { AssistantQueryResult, FinancialDataset } from "@/domain/financialQueries";
import { listAccountBalances } from "@/repositories/accountsRepository";
import { listCategories, listTransactions } from "@/repositories/financeRepository";
import { listGoalSummaries } from "@/repositories/goalsRepository";
import { listExpectedIncomes, listRecurringPayments } from "@/repositories/recurringRepository";
import { classifyIntentWithAI, getAIApiKey, getAIConfig } from "@/services/aiProvider";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";

type ChatMessage =
  | { id: string; role: "user"; text: string }
  | {
      id: string;
      role: "assistant";
      question: string;
      result: AssistantQueryResult;
      source: "offline" | "ai";
      error?: string;
    };

export default function AskLiteScreen() {
  const insets = useSafeAreaInsets();
  const { hidden, toggleHidden } = useBalanceVisibility();
  const scrollRef = useRef<ScrollView>(null);

  const [dataset, setDataset] = useState<FinancialDataset | null>(null);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [accounts, categories, transactions, goals, recurringPayments, expectedIncomes, aiCfg] =
        await Promise.all([
          listAccountBalances(true),
          listCategories(undefined, true),
          listTransactions(),
          listGoalSummaries(true),
          listRecurringPayments(true),
          listExpectedIncomes(true),
          getAIConfig(),
        ]);
      const budgetRows = db.select().from(budgets).all();
      const occRows = db.select().from(recurringOccurrences).all();

      setDataset({
        today: todayLocalDateKey(),
        accounts,
        categories,
        transactions,
        budgets: budgetRows,
        goals,
        recurringPayments,
        recurringOccurrences: occRows,
        expectedIncomes,
      });
      setAiEnabled(aiCfg.enabled);
    } catch {
      // Keep null dataset if DB unavailable
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function askQuestion(rawQuestion: string) {
    const q = rawQuestion.trim();
    if (!q || !dataset || busy) return;

    haptics.light();
    setInput("");
    setBusy(true);

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", text: q };
    setMessages((prev) => [...prev, userMsg]);

    let result: AssistantQueryResult;
    let source: "offline" | "ai" = "offline";
    let fallbackNote: string | undefined;

    try {
      const cfg = await getAIConfig();
      const key = cfg.enabled ? await getAIApiKey() : null;
      if (cfg.enabled && key) {
        const aiIntent = await classifyIntentWithAI(q, cfg, key);
        if (aiIntent) {
          result = executeApprovedQuery(aiIntent, dataset);
          source = "ai";
        } else {
          result = answerQuestionOffline(q, dataset);
        }
      } else {
        result = answerQuestionOffline(q, dataset);
      }
    } catch {
      result = answerQuestionOffline(q, dataset);
      fallbackNote = "External AI unavailable — answered offline.";
    } finally {
      setBusy(false);
    }

    const assistantMsg: ChatMessage = {
      id: `a-${Date.now()}`,
      role: "assistant",
      question: q,
      result,
      source,
      error: fallbackNote,
    };
    setMessages((prev) => [...prev, assistantMsg]);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
  }

  return (
    <>
      <Stack.Screen options={{ title: "Ask Kosh", headerShown: false }} />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + spacing.xs }]}>
          <IconButton icon="arrow-back" onPress={() => router.back()} accessibilityLabel="Back" />
          <KoshBrand variant="logo" size="sm" />
          <View style={styles.headerCopy}>
            <Text style={styles.headerTitle}>Ask Kosh</Text>
            <Text style={styles.headerSub}>
              {aiEnabled ? "Read-only · AI + Local" : "Read-only · Offline"}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <IconButton
              icon={hidden ? "eye-off-outline" : "eye-outline"}
              onPress={toggleHidden}
              accessibilityLabel={hidden ? "Show balances" : "Hide balances"}
            />
            {messages.length > 0 ? (
              <IconButton
                icon="trash-outline"
                onPress={() => {
                  haptics.selection();
                  setMessages([]);
                }}
                accessibilityLabel="Clear conversation"
              />
            ) : null}
          </View>
        </View>

        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.chatContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {messages.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyTitle}>Ask Kosh about your money</Text>
              <Text style={styles.emptySubtitle}>
                Answers use deterministic local calculations and respect your balance privacy setting.
              </Text>
              <View style={styles.suggestions}>
                {SUGGESTED_QUESTIONS.map((q) => (
                  <Pressable
                    key={q}
                    onPress={() => void askQuestion(q)}
                    style={({ pressed }) => [styles.suggestionBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.suggestionText}>{q}</Text>
                    <Ionicons name="arrow-forward" size={14} color={colors.accent} />
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            messages.map((msg) =>
              msg.role === "user" ? (
                <View key={msg.id} style={styles.userBubble}>
                  <Text style={styles.userText}>
                    {maskSensitiveAmountsInText(msg.text, hidden)}
                  </Text>
                </View>
              ) : (
                <Card key={msg.id} style={styles.assistantCard}>
                  <View style={styles.metaRow}>
                    <Text style={styles.scopeText} numberOfLines={1}>
                      {msg.result.scopeLabel}
                    </Text>
                    <View
                      style={[
                        styles.badge,
                        msg.result.isEstimate ? styles.estimateBadge : styles.factBadge,
                      ]}
                    >
                      <Text
                        style={[
                          styles.badgeText,
                          { color: msg.result.isEstimate ? colors.warning : colors.income },
                        ]}
                      >
                        {msg.result.isEstimate ? "Estimate" : "Recorded"}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.assistantText}>
                    {msg.result.renderMessage(hidden)}
                  </Text>

                  {msg.result.metrics.length > 0 ? (
                    <View style={styles.metricsList}>
                      {msg.result.metrics.map((m) => (
                        <View key={m.label} style={styles.metricRow}>
                          <Text style={styles.metricLabel} numberOfLines={1}>
                            {m.label}
                          </Text>
                          <AmountText
                            paise={m.paise}
                            size="small"
                            color={
                              m.tone === "income"
                                ? colors.income
                                : m.tone === "expense"
                                  ? colors.expense
                                  : m.tone === "warning"
                                    ? colors.warning
                                    : colors.text
                            }
                          />
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {msg.error ? (
                    <View style={styles.retryRow}>
                      <Text style={styles.errorNote}>{msg.error}</Text>
                      <Pressable onPress={() => void askQuestion(msg.question)}>
                        <Text style={styles.retryText}>Retry</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </Card>
              ),
            )
          )}

          {busy ? (
            <View style={styles.busyRow}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text style={styles.busyText}>Checking your ledger…</Text>
            </View>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.inputBar,
            { paddingBottom: Math.max(insets.bottom, 12) + spacing.xs },
          ]}
        >
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask a question about your finances..."
            placeholderTextColor={colors.textMuted}
            style={styles.textInput}
            returnKeyType="send"
            onSubmitEditing={() => void askQuestion(input)}
          />
          <IconButton
            icon="send"
            variant="accent"
            size={18}
            onPress={() => void askQuestion(input)}
            accessibilityLabel="Send question"
          />
        </View>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  headerCopy: { flex: 1, minWidth: 0 },
  headerTitle: { ...typography.section, color: colors.text },
  headerSub: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  headerActions: { flexDirection: "row", gap: spacing.sm },

  chatContent: { padding: spacing.base, gap: spacing.md, paddingBottom: spacing.lg },
  emptyWrap: { gap: spacing.md, paddingTop: spacing.md },
  emptyTitle: { ...typography.section, color: colors.text },
  emptySubtitle: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
  suggestions: { gap: spacing.sm, marginTop: spacing.xs },
  suggestionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  suggestionText: { ...typography.caption, color: colors.text, flex: 1 },
  pressed: { opacity: 0.78 },

  userBubble: {
    alignSelf: "flex-end",
    maxWidth: "84%",
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  userText: { ...typography.body, color: colors.text },

  assistantCard: { gap: spacing.sm },
  metaRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm },
  scopeText: { ...typography.micro, color: colors.textMuted, flex: 1 },
  badge: { borderRadius: radii.xs, paddingHorizontal: 6, paddingVertical: 2 },
  factBadge: { backgroundColor: colors.incomeSoft },
  estimateBadge: { backgroundColor: colors.warningSoft },
  badgeText: { fontSize: 10, fontWeight: "700" },
  assistantText: { ...typography.body, color: colors.text, lineHeight: 20 },
  metricsList: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  metricRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  metricLabel: { ...typography.caption, color: colors.textMuted, flex: 1 },
  retryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.xs,
  },
  errorNote: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  retryText: { ...typography.caption, color: colors.accent, fontWeight: "700" },

  busyRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xs },
  busyText: { ...typography.caption, color: colors.textMuted },

  inputBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  textInput: {
    flex: 1,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.text,
    fontSize: 14,
    minHeight: 42,
  },
});

