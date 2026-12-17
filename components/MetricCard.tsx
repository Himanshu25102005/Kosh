import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { AmountText } from "@/components/AmountText";
import { colors, radii, spacing, typography } from "@/theme";

type MetricCardProps = {
  label: string;
  paise?: number;
  valueText?: string;
  meta?: string;
  color?: string;
  signed?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function MetricCard({
  label,
  paise,
  valueText,
  meta,
  color = colors.text,
  signed = false,
  onPress,
  onLongPress,
  right,
  style,
}: MetricCardProps) {
  const inner = (
    <>
      <View style={styles.top}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        {right}
      </View>
      {typeof paise === "number" ? (
        <AmountText paise={paise} size="medium" color={color} signed={signed} />
      ) : (
        <Text style={[styles.valueText, { color }]}>{valueText ?? "—"}</Text>
      )}
      {meta ? (
        <Text style={styles.meta} numberOfLines={1}>
          {meta}
        </Text>
      ) : null}
    </>
  );

  if (onPress || onLongPress) {
    return (
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={320}
        style={({ pressed }) => [styles.card, pressed && styles.pressed, style]}
      >
        {inner}
      </Pressable>
    );
  }

  return <View style={[styles.card, style]}>{inner}</View>;
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.base,
  },
  pressed: { backgroundColor: colors.surfaceElevated },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  label: { ...typography.micro, color: colors.textMuted },
  valueText: { ...typography.amountMedium },
  meta: { ...typography.caption, color: colors.textMuted, fontSize: 11, marginTop: spacing.xs },
});

