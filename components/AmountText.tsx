import { useEffect } from "react";
import { StyleSheet, type StyleProp, type TextStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useBalanceVisibility } from "@/components/BalanceVisibilityContext";
import { formatDisplayAmount, getAmountAccessibilityLabel } from "@/domain/masking";
import { colors, motion, typography } from "@/theme";

type Size = "small" | "medium" | "hero";

type AmountTextProps = {
  paise: number;
  size?: Size;
  color?: string;
  showDecimals?: boolean;
  signed?: boolean;
  style?: StyleProp<TextStyle>;
  accessibilityPrefix?: string;
};

export function AmountText({
  paise,
  size = "medium",
  color = colors.text,
  showDecimals = true,
  signed = false,
  style,
  accessibilityPrefix,
}: AmountTextProps) {
  const { hidden } = useBalanceVisibility();
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) return;
    opacity.value = 0.55;
    opacity.value = withTiming(1, { duration: motion.fast });
  }, [hidden, opacity, reducedMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const display = formatDisplayAmount(paise, hidden, { showDecimals, signed });
  const a11yLabel = getAmountAccessibilityLabel(paise, hidden, accessibilityPrefix);

  return (
    <Animated.Text
      accessibilityLabel={a11yLabel}
      style={[
        styles.base,
        styles[size],
        { color: hidden ? colors.textMuted : color },
        animatedStyle,
        style,
      ]}
    >
      {display}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  base: { fontVariant: ["tabular-nums"] },
  small: typography.amountSmall,
  medium: typography.amountMedium,
  hero: typography.amountHero,
});
