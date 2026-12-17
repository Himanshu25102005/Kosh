import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Stack, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { FilterChip } from "@/components/FilterChip";
import { FormInput } from "@/components/FormInput";
import { IconButton } from "@/components/IconButton";
import { ScreenContainer } from "@/components/ScreenContainer";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useToast } from "@/components/ToastContext";
import type { Category } from "@/database/schema";
import { parseBudgetAmount, upsertBudget } from "@/repositories/budgetsRepository";
import { listCategories } from "@/repositories/financeRepository";
import { haptics } from "@/services/haptics";
import { colors, radii, spacing, typography } from "@/theme";

function shiftMonth(month: string, offset: number): string {
  const date = new Date(`${month}-01T12:00:00`);
  date.setMonth(date.getMonth() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function currentMonth(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export default function AddBudgetScreen() {
  const { showToast } = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [limit, setLimit] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categoryList, setCategoryList] = useState<Category[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    void listCategories("expense")
      .then(setCategoryList)
      .catch((reason) =>
        setError(reason instanceof Error ? reason.message : "Could not load categories."),
      );
  }, []);

  async function save() {
    try {
      setError("");
      await upsertBudget({ month, categoryId, limitPaise: parseBudgetAmount(limit) });
      showToast("Monthly budget saved", "success");
      router.back();
    } catch (reason) {
      haptics.error();
      setError(reason instanceof Error ? reason.message : "Could not save budget.");
    }
  }

  return (
    <>
      <Stack.Screen options={{ presentation: "modal", title: "Monthly budget", headerShown: false }} />
      <ScreenContainer keyboardAvoiding bottomPadding={48}>
        <ScreenHeader
          eyebrow="BUDGETING"
          title="Monthly budget"
          subtitle="Budget limits apply to recorded expenses for the selected month."
          right={
            <IconButton
              icon="close"
              onPress={() => router.back()}
              accessibilityLabel="Cancel"
            />
          }
        />

        <View style={styles.field}>
          <Text style={styles.label}>Month</Text>
          <View style={styles.monthRow}>
            <Pressable
              onPress={() => {
                haptics.selection();
                setMonth((v) => shiftMonth(v, -1));
              }}
              style={styles.arrow}
              accessibilityLabel="Previous month"
            >
              <Ionicons name="chevron-back" size={18} color={colors.text} />
            </Pressable>
            <Text style={styles.monthValue}>{month}</Text>
            <Pressable
              onPress={() => {
                haptics.selection();
                setMonth((v) => shiftMonth(v, 1));
              }}
              style={styles.arrow}
              accessibilityLabel="Next month"
            >
              <Ionicons name="chevron-forward" size={18} color={colors.text} />
            </Pressable>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Scope</Text>
          <View style={styles.chips}>
            <FilterChip
              label="Overall"
              active={categoryId === null}
              onPress={() => setCategoryId(null)}
            />
            {categoryList.map((category) => (
              <FilterChip
                key={category.id}
                label={category.name}
                active={categoryId === category.id}
                onPress={() => setCategoryId(category.id)}
              />
            ))}
          </View>
        </View>

        <FormInput
          label="Monthly limit (₹)"
          value={limit}
          onChangeText={setLimit}
          placeholder="e.g. 25000"
          keyboardType="decimal-pad"
        />

        <Card>
          <Text style={styles.noteText}>
            Existing budget for the same month and scope will be updated automatically.
          </Text>
        </Card>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button label="Save budget" onPress={() => void save()} />
      </ScreenContainer>
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { ...typography.caption, color: colors.text, fontWeight: "700" },
  monthRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.xs,
  },
  arrow: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceElevated,
  },
  monthValue: { ...typography.section, color: colors.text, fontVariant: ["tabular-nums"] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  noteText: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
  error: { ...typography.caption, color: colors.expense },
});
