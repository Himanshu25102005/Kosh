import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { colors, motion, radii, spacing, typography } from "@/theme";
import { haptics } from "@/services/haptics";

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  icon,
  style,
  accessibilityLabel,
}: ButtonProps) {
  const scale = useSharedValue(1);
  const reducedMotion = useReducedMotion();

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (reducedMotion || disabled) return;
    scale.value = withTiming(0.98, { duration: motion.fast });
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    scale.value = withTiming(1, { duration: motion.fast });
  };

  const handlePress = () => {
    if (disabled) return;
    haptics.light();
    onPress();
  };

  return (
    <AnimatedPressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        styles.base,
        styles[variant],
        disabled && styles.disabled,
        animatedStyle,
        style,
      ]}
    >
      {icon}
      <Text style={[styles.text, styles[`${variant}Text` as const]]}>{label}</Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: 48,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  primary: { backgroundColor: colors.accent },
  secondary: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  danger: {
    backgroundColor: colors.expenseSoft,
    borderWidth: 1,
    borderColor: colors.expense,
  },
  ghost: {
    backgroundColor: "transparent",
  },
  disabled: { opacity: 0.45 },
  text: { ...typography.bodyStrong },
  primaryText: { color: colors.white },
  secondaryText: { color: colors.text },
  dangerText: { color: colors.expense },
  ghostText: { color: colors.accent },
});

