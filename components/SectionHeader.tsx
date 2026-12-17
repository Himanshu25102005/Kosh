import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "@/theme";

type SectionHeaderProps = {
  title: string;
  subtitle?: string;
  action?: string;
  onActionPress?: () => void;
};

export function SectionHeader({ title, subtitle, action, onActionPress }: SectionHeaderProps) {
  return (
    <View style={styles.row}>
      <View style={styles.left}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {action ? (
        onActionPress ? (
          <Pressable
            onPress={onActionPress}
            hitSlop={8}
            style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={action}
          >
            <Text style={styles.action}>{action}</Text>
            <Ionicons name="chevron-forward" size={13} color={colors.accent} />
          </Pressable>
        ) : (
          <Text style={styles.actionMuted}>{action}</Text>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.xs,
  },
  left: { flex: 1, minWidth: 0 },
  title: { ...typography.section, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingVertical: spacing.xs,
    paddingLeft: spacing.sm,
  },
  action: { ...typography.caption, color: colors.accent, fontWeight: "700" },
  actionMuted: { ...typography.caption, color: colors.textMuted },
  pressed: { opacity: 0.7 },
});
