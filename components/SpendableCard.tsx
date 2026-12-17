import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AmountText } from "@/components/AmountText";
import { AppBottomSheet } from "@/components/AppBottomSheet";
import { colors, radii, spacing, typography } from "@/theme";
import { haptics } from "@/services/haptics";

type SpendableAccount = {
  name: string;
  availableBalancePaise: number;
  reservedGoalPaise: number;
};

export function SpendableCard({
  amountPaise,
  accounts,
}: {
  amountPaise: number;
  accounts: SpendableAccount[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        onPress={() => {
          haptics.light();
          setOpen(true);
        }}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Spendable amount. Tap to see account breakdown."
      >
        <View style={styles.topRow}>
          <Text style={styles.metricLabel}>SPENDABLE</Text>
          <Ionicons name="information-circle-outline" size={14} color={colors.textMuted} />
        </View>
        <AmountText
          paise={amountPaise}
          size="medium"
          color={amountPaise >= 0 ? colors.income : colors.expense}
        />
        <Text style={styles.metricMeta}>Tap for breakdown</Text>
      </Pressable>

      <AppBottomSheet
        visible={open}
        onClose={() => setOpen(false)}
        title="Spendable by account"
        subtitle="Available after active goal reservations"
        snapPoints={["50%", "75%"]}
      >
        {accounts.length === 0 ? (
          <Text style={styles.empty}>No active spending accounts.</Text>
        ) : (
          accounts.map((account) => (
            <View key={account.name} style={styles.row}>
              <View style={styles.copy}>
                <Text style={styles.name}>{account.name}</Text>
                {account.reservedGoalPaise > 0 ? (
                  <View style={styles.reservedRow}>
                    <Text style={styles.reserved}>Reserved for goals · </Text>
                    <AmountText
                      paise={account.reservedGoalPaise}
                      size="small"
                      color={colors.textMuted}
                    />
                  </View>
                ) : null}
              </View>
              <AmountText
                paise={account.availableBalancePaise}
                size="small"
                color={account.availableBalancePaise >= 0 ? colors.income : colors.expense}
              />
            </View>
          ))
        )}
      </AppBottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1 },
  pressed: { opacity: 0.78 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  metricLabel: { ...typography.micro, color: colors.textMuted },
  metricMeta: { ...typography.caption, color: colors.textMuted, fontSize: 11, marginTop: spacing.xs },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  copy: { flex: 1, minWidth: 0 },
  name: { ...typography.bodyStrong, color: colors.text },
  reservedRow: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  reserved: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  empty: { ...typography.body, color: colors.textMuted, paddingVertical: spacing.base },
});
